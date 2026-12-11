import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays, localDateIn, weekdayOf } from "@/domain/time";
import { memberFromToken, signIn } from "@/server/auth/member-core";
import { actorFromToken, login } from "@/server/auth/staff-core";
import type { Db } from "@/server/db/client";
import { attendanceRecords, auditLog, councils, sessions } from "@/server/db/schema";
import { ForbiddenError, type MemberActor, type StaffActor } from "@/server/permissions";
import { changeOwnPassword, removeMemberAccount, setMemberAccount, signup } from "@/server/services/accounts";
import { cardTokens, createCardLink, resolveCardToken, revokeCardLink } from "@/server/services/cards";
import { createCouncil, setSchedule, updateCouncilSettings } from "@/server/services/councils";
import { ibadatOf, loadIbadat, setIbadah } from "@/server/services/ibadat";
import {
  addMember,
  addPerson,
  backdateMembers,
  listMembers,
  peopleToAdd,
  previewBulk,
  setAvatar,
  setMemberArchived,
} from "@/server/services/members";
import {
  addExtraSession,
  changesSince,
  markAllPresent,
  reconcileCouncil,
  sessionAction,
  undoMarkAllPresent,
  writeRecord,
} from "@/server/services/sessions";
import { createModerator, setStaffPassword } from "@/server/services/staff";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { makeStaff, testDb, withCouncils } from "../support/db";

const TZ = "Africa/Tunis";
let db: Db;
let admin: StaffActor;
let mod: StaffActor;
let councilId: string;
const today = () => localDateIn(new Date(), TZ);

beforeEach(async () => {
  db = await testDb();
  admin = await makeStaff(db, "super_admin", "admin");
  const c = await createCouncil(db, admin, {
    name: "مجلس النور",
    timezone: TZ,
    defaultStartTime: "18:30",
    lateThresholdMin: 10,
    moderatorIds: [],
    schedule: [],
  });
  councilId = c.id;
  mod = withCouncils(await makeStaff(db, "moderator", "mod"), councilId);
});

async function setupSession(daysAgo = 1, n = 3) {
  const members = [];
  for (let i = 0; i < n; i++)
    members.push(
      await addMember(db, admin, councilId, { fullName: `عضو ${i}`, joinedOn: addDays(today(), -30) }),
    );
  const s = await addExtraSession(db, mod, councilId, addDays(today(), -daysAgo), "18:30");
  return { members, s };
}

describe("schedule & lazy reconciliation", () => {
  it("generates the coming sessions from the weekly schedule, one per matching weekday", async () => {
    await setSchedule(db, admin, councilId, [
      { weekday: weekdayOf(addDays(today(), 1)), startTime: "18:30" },
    ]);
    const rows = await db.select().from(sessions).where(eq(sessions.councilId, councilId));
    expect(rows.length).toBe(8); // 56-day horizon, one weekday
    expect(rows.every((r) => r.status === "scheduled")).toBe(true);
  });

  it("auto-closes an open session with records after 5 h and marks the rest absent", async () => {
    const { members, s } = await setupSession(1);
    await writeRecord(db, mod, s.id, members[0]!.id, { kind: "attendance", attendance: "present" });
    const status = async () => (await db.select().from(sessions).where(eq(sessions.id, s.id)))[0]?.status;
    // Yesterday's session is being entered today: it must stay open meanwhile.
    await reconcileCouncil(db, councilId, { force: true });
    expect(await status()).toBe("open");
    await reconcileCouncil(db, councilId, { force: true, now: new Date(Date.now() + 5.1 * 3_600_000) });
    const [after] = await db.select().from(sessions).where(eq(sessions.id, s.id));
    expect(after?.status).toBe("closed");
    expect(after?.closeMode).toBe("auto");
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, s.id));
    expect(recs.filter((r) => r.attendance === "absent" && r.attendanceSource === "auto")).toHaveLength(2);
  });

  it("turns a forgotten session into pending, never a mass absence", async () => {
    const { s } = await setupSession(2);
    await reconcileCouncil(db, councilId, { force: true });
    const [after] = await db.select().from(sessions).where(eq(sessions.id, s.id));
    expect(after?.status).toBe("pending");
    expect(
      await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, s.id)),
    ).toHaveLength(0);
  });

  it("a past day can include members who were registered later", async () => {
    const m = await addMember(db, admin, councilId, { fullName: "مسجّل اليوم" });
    const day = addDays(today(), -7);
    const s = await addExtraSession(db, mod, councilId, day, "18:30");
    const present = { kind: "attendance", attendance: "present" } as const;
    await expect(writeRecord(db, mod, s.id, m.id, present)).rejects.toThrow(/ليس من أعضاء/);
    await backdateMembers(db, mod, councilId, [m.id], day);
    await expect(writeRecord(db, mod, s.id, m.id, present)).resolves.toMatchObject({ attendance: "present" });
    // Never moves a join date forward.
    await backdateMembers(db, mod, councilId, [m.id], today());
    expect((await listMembers(db, councilId))[0]?.joinedOn).toBe(day);
  });

  it("refuses a second session on the same day", async () => {
    await addExtraSession(db, mod, councilId, today(), "18:30");
    await expect(addExtraSession(db, mod, councilId, today(), "20:00")).rejects.toThrow(/جلسة واحدة/);
  });
});

describe("field-level recording", () => {
  it("opens the session on the first record and applies the lateness threshold", async () => {
    const { members, s } = await setupSession(0);
    const r = await writeRecord(db, mod, s.id, members[0]!.id, {
      kind: "attendance",
      attendance: "present",
      arrivalTime: "18:45",
    });
    expect(r.attendance).toBe("late");
    expect(r.lateMinutes).toBe(15);
    const early = await writeRecord(db, mod, s.id, members[1]!.id, {
      kind: "attendance",
      attendance: "present",
      arrivalTime: "18:20",
    });
    expect(early).toMatchObject({ attendance: "present", earlyMinutes: 10 });
    const [after] = await db.select().from(sessions).where(eq(sessions.id, s.id));
    expect(after?.status).toBe("open");
  });

  it("keeps the other field groups untouched (two moderators at once)", async () => {
    const { members, s } = await setupSession(0);
    const id = members[0]!.id;
    await writeRecord(db, mod, s.id, id, { kind: "attendance", attendance: "present" });
    await Promise.all([
      writeRecord(db, mod, s.id, id, { kind: "memorization", value: "mastered" }),
      writeRecord(db, admin, s.id, id, { kind: "preparation", value: "prepared" }),
    ]);
    const [rec] = await db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.sessionId, s.id), eq(attendanceRecords.membershipId, id)));
    expect(rec).toMatchObject({ attendance: "present", memorization: "mastered", preparation: "prepared" });
  });

  it("clears memorization/preparation when marked absent and refuses them afterwards", async () => {
    const { members, s } = await setupSession(0);
    const id = members[0]!.id;
    await writeRecord(db, mod, s.id, id, { kind: "attendance", attendance: "present" });
    await writeRecord(db, mod, s.id, id, { kind: "memorization", value: "mastered" });
    const abs = await writeRecord(db, mod, s.id, id, {
      kind: "attendance",
      attendance: "absent",
      absenceExcused: true,
      absenceReason: "illness",
    });
    expect(abs).toMatchObject({ attendance: "absent", memorization: null, absenceReason: "illness" });
    await expect(writeRecord(db, mod, s.id, id, { kind: "memorization", value: "mastered" })).rejects.toThrow(
      /غير مسجّل حاضرًا/,
    );
  });

  it("mark-all-present only fills unrecorded members, and can be undone", async () => {
    const { members, s } = await setupSession(0, 4);
    await writeRecord(db, mod, s.id, members[0]!.id, { kind: "attendance", attendance: "absent" });
    const ids = await markAllPresent(db, mod, s.id);
    expect(ids).toHaveLength(3);
    const changes = await changesSince(db, s.id, 0);
    expect(changes.records.filter((r) => r.attendance === "present")).toHaveLength(3);
    expect(await undoMarkAllPresent(db, mod, s.id, ids)).toBe(3);
    const recs = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, s.id));
    expect(recs.find((r) => r.membershipId === members[0]!.id)?.attendance).toBe("absent");
  });

  it("closing marks the unrecorded as absent; stats then count the session", async () => {
    const { members, s } = await setupSession(0, 3);
    await writeRecord(db, mod, s.id, members[0]!.id, { kind: "attendance", attendance: "present" });
    await sessionAction(db, mod, s.id, "close");
    const data = await loadCouncilData(db, councilId);
    const { stats } = computeCouncil(data);
    expect(stats.completedSessions).toBe(1);
    expect(stats.attendanceRate).toBeCloseTo(1 / 3);
    await expect(
      writeRecord(db, mod, s.id, members[1]!.id, { kind: "attendance", attendance: "present" }),
    ).rejects.toThrow(/مغلقة/);
  });

  it("writes an audit entry for every change", async () => {
    const { members, s } = await setupSession(0);
    await writeRecord(db, mod, s.id, members[0]!.id, {
      kind: "attendance",
      attendance: "late",
      lateMinutes: 5,
    });
    const entries = await db.select().from(auditLog).where(eq(auditLog.action, "record.attendance"));
    expect(entries).toHaveLength(1);
    expect(entries[0]?.actorId).toBe(mod.id);
    expect(entries[0]?.after).toMatchObject({ attendance: "late", lateMinutes: 5 });
  });
});

describe("permissions are enforced by services", () => {
  it("forbids a moderator of another council", async () => {
    const { members, s } = await setupSession(0);
    const other = withCouncils(
      await makeStaff(db, "moderator", "other"),
      "00000000-0000-0000-0000-000000000000",
    );
    await expect(
      writeRecord(db, other, s.id, members[0]!.id, { kind: "attendance", attendance: "present" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await expect(
      createCouncil(db, mod, {
        name: "x",
        timezone: TZ,
        defaultStartTime: "18:00",
        lateThresholdMin: 5,
        moderatorIds: [],
        schedule: [],
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("members are managed by the staff", () => {
  it("lists everyone who can be added, with their other councils, and adds them in one tap", async () => {
    const other = await createCouncil(db, admin, {
      name: "مجلس الهدى",
      timezone: TZ,
      defaultStartTime: "10:00",
      lateThresholdMin: 10,
      moderatorIds: [],
      schedule: [],
    });
    const m = await addMember(db, admin, other.id, { fullName: "سالم" });
    await addMember(db, admin, councilId, { fullName: "حاضر مسبقًا" });
    const list = await peopleToAdd(db, councilId);
    expect(list.map((x) => [x.fullName, x.councils])).toEqual([["سالم", ["مجلس الهدى"]]]);
    await addPerson(db, mod, councilId, m.personId);
    expect(await peopleToAdd(db, councilId)).toEqual([]);
    await expect(addPerson(db, mod, councilId, m.personId)).rejects.toThrow(/مسبقًا/);
    // A former member comes back with their history.
    const [here] = (await listMembers(db, councilId)).filter((x) => x.fullName === "سالم");
    await setMemberArchived(db, mod, here!.id, today());
    await addPerson(db, mod, councilId, m.personId);
    expect((await listMembers(db, councilId)).find((x) => x.fullName === "سالم")?.id).toBe(here!.id);
  });

  it("sets a drawn avatar or a photo, shown wherever the name is", async () => {
    const m = await addMember(db, admin, councilId, { fullName: "نور" });
    const png =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    expect(await setAvatar(db, mod, m.id, "preset:3")).toBe("/avatars/3.svg");
    expect((await listMembers(db, councilId))[0]?.avatar).toBe("/avatars/3.svg");
    const url = await setAvatar(db, mod, m.id, png);
    expect(url?.startsWith(`/api/avatar/${m.personId}?v=`)).toBe(true);
    expect((await loadCouncilData(db, councilId)).memberships[0]?.avatar).toBe(url);
    await expect(setAvatar(db, mod, m.id, "preset:11")).rejects.toThrow(/غير معروفة/);
    await expect(setAvatar(db, mod, m.id, "data:text/html;base64,PGgxPg==")).rejects.toThrow(/غير صالحة/);
    const stranger = withCouncils(
      await makeStaff(db, "moderator", "stranger"),
      "00000000-0000-0000-0000-000000000000",
    );
    await expect(setAvatar(db, stranger, m.id, "preset:1")).rejects.toBeInstanceOf(ForbiddenError);
    expect(await setAvatar(db, mod, m.id, "")).toBeNull();
  });

  it("flags likely duplicates in a pasted list", async () => {
    await addMember(db, admin, councilId, { fullName: "أحمد بن علي" });
    const preview = await previewBulk(db, councilId, ["احمد بن علي", "يوسف", " يوسف "].join("\n"));
    expect(preview.map((p) => p.duplicateOf)).toEqual(["أحمد بن علي", null, "يوسف"]);
  });

  it("shares a member's card by link, renewed or stopped by the staff", async () => {
    const m = await addMember(db, admin, councilId, { fullName: "عمر" });
    const first = await createCardLink(db, mod, m.id);
    const card = await resolveCardToken(db, first.token);
    expect(card?.person.name).toBe("عمر");
    expect(card?.memberships.map((x) => x.council.name)).toEqual(["مجلس النور"]);
    expect((await cardTokens(db, [m.personId])).get(m.personId)).toBe(first.token);
    // A new link replaces the old one; stopping it leaves none.
    const second = await createCardLink(db, mod, m.id);
    expect(await resolveCardToken(db, first.token)).toBeNull();
    expect((await resolveCardToken(db, second.token))?.person.name).toBe("عمر");
    await revokeCardLink(db, mod, m.id);
    expect(await resolveCardToken(db, second.token)).toBeNull();
    expect((await cardTokens(db, [m.personId])).size).toBe(0);
  });
});

describe("member accounts and «العبادات»", () => {
  const memberOf = (r: { me: MemberActor } | { suggestions: string[] }) => {
    if (!("me" in r)) throw new Error("expected an account");
    return r.me;
  };

  it("a member signs up and takes over the record the staff made under their name", async () => {
    const m = await addMember(db, admin, councilId, { fullName: "عبد الله بن عمر" });
    // A similar name: the person is asked whether it is them before a duplicate is made.
    const asked = await signup(db, { fullName: "عبدالله بن عمر", username: "abdallah", password: "1234" });
    expect(asked).toEqual({ suggestions: ["عبد الله بن عمر"] });
    const me = memberOf(
      await signup(db, { fullName: "عبد الله بن عمر", username: "Abdallah", password: "1234" }),
    );
    expect(me.id).toBe(m.personId);
    expect((await listMembers(db, councilId))[0]?.username).toBe("abdallah");
    // Someone new gets a fresh record, which the staff can then find and add.
    const other = memberOf(
      await signup(db, { fullName: "عبدالله بن عمر", username: "abdallah2", password: "1234", isNew: true }),
    );
    expect(other.id).not.toBe(m.personId);
    expect((await peopleToAdd(db, councilId)).map((x) => x.username)).toEqual(["abdallah2"]);
    // Usernames are unique across members and staff.
    await expect(signup(db, { fullName: "س", username: "x y", password: "1234" })).rejects.toThrow(/مسافات/);
    await expect(signup(db, { fullName: "سالم", username: "MOD", password: "1234" })).rejects.toThrow(
      /مستعمل/,
    );
    await expect(
      createModerator(db, admin, { name: "x", username: "abdallah", password: "1234", councilIds: [] }),
    ).rejects.toThrow(/مستعمل/);
  });

  it("one login form: staff go to the dashboard, members to their space", async () => {
    const m = await addMember(db, admin, councilId, { fullName: "زيد" });
    await expect(setMemberAccount(db, mod, m.id, { username: "zaid" })).rejects.toThrow(/كلمة مرور/);
    await setMemberAccount(db, mod, m.id, { username: "zaid", password: "abcd" });
    expect((await signIn(db, "mod", "correct horse battery"))?.kind).toBe("staff");
    const r = await signIn(db, " ZAID ", "abcd");
    expect(r?.kind).toBe("member");
    expect((await memberFromToken(db, r?.token ?? ""))?.id).toBe(m.personId);
    expect(await signIn(db, "zaid", "wrong")).toBeNull();
    // A new password from the staff signs the member out; removing the account too, but keeps their data.
    await setMemberAccount(db, mod, m.id, { username: "zaid", password: "efgh" });
    expect(await memberFromToken(db, r?.token ?? "")).toBeNull();
    const again = await signIn(db, "zaid", "efgh");
    const me = await memberFromToken(db, again?.token ?? "");
    if (!me) throw new Error("expected a member");
    await changeOwnPassword(db, me, "efgh", "ijkl");
    await expect(changeOwnPassword(db, me, "efgh", "mnop")).rejects.toThrow(/غير صحيحة/);
    await setIbadah(db, me, today(), "wird", true);
    await removeMemberAccount(db, mod, m.id);
    expect(await memberFromToken(db, again?.token ?? "")).toBeNull();
    expect(await signIn(db, "zaid", "ijkl")).toBeNull();
    expect(await ibadatOf(db, m.personId, today(), today())).toHaveLength(1);
    // Only the staff of that council manage the account.
    const stranger = withCouncils(
      await makeStaff(db, "moderator", "stranger"),
      "00000000-0000-0000-0000-000000000000",
    );
    await expect(
      setMemberAccount(db, stranger, m.id, { username: "z", password: "1234" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("a member ticks their own practices, never a day to come", async () => {
    const me = memberOf(await signup(db, { fullName: "مريم", username: "mariem", password: "1234" }));
    await setIbadah(db, me, today(), "adhkar_sabah", true);
    await setIbadah(db, me, today(), "adhkar_sabah", true); // a double tap
    await setIbadah(db, me, addDays(today(), -3), "siyam", true);
    expect(await ibadatOf(db, me.id, addDays(today(), -7), today())).toHaveLength(2);
    await setIbadah(db, me, today(), "adhkar_sabah", false);
    expect(await ibadatOf(db, me.id, today(), today())).toHaveLength(0);
    await expect(setIbadah(db, me, addDays(today(), 1), "wird", true)).rejects.toThrow(/لم يأتِ/);
    await expect(setIbadah(db, me, addDays(today(), -400), "wird", true)).rejects.toThrow(/بعيد/);
    await expect(setIbadah(db, me, today(), "salat" as "wird", true)).rejects.toThrow(/غير معروفة/);
  });

  it("a council counts only the practices it chose", async () => {
    const m = await addMember(db, admin, councilId, { fullName: "حمزة", joinedOn: addDays(today(), -10) });
    await setMemberAccount(db, admin, m.id, { username: "hamza", password: "1234" });
    const me: MemberActor = { kind: "member", id: m.personId, name: "حمزة", username: "hamza" };
    for (let i = 0; i < 4; i++) await setIbadah(db, me, addDays(today(), -i), "qiyam", true);
    await setIbadah(db, me, today(), "siyam", true);
    expect((await loadIbadat(db, [m.personId], [])).entries.size).toBe(0);
    await expect(updateCouncilSettings(db, mod, councilId, { ibadat: ["salat" as "qiyam"] })).rejects.toThrow(
      /غير معروفة/,
    );
    await updateCouncilSettings(db, mod, councilId, { ibadat: ["qiyam"] });
    const ib = await loadIbadat(db, [m.personId], ["qiyam"]);
    expect(ib.entries.get(m.personId)).toHaveLength(4);
    expect(ib.since.get(m.personId)).toBe(addDays(today(), -3));
  });
});

describe("staff authentication", () => {
  it("needs only a username and a password, for every role", async () => {
    const token = await login(db, " ADMIN ", "correct horse battery");
    expect((await actorFromToken(db, token ?? ""))?.role).toBe("super_admin");
    expect(await login(db, "nobody", "correct horse battery")).toBeNull();
    // Wrong passwords never lock the account.
    for (let i = 0; i < 8; i++) expect(await login(db, "mod", "wrong")).toBeNull();
    expect(await login(db, "mod", "correct horse battery")).not.toBeNull();
  });

  it("lets the super admin create a moderator and change their password", async () => {
    const u = await createModerator(db, admin, {
      name: "سالم",
      username: "Salem",
      password: "1234",
      councilIds: [councilId],
    });
    const old = await login(db, "salem", "1234");
    expect((await actorFromToken(db, old ?? ""))?.councilIds.has(councilId)).toBe(true);
    await expect(
      createModerator(db, admin, { name: "x", username: "SALEM", password: "1234", councilIds: [] }),
    ).rejects.toThrow(/مستعمل/);
    await expect(setStaffPassword(db, mod, u.id, "5678")).rejects.toBeInstanceOf(ForbiddenError);
    await setStaffPassword(db, admin, u.id, "5678");
    expect(await actorFromToken(db, old ?? "")).toBeNull();
    expect(await login(db, "salem", "1234")).toBeNull();
    expect(await login(db, "salem", "5678")).not.toBeNull();
  });

  it("archived councils are not reconciled", async () => {
    await db.update(councils).set({ status: "archived" }).where(eq(councils.id, councilId));
    await expect(reconcileCouncil(db, councilId, { force: true })).resolves.toBeUndefined();
  });
});
