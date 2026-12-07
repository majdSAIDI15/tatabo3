import { TZDate } from "@date-fns/tz";

/** "YYYY-MM-DD" local calendar date (no timezone attached). */
export type LocalDate = string;

const pad = (n: number) => String(n).padStart(2, "0");

export function parseLocalDate(d: LocalDate): { y: number; m: number; day: number } {
  const [y, m, day] = d.split("-").map(Number);
  return { y: y as number, m: m as number, day: day as number };
}

export function addDays(d: LocalDate, n: number): LocalDate {
  const { y, m, day } = parseLocalDate(d);
  const dt = new Date(Date.UTC(y, m - 1, day + n));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(d: LocalDate): number {
  const { y, m, day } = parseLocalDate(d);
  return new Date(Date.UTC(y, m - 1, day)).getUTCDay();
}

/** "18:30" or "18:30:00" → minutes since midnight. */
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return (h as number) * 60 + (m as number);
}

export function minutesToTime(total: number): string {
  const t = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

/** "18:30:00" → "18:30". */
export function shortTime(t: string): string {
  return t.slice(0, 5);
}

/** The UTC instant of a local date + time in a given IANA timezone (handles DST). */
export function zonedInstant(date: LocalDate, time: string, timeZone: string): Date {
  const { y, m, day } = parseLocalDate(date);
  const minutes = timeToMinutes(time);
  return new Date(new TZDate(y, m - 1, day, Math.floor(minutes / 60), minutes % 60, timeZone).getTime());
}

/** Today's calendar date in a timezone. */
export function localDateIn(instant: Date, timeZone: string): LocalDate {
  const z = new TZDate(instant.getTime(), timeZone);
  return `${z.getFullYear()}-${pad(z.getMonth() + 1)}-${pad(z.getDate())}`;
}

export function localTimeIn(instant: Date, timeZone: string): string {
  const z = new TZDate(instant.getTime(), timeZone);
  return `${pad(z.getHours())}:${pad(z.getMinutes())}`;
}

export function compareDates(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function monthBounds(year: number, month: number): { from: LocalDate; to: LocalDate } {
  const from = `${year}-${pad(month)}-01`;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from, to: `${year}-${pad(month)}-${pad(last)}` };
}
