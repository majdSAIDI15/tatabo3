import "server-only";
import { eq } from "drizzle-orm";
import type { Executor } from "../db/client";
import { authLockouts } from "../db/schema";

/**
 * Temporary lock after repeated wrong passwords on a permanent deletion (cahier §4.9).
 * The lock duration doubles each time it is triggered again (15 min, 30 min, … capped at 24 h).
 */
export interface LockPolicy {
  maxFailures: number;
  lockMinutes: number;
  /** Failures older than this are forgotten. */
  windowMinutes: number;
}

export const STAFF_POLICY: LockPolicy = { maxFailures: 5, lockMinutes: 15, windowMinutes: 60 };

export async function lockedUntil(db: Executor, key: string, now = new Date()): Promise<Date | null> {
  const [row] = await db.select().from(authLockouts).where(eq(authLockouts.key, key));
  return row?.lockedUntil && row.lockedUntil > now ? row.lockedUntil : null;
}

export async function registerFailure(db: Executor, key: string, policy: LockPolicy, now = new Date()) {
  const [row] = await db.select().from(authLockouts).where(eq(authLockouts.key, key));
  const stale = !row || now.getTime() - row.updatedAt.getTime() > policy.windowMinutes * 60_000;
  const failures = (stale ? 0 : row.failures) + 1;
  const lockCount = row?.lockCount ?? 0;
  let lockedUntil: Date | null = row?.lockedUntil ?? null;
  let nextFailures = failures;
  let nextLockCount = lockCount;
  if (failures >= policy.maxFailures) {
    const minutes = Math.min(policy.lockMinutes * 2 ** lockCount, 24 * 60);
    lockedUntil = new Date(now.getTime() + minutes * 60_000);
    nextFailures = 0;
    nextLockCount = lockCount + 1;
  }
  await db
    .insert(authLockouts)
    .values({ key, failures: nextFailures, lockedUntil, lockCount: nextLockCount, updatedAt: now })
    .onConflictDoUpdate({
      target: authLockouts.key,
      set: { failures: nextFailures, lockedUntil, lockCount: nextLockCount, updatedAt: now },
    });
  return lockedUntil && lockedUntil > now ? lockedUntil : null;
}

export async function clearFailures(db: Executor, key: string) {
  await db.delete(authLockouts).where(eq(authLockouts.key, key));
}
