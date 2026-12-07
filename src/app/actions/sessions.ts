"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { ManualAction } from "@/domain/session-state";
import { monthBounds } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { assertCan } from "@/server/permissions";
import { type Result, run } from "@/server/result";
import { addExtraSession, listSessions, reconcileCouncil, sessionAction } from "@/server/services/sessions";

export async function sessionActionAction(
  councilId: string,
  sessionId: string,
  action: ManualAction,
  opts: { reason?: string; isHoliday?: boolean } = {},
): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await sessionAction(await getDb(), actor, sessionId, action, opts);
    revalidatePath(`/app/m/${councilId}`, "layout");
    revalidatePath("/app");
    return null;
  });
}

export async function addExtraSessionAction(councilId: string, date: string, time: string): Promise<Result> {
  const actor = await requireStaff();
  return run(async () => {
    await addExtraSession(
      await getDb(),
      actor,
      councilId,
      z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .parse(date),
      z
        .string()
        .regex(/^\d{2}:\d{2}$/, "صيغة الوقت غير صحيحة")
        .parse(time),
    );
    revalidatePath(`/app/m/${councilId}`, "layout");
    return null;
  });
}

/** The sessions of one month, for the day picker. `month` is "YYYY-MM". */
export async function monthSessionsAction(councilId: string, month: string) {
  const actor = await requireStaff();
  return run(async () => {
    assertCan(actor, "council.view", councilId);
    const db = await getDb();
    await reconcileCouncil(db, councilId);
    const [y, m] = z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .parse(month)
      .split("-")
      .map(Number) as [number, number];
    const { from, to } = monthBounds(y, m);
    return (await listSessions(db, councilId, from, to)).map((s) => ({
      localDate: s.localDate,
      status: s.status,
    }));
  });
}
