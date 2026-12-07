import { z } from "zod";
import { staffRoute } from "@/server/api";
import { getDb } from "@/server/db/client";
import { markAllPrepared, markAllPresent, undoMarkAllPresent } from "@/server/services/sessions";

const body = z.discriminatedUnion("op", [
  z.object({ op: z.literal("all_present") }),
  z.object({ op: z.literal("undo_all_present"), ids: z.array(z.string().uuid()).max(500) }),
  z.object({ op: z.literal("all_prepared") }),
]);

export const POST = staffRoute<{ params: Promise<{ id: string }> }>(async (actor, req, { params }) => {
  const { id } = await params;
  const b = body.parse(await req.json());
  const db = await getDb();
  if (b.op === "all_present") return { ids: await markAllPresent(db, actor, id) };
  if (b.op === "all_prepared") return { ids: await markAllPrepared(db, actor, id) };
  return { count: await undoMarkAllPresent(db, actor, id, b.ids) };
});
