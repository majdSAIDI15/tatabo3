"use server";

import { redirect } from "next/navigation";
import { memberLogout, signIn, startMemberSession } from "@/server/auth/member-core";
import {
  clearMemberCookie,
  clearStaffCookie,
  memberToken,
  setMemberCookie,
  setStaffCookie,
  staffToken,
} from "@/server/auth/session";
import { logout } from "@/server/auth/staff-core";
import { getDb } from "@/server/db/client";
import { clientInfo } from "@/server/request";
import { type Result, run, str } from "@/server/result";
import { signup } from "@/server/services/accounts";

/** One form for everyone: the staff go to their dashboard, the members to «حسابي». */
export async function loginAction(_: Result | null, fd: FormData): Promise<Result> {
  const r = await signIn(await getDb(), str(fd, "username"), str(fd, "password"), await clientInfo());
  if (!r) return { ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة" };
  if (r.kind === "staff") {
    await setStaffCookie(r.token);
    redirect("/app");
  }
  await setMemberCookie(r.token);
  redirect("/me");
}

export async function logoutAction() {
  const token = await staffToken();
  if (token) await logout(await getDb(), token);
  await clearStaffCookie();
  redirect("/");
}

type Signup = Result<{ suggestions: string[] }>;

/**
 * «إنشاء حساب». When similar names exist among the members the staff added, returns them so the person can pick
 * theirs (`pick`) or confirm they are someone new (`isNew`).
 */
export async function signupAction(_: Signup | null, fd: FormData): Promise<Signup> {
  const db = await getDb();
  const r = await run(() =>
    signup(db, {
      fullName: str(fd, "pick") || str(fd, "fullName"),
      username: str(fd, "username"),
      password: str(fd, "password"),
      isNew: str(fd, "isNew") === "1",
    }),
  );
  if (!r.ok) return r;
  if ("suggestions" in r.data) return { ok: true, data: { suggestions: r.data.suggestions } };
  await setMemberCookie(await startMemberSession(db, r.data.me.id));
  redirect("/me");
}

export async function memberLogoutAction() {
  const token = await memberToken();
  if (token) await memberLogout(await getDb(), token);
  await clearMemberCookie();
  redirect("/");
}
