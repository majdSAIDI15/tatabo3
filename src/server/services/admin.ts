import "server-only";
import { and, desc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import * as schema from "../db/schema";
import { auditLog, authLockouts, loginLog, memberSessions, sessions, staffSessions } from "../db/schema";
import { purgeExpiredCouncils } from "./councils";
import { purgeExpiredMembers } from "./members";

export async function auditEntries(db: Db, opts: { entity?: string; limit?: number; before?: Date } = {}) {
  const conds = [];
  if (opts.entity) conds.push(eq(auditLog.entity, opts.entity));
  if (opts.before) conds.push(lt(auditLog.at, opts.before));
  return db
    .select()
    .from(auditLog)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(auditLog.at))
    .limit(opts.limit ?? 100);
}

export async function loginEntries(db: Db, limit = 150) {
  return db.select().from(loginLog).orderBy(desc(loginLog.at)).limit(limit);
}

/** Everything, as plain JSON: the daily backup and the super admin's manual export (cahier §3.8). */
export async function dumpDatabase(db: Db) {
  const tables = {
    staff_users: schema.staffUsers,
    councils: schema.councils,
    council_moderators: schema.councilModerators,
    council_schedules: schema.councilSchedules,
    people: schema.people,
    memberships: schema.memberships,
    sessions: schema.sessions,
    attendance_records: schema.attendanceRecords,
    share_links: schema.shareLinks,
    alert_acks: schema.alertAcks,
    audit_log: schema.auditLog,
    login_log: schema.loginLog,
    import_batches: schema.importBatches,
    app_settings: schema.appSettings,
  };
  const out: Record<string, unknown[]> = {};
  for (const [name, table] of Object.entries(tables)) out[name] = await db.select().from(table);
  return { format: "majlis-backup", version: 1, createdAt: new Date().toISOString(), tables: out };
}

/** Daily housekeeping: purge the 30-day trash, expired logins and lockouts. */
export async function housekeeping(db: Db, now = new Date()) {
  const cutoff = new Date(now.getTime() - 30 * 86_400_000);
  const councils = await purgeExpiredCouncils(db, cutoff);
  const members = await purgeExpiredMembers(db, cutoff);
  const deletedSessions = await db
    .delete(sessions)
    .where(and(isNotNull(sessions.deletedAt), lt(sessions.deletedAt, cutoff)))
    .returning({ id: sessions.id });
  await db.delete(staffSessions).where(lt(staffSessions.expiresAt, now));
  await db.delete(memberSessions).where(lt(memberSessions.expiresAt, now));
  await db
    .delete(authLockouts)
    .where(
      sql`${authLockouts.updatedAt} < ${new Date(now.getTime() - 2 * 86_400_000)} and (${authLockouts.lockedUntil} is null or ${authLockouts.lockedUntil} < ${now})`,
    );
  // Login log: keep one year.
  await db.delete(loginLog).where(lt(loginLog.at, new Date(now.getTime() - 365 * 86_400_000)));
  return { councils, members, sessions: deletedSessions.length };
}

export async function loginStats(db: Db, since: Date) {
  const rows = await db
    .select({ success: loginLog.success, n: sql<number>`count(*)::int` })
    .from(loginLog)
    .where(gte(loginLog.at, since))
    .groupBy(loginLog.success);
  return { ok: rows.find((r) => r.success)?.n ?? 0, failed: rows.find((r) => !r.success)?.n ?? 0 };
}
