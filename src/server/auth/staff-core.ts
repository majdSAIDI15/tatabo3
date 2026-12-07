import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { randomToken, sha256, verifyPassword } from "../crypto";
import type { Executor } from "../db/client";
import { councilModerators, loginLog, staffSessions, staffUsers } from "../db/schema";
import type { StaffActor } from "../permissions";
import { clearFailures, lockedUntil, registerFailure, STAFF_POLICY } from "./lockout";

/** Inactivity timeout and absolute lifetime of a staff login. */
export const IDLE_MS = 7 * 24 * 3_600_000;
export const ABSOLUTE_MS = 30 * 24 * 3_600_000;

export const normalizeUsername = (u: string) => u.trim().toLowerCase();

interface Ctx {
  ip?: string;
  userAgent?: string;
  now?: Date;
}

/** Username + password, nothing else (the owner's choice). Returns the session token, or null. */
export async function login(
  db: Executor,
  usernameInput: string,
  password: string,
  ctx: Ctx = {},
): Promise<string | null> {
  const now = ctx.now ?? new Date();
  const username = normalizeUsername(usernameInput);
  const [user] = await db
    .select()
    .from(staffUsers)
    .where(and(eq(staffUsers.username, username), isNull(staffUsers.deletedAt)));
  const reason = !user
    ? "unknown"
    : !(await verifyPassword(password, user.passwordHash))
      ? "password"
      : user.status !== "active"
        ? "disabled"
        : null;
  await db.insert(loginLog).values({
    kind: "staff",
    identifier: username,
    success: reason === null,
    reason,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  if (!user || reason) return null;

  const token = randomToken();
  await db.insert(staffSessions).values({
    userId: user.id,
    tokenHash: sha256(token),
    expiresAt: new Date(now.getTime() + ABSOLUTE_MS),
    lastSeenAt: now,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  return token;
}

/** Resolves a session token into an actor, enforcing expiry and account status. */
export async function actorFromToken(
  db: Executor,
  token: string,
  now = new Date(),
): Promise<StaffActor | null> {
  const rows = await db
    .select({ session: staffSessions, user: staffUsers })
    .from(staffSessions)
    .innerJoin(staffUsers, eq(staffUsers.id, staffSessions.userId))
    .where(and(eq(staffSessions.tokenHash, sha256(token)), gt(staffSessions.expiresAt, now)));
  const row = rows[0];
  if (!row) return null;
  if (row.user.status !== "active" || row.user.deletedAt) return null;
  if (now.getTime() - row.session.lastSeenAt.getTime() > IDLE_MS) {
    await db.delete(staffSessions).where(eq(staffSessions.id, row.session.id));
    return null;
  }
  if (now.getTime() - row.session.lastSeenAt.getTime() > 5 * 60_000) {
    await db.update(staffSessions).set({ lastSeenAt: now }).where(eq(staffSessions.id, row.session.id));
  }
  const assignments =
    row.user.role === "super_admin"
      ? []
      : await db
          .select({ councilId: councilModerators.councilId })
          .from(councilModerators)
          .where(eq(councilModerators.userId, row.user.id));
  return {
    kind: "staff",
    id: row.user.id,
    name: row.user.name,
    username: row.user.username,
    role: row.user.role,
    councilIds: new Set(assignments.map((a) => a.councilId)),
  };
}

export async function logout(db: Executor, token: string) {
  await db.delete(staffSessions).where(eq(staffSessions.tokenHash, sha256(token)));
}

/** Disabling an account ends its current logins immediately (cahier §4.8). */
export async function revokeAllSessions(db: Executor, userId: string) {
  await db.delete(staffSessions).where(eq(staffSessions.userId, userId));
}

/** Re-entering the super admin password for destructive actions (cahier §4.9), with its own lock. */
export async function confirmPassword(db: Executor, actor: StaffActor, password: string, now = new Date()) {
  const key = `confirm:${actor.id}`;
  if (await lockedUntil(db, key, now)) return "locked" as const;
  const [user] = await db.select().from(staffUsers).where(eq(staffUsers.id, actor.id));
  if (user && (await verifyPassword(password, user.passwordHash))) {
    await clearFailures(db, key);
    return "ok" as const;
  }
  const lock = await registerFailure(db, key, STAFF_POLICY, now);
  return lock ? ("locked" as const) : ("invalid" as const);
}
