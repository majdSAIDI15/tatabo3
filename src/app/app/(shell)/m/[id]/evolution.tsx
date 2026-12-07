"use client";

import { ArrowDown, ArrowUp, X } from "@phosphor-icons/react/dist/ssr";
import { useRef, useState } from "react";
import { compareArabic } from "@/domain/arabic";
import type { EvolutionPoint, Metric } from "@/domain/evolution";
import type { CellStatus } from "@/domain/stats";
import { Avatar } from "@/ui/avatar";
import { fmtDay, fmtPct } from "@/ui/format";
import { Info } from "@/ui/info";
import { LineChart } from "@/ui/line-chart";
import { EmptyState } from "@/ui/ornament";
import { Sparkline, StatusDot } from "@/ui/viz";

const LABEL: Record<Metric, string> = { attendance: "الحضور", memorization: "الحفظ", preparation: "التحضير" };
type Rates = Record<Metric, number | null>;

export interface PersonEvolution {
  id: string;
  name: string;
  avatar: string | null;
  rates: Rates;
  points: EvolutionPoint[];
  recent: { localDate: string; status: CellStatus }[];
  attended: number;
  counted: number;
  streak: number;
}

/** Points gained or lost: the last four sessions against the average of the whole period. */
function change(rates: Rates, points: EvolutionPoint[], m: Metric) {
  const now = points.at(-1)?.[m];
  const avg = rates[m];
  return now === null || now === undefined || avg === null ? null : Math.round((now - avg) * 100);
}

/** The council's evolution over time, and each member's against it. One measure at a time. */
export function Evolution(p: {
  metrics: Metric[];
  rates: Rates;
  points: EvolutionPoint[];
  people: PersonEvolution[];
}) {
  const [metric, setMetric] = useState<Metric>("attendance");
  const [who, setWho] = useState<string | null>(null);
  const [byChange, setByChange] = useState(false);
  const chart = useRef<HTMLDivElement>(null);
  const m = p.metrics.includes(metric) ? metric : "attendance";
  const person = p.people.find((x) => x.id === who) ?? null;
  const dates = p.points.map((x) => x.localDate);
  const lines = [
    { label: "المجلس", color: "var(--primary)", values: p.points.map((x) => x[m]) },
    ...(person
      ? [{ label: person.name, color: "var(--accent)", values: person.points.map((x) => x[m]) }]
      : []),
  ];
  const people = p.people
    .map((x) => ({ ...x, delta: change(x.rates, x.points, m) }))
    .sort((a, b) =>
      byChange
        ? (a.delta ?? 999) - (b.delta ?? 999) || compareArabic(a.name, b.name)
        : (b.rates[m] ?? -1) - (a.rates[m] ?? -1) || compareArabic(a.name, b.name),
    );

  return (
    <>
      <div
        className="grid gap-2 sm:gap-3"
        style={{ gridTemplateColumns: `repeat(${p.metrics.length}, minmax(0, 1fr))` }}
      >
        {p.metrics.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === m}
            onClick={() => setMetric(k)}
            className={`card p-3 text-start transition-colors sm:p-4 ${k === m ? "border-primary shadow-[inset_0_-3px_0_var(--primary)]" : "hover:bg-sheet-2"}`}
          >
            <span className="eyebrow block">{LABEL[k]}</span>
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-display text-2xl leading-tight sm:text-3xl">{fmtPct(p.rates[k])}</span>
              <Delta value={change(p.rates, p.points, k)} />
            </span>
          </button>
        ))}
      </div>

      <section className="card grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div ref={chart} className="min-w-0 scroll-mt-4 p-4">
          <div className="mb-3 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1">
            <h2 className="font-display text-lg">
              تطوّر {LABEL[m]} <Info k="dash.metrics" />
            </h2>
            {person ? (
              <ul className="flex flex-wrap items-center gap-3 text-sm">
                {lines.map((l) => (
                  <li key={l.label} className="flex items-center gap-1.5">
                    <span className="h-0.5 w-4 rounded-full" style={{ background: l.color }} />
                    {l.label}
                  </li>
                ))}
                <li>
                  <button
                    type="button"
                    onClick={() => setWho(null)}
                    className="btn btn-quiet min-h-8 px-2"
                    aria-label="إلغاء اختيار العضو"
                  >
                    <X size={16} />
                  </button>
                </li>
              </ul>
            ) : null}
          </div>
          {dates.length ? (
            <LineChart dates={dates} lines={lines} label={`تطوّر ${LABEL[m]}`} />
          ) : (
            <EmptyState title="لا جلسات منجزة في هذه الفترة" />
          )}
          {person ? (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-rule pt-3 text-sm animate-rise">
              <span>
                حضر <b className="num">{person.attended}</b> من <b className="num">{person.counted}</b>
              </span>
              <span>
                متتالية: <b className="num">{person.streak}</b>
              </span>
              <span className="flex flex-wrap gap-1.5">
                {person.recent.map((t) => (
                  <span key={t.localDate} title={fmtDay(t.localDate)}>
                    <StatusDot status={t.status} size={14} />
                  </span>
                ))}
              </span>
            </div>
          ) : dates.length ? (
            <p className="mt-2 text-xs text-ink-faint">
              كل نقطة هي معدّل آخر 4 جلسات. اختر عضوًا لمقارنته بالمجلس.
            </p>
          ) : null}
          {dates.length ? (
            <details className="mt-2 text-sm">
              <summary className="cursor-pointer text-xs text-ink-soft">عرض الأرقام</summary>
              <div className="mt-2 max-h-52 overflow-y-auto">
                <table className="w-full text-start">
                  <thead>
                    <tr className="text-ink-faint">
                      <th className="text-start font-normal">الجلسة</th>
                      {lines.map((l) => (
                        <th key={l.label} className="text-start font-normal">
                          {l.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {dates
                      .map((d, i) => (
                        <tr key={d} className="border-t border-rule">
                          <td className="py-1">{fmtDay(d)}</td>
                          {lines.map((l) => (
                            <td key={l.label} className="num">
                              {fmtPct(l.values[i])}
                            </td>
                          ))}
                        </tr>
                      ))
                      .reverse()}
                  </tbody>
                </table>
              </div>
            </details>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col border-t border-rule lg:border-s lg:border-t-0">
          <div className="flex items-center gap-2 px-3 pt-3 pb-2">
            <h2 className="flex-1 font-display text-lg">
              حسب الشخص <Info k="dash.people" />
            </h2>
            <button
              type="button"
              className="chip"
              aria-pressed={!byChange}
              onClick={() => setByChange(false)}
            >
              الأعلى
            </button>
            <button type="button" className="chip" aria-pressed={byChange} onClick={() => setByChange(true)}>
              الأكثر تراجعًا
            </button>
          </div>
          <ul className="max-h-[340px] overflow-y-auto overscroll-contain border-t border-rule lg:max-h-none lg:flex-[1_1_300px]">
            {people.map((x) => (
              <li key={x.id} className="border-b border-rule last:border-0">
                <button
                  type="button"
                  aria-pressed={x.id === who}
                  onClick={() => {
                    setWho(x.id === who ? null : x.id);
                    chart.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
                  }}
                  className={`flex min-h-11 w-full items-center gap-2 px-3 text-start ${x.id === who ? "bg-accent-soft" : "hover:bg-sheet-2"}`}
                >
                  <Avatar src={x.avatar} name={x.name} size={26} />
                  <span className="min-w-0 flex-1 truncate text-sm">{x.name}</span>
                  <Sparkline
                    values={x.points.map((v) => v[m])}
                    width={64}
                    height={22}
                    color={x.id === who ? "var(--accent)" : "var(--ink-faint)"}
                  />
                  <span className="num w-11 text-end text-sm font-semibold">{fmtPct(x.rates[m])}</span>
                  <span className="w-10 text-end">
                    <Delta value={x.delta} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}

/** Small moves are noise: shown only from 10 points up. */
function Delta({ value }: { value: number | null }) {
  if (value === null || Math.abs(value) < 10) return null;
  const up = value > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <span
      className="inline-flex items-center gap-0.5 text-xs"
      title={`آخر 4 جلسات مقارنة بمعدّل الفترة: ${up ? "ارتفاع" : "انخفاض"} ${Math.abs(value)} نقطة`}
    >
      <Icon size={12} weight="bold" color={up ? "var(--st-present)" : "var(--st-unexcused)"} />
      <span className="num">{Math.abs(value)}</span>
    </span>
  );
}
