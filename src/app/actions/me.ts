"use server";

import { z } from "zod";
import { IBADAT, type IbadahEntry } from "@/domain/ibadat";
import { monthBounds } from "@/domain/time";
import { requireMember } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { type Result, run, str } from "@/server/result";
import { changeOwnPassword } from "@/server/services/accounts";
import { ibadatOf, setIbadah } from "@/server/services/ibadat";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** One tap in «عباداتي»: ticks or unticks one practice on one day. */
export async function ibadahAction(localDate: string, kind: string, done: boolean): Promise<Result> {
  const me = await requireMember();
  return run(async () => {
    await setIbadah(await getDb(), me, day.parse(localDate), z.enum(IBADAT).parse(kind), done);
    return null;
  });
}

/** The ticks of one month ("YYYY-MM"). */
export async function ibadatMonthAction(month: string): Promise<Result<IbadahEntry[]>> {
  const me = await requireMember();
  return run(async () => {
    const [y, m] = z
      .string()
      .regex(/^\d{4}-\d{2}$/)
      .parse(month)
      .split("-")
      .map(Number) as [number, number];
    const { from, to } = monthBounds(y, m);
    return ibadatOf(await getDb(), me.id, from, to);
  });
}

export async function changePasswordAction(_: Result | null, fd: FormData): Promise<Result> {
  const me = await requireMember();
  return run(async () => {
    await changeOwnPassword(await getDb(), me, str(fd, "current"), str(fd, "next"));
    return null;
  });
}
