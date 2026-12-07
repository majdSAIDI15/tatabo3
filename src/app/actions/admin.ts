"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import type { ShareSection } from "@/server/db/schema";
import { type Result, run, str } from "@/server/result";
import { createShareLink, revokeShareLink } from "@/server/services/share";
import {
  createModerator,
  deleteModerator,
  setStaffCouncils,
  setStaffPassword,
  setStaffStatus,
} from "@/server/services/staff";

export async function createModeratorAction(_: Result | null, fd: FormData): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await createModerator(await getDb(), actor, {
      name: z.string().trim().min(2, "الاسم مطلوب").parse(str(fd, "name")),
      username: str(fd, "username"),
      password: str(fd, "password"),
      councilIds: fd.getAll("councilIds").map(String),
    });
    revalidatePath("/app/admin/moderators");
    return null;
  });
}

export async function setStaffPasswordAction(
  userId: string,
  _: Result | null,
  fd: FormData,
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await setStaffPassword(await getDb(), actor, userId, str(fd, "password"));
    return null;
  });
}

export async function setStaffStatusAction(userId: string, status: "active" | "disabled"): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await setStaffStatus(await getDb(), actor, userId, status);
    revalidatePath("/app/admin/moderators");
    return null;
  });
}

export async function setStaffCouncilsAction(userId: string, councilIds: string[]): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await setStaffCouncils(await getDb(), actor, userId, councilIds);
    revalidatePath("/app", "layout");
    return null;
  });
}

export async function deleteModeratorAction(userId: string, _: Result | null, fd: FormData): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await deleteModerator(await getDb(), actor, userId, str(fd, "password"));
    revalidatePath("/app/admin/moderators");
    return null;
  });
}

export async function createShareAction(councilId: string, sections: ShareSection[]): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await createShareLink(await getDb(), actor, councilId, sections);
    revalidatePath(`/app/m/${councilId}/share`);
    return null;
  });
}

export async function revokeShareAction(councilId: string, linkId: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await revokeShareLink(await getDb(), actor, linkId);
    revalidatePath(`/app/m/${councilId}/share`);
    return null;
  });
}
