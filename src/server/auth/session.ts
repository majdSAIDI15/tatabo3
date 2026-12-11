import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "../db/client";
import { type Action, assertCan, type MemberActor, type StaffActor } from "../permissions";
import { MEMBER_SESSION_MS, memberFromToken } from "./member-core";
import { ABSOLUTE_MS, actorFromToken } from "./staff-core";

export const STAFF_COOKIE = "majlis_staff";
export const MEMBER_COOKIE = "majlis_member";

const cookieOpts = (maxAgeMs: number) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: Math.floor(maxAgeMs / 1000),
});

export async function setStaffCookie(token: string) {
  (await cookies()).set(STAFF_COOKIE, token, cookieOpts(ABSOLUTE_MS));
}

export async function clearStaffCookie() {
  (await cookies()).delete(STAFF_COOKIE);
}

export async function staffToken(): Promise<string | undefined> {
  return (await cookies()).get(STAFF_COOKIE)?.value;
}

/** The logged-in staff member for this request (memoized per request). */
export const currentStaff = cache(async (): Promise<StaffActor | null> => {
  const token = await staffToken();
  if (!token) return null;
  return actorFromToken(await getDb(), token);
});

/** For pages: redirects to the login page when not signed in, 403 page when not allowed. */
export async function requireStaff(action?: Action, councilId?: string): Promise<StaffActor> {
  const actor = await currentStaff();
  if (!actor) redirect("/");
  if (action) {
    try {
      assertCan(actor, action, councilId);
    } catch {
      redirect("/app?forbidden=1");
    }
  }
  return actor;
}

/* ───────────── Members (their own account: «عباداتي» and their card) ───────────── */

export async function setMemberCookie(token: string) {
  (await cookies()).set(MEMBER_COOKIE, token, cookieOpts(MEMBER_SESSION_MS));
}

export async function memberToken(): Promise<string | undefined> {
  return (await cookies()).get(MEMBER_COOKIE)?.value;
}

export async function clearMemberCookie() {
  (await cookies()).delete(MEMBER_COOKIE);
}

/** The signed-in member for this request (memoized per request). */
export const currentMember = cache(async (): Promise<MemberActor | null> => {
  const token = await memberToken();
  if (!token) return null;
  return memberFromToken(await getDb(), token);
});

/** For member pages: back to the login page when not signed in. */
export async function requireMember(): Promise<MemberActor> {
  const me = await currentMember();
  if (!me) redirect("/");
  return me;
}
