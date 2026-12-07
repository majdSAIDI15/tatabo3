import { minutesToTime, timeToMinutes } from "./time";

/**
 * Arrival time → status (cahier §3.4).
 * Arriving later than `start + threshold` turns "present" into "late" automatically.
 * earlyMinutes is signed: positive = before the start, negative = after it but within tolerance.
 */
export function classifyArrival(
  startTime: string,
  arrivalTime: string,
  lateThresholdMin: number,
): { attendance: "present"; earlyMinutes: number } | { attendance: "late"; lateMinutes: number } {
  const diff = timeToMinutes(arrivalTime) - timeToMinutes(startTime);
  if (diff > lateThresholdMin) return { attendance: "late", lateMinutes: diff };
  return { attendance: "present", earlyMinutes: -diff };
}

/** "+10 min" quick chips → arrival time. */
export function arrivalFromLateMinutes(startTime: string, lateMinutes: number): string {
  return minutesToTime(timeToMinutes(startTime) + lateMinutes);
}
