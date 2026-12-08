"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addExtraSessionAction, sessionActionAction } from "@/app/actions/sessions";
import type { SessionStatus } from "@/server/db/schema";
import { fmtDate } from "@/ui/format";
import { Info } from "@/ui/info";
import { SESSION_STATUS } from "@/ui/labels";
import { MonthGrid } from "@/ui/month-grid";
import { Sheet } from "@/ui/sheet";

interface S {
  id: string;
  localDate: string;
  startLocalTime: string;
  status: SessionStatus;
  kind: "scheduled" | "extra";
  isHoliday: boolean;
  cancelReason: string | null;
}

export function Calendar(p: {
  councilId: string;
  /** "YYYY-MM" */
  month: string;
  today: string;
  defaultTime: string;
  canManage: boolean;
  sessions: S[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [time, setTime] = useState(p.defaultTime);

  const byDate = new Map(p.sessions.map((s) => [s.localDate, s]));
  const sel = selected ? byDate.get(selected) : undefined;

  const act = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "خطأ");
      else {
        setError(null);
        setSelected(null);
        router.refresh();
      }
    });

  const counts: Record<string, number> = {};
  for (const s of p.sessions) counts[s.status] = (counts[s.status] ?? 0) + 1;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_240px]">
      <section className="card p-4">
        <MonthGrid month={p.month} onMonth={(m) => router.push(`?month=${m}`, { scroll: false })}>
          {(d) => {
            const s = byDate.get(d);
            const isToday = d === p.today;
            const st = s ? SESSION_STATUS[s.status] : null;
            return (
              <button
                type="button"
                aria-label={`${fmtDate(d)}${st ? ` — ${st.label}` : ""}`}
                onClick={() => {
                  setSelected(d);
                  setError(null);
                }}
                className={`relative flex aspect-square flex-col items-center justify-center rounded-[var(--radius-ctl)] border text-sm transition-colors sm:aspect-[4/3] ${
                  isToday ? "border-primary" : "border-transparent"
                } ${s ? "bg-sheet-2 hover:bg-rule" : "hover:bg-sheet-2"}`}
              >
                <span className={`num ${isToday ? "font-bold text-primary" : ""}`}>{Number(d.slice(8))}</span>
                {s && st ? (
                  <span
                    className="mt-1 h-1.5 w-6 rounded-full"
                    style={{
                      background: s.status === "cancelled" ? "transparent" : st.tone,
                      border: s.status === "cancelled" ? `1.5px solid ${st.tone}` : undefined,
                    }}
                    title={st.label}
                  />
                ) : null}
                {s?.kind === "extra" ? (
                  <span
                    className="absolute top-1 end-1 size-1.5 rounded-full bg-lapis"
                    title="جلسة استثنائية"
                  />
                ) : null}
              </button>
            );
          }}
        </MonthGrid>
      </section>

      <aside className="card h-fit p-4 text-sm">
        <h3 className="mb-2 font-semibold">
          هذا الشهر <Info k="cal.legend" />
        </h3>
        <ul className="space-y-1.5">
          {(Object.keys(SESSION_STATUS) as SessionStatus[]).map((k) => (
            <li key={k} className="flex items-center gap-2">
              <span className="h-1.5 w-5 rounded-full" style={{ background: SESSION_STATUS[k].tone }} />
              <span className="flex-1">{SESSION_STATUS[k].label}</span>
              <span className="num font-semibold">{counts[k] ?? 0}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-ink-faint">
          جلسة واحدة على الأكثر في اليوم. الجلسات الملغاة والعطل لا تُحتسب.
        </p>
      </aside>

      <Sheet
        open={!!selected}
        onOpenChange={(o) => !o && setSelected(null)}
        title={selected ? fmtDate(selected) : ""}
      >
        {selected && sel ? (
          <div className="space-y-4">
            <p>
              <span className="ltr num">{sel.startLocalTime}</span> ·{" "}
              <span style={{ color: SESSION_STATUS[sel.status].tone }}>
                {SESSION_STATUS[sel.status].label}
              </span>
              {sel.kind === "extra" ? " · استثنائية" : ""}
              {sel.isHoliday ? " · عطلة" : ""}
            </p>
            {sel.cancelReason ? <p className="text-ink-soft">السبب: {sel.cancelReason}</p> : null}
            <Link href={`/app/m/${p.councilId}/s/${sel.localDate}`} className="btn btn-primary w-full">
              {sel.status === "closed" ? "عرض السجل" : "فتح شاشة التسجيل"}
            </Link>
            {p.canManage &&
            (sel.status === "scheduled" || sel.status === "open" || sel.status === "pending") ? (
              <div className="space-y-2 border-t border-rule pt-4">
                <input
                  className="field"
                  placeholder="سبب الإلغاء (اختياري)"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    className="btn btn-ghost flex-1"
                    onClick={() => act(() => sessionActionAction(p.councilId, sel.id, "cancel", { reason }))}
                  >
                    إلغاء الجلسة
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    className="btn btn-ghost flex-1"
                    onClick={() =>
                      act(() =>
                        sessionActionAction(p.councilId, sel.id, "cancel", {
                          reason: reason || "عطلة",
                          isHoliday: true,
                        }),
                      )
                    }
                  >
                    تصنيفها عطلة
                  </button>
                  <Info k="cal.holiday" className="self-center" />
                </div>
              </div>
            ) : null}
            {p.canManage && sel.status === "cancelled" ? (
              <button
                type="button"
                disabled={pending}
                className="btn btn-ghost w-full"
                onClick={() => act(() => sessionActionAction(p.councilId, sel.id, "uncancel"))}
              >
                التراجع عن الإلغاء
              </button>
            ) : null}
            {p.canManage && sel.status === "closed" ? (
              <button
                type="button"
                disabled={pending}
                className="btn btn-ghost w-full"
                onClick={() => act(() => sessionActionAction(p.councilId, sel.id, "reopen"))}
              >
                إعادة فتح للتعديل
              </button>
            ) : null}
            {error ? <p className="text-danger">{error}</p> : null}
          </div>
        ) : selected ? (
          <div className="space-y-3">
            <p className="text-ink-soft">لا توجد جلسة في هذا اليوم.</p>
            {p.canManage ? (
              <div className="flex gap-2">
                <input
                  type="time"
                  dir="ltr"
                  className="field num w-32"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                />
                <button
                  type="button"
                  disabled={pending}
                  className="btn btn-primary flex-1"
                  onClick={() => act(() => addExtraSessionAction(p.councilId, selected, time))}
                >
                  إضافة جلسة استثنائية
                </button>
                <Info k="cal.extra" className="self-center" />
              </div>
            ) : null}
            {error ? <p className="text-danger">{error}</p> : null}
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
