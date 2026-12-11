"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { assertCan } from "@/server/permissions";
import { type Result, run, str } from "@/server/result";
import { removeMemberAccount, setMemberAccount } from "@/server/services/accounts";
import { createCardLink, revokeCardLink } from "@/server/services/cards";
import {
  addMember,
  addMembersBulk,
  addPerson,
  backdateMembers,
  moveOrCopyMember,
  previewBulk,
  restoreMember,
  setAvatar,
  setMemberArchived,
  trashMember,
  updateMember,
} from "@/server/services/members";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .or(z.literal(""));
const path = (councilId: string) => revalidatePath(`/app/m/${councilId}`, "layout");

export async function addMemberAction(councilId: string, _: Result | null, fd: FormData): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    const db = await getDb();
    const m = await addMember(db, actor, councilId, {
      fullName: z.string().trim().min(2, "الاسم الكامل مطلوب").parse(str(fd, "fullName")),
      phone: str(fd, "phone"),
      adminNote: str(fd, "adminNote"),
      joinedOn: date.parse(str(fd, "joinedOn")) || null,
    });
    if (str(fd, "avatar")) await setAvatar(db, actor, m.id, str(fd, "avatar"));
    path(councilId);
    return null;
  });
}

export async function addPersonAction(councilId: string, personId: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await addPerson(await getDb(), actor, councilId, z.uuid().parse(personId));
    path(councilId);
    return null;
  });
}

export async function memberAvatarAction(
  councilId: string,
  membershipId: string,
  value: string,
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await setAvatar(await getDb(), actor, z.uuid().parse(membershipId), z.string().max(400_000).parse(value));
    path(councilId);
    return null;
  });
}

/** «رابط البطاقة»: create (or renew) or stop the member's card link. */
export async function cardLinkAction(
  councilId: string,
  membershipId: string,
  op: "create" | "revoke",
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    const id = z.uuid().parse(membershipId);
    const db = await getDb();
    if (op === "create") await createCardLink(db, actor, id);
    else await revokeCardLink(db, actor, id);
    path(councilId);
    return null;
  });
}

export async function updateMemberAction(
  councilId: string,
  membershipId: string,
  _: Result | null,
  fd: FormData,
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await updateMember(await getDb(), actor, membershipId, {
      fullName: z.string().trim().min(2, "الاسم الكامل مطلوب").parse(str(fd, "fullName")),
      phone: str(fd, "phone"),
      adminNote: str(fd, "adminNote"),
      joinedOn: date.parse(str(fd, "joinedOn")) || null,
    });
    path(councilId);
    return null;
  });
}

export async function previewBulkAction(councilId: string, text: string) {
  const actor = await requireStaff();
  return run(async () => {
    assertCan(actor, "member.manage", councilId);
    return previewBulk(await getDb(), councilId, text);
  });
}

export async function addBulkAction(
  councilId: string,
  names: string[],
  joinedOn?: string,
): Promise<Result<number>> {
  const actor = await requireStaff();
  return run(async () => {
    const res = await addMembersBulk(
      await getDb(),
      actor,
      councilId,
      names.slice(0, 300),
      joinedOn || undefined,
    );
    path(councilId);
    return res.length;
  });
}

export async function backdateMembersAction(councilId: string, ids: string[], day: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await backdateMembers(
      await getDb(),
      actor,
      councilId,
      z.array(z.uuid()).parse(ids),
      z.iso.date().parse(day),
    );
    path(councilId);
    return null;
  });
}

export async function archiveMemberAction(
  councilId: string,
  membershipId: string,
  archivedOn: string | null,
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await setMemberArchived(await getDb(), actor, membershipId, archivedOn);
    path(councilId);
    return null;
  });
}

export async function trashMemberAction(councilId: string, membershipId: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await trashMember(await getDb(), actor, membershipId);
    path(councilId);
    return null;
  });
}

export async function restoreMemberAction(membershipId: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await restoreMember(await getDb(), actor, membershipId);
    revalidatePath("/app", "layout");
    return null;
  });
}

export async function moveMemberAction(
  councilId: string,
  membershipId: string,
  target: string,
  mode: "move" | "copy",
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await moveOrCopyMember(await getDb(), actor, membershipId, target, mode);
    path(councilId);
    path(target);
    return null;
  });
}

/** «حساب العضو»: the staff create it (or change its username / password) and hand it over, or remove it. */
export async function memberAccountAction(
  councilId: string,
  membershipId: string,
  op: "set" | "remove",
  input: { username?: string; password?: string } = {},
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    const id = z.uuid().parse(membershipId);
    const db = await getDb();
    if (op === "set")
      await setMemberAccount(db, actor, id, { username: input.username ?? "", password: input.password });
    else await removeMemberAccount(db, actor, id);
    path(councilId);
    return null;
  });
}
