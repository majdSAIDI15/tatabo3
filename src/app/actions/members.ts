"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { assertCan } from "@/server/permissions";
import { type Result, run, str } from "@/server/result";
import {
  addMember,
  addMembersBulk,
  addPerson,
  backdateMembers,
  moveOrCopyMember,
  previewBulk,
  restoreMember,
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
    await addMember(await getDb(), actor, councilId, {
      fullName: z.string().trim().min(2, "الاسم الكامل مطلوب").parse(str(fd, "fullName")),
      phone: str(fd, "phone"),
      adminNote: str(fd, "adminNote"),
      joinedOn: date.parse(str(fd, "joinedOn")) || null,
    });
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
