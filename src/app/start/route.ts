import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { STAFF_COOKIE } from "@/server/auth/session";

/** PWA start URL: staff → /app, everyone else → the councils page. */
export async function GET(req: Request) {
  const target = (await cookies()).get(STAFF_COOKIE) ? "/app" : "/";
  return NextResponse.redirect(new URL(target, req.url));
}
