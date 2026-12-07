import { type LocalDate, parseLocalDate } from "@/domain/time";

/** Arabic with Western digits (0-9), the usual practice in the Maghreb (PLAN §16 Q2). */
export const LOCALE = "ar-u-nu-latn";

const asUtcNoon = (d: LocalDate) => {
  const { y, m, day } = parseLocalDate(d);
  return new Date(Date.UTC(y, m - 1, day, 12));
};

export function fmtDate(
  d: LocalDate,
  opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" },
) {
  return new Intl.DateTimeFormat(LOCALE, { ...opts, timeZone: "UTC" }).format(asUtcNoon(d));
}

export const fmtDay = (d: LocalDate) => fmtDate(d, { weekday: "short", day: "numeric", month: "short" });
export const fmtMonth = (year: number, month: number) =>
  new Intl.DateTimeFormat(LOCALE, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, 15)),
  );

export function fmtHijri(d: LocalDate) {
  return new Intl.DateTimeFormat("ar-u-ca-islamic-umalqura-nu-latn", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(asUtcNoon(d));
}

export function fmtDateTime(d: Date, timeZone = "Africa/Tunis") {
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: "medium", timeStyle: "short", timeZone }).format(d);
}

export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

export const pctNum = (r: number | null | undefined) =>
  r === null || r === undefined ? null : Math.round(r * 100);
const LRI = String.fromCharCode(0x2066);
const PDI = String.fromCharCode(0x2069);

export const fmtPct = (r: number | null | undefined) => {
  const n = pctNum(r);
  // Isolated left-to-right run (LRI … PDI) so "94%" never becomes "%94" next to Arabic text.
  return n === null ? "—" : `${LRI}${n}%${PDI}`;
};

/** Arabic number agreement: 1 → singular, 2 → dual, 3–10 → plural, 11+ → singular accusative. */
export function arCount(n: number, one: string, two: string, few: string, many: string) {
  if (n === 1) return one;
  if (n === 2) return two;
  return `${n} ${n % 100 >= 3 && n % 100 <= 10 ? few : many}`;
}
