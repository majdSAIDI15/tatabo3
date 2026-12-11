import "server-only";
import { and, asc, eq, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { isIbadah } from "@/domain/ibadat";
import { addDays, type LocalDate, localDateIn } from "@/domain/time";
import { audit, diff } from "../audit";
import { confirmPassword } from "../auth/staff-core";
import type { Db } from "../db/client";
import { councilModerators, councilSchedules, councils, staffUsers } from "../db/schema";
import { assertCan, can, type StaffActor } from "../permissions";
import { getCouncilRow, UserError } from "./common";
import { reconcileCouncil } from "./sessions";

export interface ScheduleInput {
  weekday: number;
  startTime: string;
}

export interface CouncilInput {
  name: string;
  description?: string | null;
  timezone: string;
  defaultStartTime: string;
  lateThresholdMin: number;
  moderatorIds: string[];
  schedule: ScheduleInput[];
}

export async function listCouncils(db: Db, actor: StaffActor, opts: { archived?: boolean } = {}) {
  const rows = await db
    .select()
    .from(councils)
    .where(and(isNull(councils.deletedAt), eq(councils.status, opts.archived ? "archived" : "active")))
    .orderBy(asc(councils.name));
  return rows.filter((c) => can(actor, "council.view", c.id));
}

export async function getCouncil(db: Db, actor: StaffActor, id: string) {
  assertCan(actor, "council.view", id);
  return getCouncilRow(db, id);
}

export async function councilSchedule(db: Db, councilId: string, today: LocalDate) {
  const rows = await db.select().from(councilSchedules).where(eq(councilSchedules.councilId, councilId));
  return rows
    .filter((r) => r.validFrom <= today && (r.validTo === null || r.validTo >= today))
    .sort((a, b) => a.weekday - b.weekday);
}

export async function councilModeratorsOf(db: Db, councilId: string) {
  return db
    .select({ id: staffUsers.id, name: staffUsers.name, username: staffUsers.username })
    .from(councilModerators)
    .innerJoin(staffUsers, eq(staffUsers.id, councilModerators.userId))
    .where(and(eq(councilModerators.councilId, councilId), isNull(staffUsers.deletedAt)));
}

function validateSchedule(schedule: ScheduleInput[]) {
  const days = new Set<number>();
  for (const s of schedule) {
    if (days.has(s.weekday)) throw new UserError("لا يمكن تحديد أكثر من موعد في اليوم نفسه");
    days.add(s.weekday);
  }
}

export async function createCouncil(db: Db, actor: StaffActor, input: CouncilInput) {
  assertCan(actor, "council.create");
  validateSchedule(input.schedule);
  const today = localDateIn(new Date(), input.timezone);
  const council = await db.transaction(async (tx) => {
    const [c] = await tx
      .insert(councils)
      .values({
        name: input.name.trim(),
        description: input.description?.trim() || null,
        timezone: input.timezone,
        defaultStartTime: input.defaultStartTime,
        lateThresholdMin: input.lateThresholdMin,
      })
      .returning();
    if (!c) throw new Error("insert failed");
    if (input.moderatorIds.length)
      await tx
        .insert(councilModerators)
        .values(input.moderatorIds.map((userId) => ({ councilId: c.id, userId })));
    if (input.schedule.length)
      await tx.insert(councilSchedules).values(
        input.schedule.map((s) => ({
          councilId: c.id,
          weekday: s.weekday,
          startTime: s.startTime,
          validFrom: today,
        })),
      );
    await audit(tx, actor, {
      action: "council.create",
      entity: "council",
      entityId: c.id,
      councilId: c.id,
      after: { ...input },
    });
    return c;
  });
  await reconcileCouncil(db, council.id, { force: true });
  return council;
}

export type CouncilSettings = Partial<
  Pick<
    typeof councils.$inferInsert,
    | "name"
    | "description"
    | "timezone"
    | "defaultStartTime"
    | "lateThresholdMin"
    | "autoCloseHours"
    | "memorizationEnabled"
    | "preparationEnabled"
    | "ibadat"
    | "absenceAlertStreak"
    | "leaderboardMinSessions"
    | "leaderboardBelowMinMode"
  >
>;

export async function updateCouncilSettings(db: Db, actor: StaffActor, id: string, patch: CouncilSettings) {
  assertCan(actor, "council.settings", id);
  if (patch.autoCloseHours !== undefined && (patch.autoCloseHours < 1 || patch.autoCloseHours > 24))
    throw new UserError("مدة الإغلاق التلقائي بين 1 و24 ساعة");
  if (patch.ibadat && !patch.ibadat.every(isIbadah)) throw new UserError("عبادة غير معروفة");
  const before = await getCouncilRow(db, id);
  return db.transaction(async (tx) => {
    const [after] = await tx
      .update(councils)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(councils.id, id))
      .returning();
    await audit(tx, actor, {
      action: "council.update",
      entity: "council",
      entityId: id,
      councilId: id,
      ...diff(before, after),
    });
    return after;
  });
}

/** Replaces the weekly schedule from today on; past sessions are never rewritten. */
export async function setSchedule(db: Db, actor: StaffActor, councilId: string, schedule: ScheduleInput[]) {
  assertCan(actor, "council.settings", councilId);
  validateSchedule(schedule);
  const c = await getCouncilRow(db, councilId);
  const today = localDateIn(new Date(), c.timezone);
  await db.transaction(async (tx) => {
    const current = await tx.select().from(councilSchedules).where(eq(councilSchedules.councilId, councilId));
    for (const r of current) {
      if (r.validTo !== null && r.validTo < today) continue;
      if (r.validFrom >= today) await tx.delete(councilSchedules).where(eq(councilSchedules.id, r.id));
      else
        await tx
          .update(councilSchedules)
          .set({ validTo: addDays(today, -1) })
          .where(eq(councilSchedules.id, r.id));
    }
    if (schedule.length)
      await tx
        .insert(councilSchedules)
        .values(
          schedule.map((s) => ({ councilId, weekday: s.weekday, startTime: s.startTime, validFrom: today })),
        );
    await audit(tx, actor, {
      action: "council.schedule",
      entity: "council",
      entityId: councilId,
      councilId,
      after: { schedule },
    });
  });
  await reconcileCouncil(db, councilId, { force: true });
}

export async function setModerators(db: Db, actor: StaffActor, councilId: string, userIds: string[]) {
  assertCan(actor, "staff.manage");
  await getCouncilRow(db, councilId);
  await db.transaction(async (tx) => {
    const before = await tx
      .select()
      .from(councilModerators)
      .where(eq(councilModerators.councilId, councilId));
    await tx.delete(councilModerators).where(eq(councilModerators.councilId, councilId));
    if (userIds.length)
      await tx.insert(councilModerators).values(userIds.map((userId) => ({ councilId, userId })));
    await audit(tx, actor, {
      action: "council.moderators",
      entity: "council",
      entityId: councilId,
      councilId,
      before: { moderatorIds: before.map((b) => b.userId) },
      after: { moderatorIds: userIds },
    });
  });
}

export async function setArchived(db: Db, actor: StaffActor, id: string, archived: boolean) {
  assertCan(actor, "council.archive");
  await getCouncilRow(db, id);
  await db.transaction(async (tx) => {
    await tx
      .update(councils)
      .set({
        status: archived ? "archived" : "active",
        archivedAt: archived ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(councils.id, id));
    await audit(tx, actor, {
      action: archived ? "council.archive" : "council.unarchive",
      entity: "council",
      entityId: id,
      councilId: id,
    });
  });
}

/** Moves the council to the trash (30 days). */
export async function trashCouncil(db: Db, actor: StaffActor, id: string) {
  assertCan(actor, "council.delete");
  await getCouncilRow(db, id);
  await db.transaction(async (tx) => {
    await tx.update(councils).set({ deletedAt: new Date(), deletedBy: actor.id }).where(eq(councils.id, id));
    await audit(tx, actor, { action: "council.trash", entity: "council", entityId: id, councilId: id });
  });
}

/** Permanent deletion: the super admin's password and the exact council name (cahier §3.1, §4.9). */
export async function purgeCouncil(
  db: Db,
  actor: StaffActor,
  id: string,
  password: string,
  typedName: string,
) {
  assertCan(actor, "council.delete");
  const [c] = await db.select().from(councils).where(eq(councils.id, id));
  if (!c) throw new UserError("المجلس غير موجود");
  if (typedName.trim() !== c.name.trim()) throw new UserError("الاسم المكتوب لا يطابق اسم المجلس");
  const check = await confirmPassword(db, actor, password);
  if (check === "locked") throw new UserError("محاولات كثيرة خاطئة — أعد المحاولة لاحقًا");
  if (check === "invalid") throw new UserError("كلمة المرور غير صحيحة");
  await db.transaction(async (tx) => {
    await tx.delete(councils).where(eq(councils.id, id));
    await audit(tx, actor, {
      action: "council.purge",
      entity: "council",
      entityId: id,
      before: { name: c.name },
    });
  });
}

export async function restoreCouncil(db: Db, actor: StaffActor, id: string) {
  assertCan(actor, "admin.trash");
  await db.transaction(async (tx) => {
    await tx.update(councils).set({ deletedAt: null, deletedBy: null }).where(eq(councils.id, id));
    await audit(tx, actor, { action: "council.restore", entity: "council", entityId: id, councilId: id });
  });
}

export async function trashedCouncils(db: Db) {
  return db.select().from(councils).where(isNotNull(councils.deletedAt));
}

export async function purgeExpiredCouncils(db: Db, before: Date) {
  const rows = await db
    .delete(councils)
    .where(and(isNotNull(councils.deletedAt), lt(councils.deletedAt, before)))
    .returning({ id: councils.id });
  return rows.length;
}

export async function councilsByIds(db: Db, ids: string[]) {
  if (ids.length === 0) return [];
  return db.select().from(councils).where(inArray(councils.id, ids));
}
