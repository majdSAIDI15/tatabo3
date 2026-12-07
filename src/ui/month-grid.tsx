"use client";

import { CaretLeft, CaretRight } from "@phosphor-icons/react/dist/ssr";
import { Fragment } from "react";
import { addDays, compareDates, type LocalDate, monthBounds, weekdayOf } from "@/domain/time";
import { fmtMonth, WEEKDAYS } from "./format";

/** Week starts on Monday (Maghreb usage — PLAN §16 Q11). */
const FIRST_DAY = 1;

const shift = (month: string, by: number) => {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const n = y * 12 + (m - 1) + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};

/** One month as a 7-column grid; the caller draws each day. `month` is "YYYY-MM". */
export function MonthGrid({
  month,
  onMonth,
  max,
  children,
}: {
  month: string;
  onMonth: (month: string) => void;
  /** Last month that can be reached. */
  max?: string;
  children: (day: LocalDate) => React.ReactNode;
}) {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const { from, to } = monthBounds(y, m);
  const lead = (weekdayOf(from) - FIRST_DAY + 7) % 7;
  const days: LocalDate[] = [];
  for (let d = from; compareDates(d, to) <= 0; d = addDays(d, 1)) days.push(d);
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => onMonth(shift(month, -1))}
          className="btn btn-quiet size-11 px-0"
          aria-label="الشهر السابق"
        >
          <CaretRight size={20} />
        </button>
        <h3 className="font-display text-lg" aria-live="polite">
          {fmtMonth(y, m)}
        </h3>
        <button
          type="button"
          disabled={max !== undefined && month >= max}
          onClick={() => onMonth(shift(month, 1))}
          className="btn btn-quiet size-11 px-0"
          aria-label="الشهر التالي"
        >
          <CaretLeft size={20} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={WEEKDAYS[i]} className="eyebrow pb-1">
            {WEEKDAYS[(i + FIRST_DAY) % 7]?.replace("ال", "")}
          </div>
        ))}
        {lead ? <div style={{ gridColumn: `span ${lead}` }} /> : null}
        {days.map((d) => (
          <Fragment key={d}>{children(d)}</Fragment>
        ))}
      </div>
    </div>
  );
}
