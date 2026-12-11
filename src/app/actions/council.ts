"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { IBADAT } from "@/domain/ibadat";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { type Result, run, str } from "@/server/result";
import {
  createCouncil,
  purgeCouncil,
  restoreCouncil,
  setArchived,
  setModerators,
  setSchedule,
  trashCouncil,
  updateCouncilSettings,
} from "@/server/services/councils";
import { ackAlert } from "@/server/services/stats";

const time = z.string().regex(/^\d{2}:\d{2}$/, "صيغة الوقت غير صحيحة");

function parseSchedule(fd: FormData) {
  const out: { weekday: number; startTime: string }[] = [];
  for (let d = 0; d < 7; d++) {
    if (fd.get(`day-${d}`) === "on")
      out.push({ weekday: d, startTime: time.parse(str(fd, `time-${d}`) || str(fd, "defaultStartTime")) });
  }
  return out;
}

export async function createCouncilAction(
  _: Result<{ id: string }> | null,
  fd: FormData,
): Promise<Result<{ id: string }>> {
  const actor = await requireStaff();
  const r = await run(async () => {
    const name = z.string().trim().min(2, "اسم المجلس مطلوب").parse(str(fd, "name"));
    const c = await createCouncil(await getDb(), actor, {
      name,
      description: str(fd, "description"),
      timezone: z
        .string()
        .min(3)
        .parse(str(fd, "timezone") || "Africa/Tunis"),
      defaultStartTime: time.parse(str(fd, "defaultStartTime")),
      lateThresholdMin: z.coerce
        .number()
        .int()
        .min(0)
        .max(120)
        .parse(str(fd, "lateThresholdMin") || "10"),
      moderatorIds: fd.getAll("moderatorIds").map(String),
      schedule: parseSchedule(fd),
    });
    return { id: c.id };
  });
  if (r.ok) redirect(`/app/m/${r.data.id}`);
  return r;
}

const settingsSchema = z.object({
  name: z.string().trim().min(2, "اسم المجلس مطلوب"),
  description: z.string().optional(),
  timezone: z.string().min(3),
  defaultStartTime: time,
  lateThresholdMin: z.coerce.number().int().min(0).max(120),
  autoCloseHours: z.coerce.number().int().min(1, "الحد الأدنى ساعة").max(24, "الحد الأقصى 24 ساعة"),
  absenceAlertStreak: z.coerce.number().int().min(1).max(20),
  leaderboardMinSessions: z.coerce.number().int().min(0).max(100),
  leaderboardBelowMinMode: z.enum(["hide", "vs_total"]),
});

export async function updateSettingsAction(
  councilId: string,
  _: Result | null,
  fd: FormData,
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    const parsed = settingsSchema.parse(Object.fromEntries(fd));
    const db = await getDb();
    await updateCouncilSettings(db, actor, councilId, {
      ...parsed,
      description: parsed.description?.trim() || null,
      memorizationEnabled: fd.get("memorizationEnabled") === "on",
      preparationEnabled: fd.get("preparationEnabled") === "on",
      ibadat: IBADAT.filter((k) => fd.getAll("ibadat").includes(k)),
    });
    await setSchedule(db, actor, councilId, parseSchedule(fd));
    revalidatePath(`/app/m/${councilId}`, "layout");
    return null;
  });
}

export async function setModeratorsAction(councilId: string, userIds: string[]): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await setModerators(await getDb(), actor, councilId, userIds);
    revalidatePath(`/app/m/${councilId}`, "layout");
    return null;
  });
}

export async function archiveCouncilAction(councilId: string, archived: boolean): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await setArchived(await getDb(), actor, councilId, archived);
    revalidatePath("/app", "layout");
    return null;
  });
}

export async function trashCouncilAction(councilId: string): Promise<Result> {
  const actor = await requireStaff();
  const r = await run(async () => {
    await trashCouncil(await getDb(), actor, councilId);
    return null;
  });
  if (r.ok) redirect("/app/m");
  return r;
}

export async function purgeCouncilAction(councilId: string, _: Result | null, fd: FormData): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await purgeCouncil(await getDb(), actor, councilId, str(fd, "password"), str(fd, "name"));
    revalidatePath("/app/admin/trash");
    return null;
  });
}

export async function restoreCouncilAction(councilId: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await restoreCouncil(await getDb(), actor, councilId);
    revalidatePath("/app", "layout");
    return null;
  });
}

export async function ackAlertAction(key: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await ackAlert(await getDb(), actor, key);
    revalidatePath("/app", "layout");
    return null;
  });
}
