import "server-only";
import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { randomToken, sha256, verifyPassword } from "../crypto";
import type { Executor } from "../db/client";
import { loginLog, memberSessions, people, staffUsers } from "../db/schema";
import type { MemberActor } from "../permissions";
import { login, normalizeUsername } from "./staff-core";

/** Members stay signed in on their phone: half a year. */
export const MEMBER_SESSION_MS = 180 * 86_400_000;

interface Ctx {
  ip?: string;
  userAgent?: string;
}

/** Username + password, like the staff (the owner's choice). Returns the session token, or null. */
export async function memberLogin(
  db: Executor,
  usernameInput: string,
  password: string,
  ctx: Ctx = {},
): Promise<{ token: string; me: MemberActor } | null> {
  const username = normalizeUsername(usernameInput);
  const [p] = await db.select().from(people).where(eq(people.username, username));
  const ok = !!p?.passwordHash && (await verifyPassword(password, p.passwordHash));
  await db.insert(loginLog).values({
    kind: "member",
    identifier: username,
    success: ok,
    reason: ok ? null : p ? "password" : "unknown",
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
  if (!ok || !p) return null;
  return {
    token: await startMemberSession(db, p.id),
    me: { kind: "member", id: p.id, name: p.fullName, username },
  };
}

/**
 * One login form for everyone: a staff username logs in as staff, any other as a member. Usernames are unique
 * across both (see `usernameTaken`).
 */
export async function signIn(db: Executor, usernameInput: string, password: string, ctx: Ctx = {}) {
  const username = normalizeUsername(usernameInput);
  const [staff] = await db
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(and(eq(staffUsers.username, username), isNull(staffUsers.deletedAt)));
  if (staff) {
    const token = await login(db, username, password, ctx);
    return token ? ({ kind: "staff", token } as const) : null;
  }
  const member = await memberLogin(db, username, password, ctx);
  return member ? ({ kind: "member", token: member.token } as const) : null;
}

export async function startMemberSession(db: Executor, personId: string) {
  const token = randomToken();
  await db.insert(memberSessions).values({
    personId,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + MEMBER_SESSION_MS),
  });
  return token;
}

/** The member behind a session token; null once the session expired or the account was removed. */
export async function memberFromToken(db: Executor, token: string): Promise<MemberActor | null> {
  const [row] = await db
    .select({ id: people.id, name: people.fullName, username: people.username })
    .from(memberSessions)
    .innerJoin(people, eq(people.id, memberSessions.personId))
    .where(
      and(
        eq(memberSessions.tokenHash, sha256(token)),
        gt(memberSessions.expiresAt, new Date()),
        isNotNull(people.username),
      ),
    );
  return row ? { kind: "member", id: row.id, name: row.name, username: row.username ?? "" } : null;
}

export async function memberLogout(db: Executor, token: string) {
  await db.delete(memberSessions).where(eq(memberSessions.tokenHash, sha256(token)));
}

/** Removing an account or changing its password ends its logins at once. */
export async function revokeMemberSessions(db: Executor, personId: string) {
  await db.delete(memberSessions).where(eq(memberSessions.personId, personId));
}
