import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { MEMBER_COOKIE, STAFF_COOKIE } from "@/server/auth/session";

/** PWA start URL: staff → /app, members → /me, everyone else → the login page. */
export async function GET(req: Request) {
  const jar = await cookies();
  const target = jar.get(STAFF_COOKIE) ? "/app" : jar.get(MEMBER_COOKIE) ? "/me" : "/";
  return NextResponse.redirect(new URL(target, req.url));
}
