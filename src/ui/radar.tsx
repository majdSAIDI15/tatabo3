import type { RadarAxis } from "@/domain/radar";
import { fmtPct } from "./format";

/**
 * The member's stats as a polygon (an hexagon with all modules on), like a spider chart: one axis per measure,
 * 0 at the centre, 100% on the outer ring. Hand-made SVG; values are written next to each axis, never colour only.
 */
export function Radar({
  axes,
  size = 300,
  color = "var(--primary)",
  label,
}: {
  axes: RadarAxis[];
  size?: number;
  color?: string;
  label?: string;
}) {
  const n = axes.length;
  const pad = 58;
  const R = size / 2 - pad;
  const c = size / 2;
  const at = (i: number, r: number) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return [c + r * Math.cos(a), c + r * Math.sin(a)] as const;
  };
  const poly = (r: (i: number) => number) =>
    axes
      .map((_, i) =>
        at(i, r(i))
          .map((v) => v.toFixed(1))
          .join(","),
      )
      .join(" ");
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width="100%"
      style={{ maxWidth: size, direction: "ltr" }}
      role="img"
      aria-label={label ?? axes.map((a) => `${a.label} ${fmtPct(a.value)}`).join("، ")}
      className="mx-auto block overflow-visible"
    >
      {[0.2, 0.4, 0.6, 0.8, 1].map((k) => (
        <polygon
          key={k}
          points={poly(() => R * k)}
          fill="none"
          stroke="var(--rule)"
          strokeWidth={k === 1 ? 1.5 : 1}
        />
      ))}
      {axes.map((a, i) => {
        const [x, y] = at(i, R);
        return <line key={a.key} x1={c} y1={c} x2={x} y2={y} stroke="var(--rule)" />;
      })}
      <g
        style={{
          transformOrigin: `${c}px ${c}px`,
          animation: "radar-in 750ms cubic-bezier(0.22,1,0.36,1) both",
        }}
      >
        <polygon
          points={poly((i) => R * Math.max(0.02, axes[i]?.value ?? 0))}
          fill={color}
          fillOpacity="0.22"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        {axes.map((a, i) => {
          const [x, y] = at(i, R * Math.max(0.02, a.value ?? 0));
          return (
            <circle key={a.key} cx={x} cy={y} r="4" fill={color} stroke="var(--sheet)" strokeWidth="2" />
          );
        })}
      </g>
      {axes.map((a, i) => {
        const [x, y] = at(i, R + 18);
        const anchor = Math.abs(x - c) < 6 ? "middle" : x > c ? "start" : "end";
        const dy = y < c - R * 0.6 ? -6 : y > c + R * 0.6 ? 14 : 0;
        return (
          <text key={a.key} x={x} y={y + dy} textAnchor={anchor} className="fill-ink-soft text-[13px]">
            <title>{a.hint}</title>
            <tspan x={x} dy="0">
              {a.label}
            </tspan>
            <tspan x={x} dy="16" className="num fill-ink text-[15px] font-semibold">
              {a.value === null ? "—" : `${Math.round(a.value * 100)}%`}
            </tspan>
          </text>
        );
      })}
      <style>{"@keyframes radar-in{from{transform:scale(.15);opacity:0}}"}</style>
    </svg>
  );
}

/** One colour per council on the card, in a fixed order (identity, not rank). */
export const COUNCIL_COLORS = [
  "var(--primary)",
  "var(--lapis)",
  "var(--accent)",
  "var(--st-unexcused)",
] as const;
