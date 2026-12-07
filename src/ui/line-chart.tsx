"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { LocalDate } from "@/domain/time";
import { fmtDate, fmtDay, fmtPct } from "./format";

export interface Line {
  label: string;
  color: string;
  values: (number | null)[];
}

const H = 220;
const TOP = 12;
const BOTTOM = 26;
/** Room for the 0–100% ticks, on the start (right) side, and for the end values on the left. */
const START = 42;
const END = 46;
const y = (v: number) => TOP + (1 - v) * (H - TOP - BOTTOM);

/** Rates over time, oldest on the right. Hover, touch or arrow keys read any session. */
export function LineChart({ dates, lines, label }: { dates: LocalDate[]; lines: Line[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState<number | null>(null);
  const tip = useId();
  useEffect(() => {
    if (!box.current) return;
    const o = new ResizeObserver(([e]) => setW(e?.contentRect.width ?? 0));
    o.observe(box.current);
    return () => o.disconnect();
  }, []);

  const last = dates.length - 1;
  const x = (i: number) => w - START - (last ? i / last : 0.5) * (w - START - END);
  const active = at !== null && at <= last ? at : null;
  const move = (clientX: number) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const t = (w - START - (clientX - r.left)) / Math.max(1, w - START - END);
    setAt(Math.max(0, Math.min(last, Math.round(t * last))));
  };
  const ticks = [...new Set([0, Math.round(last / 2), last])];

  // End values, pushed apart when two lines finish close together.
  const ends = lines
    .map((l) => {
      const i = l.values.findLastIndex((v) => v !== null);
      return { l, i, v: l.values[i] ?? null };
    })
    .filter((e): e is typeof e & { v: number } => e.v !== null)
    .sort((a, b) => b.v - a.v);
  const labelY = ends.map((e) => y(e.v));
  for (let k = 1; k < labelY.length; k++)
    labelY[k] = Math.max(labelY[k] as number, (labelY[k - 1] as number) + 16);

  return (
    <div
      ref={box}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={active ?? last}
      aria-valuetext={`${fmtDate(dates[active ?? last] as string)}: ${lines
        .map((l) => `${l.label} ${fmtPct(l.values[active ?? last])}`)
        .join("، ")}`}
      tabIndex={0}
      className="relative touch-pan-y select-none"
      style={{ height: H }}
      onPointerMove={(e) => move(e.clientX)}
      onPointerDown={(e) => move(e.clientX)}
      onPointerLeave={() => setAt(null)}
      onBlur={() => setAt(null)}
      onKeyDown={(e) => {
        const by = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
        if (!by) return;
        e.preventDefault();
        setAt((i) => Math.max(0, Math.min(last, (i ?? last) + by)));
      }}
    >
      {w > 0 ? (
        <svg width={w} height={H} aria-hidden className="block" style={{ direction: "ltr" }}>
          {[0, 0.5, 1].map((v) => (
            <g key={v}>
              <line x1={END} x2={w - START} y1={y(v)} y2={y(v)} stroke="var(--rule)" />
              <text x={w} y={y(v) + 4} textAnchor="end" className="num fill-ink-faint text-[12px]">
                {v * 100}%
              </text>
            </g>
          ))}
          {ticks.map((i) => (
            <text
              key={i}
              x={x(i)}
              y={H - 6}
              textAnchor={last === 0 ? "middle" : i === 0 ? "end" : i === last ? "start" : "middle"}
              className="fill-ink-faint text-[12px]"
            >
              {fmtShort(dates[i] as string)}
            </text>
          ))}
          {active !== null ? (
            <line x1={x(active)} x2={x(active)} y1={TOP} y2={H - BOTTOM} stroke="var(--ink-faint)" />
          ) : null}
          {lines.map((l) => (
            <path
              key={l.label}
              d={path(l.values, x)}
              fill="none"
              stroke={l.color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              pathLength={1}
              className="motion-safe:animate-[line-draw_700ms_ease-out_both]"
              strokeDasharray="1"
            />
          ))}
          {ends.map((e, k) => (
            <g key={e.l.label}>
              <circle cx={x(e.i)} cy={y(e.v)} r="4" fill={e.l.color} stroke="var(--sheet)" strokeWidth="2" />
              <text
                x={x(e.i) - 9}
                y={(labelY[k] as number) + 4}
                textAnchor="end"
                className="num fill-ink text-[13px] font-semibold"
              >
                {Math.round(e.v * 100)}%
              </text>
            </g>
          ))}
          {active !== null
            ? lines.map((l) => {
                const v = l.values[active];
                return v === null || v === undefined ? null : (
                  <circle
                    key={l.label}
                    cx={x(active)}
                    cy={y(v)}
                    r="5"
                    fill={l.color}
                    stroke="var(--sheet)"
                    strokeWidth="2"
                  />
                );
              })
            : null}
        </svg>
      ) : null}
      {active !== null ? (
        <div
          id={tip}
          className="pointer-events-none absolute top-0 z-10 whitespace-nowrap rounded-[var(--radius-ctl)] bg-ink px-3 py-2 text-xs text-paper shadow-lg"
          style={x(active) > w / 2 ? { right: w - x(active) + 12 } : { left: x(active) + 12 }}
        >
          <div className="mb-1 opacity-75">{fmtDay(dates[active] as string)}</div>
          {lines.map((l) => (
            <div key={l.label} className="flex items-center gap-2">
              <span className="h-0.5 w-3 rounded-full" style={{ background: l.color }} />
              <b className="num text-sm">{fmtPct(l.values[active])}</b>
              <span className="opacity-75">{l.label}</span>
            </div>
          ))}
        </div>
      ) : null}
      <style>{"@keyframes line-draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}"}</style>
    </div>
  );
}

/** Isolated right-to-left run (RLI … PDI): the SVG itself is left-to-right. */
const fmtShort = (d: LocalDate) =>
  `${String.fromCharCode(0x2067)}${fmtDate(d, { day: "numeric", month: "short" })}${String.fromCharCode(0x2069)}`;

/** Gaps (no data) break the line instead of being bridged. */
function path(values: (number | null)[], x: (i: number) => number) {
  let d = "";
  let pen = false;
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    pen = true;
  });
  return d;
}
