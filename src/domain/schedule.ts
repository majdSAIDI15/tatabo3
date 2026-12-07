import { addDays, compareDates, type LocalDate, weekdayOf } from "./time";

export interface ScheduleSlot {
  weekday: number; // 0 = Sunday
  startTime: string;
  validFrom: LocalDate;
  validTo: LocalDate | null;
}

export interface PlannedSession {
  localDate: LocalDate;
  startLocalTime: string;
}

/**
 * Dates a council should meet on, between `from` and `to` inclusive.
 * One session per day at most: if two slots fall on the same day, the earliest time wins.
 */
export function plannedSessions(slots: ScheduleSlot[], from: LocalDate, to: LocalDate): PlannedSession[] {
  const out: PlannedSession[] = [];
  for (let d = from; compareDates(d, to) <= 0; d = addDays(d, 1)) {
    const wd = weekdayOf(d);
    const matching = slots
      .filter(
        (s) =>
          s.weekday === wd &&
          compareDates(s.validFrom, d) <= 0 &&
          (s.validTo === null || compareDates(d, s.validTo) <= 0),
      )
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    const first = matching[0];
    if (first) out.push({ localDate: d, startLocalTime: first.startTime });
  }
  return out;
}
