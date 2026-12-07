import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "../db/client";
import { type Action, assertCan, type StaffActor } from "../permissions";
import { ABSOLUTE_MS, actorFromToken } from "./staff-core";

export const STAFF_COOKIE = "majlis_staff";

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
  if (!actor) redirect("/login");
  if (action) {
    try {
      assertCan(actor, action, councilId);
    } catch {
      redirect("/app?forbidden=1");
    }
  }
  return actor;
}
