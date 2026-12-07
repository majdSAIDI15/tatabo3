"use server";

import { redirect } from "next/navigation";
import { clearStaffCookie, setStaffCookie, staffToken } from "@/server/auth/session";
import { login, logout } from "@/server/auth/staff-core";
import { getDb } from "@/server/db/client";
import { clientInfo } from "@/server/request";
import { type Result, str } from "@/server/result";

export async function loginAction(_: Result | null, fd: FormData): Promise<Result> {
  const token = await login(await getDb(), str(fd, "username"), str(fd, "password"), await clientInfo());
  if (!token) return { ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة" };
  await setStaffCookie(token);
  redirect("/app");
}

export async function logoutAction() {
  const token = await staffToken();
  if (token) await logout(await getDb(), token);
  await clearStaffCookie();
  redirect("/login");
}
