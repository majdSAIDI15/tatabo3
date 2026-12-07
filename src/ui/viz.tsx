import type { CellStatus } from "@/domain/stats";
import { Avatar } from "./avatar";
import { fmtDay, fmtPct, pctNum } from "./format";
import { CELL } from "./labels";

/**
 * Hand-made SVG charts. Time runs right → left (RTL): the oldest session sits on the right.
 * Colour is never the only carrier: every chart has text values or titles.
 */

/** Three concentric rings — the three axes (حلقات): attendance, memorization, preparation. */
export function Rings({
  values,
  size = 132,
}: {
  values: { label: string; rate: number | null; color: string }[];
  size?: number;
}) {
  const stroke = size / 13;
  const gap = stroke * 0.45;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={values.map((v) => `${v.label} ${fmtPct(v.rate)}`).join("، ")}
    >
      {values.map((v, i) => {
        const r = size / 2 - stroke / 2 - i * (stroke + gap);
        const c = 2 * Math.PI * r;
        const p = Math.max(0, Math.min(1, v.rate ?? 0));
        return (
          <g key={v.label} transform={`rotate(-90 ${size / 2} ${size / 2})`}>
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--rule)" strokeWidth={stroke} />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={v.color}
              strokeWidth={stroke}
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={c * (1 - p)}
              style={
                {
                  "--c": c,
                  animation: "ring-draw 900ms cubic-bezier(0.22,1,0.36,1) both",
                  animationDelay: `${i * 120}ms`,
                } as React.CSSProperties
              }
            />
          </g>
        );
      })}
      <style>{"@keyframes ring-draw{from{stroke-dashoffset:var(--c)}}"}</style>
    </svg>
  );
}

/** Small trend line. Values oldest → newest; drawn right → left. */
export function Sparkline({
  values,
  width = 120,
  height = 32,
  color = "var(--primary)",
}: {
  values: (number | null)[];
  width?: number;
  height?: number;
  color?: string;
}) {
  const pts = values.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  if (pts.length < 2) return <svg width={width} height={height} aria-hidden />;
  const n = values.length - 1;
  const x = (i: number) => width - (i / n) * (width - 4) - 2;
  const y = (v: number) => height - 3 - v * (height - 6);
  const d = pts.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ");
  const last = pts[pts.length - 1] as { v: number; i: number };
  return (
    <svg width={width} height={height} aria-hidden className="overflow-visible">
      <path
        d={`${d} L${x(last.i)},${height} L${x(pts[0]?.i ?? 0)},${height} Z`}
        fill={color}
        opacity="0.08"
      />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.75"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      <circle cx={x(last.i)} cy={y(last.v)} r="2.75" fill={color} />
    </svg>
  );
}

/** One stacked bar for the status distribution (instead of a donut). */
export function StackBar({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div>
      <div
        className="flex h-3 overflow-hidden rounded-full bg-rule"
        role="img"
        aria-label={parts.map((p) => `${p.label} ${p.value}`).join("، ")}
      >
        {total > 0 &&
          parts.map((p) => (
            <div
              key={p.label}
              style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
              className="h-full transition-[width] duration-700"
            />
          ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-soft">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className="inline-block size-2.5 rounded-sm" style={{ background: p.color }} />
            {p.label} <span className="num font-semibold text-ink">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Small status dot / glyph for a session cell. */
export function StatusDot({ status, size = 12 }: { status: CellStatus; size?: number }) {
  const meta = CELL[status];
  if (status === "cancelled")
    return (
      <span
        title={meta.label}
        className="inline-block rounded-full border border-rule"
        style={{ width: size, height: size }}
      />
    );
  if (status === "unrecorded")
    return (
      <span
        title={meta.label}
        className="inline-block rounded-full border border-dashed border-none"
        style={{ width: size, height: size, borderColor: "var(--st-none)" }}
      />
    );
  const hollow = status === "absent_excused";
  return (
    <span
      title={meta.label}
      className="inline-block rounded-full"
      style={{
        width: size,
        height: size,
        background: hollow ? "transparent" : meta.color,
        border: `2px solid ${meta.color}`,
      }}
    />
  );
}

/** Members × sessions attendance heatmap (cahier §3.6). */
export function Heatmap({
  rows,
  sessions,
}: {
  rows: { id: string; name: string; avatar?: string | null; cells: Map<string, CellStatus> }[];
  sessions: { id: string; localDate: string }[];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate" style={{ borderSpacing: "3px" }}>
        <thead>
          <tr>
            <th className="sticky start-0 bg-sheet" />
            {sessions.map((s) => (
              <th key={s.id} className="eyebrow num px-0.5 font-normal" title={fmtDay(s.localDate)}>
                {s.localDate.slice(8)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={r.id}>
              <th
                scope="row"
                className="sticky start-0 max-w-40 bg-sheet pe-2 text-start text-sm font-normal"
              >
                <span className="flex items-center gap-1.5">
                  <Avatar src={r.avatar} name={r.name} size={20} />
                  <span className="truncate">{r.name}</span>
                </span>
              </th>
              {sessions.map((s, ci) => {
                const st = r.cells.get(s.id) ?? "not_member";
                const meta = CELL[st];
                return (
                  <td key={s.id} className="p-0">
                    <div
                      title={`${r.name} — ${fmtDay(s.localDate)}: ${meta.label}`}
                      className="mx-auto size-5 rounded-[4px] motion-safe:animate-[fade-in_400ms_both]"
                      style={{
                        animationDelay: `${(ri + ci) * 18}ms`,
                        background:
                          st === "absent_excused" ||
                          st === "unrecorded" ||
                          st === "cancelled" ||
                          st === "not_member"
                            ? "transparent"
                            : meta.color,
                        border:
                          st === "absent_excused"
                            ? `2px solid ${meta.color}`
                            : st === "unrecorded"
                              ? "1.5px dashed var(--st-none)"
                              : st === "cancelled"
                                ? "1px solid var(--rule)"
                                : st === "not_member"
                                  ? "none"
                                  : "none",
                      }}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  children,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col justify-between gap-2 p-4">
      <div className="eyebrow">{label}</div>
      <div className="flex items-end justify-between gap-3">
        <div className="num font-display text-3xl leading-none">{value}</div>
        {children}
      </div>
      {hint ? <div className="text-xs text-ink-soft">{hint}</div> : null}
    </div>
  );
}

export function Meter({ rate, color = "var(--primary)" }: { rate: number | null; color?: string }) {
  const p = pctNum(rate) ?? 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-rule" aria-hidden>
      <div
        className="h-full rounded-full transition-[width] duration-700"
        style={{ width: `${p}%`, background: color }}
      />
    </div>
  );
}
