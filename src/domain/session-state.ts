import type { SessionStatus } from "@/server/db/schema";
import { compareDates, type LocalDate } from "./time";

/**
 * Session lifecycle (cahier §3.3, PLAN §4.3).
 *
 *  scheduled ──open / first record──▶ open ──close (manual) / auto after N h with records──▶ closed
 *      │                               │                                                    │
 *      └─ time passed, no record ─▶ pending ◀─ time passed, no record ┘          reopen ─▶ open
 *  scheduled | open | pending ──cancel──▶ cancelled (optionally a holiday)
 */

export interface TimedSession {
  status: SessionStatus;
  startsAt: Date;
  openedAt?: Date | null;
  reopenedAt?: Date | null;
}

/** When an untouched (scheduled) or still-open session stops waiting. */
export function autoDeadline(s: TimedSession, autoCloseHours: number): Date {
  const after = (d: Date) => new Date(d.getTime() + autoCloseHours * 3_600_000);
  const deadline = after(s.startsAt);
  if (s.status !== "open") return deadline;
  if (s.reopenedAt) return after(s.reopenedAt);
  // A past day being entered afterwards: the delay runs from the first record, not from that day.
  return s.openedAt && s.openedAt >= deadline ? after(s.openedAt) : deadline;
}

/**
 * Time-driven transition, or null when nothing changes.
 * - open/scheduled with at least one record, past the deadline → closed (unrecorded members become absent)
 * - open/scheduled with no record at all, past the deadline → pending (never a mass absence)
 */
export function timedTransition(
  s: TimedSession,
  autoCloseHours: number,
  hasRecords: boolean,
  now: Date,
): "closed" | "pending" | null {
  if (s.status !== "open" && s.status !== "scheduled") return null;
  if (now < autoDeadline(s, autoCloseHours)) return null;
  return hasRecords ? "closed" : "pending";
}

export type ManualAction = "open" | "close" | "reopen" | "cancel" | "uncancel";

export function canApply(
  action: ManualAction,
  status: SessionStatus,
  localDate: LocalDate,
  today: LocalDate,
) {
  const notFuture = compareDates(localDate, today) <= 0;
  switch (action) {
    case "open":
      return (status === "scheduled" || status === "pending") && notFuture;
    case "close":
      return status === "open";
    case "reopen":
      return status === "closed";
    case "cancel":
      return status === "scheduled" || status === "open" || status === "pending";
    case "uncancel":
      return status === "cancelled";
  }
}

/** Status after a manual action (uncancel depends on whether the day has passed). */
export function applyManual(action: ManualAction, localDate: LocalDate, today: LocalDate): SessionStatus {
  switch (action) {
    case "open":
    case "reopen":
      return "open";
    case "close":
      return "closed";
    case "cancel":
      return "cancelled";
    case "uncancel":
      return compareDates(localDate, today) < 0 ? "pending" : "scheduled";
  }
}

/** Recording is allowed on open sessions, and on today's/past scheduled or pending ones (it opens them). */
export function canRecord(status: SessionStatus, localDate: LocalDate, today: LocalDate): boolean {
  if (status === "open") return true;
  if (status === "scheduled" || status === "pending") return compareDates(localDate, today) <= 0;
  return false;
}

/** Only closed sessions count in statistics (cahier §4.4). */
export function isCounted(status: SessionStatus): boolean {
  return status === "closed";
}
