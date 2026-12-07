import { staffRoute } from "@/server/api";
import { getDb } from "@/server/db/client";
import { assertCan } from "@/server/permissions";
import { changesSince } from "@/server/services/sessions";

export const dynamic = "force-dynamic";

/** Polled every few seconds by the recording screen (PLAN §4.5). */
export const GET = staffRoute<{ params: Promise<{ id: string }> }>(async (actor, req, { params }) => {
  const { id } = await params;
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0) || 0;
  const res = await changesSince(await getDb(), id, since);
  assertCan(actor, "council.view", res.session.councilId);
  return res;
});
