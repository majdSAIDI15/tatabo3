import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { isLikelyDuplicate, matchesSearch, normalizeArabic } from "@/domain/arabic";
import { addDays, localDateIn } from "@/domain/time";
import { avatarUrl, PRESETS } from "@/ui/avatar-url";
import { audit } from "../audit";
import { normalizeUsername } from "../auth/staff-core";
import { hashPassword } from "../crypto";
import type { Db, Executor } from "../db/client";
import { attendanceRecords, avatars, memberships, people, sessions, staffUsers } from "../db/schema";
import { getCouncilRow, UserError } from "./common";
import { checkPassword } from "./staff";

/** A member acting for themselves: a name given once on this device, nothing to prove. */
export interface MemberActor {
  kind: "member";
  id: string;
  name: string;
  /** Image URL (see `avatarUrl`), or null for initials. */
  avatar?: string | null;
}

const MAX_PHOTO_BYTES = 300_000;

/**
 * Profile picture: "preset:<n>" (one of the drawn avatars), a photo as a data URL (resized on the phone), or "" to
 * remove it.
 */
export async function setAvatar(db: Db, me: MemberActor, value: string) {
  let avatar: string | null = null;
  let photo: { mime: string; data: string } | null = null;
  const preset = /^preset:(\d+)$/.exec(value);
  const upload = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (preset) {
    if (Number(preset[1]) < 1 || Number(preset[1]) > PRESETS.length) throw new UserError("صورة غير معروفة");
    avatar = value;
  } else if (upload) {
    const data = upload[2] as string;
    if (Buffer.byteLength(data, "base64") > MAX_PHOTO_BYTES) throw new UserError("الصورة كبيرة جدًا");
    photo = { mime: upload[1] as string, data };
    avatar = `upload:${Date.now()}`;
  } else if (value !== "") throw new UserError("صورة غير صالحة");
  await db.transaction(async (tx) => {
    if (photo)
      await tx
        .insert(avatars)
        .values({ personId: me.id, ...photo })
        .onConflictDoUpdate({ target: avatars.personId, set: { ...photo, updatedAt: new Date() } });
    else await tx.delete(avatars).where(eq(avatars.personId, me.id));
    await tx.update(people).set({ avatar, updatedAt: new Date() }).where(eq(people.id, me.id));
    await audit(tx, me, {
      action: "member.avatar",
      entity: "person",
      entityId: me.id,
      after: { avatar: avatar?.split(":")[0] ?? null },
    });
  });
  return avatarUrl(me.id, avatar);
}

const MAX_SUGGESTIONS = 5;

/**
 * Finds the person with that name among those without an account (added by a moderator), so that a new account
 * takes over their history. When only similar names exist, returns them so the member can pick theirs instead of
 * creating a duplicate. `isNew` skips that step.
 */
export async function identify(
  db: Db,
  input: string,
  opts: { isNew?: boolean } = {},
): Promise<{ me: MemberActor } | { suggestions: string[] }> {
  const name = input.trim().replace(/\s+/g, " ").slice(0, 80);
  if (normalizeArabic(name).length < 2) throw new UserError("اكتب اسمك الكامل");
  const known = (await db.select().from(people)).filter((p) => p.username === null);
  const exact = known.find((p) => normalizeArabic(p.fullName) === normalizeArabic(name));
  if (exact) return { me: { kind: "member", id: exact.id, name: exact.fullName } };
  if (!opts.isNew) {
    const similar = known
      .map((p) => p.fullName)
      .filter((n) => isLikelyDuplicate(n, name) || matchesSearch(n, name));
    if (similar.length) return { suggestions: [...new Set(similar)].slice(0, MAX_SUGGESTIONS) };
  }
  const [p] = await db.insert(people).values({ fullName: name }).returning();
  if (!p) throw new Error("insert failed");
  return { me: { kind: "member", id: p.id, name: p.fullName } };
}

/** "إنشاء حساب": full name, username and password. Takes over the record of the same name if there is one. */
export async function signup(
  db: Db,
  input: { fullName: string; username: string; password: string; isNew?: boolean; avatar?: string },
): Promise<{ me: MemberActor } | { suggestions: string[] }> {
  const username = normalizeUsername(input.username);
  if (username.length < 2 || /\s/.test(username))
    throw new UserError("اسم المستخدم: حرفان على الأقل ودون مسافات");
  checkPassword(input.password);
  const [taken] = await db.select({ id: people.id }).from(people).where(eq(people.username, username));
  const [staff] = await db
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(eq(staffUsers.username, username));
  if (taken || staff) throw new UserError("اسم المستخدم مستعمل مسبقًا، اختر غيره");
  const r = await identify(db, input.fullName, { isNew: input.isNew });
  if ("suggestions" in r) return r;
  const passwordHash = await hashPassword(input.password);
  const claimed = await db
    .update(people)
    .set({ username, passwordHash, updatedAt: new Date() })
    .where(and(eq(people.id, r.me.id), isNull(people.username)))
    .returning({ id: people.id });
  if (!claimed.length) throw new UserError("أعد المحاولة");
  if (input.avatar) r.me.avatar = await setAvatar(db, r.me, input.avatar);
  return r;
}

/**
 * The member's memberships, at most one per council. Moderators who add the same name to two councils create
 * two `people` rows, so the name is what links them: one name = one person.
 */
export async function membershipsOf(db: Executor, me: MemberActor) {
  const rows = await db
    .select({ m: memberships, name: people.fullName, account: people.username })
    .from(memberships)
    .innerJoin(people, eq(people.id, memberships.personId))
    .where(isNull(memberships.deletedAt));
  const byCouncil = new Map<string, typeof memberships.$inferSelect>();
  const score = (m: typeof memberships.$inferSelect) =>
    (m.archivedOn === null ? 2 : 0) + (m.personId === me.id ? 1 : 0);
  for (const { m, name, account } of rows) {
    // Other rows of the same name count too, unless they belong to someone else's account.
    if (m.personId !== me.id && (account !== null || normalizeArabic(name) !== normalizeArabic(me.name)))
      continue;
    const current = byCouncil.get(m.councilId);
    if (!current || score(m) > score(current)) byCouncil.set(m.councilId, m);
  }
  return byCouncil;
}

/** Joins a listed council, or comes back to it with the previous history. */
export async function joinCouncil(db: Db, me: MemberActor, councilId: string) {
  const council = await getCouncilRow(db, councilId);
  if (council.status !== "active" || !council.isPublic) throw new UserError("هذا المجلس غير متاح للانضمام");
  await db.transaction(async (tx) => {
    // Serializes double taps from the same person.
    await tx.select().from(people).where(eq(people.id, me.id)).for("update");
    const existing = (await membershipsOf(tx, me)).get(councilId);
    if (existing && existing.archivedOn === null) return;
    let id = existing?.id;
    if (id) {
      await tx
        .update(memberships)
        .set({ archivedOn: null, updatedAt: new Date() })
        .where(eq(memberships.id, id));
    } else {
      const [m] = await tx
        .insert(memberships)
        .values({ personId: me.id, councilId, joinedOn: localDateIn(new Date(), council.timezone) })
        .returning();
      id = m?.id;
    }
    await audit(tx, me, {
      action: "member.join",
      entity: "membership",
      entityId: id,
      councilId,
      after: { fullName: me.name },
    });
  });
}

/** Leaves a council. The history is kept, and joining again restores it. */
export async function leaveCouncil(db: Db, me: MemberActor, councilId: string) {
  const council = await getCouncilRow(db, councilId);
  const today = localDateIn(new Date(), council.timezone);
  await db.transaction(async (tx) => {
    const m = (await membershipsOf(tx, me)).get(councilId);
    if (!m || m.archivedOn !== null) return;
    const [recordedToday] = await tx
      .select({ id: sessions.id })
      .from(attendanceRecords)
      .innerJoin(sessions, eq(sessions.id, attendanceRecords.sessionId))
      .where(
        and(
          eq(attendanceRecords.membershipId, m.id),
          eq(sessions.localDate, today),
          isNull(sessions.deletedAt),
        ),
      );
    // The archive date is the last day that counts: today only if they were already recorded today, so that
    // leaving before the session never turns into an absence.
    const archivedOn = recordedToday ? today : addDays(today, -1);
    await tx.update(memberships).set({ archivedOn, updatedAt: new Date() }).where(eq(memberships.id, m.id));
    await audit(tx, me, {
      action: "member.leave",
      entity: "membership",
      entityId: m.id,
      councilId,
      after: { fullName: me.name, archivedOn },
    });
  });
}
