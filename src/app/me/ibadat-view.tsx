"use client";

import { Check } from "@phosphor-icons/react/dist/ssr";
import { useRef, useState } from "react";
import { ibadahAction, ibadatMonthAction } from "@/app/actions/me";
import { DAILY_IBADAT, type Ibadah, type IbadahEntry, ibadahStreak } from "@/domain/ibadat";
import { compareDates, type LocalDate, monthBounds } from "@/domain/time";
import { arCount, fmtDate, fmtHijri } from "@/ui/format";
import { IBADAH } from "@/ui/labels";
import { MonthGrid } from "@/ui/month-grid";
import { OfflineBanner, useOnline } from "@/ui/pwa";

/** The order of a day: morning, evening, the daily portion, the night, and fasting. */
const ORDER: Ibadah[] = ["adhkar_sabah", "adhkar_masaa", "wird", "qiyam", "siyam"];
const keyOf = (d: LocalDate, k: Ibadah) => `${d}|${k}`;
const soft = (color: string) => `color-mix(in srgb, ${color} 14%, var(--sheet))`;

/**
 * «عباداتي»: one tap per practice for the chosen day (today by default), and a calendar to go back to an earlier
 * day. Each tap is saved at once; the screen does not wait for it.
 */
export function IbadatView(p: { today: LocalDate; entries: IbadahEntry[]; counting: string[] }) {
  const online = useOnline();
  const [ticks, setTicks] = useState(() => new Set(p.entries.map((e) => keyOf(e.localDate, e.kind))));
  const [day, setDay] = useState(p.today);
  const [month, setMonth] = useState(p.today.slice(0, 7));
  const [error, setError] = useState<string | null>(null);
  // The months already in `ticks`: the page sends the current one and the months before (see PRELOAD_DAYS).
  const loaded = useRef(new Set([p.today.slice(0, 7)]));

  const set = (k: string, on: boolean) =>
    setTicks((prev) => {
      const next = new Set(prev);
      if (on) next.add(k);
      else next.delete(k);
      return next;
    });

  const toggle = (kind: Ibadah) => {
    const k = keyOf(day, kind);
    const done = !ticks.has(k);
    set(k, done);
    setError(null);
    ibadahAction(day, kind, done)
      .then((r) => {
        if (!r.ok) {
          set(k, !done);
          setError(r.error);
        }
      })
      .catch(() => {
        set(k, !done);
        setError("تعذّر الحفظ، تحقّق من الاتصال وأعد المحاولة");
      });
  };

  const showMonth = (m: string) => {
    setMonth(m);
    if (loaded.current.has(m)) return;
    loaded.current.add(m);
    ibadatMonthAction(m)
      .then((r) => {
        if (!r.ok) throw new Error(r.error);
        setTicks((prev) => {
          const next = new Set(prev);
          for (const e of r.data) next.add(keyOf(e.localDate, e.kind));
          return next;
        });
      })
      .catch(() => loaded.current.delete(m));
  };

  const [y, m] = month.split("-").map(Number) as [number, number];
  const bounds = monthBounds(y, m);
  const lastDay = compareDates(bounds.to, p.today) > 0 ? p.today : bounds.to;
  const daysSoFar = compareDates(bounds.from, p.today) > 0 ? 0 : Number(lastDay.slice(8));
  const countIn = (kind: Ibadah) => {
    let n = 0;
    for (let d = 1; d <= daysSoFar; d++)
      if (ticks.has(keyOf(`${month}-${String(d).padStart(2, "0")}`, kind))) n++;
    return n;
  };
  const isToday = day === p.today;

  return (
    <section className="card p-4" aria-labelledby="ibadat-title">
      <OfflineBanner online={online} />
      <div className="mb-3 flex items-baseline gap-2">
        <h1 id="ibadat-title" className="font-display text-xl">
          عباداتي
        </h1>
        <p className="min-w-0 flex-1 truncate text-sm text-ink-soft">
          {isToday ? "اليوم، " : ""}
          {fmtDate(day)} · <span className="text-ink-faint">{fmtHijri(day)}</span>
        </p>
        {isToday ? null : (
          <button
            type="button"
            className="shrink-0 text-sm font-semibold text-primary hover:underline"
            onClick={() => {
              setDay(p.today);
              showMonth(p.today.slice(0, 7));
            }}
          >
            اليوم
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {ORDER.map((kind, i) => {
          const on = ticks.has(keyOf(day, kind));
          const { color, label } = IBADAH[kind];
          const streak =
            isToday && DAILY_IBADAT.includes(kind)
              ? ibadahStreak((d) => ticks.has(keyOf(d, kind)), p.today)
              : 0;
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={on}
              disabled={!online}
              onClick={() => toggle(kind)}
              className={`flex min-h-14 items-center gap-2.5 rounded-[var(--radius-card)] border px-3 text-start transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] disabled:opacity-50 ${i === ORDER.length - 1 ? "col-span-2" : ""} ${on ? "" : "border-rule bg-sheet hover:border-ink-faint"}`}
              style={on ? { background: soft(color), borderColor: color } : undefined}
            >
              <span
                className="grid size-6 shrink-0 place-items-center rounded-[5px] border-2 text-on-primary transition-colors"
                style={{ borderColor: color, background: on ? color : "transparent" }}
              >
                {on ? <Check weight="bold" size={14} className="animate-pop-in" /> : null}
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className="block font-semibold">{label}</span>
                {streak >= 2 ? (
                  <span className="block text-xs text-ink-soft">
                    {arCount(streak, "يوم", "يومان متتاليان", "أيام متتالية", "يومًا متتاليًا")}
                  </span>
                ) : null}
              </span>
            </button>
          );
        })}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}

      <div className="mt-5">
        <MonthGrid month={month} onMonth={showMonth} max={p.today.slice(0, 7)}>
          {(d) => {
            const future = compareDates(d, p.today) > 0;
            const done = ORDER.filter((k) => ticks.has(keyOf(d, k)));
            const selected = d === day;
            return (
              <button
                type="button"
                disabled={future}
                onClick={() => setDay(d)}
                aria-pressed={selected}
                aria-label={`${fmtDate(d)}${done.length ? `: ${done.map((k) => IBADAH[k].label).join("، ")}` : ""}`}
                className={`flex h-12 flex-col items-center justify-center gap-1 rounded-md text-sm transition-colors disabled:opacity-35 ${selected ? "bg-ink text-paper" : d === p.today ? "ring-1 ring-primary ring-inset" : "hover:bg-sheet-2"}`}
              >
                <span className="num leading-none">{Number(d.slice(8))}</span>
                <span className="flex h-1.5 gap-0.5">
                  {done.map((k) => (
                    <span key={k} className="size-1.5 rounded-full" style={{ background: IBADAH[k].color }} />
                  ))}
                </span>
              </button>
            );
          }}
        </MonthGrid>
      </div>

      <dl className="mt-4 grid grid-cols-5 gap-1 text-center" aria-label="هذا الشهر">
        {ORDER.map((kind) => (
          <div key={kind} className="border-t-2 pt-1.5" style={{ borderColor: IBADAH[kind].color }}>
            <dd className="num font-display text-lg leading-none">{countIn(kind)}</dd>
            <dt className="mt-1 text-[11px] leading-tight text-ink-soft">{IBADAH[kind].short}</dt>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-center text-xs text-ink-faint">
        أيام هذا الشهر: <span className="num">{daysSoFar}</span>
      </p>

      <p className="mt-3 border-t border-rule pt-3 text-xs text-ink-soft">
        {p.counting.length
          ? `يحتسبها ${p.counting.join(" و")} في إحصائياته، فيرى مسؤولوه نسبها.`
          : "عباداتك خاصة بك: لا يحتسبها أي مجلس حاليًا."}
      </p>
    </section>
  );
}
