import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { avatarUrl } from "@/ui/avatar-url";
import { randomToken, sha256, verifyPassword } from "../crypto";
import { type Executor, getDb } from "../db/client";
import { loginLog, memberSessions, people } from "../db/schema";
import type { MemberActor } from "../services/membership";
import { normalizeUsername } from "./staff-core";

export const MEMBER_COOKIE = "majlis_member";
/** Members stay signed in on their phone: half a year. */
const MEMBER_SESSION_MS = 180 * 86_400_000;

/** Username + password, like the staff (the owner's choice). */
export async function memberLogin(
  db: Executor,
  usernameInput: string,
  password: string,
  ctx: { ip?: string; userAgent?: string } = {},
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
  return { token: await startMemberSession(db, p.id), me: { kind: "member", id: p.id, name: p.fullName } };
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

export async function memberFromToken(db: Executor, token: string): Promise<MemberActor | null> {
  const [row] = await db
    .select({ id: people.id, name: people.fullName, avatar: people.avatar })
    .from(memberSessions)
    .innerJoin(people, eq(people.id, memberSessions.personId))
    .where(and(eq(memberSessions.tokenHash, sha256(token)), gt(memberSessions.expiresAt, new Date())));
  return row ? { kind: "member", id: row.id, name: row.name, avatar: avatarUrl(row.id, row.avatar) } : null;
}

export const currentMember = cache(async (): Promise<MemberActor | null> => {
  const token = (await cookies()).get(MEMBER_COOKIE)?.value;
  return token ? memberFromToken(await getDb(), token) : null;
});

export async function setMemberCookie(token: string) {
  (await cookies()).set(MEMBER_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MEMBER_SESSION_MS / 1000,
  });
}

export async function memberLogout() {
  const jar = await cookies();
  const token = jar.get(MEMBER_COOKIE)?.value;
  if (token) await (await getDb()).delete(memberSessions).where(eq(memberSessions.tokenHash, sha256(token)));
  jar.delete(MEMBER_COOKIE);
}
