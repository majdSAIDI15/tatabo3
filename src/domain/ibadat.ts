import { addDays, compareDates, type LocalDate } from "./time";

/**
 * «العبادات»: what a member notes for themselves, day by day, from their own account. The data belongs to the
 * person, not to a council; a council chooses which of them count in its statistics.
 */
export const IBADAT = ["siyam", "qiyam", "wird", "adhkar_sabah", "adhkar_masaa"] as const;
export type Ibadah = (typeof IBADAT)[number];

/**
 * Practices expected every day, measured as a rate of days. Fasting is not (nobody fasts every day): it is
 * counted in days and stays out of the averages.
 */
export const DAILY_IBADAT: readonly Ibadah[] = ["qiyam", "wird", "adhkar_sabah", "adhkar_masaa"];

export const isIbadah = (v: unknown): v is Ibadah => IBADAT.includes(v as Ibadah);

export interface IbadahEntry {
  localDate: LocalDate;
  kind: Ibadah;
}

export interface IbadatWindow {
  from?: LocalDate;
  to: LocalDate;
  /** The person's first entry ever: the days before it are not counted against them. */
  since: LocalDate | null;
}

export interface IbadatStats {
  /** Days counted: from the latest of `from` and `since`, to `to`. */
  days: number;
  done: Record<Ibadah, number>;
  /** done ÷ days for each practice (fasting included, but only as information). */
  rates: Record<Ibadah, number | null>;
  /** Average rate of the daily practices among `kinds`; null when none of them is tracked. */
  overall: number | null;
}

/** Days from `from` to `to`, both included (0 when `to` is earlier). */
export function daysBetween(from: LocalDate, to: LocalDate): number {
  if (compareDates(from, to) > 0) return 0;
  const a = Date.UTC(...ymd(from));
  const b = Date.UTC(...ymd(to));
  return Math.round((b - a) / 86_400_000) + 1;
}

function ymd(d: LocalDate): [number, number, number] {
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  return [y, m - 1, day];
}

const later = (a: LocalDate | undefined, b: LocalDate) => (a && compareDates(a, b) > 0 ? a : b);

/**
 * One person's practices over a window. Returns null when they have never noted anything (no account, or not
 * started yet): an empty calendar is not a 0%. Inside the window, a day without a tick counts as not done.
 */
export function ibadatStats(
  entries: IbadahEntry[],
  w: IbadatWindow,
  kinds: readonly Ibadah[] = IBADAT,
): IbadatStats | null {
  if (!w.since) return null;
  const from = later(w.from, w.since);
  const days = daysBetween(from, w.to);
  if (days === 0) return null;
  const done = Object.fromEntries(IBADAT.map((k) => [k, 0])) as Record<Ibadah, number>;
  for (const e of entries)
    if (compareDates(e.localDate, from) >= 0 && compareDates(e.localDate, w.to) <= 0) done[e.kind]++;
  const rates = Object.fromEntries(IBADAT.map((k) => [k, done[k] / days])) as Record<Ibadah, number | null>;
  const daily = kinds.filter((k) => DAILY_IBADAT.includes(k));
  const overall = daily.length ? daily.reduce((a, k) => a + (rates[k] ?? 0), 0) / daily.length : null;
  return { days, done, rates, overall };
}

/** Days looked at for each point of the evolution chart. */
export const IBADAT_WINDOW_DAYS = 28;

/**
 * The daily-practice rate of one person at each of these dates, over the 28 days that end there (clipped to
 * `notBefore` and to their first entry). Null where nothing can be measured yet.
 */
export function ibadatSeries(
  entries: IbadahEntry[],
  since: LocalDate | null,
  dates: LocalDate[],
  kinds: readonly Ibadah[],
  notBefore?: LocalDate,
): (number | null)[] {
  const daily = kinds.filter((k) => DAILY_IBADAT.includes(k));
  if (!since || daily.length === 0) return dates.map(() => null);
  // Ticks per day, then a running total: each point is a difference of two totals.
  const perDay = new Map<LocalDate, number>();
  for (const e of entries)
    if (daily.includes(e.kind)) perDay.set(e.localDate, (perDay.get(e.localDate) ?? 0) + 1);
  const start = later(notBefore, since);
  return dates.map((d) => {
    const from = later(addDays(d, -(IBADAT_WINDOW_DAYS - 1)), start);
    const days = daysBetween(from, d);
    if (days === 0) return null;
    let ticks = 0;
    for (let x = from; compareDates(x, d) <= 0; x = addDays(x, 1)) ticks += perDay.get(x) ?? 0;
    return ticks / (days * daily.length);
  });
}

/**
 * A member's practices as their council counts them: from their join date (or `from` if later) to today, or to the
 * day they left.
 */
export function membershipIbadat(
  entries: IbadahEntry[],
  since: LocalDate | null,
  m: { joinedOn: LocalDate; archivedOn: LocalDate | null },
  kinds: readonly Ibadah[],
  today: LocalDate,
  from?: LocalDate,
): IbadatStats | null {
  const to = m.archivedOn && compareDates(m.archivedOn, today) < 0 ? m.archivedOn : today;
  return ibadatStats(entries, { from: later(from, m.joinedOn), to, since }, kinds);
}

/** True when a council counts at least one daily practice (fasting alone is shown, never averaged). */
export const tracksDaily = (kinds: readonly Ibadah[]) => kinds.some((k) => DAILY_IBADAT.includes(k));

/** Days in a row a practice was done, ending today (or yesterday, while today is not ticked yet). */
export function ibadahStreak(done: (day: LocalDate) => boolean, today: LocalDate): number {
  let d = done(today) ? today : addDays(today, -1);
  let n = 0;
  while (done(d) && n < 1000) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
