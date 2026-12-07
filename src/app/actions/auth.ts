"use server";

import { redirect } from "next/navigation";
import { clearStaffCookie, staffToken } from "@/server/auth/session";
import { logout } from "@/server/auth/staff-core";
import { getDb } from "@/server/db/client";

export async function logoutAction() {
  const token = await staffToken();
  if (token) await logout(await getDb(), token);
  await clearStaffCookie();
  redirect("/");
}
