import { z } from "zod";
import { ABSENCE_REASONS, ATTENDANCE, MEMORIZATION, PREPARATION } from "./db/schema";

const time = z.string().regex(/^\d{2}:\d{2}$/);

/** One field group of a record, as sent by the recording screens (moderators and members). */
export const recordPatch = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("attendance"),
    attendance: z.enum(ATTENDANCE).nullable(),
    arrivalTime: time.nullable().optional(),
    lateMinutes: z.number().int().min(0).max(600).nullable().optional(),
    absenceExcused: z.boolean().nullable().optional(),
    absenceReason: z.enum(ABSENCE_REASONS).nullable().optional(),
    absenceNote: z.string().max(500).nullable().optional(),
  }),
  z.object({ kind: z.literal("memorization"), value: z.enum(MEMORIZATION).nullable() }),
  z.object({
    kind: z.literal("preparation"),
    value: z.enum(PREPARATION).nullable(),
    note: z.string().max(500).nullable().optional(),
  }),
]);
