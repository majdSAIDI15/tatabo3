"use client";

import { CalendarBlank, CheckCircle, Clock, LockSimple, XCircle } from "@phosphor-icons/react/dist/ssr";
import { useOptimistic, useState, useTransition } from "react";
import { ownRecordAction } from "@/app/actions/member";
import { type FieldSources, selfLocks } from "@/domain/self-entry";
import { compareDates, type LocalDate } from "@/domain/time";
import type { AbsenceReason } from "@/server/db/schema";
import type { RecordPatch } from "@/server/services/sessions";
import { fmtDate } from "@/ui/format";
import { Info } from "@/ui/info";
import { CELL, MEMO, PREP, REASONS } from "@/ui/labels";
import { MonthGrid } from "@/ui/month-grid";
import { Sheet } from "@/ui/sheet";

export interface OwnRecord extends FieldSources {
  lateMinutes: number | null;
  absenceExcused: boolean | null;
  absenceReason: AbsenceReason | null;
}

export interface OwnSession {
  id: string;
  localDate: LocalDate;
  startTime: string;
  memorizationEnabled: boolean;
  preparationEnabled: boolean;
  record: OwnRecord | null;
}

const EMPTY: OwnRecord = {
  attendance: null,
  attendanceSource: null,
  lateMinutes: null,
  absenceExcused: null,
  absenceReason: null,
  memorization: null,
  memorizationSource: null,
  preparation: null,
  preparationSource: null,
};

const ATT = [
  { v: "present", label: "حاضر", color: "var(--st-present)", Icon: CheckCircle },
  { v: "late", label: "متأخر", color: "var(--st-late)", Icon: Clock },
  { v: "absent", label: "غائب", color: "var(--st-unexcused)", Icon: XCircle },
] as const;

/** What the server will answer, shown at once. */
function apply(r: OwnRecord, p: RecordPatch): OwnRecord {
  if (p.kind === "memorization") return { ...r, memorization: p.value, memorizationSource: "member" };
  if (p.kind === "preparation") return { ...r, preparation: p.value, preparationSource: "member" };
  const attended = p.attendance === "present" || p.attendance === "late";
  return {
    ...r,
    attendance: p.attendance,
    attendanceSource: "member",
    lateMinutes: p.lateMinutes ?? null,
    absenceExcused: p.absenceExcused ?? null,
    absenceReason: p.absenceReason ?? null,
    memorization: attended ? r.memorization : null,
    preparation: attended ? r.preparation : null,
  };
}

/** The member records themselves. `sessions`: today's and past ones, newest first. */
export function SelfEntry({ sessions, today }: { sessions: OwnSession[]; today: LocalDate }) {
  const [id, setId] = useState(sessions[0]?.id);
  const session = sessions.find((s) => s.id === id) ?? sessions[0];
  const [picking, setPicking] = useState(false);
  const [month, setMonth] = useState((session?.localDate ?? today).slice(0, 7));
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const [edits, edit] = useOptimistic(
    {} as Record<string, OwnRecord>,
    (all, e: { session: OwnSession; patch: RecordPatch }) => ({
      ...all,
      [e.session.id]: apply(all[e.session.id] ?? e.session.record ?? EMPTY, e.patch),
    }),
  );

  if (!session)
    return (
      <p className="card p-4 text-center text-sm text-ink-soft">
        ستسجّل حضورك هنا ابتداءً من أول جلسة يحدّدها المسؤول.
      </p>
    );

  const recordOf = (s: OwnSession) => edits[s.id] ?? s.record ?? EMPTY;
  const r = recordOf(session);
  const locks = selfLocks(r);
  const attended = r.attendance === "present" || r.attendance === "late";
  const save = (patch: RecordPatch) => {
    setError(null);
    navigator.vibrate?.(8);
    start(async () => {
      edit({ session, patch });
      const res = await ownRecordAction(session.id, patch).catch(() => null);
      if (!res?.ok) setError(res?.error ?? "لم يُحفظ — تحقّق من الاتصال");
    });
  };
  const byDay = new Map(sessions.map((s) => [s.localDate, s]));

  return (
    <section className="card p-4 animate-rise">
      <div className="mb-3 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">
            {session.localDate === today ? "جلسة اليوم" : "جلسة"} <Info k="self.entry" />
          </p>
          <h2 className="font-display text-lg leading-snug">
            {fmtDate(session.localDate)}{" "}
            <span className="ltr num text-sm text-ink-faint">{session.startTime}</span>
          </h2>
        </div>
        <button type="button" className="btn btn-ghost px-3 text-sm" onClick={() => setPicking(true)}>
          <CalendarBlank size={18} /> يوم آخر
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {ATT.map((a) => (
          <Choice
            key={a.v}
            on={r.attendance === a.v}
            locked={locks.attendance}
            color={a.color}
            className="h-14"
            onClick={() => r.attendance !== a.v && save({ kind: "attendance", attendance: a.v })}
          >
            <a.Icon size={22} weight={r.attendance === a.v ? "fill" : "regular"} /> {a.label}
          </Choice>
        ))}
      </div>

      {r.attendance === "late" && !locks.attendance ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-ink-soft">كم دقيقة؟</span>
          {[5, 10, 15, 20, 30].map((m) => (
            <button
              key={m}
              type="button"
              className="chip num min-h-10"
              aria-pressed={r.lateMinutes === m}
              onClick={() => save({ kind: "attendance", attendance: "late", lateMinutes: m })}
            >
              {m}
            </button>
          ))}
        </div>
      ) : null}
      {r.attendance === "absent" && !locks.attendance ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-ink-soft">العذر (اختياري)</span>
          {(Object.keys(REASONS) as AbsenceReason[]).map((k) => {
            const on = r.absenceReason === k;
            return (
              <button
                key={k}
                type="button"
                className="chip min-h-10"
                aria-pressed={on}
                onClick={() =>
                  save({
                    kind: "attendance",
                    attendance: "absent",
                    absenceExcused: !on,
                    absenceReason: on ? null : k,
                  })
                }
              >
                {REASONS[k]}
              </button>
            );
          })}
        </div>
      ) : null}

      {attended && session.memorizationEnabled ? (
        <Row label="الحفظ">
          {(["mastered", "needs_review", "not_memorized"] as const).map((v) => (
            <Choice
              key={v}
              on={r.memorization === v}
              locked={locks.memorization}
              color="var(--primary)"
              onClick={() => save({ kind: "memorization", value: r.memorization === v ? null : v })}
            >
              {MEMO[v].short}
            </Choice>
          ))}
        </Row>
      ) : null}
      {attended && session.preparationEnabled ? (
        <Row label="التحضير">
          {(["prepared", "not_prepared"] as const).map((v) => (
            <Choice
              key={v}
              on={r.preparation === v}
              locked={locks.preparation}
              color="var(--primary)"
              onClick={() => save({ kind: "preparation", value: r.preparation === v ? null : v })}
            >
              {PREP[v].label}
            </Choice>
          ))}
        </Row>
      ) : null}

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      ) : locks.attendance || locks.memorization || locks.preparation ? (
        <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-faint">
          <LockSimple size={14} /> ما سجّله المسؤول لا يعدّله غيره.
        </p>
      ) : null}

      <Sheet open={picking} onOpenChange={setPicking} title="اختر الجلسة">
        <MonthGrid month={month} max={today.slice(0, 7)} onMonth={setMonth}>
          {(d) => {
            const s = byDay.get(d);
            const a = s ? recordOf(s).attendance : null;
            const color = a ? (a === "absent" ? "var(--st-unexcused)" : CELL[a].color) : null;
            return (
              <button
                type="button"
                disabled={!s || compareDates(d, today) > 0}
                aria-label={`${fmtDate(d)} ${a ? CELL[a === "absent" ? "absent_unexcused" : a].label : s ? "غير مسجّلة" : ""}`}
                aria-current={d === session.localDate ? "date" : undefined}
                onClick={() => {
                  setId(s?.id);
                  setError(null);
                  setPicking(false);
                }}
                className={`flex h-11 flex-col items-center justify-center rounded-[var(--radius-ctl)] border text-sm ${
                  d === session.localDate ? "border-ink" : "border-transparent"
                } ${s ? "bg-sheet-2 font-semibold hover:bg-rule" : "text-ink-faint/60"}`}
              >
                <span className="num leading-tight">{Number(d.slice(8))}</span>
                <span
                  className="mt-0.5 size-1.5 rounded-full"
                  style={
                    s ? (color ? { background: color } : { border: "1.5px solid var(--accent)" }) : undefined
                  }
                />
              </button>
            );
          }}
        </MonthGrid>
        <ul className="mt-2 flex flex-wrap justify-center gap-x-4 text-xs text-ink-soft">
          {ATT.map((a) => (
            <li key={a.v} className="flex items-center gap-1.5">
              <span className="size-2 rounded-full" style={{ background: a.color }} /> {a.label}
            </li>
          ))}
          <li className="flex items-center gap-1.5">
            <span className="size-2 rounded-full border-[1.5px] border-accent" /> لم تُسجَّل
          </li>
        </ul>
      </Sheet>
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <fieldset className="mt-3 min-w-0 animate-rise">
      <legend className="mb-1 text-xs text-ink-soft">{label}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-2">{children}</div>
    </fieldset>
  );
}

/** Locked choices stay readable: only the one that was picked keeps its colour. */
function Choice(p: {
  on: boolean;
  locked: boolean;
  color: string;
  className?: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={p.on}
      disabled={p.locked}
      onClick={p.onClick}
      className={`ink-btn flex min-h-11 items-center justify-center gap-1.5 rounded-[var(--radius-ctl)] border border-rule px-1 text-sm font-semibold ${p.locked && !p.on ? "opacity-40" : ""} ${p.className ?? ""}`}
      style={{ "--ink-color": p.color } as React.CSSProperties}
    >
      {p.children}
    </button>
  );
}
