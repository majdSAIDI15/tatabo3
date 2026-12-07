import type { Attendance, Memorization, Preparation } from "@/server/db/schema";

/** Who filled a field: a moderator ("manual"), the closing of the session ("auto") or the member. */
export interface FieldSources {
  attendance: Attendance | null;
  attendanceSource: "manual" | "auto" | "member" | null;
  memorization: Memorization | null;
  memorizationSource: "manual" | "member" | null;
  preparation: Preparation | null;
  preparationSource: "manual" | "member" | null;
}

/** Members fill in their own record, but never change what a moderator entered. Moderators change anything. */
export function selfLocks(r: FieldSources | null | undefined) {
  const memorization = !!r?.memorization && r.memorizationSource !== "member";
  const preparation = !!r?.preparation && r.preparationSource !== "member";
  const attendance = !!r?.attendance && r.attendanceSource !== "member" && r.attendanceSource !== "auto";
  // Changing the attendance can clear the two others, so a moderator's rating locks it as well.
  return { attendance: attendance || memorization || preparation, memorization, preparation };
}
