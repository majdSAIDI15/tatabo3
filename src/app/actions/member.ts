"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  currentMember,
  memberLogin,
  memberLogout,
  setMemberCookie,
  startMemberSession,
} from "@/server/auth/member";
import { setStaffCookie } from "@/server/auth/session";
import { login } from "@/server/auth/staff-core";
import { getDb } from "@/server/db/client";
import { recordPatch } from "@/server/record-patch";
import { clientInfo } from "@/server/request";
import { type Result, run, str } from "@/server/result";
import { UserError } from "@/server/services/common";
import { joinCouncil, leaveCouncil, type MemberActor, setAvatar, signup } from "@/server/services/membership";
import { type RecordPatch, writeOwnRecord } from "@/server/services/sessions";

type Suggestions = Result<{ suggestions: string[] }>;

/** One form for everyone: staff go to their dashboard, members stay on the councils page. */
export async function signInAction(_: Suggestions | null, fd: FormData): Promise<Suggestions> {
  const db = await getDb();
  const ctx = await clientInfo();
  const staff = await login(db, str(fd, "username"), str(fd, "password"), ctx);
  if (staff) {
    await setStaffCookie(staff);
    redirect("/app");
  }
  const member = await memberLogin(db, str(fd, "username"), str(fd, "password"), ctx);
  if (!member) return { ok: false, error: "اسم المستخدم أو كلمة المرور غير صحيحة" };
  await setMemberCookie(member.token);
  return run(() => afterSignIn(fd, member.me));
}

/** "إنشاء حساب". When asked from a "join" button, joins that council in the same step. */
export async function signupAction(_: Suggestions | null, fd: FormData): Promise<Suggestions> {
  return run(async () => {
    const db = await getDb();
    const r = await signup(db, {
      fullName: str(fd, "pick") || str(fd, "fullName"),
      username: str(fd, "username"),
      password: str(fd, "password"),
      isNew: str(fd, "isNew") === "1",
      avatar: str(fd, "avatar"),
    });
    if ("suggestions" in r) return r;
    await setMemberCookie(await startMemberSession(db, r.me.id));
    return afterSignIn(fd, r.me);
  });
}

async function afterSignIn(fd: FormData, me: MemberActor) {
  const councilId = str(fd, "councilId");
  if (councilId) await joinCouncil(await getDb(), me, z.uuid().parse(councilId));
  revalidatePath("/", "layout");
  return { suggestions: [] };
}

export async function avatarAction(value: string): Promise<Result> {
  return run(async () => {
    const me = await currentMember();
    if (!me) throw new UserError("سجّل الدخول أولًا");
    await setAvatar(await getDb(), me, value);
    revalidatePath("/", "layout");
    return null;
  });
}

export async function memberLogoutAction() {
  await memberLogout();
  revalidatePath("/", "layout");
}

export async function membershipAction(councilId: string, join: boolean): Promise<Result> {
  return run(async () => {
    const me = await currentMember();
    if (!me) throw new UserError("سجّل الدخول أولًا");
    await (join ? joinCouncil : leaveCouncil)(await getDb(), me, z.uuid().parse(councilId));
    revalidatePath("/", "layout");
    return null;
  });
}

/** "أسجّل بنفسي": one field group of the member's own record. */
export async function ownRecordAction(sessionId: string, patch: RecordPatch): Promise<Result> {
  return run(async () => {
    const me = await currentMember();
    if (!me) throw new UserError("سجّل الدخول أولًا");
    await writeOwnRecord(await getDb(), me, z.uuid().parse(sessionId), recordPatch.parse(patch));
    revalidatePath("/m/[id]", "page");
    return null;
  });
}
