import { z } from "zod";
import { staffRoute } from "@/server/api";
import { getDb } from "@/server/db/client";
import { recordPatch } from "@/server/record-patch";
import { writeRecord } from "@/server/services/sessions";

const body = z.object({ membershipId: z.uuid(), patch: recordPatch });

/** One tap = one field group saved atomically. */
export const POST = staffRoute<{ params: Promise<{ id: string }> }>(async (actor, req, { params }) => {
  const { id } = await params;
  const { membershipId, patch } = body.parse(await req.json());
  return writeRecord(await getDb(), actor, id, membershipId, patch);
});
