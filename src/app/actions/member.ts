"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { currentMember, forgetMember, rememberMember } from "@/server/auth/member";
import { getDb } from "@/server/db/client";
import { recordPatch } from "@/server/record-patch";
import { type Result, run, str } from "@/server/result";
import { UserError } from "@/server/services/common";
import { identify, joinCouncil, leaveCouncil } from "@/server/services/membership";
import { type RecordPatch, writeOwnRecord } from "@/server/services/sessions";

/** "ما اسمك؟" — and, when it was asked from a "join" button, joins that council right away. */
export async function identifyAction(
  _: Result<{ suggestions: string[] }> | null,
  fd: FormData,
): Promise<Result<{ suggestions: string[] }>> {
  return run(async () => {
    const db = await getDb();
    const r = await identify(db, str(fd, "pick") || str(fd, "name"), { isNew: str(fd, "isNew") === "1" });
    if ("suggestions" in r) return r;
    const councilId = str(fd, "councilId");
    if (councilId) await joinCouncil(db, r.me, z.uuid().parse(councilId));
    await rememberMember(r.me);
    revalidatePath("/", "layout");
    return { suggestions: [] };
  });
}

export async function membershipAction(councilId: string, join: boolean): Promise<Result> {
  return run(async () => {
    const me = await currentMember();
    if (!me) throw new UserError("اكتب اسمك أولًا");
    await (join ? joinCouncil : leaveCouncil)(await getDb(), me, z.uuid().parse(councilId));
    revalidatePath("/", "layout");
    return null;
  });
}

/** "أسجّل بنفسي": one field group of the member's own record. */
export async function ownRecordAction(sessionId: string, patch: RecordPatch): Promise<Result> {
  return run(async () => {
    const me = await currentMember();
    if (!me) throw new UserError("اكتب اسمك أولًا");
    await writeOwnRecord(await getDb(), me, z.uuid().parse(sessionId), recordPatch.parse(patch));
    revalidatePath("/m/[id]", "page");
    return null;
  });
}

export async function forgetMeAction() {
  await forgetMember();
  revalidatePath("/", "layout");
}
