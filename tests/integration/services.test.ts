import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { addDays, localDateIn, weekdayOf } from "@/domain/time";
import { memberFromToken, memberLogin } from "@/server/auth/member";
import { actorFromToken, login } from "@/server/auth/staff-core";
import type { Db } from "@/server/db/client";
import { attendanceRecords, auditLog, councils, sessions } from "@/server/db/schema";
import { ForbiddenError, type StaffActor } from "@/server/permissions";
import { createCouncil, setSchedule } from "@/server/services/councils";
import {
  addMember,
  addPerson,
  backdateMembers,
  listMembers,
  peopleToAdd,
  previewBulk,
} from "@/server/services/members";
import {
  identify,
  joinCouncil,
  leaveCouncil,
  type MemberActor,
  membershipsOf,
  setAvatar,
  signup,
} from "@/server/services/membership";
import {
  addExtraSession,
  changesSince,
  markAllPresent,
  reconcileCouncil,
  sessionAction,
  undoMarkAllPresent,
  writeOwnRecord,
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

describe("members join and leave by themselves", () => {
  const who = async (name: string, isNew = false): Promise<MemberActor> => {
    const r = await identify(db, name, { isNew });
    if (!("me" in r)) throw new Error(`suggestions: ${r.suggestions}`);
    return r.me;
  };
  const names = async (archived = false) =>
    (await listMembers(db, councilId, { archived })).map((m) => m.fullName);

  it("recognizes a member added by a moderator, whatever the spelling", async () => {
    const m = await addMember(db, admin, councilId, { fullName: "أحمد بن علي" });
    const me = await who(" احمد  بن علي ");
    expect((await membershipsOf(db, me)).get(councilId)?.id).toBe(m.id);
    // A partial name offers the known ones instead of creating a duplicate.
    expect(await identify(db, "أحمد")).toEqual({ suggestions: ["أحمد بن علي"] });
    expect((await who("أحمد", true)).id).not.toBe(me.id);
  });

  it("joins once, leaves, and comes back with the same history", async () => {
    const me = await who("سالم الجديد", true);
    await Promise.all([joinCouncil(db, me, councilId), joinCouncil(db, me, councilId)]);
    expect(await names()).toEqual(["سالم الجديد"]);
    const before = (await membershipsOf(db, me)).get(councilId);

    await leaveCouncil(db, me, councilId);
    expect(await names()).toEqual([]);
    expect(await names(true)).toEqual(["سالم الجديد"]);

    await joinCouncil(db, me, councilId);
    expect((await membershipsOf(db, me)).get(councilId)).toMatchObject({ id: before?.id, archivedOn: null });
    const log = await db.select().from(auditLog).where(eq(auditLog.actorType, "member"));
    expect(log.map((l) => l.action).sort()).toEqual(["member.join", "member.join", "member.leave"]);
  });

  it("leaving before the session is no absence, leaving after being recorded keeps the record", async () => {
    const { members, s } = await setupSession(0, 2);
    await writeRecord(db, mod, s.id, members[0]!.id, { kind: "attendance", attendance: "present" });
    await leaveCouncil(db, await who("عضو 0"), councilId);
    await leaveCouncil(db, await who("عضو 1"), councilId);
    await sessionAction(db, mod, s.id, "close");
    const { perMember } = computeCouncil(await loadCouncilData(db, councilId));
    const of = (i: number) => perMember.find((p) => p.membershipId === members[i]!.id);
    expect(of(0)).toMatchObject({ counted: 1, present: 1 });
    expect(of(1)).toMatchObject({ counted: 0 });
  });

  describe("and record themselves", () => {
    const present = { kind: "attendance", attendance: "present" } as const;
    const absent = { kind: "attendance", attendance: "absent" } as const;

    it("can change what they entered, never what a moderator entered; moderators change anything", async () => {
      const { members, s } = await setupSession(0, 2);
      const me = await who("عضو 0");
      const id = members[0]!.id;
      expect(await writeOwnRecord(db, me, s.id, absent)).toMatchObject({ attendanceSource: "member" });
      await writeOwnRecord(db, me, s.id, present);
      await writeOwnRecord(db, me, s.id, { kind: "memorization", value: "needs_review" });

      // The moderator rates the preparation: it locks, and so does the attendance that could clear it.
      await writeRecord(db, mod, s.id, id, { kind: "preparation", value: "not_prepared" });
      await expect(writeOwnRecord(db, me, s.id, { kind: "preparation", value: "prepared" })).rejects.toThrow(
        /المسؤول/,
      );
      await expect(writeOwnRecord(db, me, s.id, absent)).rejects.toThrow(/المسؤول/);
      // The member's own rating is still theirs, until a moderator changes it.
      await writeOwnRecord(db, me, s.id, { kind: "memorization", value: "mastered" });
      await writeRecord(db, mod, s.id, id, { kind: "memorization", value: "not_memorized" });
      await expect(writeOwnRecord(db, me, s.id, { kind: "memorization", value: "mastered" })).rejects.toThrow(
        /المسؤول/,
      );
      expect(await writeRecord(db, mod, s.id, id, absent)).toMatchObject({ attendance: "absent" });
    });

    it("only for themselves, in their councils, and never in the future", async () => {
      const { s } = await setupSession(0, 1);
      await expect(writeOwnRecord(db, await who("غريب", true), s.id, present)).rejects.toThrow(/لست عضوًا/);
      const next = await addExtraSession(db, mod, councilId, addDays(today(), 3), "18:30");
      await expect(writeOwnRecord(db, await who("عضو 0"), next.id, present)).rejects.toThrow(/لا يمكن/);
    });

    it("one member's entry never makes the others absent, and they can still fill theirs in", async () => {
      const { members, s } = await setupSession(3, 2);
      await reconcileCouncil(db, councilId, { force: true });
      await writeOwnRecord(db, await who("عضو 0"), s.id, present);
      await reconcileCouncil(db, councilId, { force: true, now: new Date(Date.now() + 6 * 3_600_000) });
      const stats = async () => {
        const { perMember, stats: c } = computeCouncil(await loadCouncilData(db, councilId));
        return [
          c.completedSessions,
          ...members.map((m) => perMember.find((p) => p.membershipId === m.id)?.counted),
        ];
      };
      expect(await stats()).toEqual([1, 1, 0]);
      await writeOwnRecord(db, await who("عضو 1"), s.id, present);
      expect(await stats()).toEqual([1, 1, 1]);
    });

    it("works for a day before they were registered", async () => {
      const s = await addExtraSession(db, mod, councilId, addDays(today(), -7), "18:30");
      const me = await who("سالم الجديد", true);
      await joinCouncil(db, me, councilId);
      await writeOwnRecord(db, me, s.id, present);
      expect((await membershipsOf(db, me)).get(councilId)?.joinedOn).toBe(s.localDate);
    });
  });

  describe("with an account", () => {
    const account = { username: "Anas", password: "1234" };

    it("signs up, takes over the record a moderator made, and signs in", async () => {
      const m = await addMember(db, admin, councilId, { fullName: "أنس الشريف" });
      // A partial name first asks "is this you?".
      expect(await signup(db, { ...account, fullName: "أنس" })).toEqual({ suggestions: ["أنس الشريف"] });
      const r = await signup(db, { ...account, fullName: "انس الشريف" });
      if (!("me" in r)) throw new Error("expected an account");
      expect((await membershipsOf(db, r.me)).get(councilId)?.id).toBe(m.id);

      expect(await memberLogin(db, "anas", "wrong")).toBeNull();
      const ok = await memberLogin(db, " ANAS ", "1234");
      expect((await memberFromToken(db, ok?.token ?? ""))?.id).toBe(r.me.id);
      // The same record can't be taken twice, and usernames are unique across members and staff.
      await expect(signup(db, { ...account, fullName: "آخر" })).rejects.toThrow(/مستعمل/);
      await expect(signup(db, { fullName: "x", username: "MOD", password: "1234" })).rejects.toThrow(
        /مستعمل/,
      );
      const again = await signup(db, { fullName: "أنس الشريف", username: "anas2", password: "1234" });
      expect("me" in again && again.me.id).not.toBe(r.me.id);
    });

    it("someone else's homonym account never shows their memberships", async () => {
      await addMember(db, admin, councilId, { fullName: "محمد علي" });
      const first = await signup(db, { fullName: "محمد علي", username: "m1", password: "1234" });
      const second = await signup(db, {
        fullName: "محمد علي",
        username: "m2",
        password: "1234",
        isNew: true,
      });
      if (!("me" in first) || !("me" in second)) throw new Error("expected accounts");
      expect((await membershipsOf(db, first.me)).size).toBe(1);
      expect((await membershipsOf(db, second.me)).size).toBe(0);
    });

    it("picks one of the drawn avatars or uploads a photo, shown wherever the name is", async () => {
      await addMember(db, admin, councilId, { fullName: "نور" });
      const png =
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      const r = await signup(db, { fullName: "نور", username: "nour", password: "1234", avatar: "preset:3" });
      if (!("me" in r)) throw new Error("expected an account");
      expect(r.me.avatar).toBe("/avatars/3.svg");
      expect((await listMembers(db, councilId))[0]?.avatar).toBe("/avatars/3.svg");
      const url = await setAvatar(db, r.me, png);
      expect(url?.startsWith(`/api/avatar/${r.me.id}?v=`)).toBe(true);
      const { memberships } = await loadCouncilData(db, councilId);
      expect(memberships[0]?.avatar).toBe(url);
      await expect(setAvatar(db, r.me, "preset:11")).rejects.toThrow(/غير معروفة/);
      await expect(setAvatar(db, r.me, "data:text/html;base64,PGgxPg==")).rejects.toThrow(/غير صالحة/);
      expect(await setAvatar(db, r.me, "")).toBeNull();
    });

    it("moderators see everyone they can add, and add them in one tap", async () => {
      await signup(db, { fullName: "سالم", username: "salem", password: "1234" });
      await addMember(db, admin, councilId, { fullName: "حاضر مسبقًا" });
      const list = await peopleToAdd(db, councilId);
      expect(list.map((x) => [x.fullName, x.username])).toEqual([["سالم", "salem"]]);
      await addPerson(db, mod, councilId, list[0]!.id);
      expect(await peopleToAdd(db, councilId)).toEqual([]);
      await expect(addPerson(db, mod, councilId, list[0]!.id)).rejects.toThrow(/مسبقًا/);
    });
  });

  it("refuses to join an unlisted or archived council", async () => {
    const me = await who("سالم الجديد", true);
    await db.update(councils).set({ isPublic: false }).where(eq(councils.id, councilId));
    await expect(joinCouncil(db, me, councilId)).rejects.toThrow(/غير متاح/);
    await db.update(councils).set({ isPublic: true, status: "archived" }).where(eq(councils.id, councilId));
    await expect(joinCouncil(db, me, councilId)).rejects.toThrow(/غير متاح/);
  });

  it("flags likely duplicates in a pasted list", async () => {
    await addMember(db, admin, councilId, { fullName: "أحمد بن علي" });
    const preview = await previewBulk(db, councilId, "احمد بن علي\nيوسف\n يوسف ");
    expect(preview.map((p) => p.duplicateOf)).toEqual(["أحمد بن علي", null, "يوسف"]);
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
