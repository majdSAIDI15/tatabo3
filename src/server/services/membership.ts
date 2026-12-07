import "server-only";
import { and, eq, isNull } from "drizzle-orm";
import { isLikelyDuplicate, matchesSearch, normalizeArabic } from "@/domain/arabic";
import { addDays, localDateIn } from "@/domain/time";
import { audit } from "../audit";
import type { Db, Executor } from "../db/client";
import { attendanceRecords, memberships, people, sessions } from "../db/schema";
import { getCouncilRow, UserError } from "./common";

/** A member acting for themselves: a name given once on this device, nothing to prove. */
export interface MemberActor {
  kind: "member";
  id: string;
  name: string;
}

const MAX_SUGGESTIONS = 5;

/**
 * "ما اسمك؟": finds the person with that name. When only similar names exist, returns them so the member can
 * pick theirs instead of creating a duplicate. `isNew` skips that step.
 */
export async function identify(
  db: Db,
  input: string,
  opts: { isNew?: boolean } = {},
): Promise<{ me: MemberActor } | { suggestions: string[] }> {
  const name = input.trim().replace(/\s+/g, " ").slice(0, 80);
  if (normalizeArabic(name).length < 2) throw new UserError("اكتب اسمك الكامل");
  const known = await db.select().from(people);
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

/**
 * The member's memberships, at most one per council. Moderators who add the same name to two councils create
 * two `people` rows, so the name is what links them: one name = one person.
 */
export async function membershipsOf(db: Executor, me: MemberActor) {
  const rows = await db
    .select({ m: memberships, name: people.fullName })
    .from(memberships)
    .innerJoin(people, eq(people.id, memberships.personId))
    .where(isNull(memberships.deletedAt));
  const byCouncil = new Map<string, typeof memberships.$inferSelect>();
  const score = (m: typeof memberships.$inferSelect) =>
    (m.archivedOn === null ? 2 : 0) + (m.personId === me.id ? 1 : 0);
  for (const { m, name } of rows) {
    if (m.personId !== me.id && normalizeArabic(name) !== normalizeArabic(me.name)) continue;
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
