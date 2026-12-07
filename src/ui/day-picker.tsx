"use client";

import { CalendarPlus } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { addExtraSessionAction, monthSessionsAction } from "@/app/actions/sessions";
import { compareDates, type LocalDate } from "@/domain/time";
import type { SessionStatus } from "@/server/db/schema";
import { fmtDate } from "./format";
import { MonthGrid } from "./month-grid";
import { Sheet } from "./sheet";

export interface PickerCouncil {
  id: string;
  name: string;
  today: LocalDate;
  defaultTime: string;
}

/** «أي يوم؟» — pick the day a session was held and go straight to its recording screen. */
export function DayPicker({ councils, current }: { councils: PickerCouncil[]; current?: LocalDate }) {
  const router = useRouter();
  const [id, setId] = useState(councils[0]?.id);
  const council = councils.find((c) => c.id === id) ?? councils[0];
  const [month, setMonth] = useState((current ?? council?.today ?? "").slice(0, 7));
  const [data, setData] = useState<{ key: string; byDay: Map<string, SessionStatus> } | null>(null);
  const [empty, setEmpty] = useState<LocalDate | null>(null);
  const [time, setTime] = useState(council?.defaultTime ?? "18:30");
  const [going, setGoing] = useState<LocalDate | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const key = `${council?.id}:${month}`;

  useEffect(() => {
    const [councilId, m] = key.split(":") as [string, string];
    let stale = false;
    monthSessionsAction(councilId, m)
      .then((r) => {
        if (stale) return;
        if (r.ok) setData({ key, byDay: new Map(r.data.map((s) => [s.localDate, s.status])) });
        setError(r.ok ? null : r.error);
      })
      .catch(() => !stale && setError("تعذّر الاتصال، أعد المحاولة"));
    return () => {
      stale = true;
    };
  }, [key]);

  if (!council) return null;
  const byDay = data?.key === key ? data.byDay : null;
  const open = (d: LocalDate) => {
    setGoing(d);
    start(() => router.push(`/app/m/${council.id}/s/${d}`));
  };

  return (
    <div>
      {councils.length > 1 ? (
        <div className="mb-3 flex flex-wrap gap-2">
          {councils.map((c) => (
            <button
              key={c.id}
              type="button"
              className="chip"
              aria-pressed={c.id === council.id}
              onClick={() => {
                setId(c.id);
                setTime(c.defaultTime);
                setEmpty(null);
              }}
            >
              {c.name}
            </button>
          ))}
        </div>
      ) : null}

      <MonthGrid
        month={month}
        max={council.today.slice(0, 7)}
        onMonth={(m) => {
          setMonth(m);
          setEmpty(null);
        }}
      >
        {(d) => {
          const st = byDay?.get(d);
          const future = compareDates(d, council.today) > 0;
          const held = st && st !== "cancelled";
          const label = future
            ? ""
            : st === "closed"
              ? "مسجّلة"
              : st === "cancelled"
                ? "ملغاة"
                : st
                  ? "بانتظار التسجيل"
                  : "لا جلسة";
          return (
            <button
              type="button"
              disabled={future || !byDay || pending || d === current}
              onClick={() => (st ? open(d) : setEmpty(d))}
              aria-label={`${fmtDate(d)} ${label}`}
              aria-current={d === current ? "date" : undefined}
              className={`flex h-11 flex-col items-center justify-center rounded-[var(--radius-ctl)] border text-sm transition-colors ${
                d === empty || d === current || d === going
                  ? "border-ink"
                  : d === council.today
                    ? "border-primary"
                    : "border-transparent"
              } ${future ? "text-ink-faint/60" : held ? "bg-sheet-2 font-semibold hover:bg-rule" : "hover:bg-sheet-2"}`}
            >
              <span className={`num leading-tight ${d === council.today ? "text-primary" : ""}`}>
                {Number(d.slice(8))}
              </span>
              <span
                className="mt-0.5 size-1.5 rounded-full"
                style={
                  future || !held
                    ? undefined
                    : st === "closed"
                      ? { background: "var(--primary)" }
                      : { border: "1.5px solid var(--accent)" }
                }
              />
            </button>
          );
        }}
      </MonthGrid>

      {empty ? (
        <form
          className="mt-3 animate-rise rounded-[var(--radius-ctl)] bg-accent-soft p-3"
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await addExtraSessionAction(council.id, empty, time).catch(() => null);
              if (r?.ok) open(empty);
              else setError(r?.error ?? "تعذّر الاتصال، أعد المحاولة");
            });
          }}
        >
          <p className="mb-2 text-sm">
            لا جلسة مبرمجة يوم <b>{fmtDate(empty)}</b>. هل انعقد المجلس؟
          </p>
          <div className="flex gap-2">
            <input
              type="time"
              dir="ltr"
              required
              className="field num w-36 shrink-0 px-2"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label="وقت البداية"
            />
            <button type="submit" className="btn btn-primary flex-1 px-3" disabled={pending}>
              نعم، سجّل الحضور
            </button>
          </div>
        </form>
      ) : (
        <ul className="mt-2 flex flex-wrap justify-center gap-x-4 text-xs text-ink-soft">
          <li className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-primary" /> مسجّلة
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-2 rounded-full border-[1.5px] border-accent" /> بانتظار التسجيل
          </li>
        </ul>
      )}
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </div>
  );
}

/** The same picker behind a button. */
export function DayPickerButton({
  council,
  current,
  className = "btn btn-primary",
  children,
}: {
  council: PickerCouncil;
  current?: LocalDate;
  className?: string;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children ?? (
          <>
            <CalendarPlus size={20} /> تسجيل جلسة
          </>
        )}
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="اختر يوم الجلسة">
        <DayPicker councils={[council]} current={current} />
      </Sheet>
    </>
  );
}
