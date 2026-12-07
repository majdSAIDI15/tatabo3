"use client";

import {
  ArrowRight,
  CalendarBlank,
  CheckCircle,
  Clock,
  MagnifyingGlass,
  NotePencil,
  X,
  XCircle,
} from "@phosphor-icons/react/dist/ssr";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { backdateMembersAction } from "@/app/actions/members";
import { sessionActionAction } from "@/app/actions/sessions";
import { matchesSearch } from "@/domain/arabic";
import { classifyArrival } from "@/domain/attendance-rules";
import type { AbsenceReason, Attendance, Memorization, Preparation, SessionStatus } from "@/server/db/schema";
import { Avatar } from "@/ui/avatar";
import { DayPickerButton } from "@/ui/day-picker";
import { fmtDate, fmtHijri } from "@/ui/format";
import { Info } from "@/ui/info";
import { MEMO, REASONS, SESSION_STATUS } from "@/ui/labels";
import { Star } from "@/ui/ornament";
import { OfflineBanner, useOnline } from "@/ui/pwa";
import { Sheet } from "@/ui/sheet";
import { ToastProvider, useToast } from "@/ui/toast";

export interface Rec {
  membershipId: string;
  attendance: Attendance | null;
  attendanceSource: "manual" | "auto" | "member" | null;
  arrivalTime: string | null;
  lateMinutes: number | null;
  earlyMinutes: number | null;
  absenceExcused: boolean | null;
  absenceReason: AbsenceReason | null;
  absenceNote: string | null;
  memorization: Memorization | null;
  preparation: Preparation | null;
  version: number;
  updatedBy: string | null;
}

export interface RecorderProps {
  councilId: string;
  councilName: string;
  lateThresholdMin: number;
  session: {
    id: string;
    localDate: string;
    startLocalTime: string;
    status: SessionStatus;
    memorizationEnabled: boolean;
    preparationEnabled: boolean;
  };
  members: { id: string; name: string; avatar: string | null }[];
  /** Active members whose join date is after this session. */
  later: { id: string; name: string }[];
  today: string;
  defaultTime: string;
  records: Rec[];
  version: number;
  editable: boolean;
  isFuture: boolean;
  me: { id: string };
  staffNames: Record<string, string>;
}

type Patch =
  | {
      kind: "attendance";
      attendance: Attendance | null;
      arrivalTime?: string | null;
      lateMinutes?: number | null;
      absenceExcused?: boolean | null;
      absenceReason?: AbsenceReason | null;
      absenceNote?: string | null;
    }
  | { kind: "memorization"; value: Memorization | null }
  | { kind: "preparation"; value: Preparation | null };

const empty = (membershipId: string): Rec => ({
  membershipId,
  attendance: null,
  attendanceSource: null,
  arrivalTime: null,
  lateMinutes: null,
  earlyMinutes: null,
  absenceExcused: null,
  absenceReason: null,
  absenceNote: null,
  memorization: null,
  preparation: null,
  version: 0,
  updatedBy: null,
});

const toMin = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};

/** Client mirror of the server rules, for instant (optimistic) feedback. The server stays the authority. */
function optimistic(r: Rec, p: Patch, start: string, threshold: number): Rec {
  if (p.kind === "memorization") return { ...r, memorization: p.value };
  if (p.kind === "preparation") return { ...r, preparation: p.value };
  const base = {
    ...r,
    arrivalTime: null,
    lateMinutes: null,
    earlyMinutes: null,
    absenceExcused: null,
    absenceReason: null,
    absenceNote: null,
  };
  if (p.attendance === null) return { ...base, attendance: null, memorization: null, preparation: null };
  if (p.attendance === "absent")
    return {
      ...base,
      attendance: "absent",
      absenceExcused: p.absenceExcused ?? false,
      absenceReason: p.absenceReason ?? null,
      absenceNote: p.absenceNote ?? null,
      memorization: null,
      preparation: null,
    };
  if (p.attendance === "late") {
    const lm = p.lateMinutes ?? (p.arrivalTime ? Math.max(0, toMin(p.arrivalTime) - toMin(start)) : null);
    return { ...base, attendance: "late", lateMinutes: lm, arrivalTime: p.arrivalTime ?? null };
  }
  if (p.arrivalTime) {
    const c = classifyArrival(start, p.arrivalTime, threshold);
    return c.attendance === "late"
      ? { ...base, attendance: "late", arrivalTime: p.arrivalTime, lateMinutes: c.lateMinutes }
      : { ...base, attendance: "present", arrivalTime: p.arrivalTime, earlyMinutes: c.earlyMinutes };
  }
  return { ...base, attendance: "present" };
}

const railOf = (r: Rec) =>
  !r.attendance
    ? "none"
    : r.attendance === "present"
      ? "var(--st-present)"
      : r.attendance === "late"
        ? "var(--st-late)"
        : r.absenceExcused
          ? "var(--st-excused)"
          : "var(--st-unexcused)";

const vibrate = () => navigator.vibrate?.(8);

function inkOrigin(e: React.PointerEvent<HTMLButtonElement>) {
  const b = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--ink-x", `${e.clientX - b.left}px`);
  e.currentTarget.style.setProperty("--ink-y", `${e.clientY - b.top}px`);
}

export function Recorder(props: RecorderProps) {
  return (
    <ToastProvider>
      <RecorderInner {...props} />
    </ToastProvider>
  );
}

function RecorderInner(props: RecorderProps) {
  const { session, members, lateThresholdMin } = props;
  const router = useRouter();
  const toast = useToast();
  const online = useOnline();
  const [records, setRecords] = useState(() => new Map(props.records.map((r) => [r.membershipId, r])));
  const [status, setStatus] = useState<SessionStatus>(session.status);
  const [saving, setSaving] = useState<Record<string, "saving" | "saved" | "error">>({});
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [onlyUnrecorded, setOnlyUnrecorded] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const [closing, setClosing] = useState(false);
  const [sealed, setSealed] = useState(false);
  const version = useRef(props.version);
  const pending = useRef(new Map<string, number>());
  const searchRef = useRef<HTMLInputElement>(null);

  const editable = props.editable && status !== "closed" && status !== "cancelled";
  const canTap = editable && online;

  const get = useCallback((id: string) => records.get(id) ?? empty(id), [records]);

  /* ───── polling for other moderators' changes ───── */
  useEffect(() => {
    if (!props.editable) return;
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/sessions/${session.id}/changes?since=${version.current}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        window.dispatchEvent(new Event("majlis:network-ok"));
        const data = (await res.json()) as {
          session: { status: SessionStatus };
          records: Rec[];
          version: number;
        };
        if (stop) return;
        version.current = data.version;
        setStatus(data.session.status);
        if (data.records.length) {
          const fromOthers: string[] = [];
          setRecords((prev) => {
            const next = new Map(prev);
            for (const r of data.records) {
              if (pending.current.get(r.membershipId)) continue; // never overwrite a local edit in flight
              const old = prev.get(r.membershipId);
              if (!old || old.version < r.version) {
                next.set(r.membershipId, r);
                if (r.updatedBy && r.updatedBy !== props.me.id) fromOthers.push(r.membershipId);
              }
            }
            return next;
          });
          if (fromOthers.length) {
            setFlash(new Set(fromOthers));
            setTimeout(() => setFlash(new Set()), 900);
          }
        }
      } catch {
        window.dispatchEvent(new Event("majlis:network-fail"));
      }
    };
    const t = setInterval(tick, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [props.editable, props.me.id, session.id]);

  /* ───── one tap = one saved field group ───── */
  const save = useCallback(
    async (membershipId: string, patch: Patch) => {
      if (!canTap) return;
      vibrate();
      const before = get(membershipId);
      setRecords((m) =>
        new Map(m).set(membershipId, optimistic(before, patch, session.startLocalTime, lateThresholdMin)),
      );
      setSaving((s) => ({ ...s, [membershipId]: "saving" }));
      pending.current.set(membershipId, (pending.current.get(membershipId) ?? 0) + 1);
      if (status === "scheduled" || status === "pending") setStatus("open");
      try {
        const res = await fetch(`/api/sessions/${session.id}/record`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ membershipId, patch }),
        });
        const data = await res.json();
        if (!res.ok) {
          setRecords((m) => new Map(m).set(membershipId, data.current ?? before));
          setSaving((s) => ({ ...s, [membershipId]: "error" }));
          toast({ text: data.error ?? "تعذّر الحفظ", tone: "error" });
          return;
        }
        window.dispatchEvent(new Event("majlis:network-ok"));
        setRecords((m) => new Map(m).set(membershipId, data as Rec));
        version.current = Math.max(version.current, (data as Rec).version);
        setSaving((s) => ({ ...s, [membershipId]: "saved" }));
      } catch {
        // No silent offline queue: revert and say so (cahier §5).
        setRecords((m) => new Map(m).set(membershipId, before));
        setSaving((s) => ({ ...s, [membershipId]: "error" }));
        window.dispatchEvent(new Event("majlis:network-fail"));
        toast({ text: "لم يُحفظ التعديل — تحقّق من الاتصال", tone: "error" });
      } finally {
        pending.current.set(membershipId, (pending.current.get(membershipId) ?? 1) - 1);
      }
    },
    [canTap, get, lateThresholdMin, session.id, session.startLocalTime, status, toast],
  );

  const bulk = useCallback(
    async (op: "all_present" | "all_prepared" | "undo_all_present", ids?: string[]) => {
      if (!canTap) return;
      vibrate();
      try {
        const res = await fetch(`/api/sessions/${session.id}/bulk`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ op, ids }),
        });
        const data = await res.json();
        if (!res.ok) return toast({ text: data.error, tone: "error" });
        const changes = await (
          await fetch(`/api/sessions/${session.id}/changes?since=0`, { cache: "no-store" })
        ).json();
        setRecords(new Map((changes.records as Rec[]).map((r) => [r.membershipId, r])));
        version.current = changes.version;
        setStatus(changes.session.status);
        if (op === "all_present" && data.ids.length) {
          setFlash(new Set(data.ids as string[]));
          setTimeout(() => setFlash(new Set()), 900);
          toast(
            {
              text: `سُجّل ${data.ids.length} حاضرين`,
              tone: "info",
              action: { label: "تراجع", run: () => bulk("undo_all_present", data.ids) },
            },
            6000,
          );
        } else if (op === "all_prepared") toast({ text: `سُجّل ${data.ids.length} محضّرين`, tone: "info" });
      } catch {
        window.dispatchEvent(new Event("majlis:network-fail"));
        toast({ text: "تعذّر الاتصال", tone: "error" });
      }
    },
    [canTap, session.id, toast],
  );

  /* ───── derived ───── */
  const counts = useMemo(() => {
    let present = 0;
    let late = 0;
    let absent = 0;
    for (const m of members) {
      const a = get(m.id).attendance;
      if (a === "present") present++;
      else if (a === "late") late++;
      else if (a === "absent") absent++;
    }
    const recorded = present + late + absent;
    return {
      present,
      late,
      absent,
      rest: members.length - recorded,
      rate: recorded ? Math.round(((present + late) / recorded) * 100) : null,
    };
  }, [members, get]);

  const visible = useMemo(
    () => members.filter((m) => matchesSearch(m.name, query) && (!onlyUnrecorded || !get(m.id).attendance)),
    [members, query, onlyUnrecorded, get],
  );

  /* ───── keyboard (desktop) ───── */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "TEXTAREA") {
        if (e.key === "Escape") (target as HTMLInputElement).blur();
        return;
      }
      if (e.key === "/") {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      const m = visible[focus];
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setFocus((f) => Math.min(visible.length - 1, f + 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setFocus((f) => Math.max(0, f - 1));
      }
      if (!m || !canTap) return;
      const keyMap: Record<string, Patch> = {
        "1": { kind: "attendance", attendance: "present" },
        "2": { kind: "attendance", attendance: "late" },
        "3": { kind: "attendance", attendance: "absent" },
        ...(session.memorizationEnabled
          ? {
              "4": { kind: "memorization", value: "mastered" },
              "5": { kind: "memorization", value: "needs_review" },
              "6": { kind: "memorization", value: "not_memorized" },
            }
          : {}),
        ...(session.preparationEnabled
          ? {
              "7": { kind: "preparation", value: "prepared" },
              "8": { kind: "preparation", value: "not_prepared" },
            }
          : {}),
      } as Record<string, Patch>;
      const p = keyMap[e.key];
      if (p) {
        e.preventDefault();
        const a = get(m.id).attendance;
        if (p.kind !== "attendance" && a !== "present" && a !== "late") return;
        save(m.id, p);
        if (p.kind === "attendance" && (p.attendance === "late" || p.attendance === "absent"))
          setDetail(m.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, focus, canTap, get, save, session.memorizationEnabled, session.preparationEnabled]);

  async function closeSession() {
    const r = await sessionActionAction(props.councilId, session.id, "close");
    if (!r.ok) {
      toast({ text: r.error, tone: "error" });
      return;
    }
    setClosing(false);
    setSealed(true);
    navigator.vibrate?.([10, 40, 20]);
    setTimeout(() => {
      setSealed(false);
      router.refresh();
    }, 1600);
    setStatus("closed");
  }

  async function reopen() {
    const r = await sessionActionAction(props.councilId, session.id, "reopen");
    if (!r.ok) toast({ text: r.error, tone: "error" });
    else {
      setStatus("open");
      router.refresh();
    }
  }

  const st = SESSION_STATUS[status];

  return (
    <div className="flex h-dvh flex-col bg-paper">
      <OfflineBanner online={online} />

      {/* Sticky header */}
      <header className="border-b border-rule bg-sheet/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 pt-3">
          <Link
            href={`/app/m/${props.councilId}`}
            className="btn btn-quiet -ms-2 size-11 px-0"
            aria-label="رجوع"
          >
            <ArrowRight size={22} />
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-display text-lg leading-tight">
              {fmtDate(session.localDate)} · {props.councilName}
            </h1>
            <p className="text-xs text-ink-soft">
              <span
                className="me-1 inline-block size-2 rounded-full align-middle"
                style={{ background: st.tone }}
              />
              {st.label} · البداية <span className="ltr num">{session.startLocalTime.slice(0, 5)}</span>{" "}
              <span className="hidden sm:inline">
                · التأخر بعد {lateThresholdMin} د · {fmtHijri(session.localDate)}
              </span>
            </p>
          </div>
          <DayPickerButton
            council={{
              id: props.councilId,
              name: props.councilName,
              today: props.today,
              defaultTime: props.defaultTime,
            }}
            current={session.localDate}
            className="btn btn-ghost -me-1 shrink-0 px-3 text-sm"
          >
            <CalendarBlank size={20} /> <span className="hidden sm:inline">يوم آخر</span>
            <span className="sr-only sm:hidden">يوم آخر</span>
          </DayPickerButton>
        </div>

        {/* Live counters */}
        <div className="mx-auto grid max-w-5xl grid-cols-5 gap-1 px-4 py-2 text-center">
          <Counter label="النسبة" value={counts.rate === null ? "—" : `${counts.rate}%`} strong />
          <Counter label="حاضر" value={counts.present} color="var(--st-present)" />
          <Counter label="متأخر" value={counts.late} color="var(--st-late)" />
          <Counter label="غائب" value={counts.absent} color="var(--st-unexcused)" />
          <Counter label="متبقّ" value={counts.rest} />
        </div>

        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 pb-3">
          <label className="relative flex-1">
            <MagnifyingGlass
              size={18}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بالاسم…  ( / )"
              className="field ps-10"
              type="search"
              aria-label="بحث"
            />
          </label>
          <button
            type="button"
            className="chip"
            aria-pressed={onlyUnrecorded}
            onClick={() => setOnlyUnrecorded((v) => !v)}
          >
            غير المسجّلين <span className="num">{counts.rest}</span>
          </button>
          <Info k="record.legend" />
        </div>
      </header>

      {/* Member rows */}
      <main className="flex-1 overflow-y-auto overscroll-contain">
        {!props.editable && props.isFuture ? (
          <p className="mx-auto max-w-5xl p-6 text-ink-soft">هذه جلسة مقبلة — يُفتح التسجيل يوم انعقادها.</p>
        ) : null}
        {status === "cancelled" ? (
          <p className="mx-auto max-w-5xl p-6 text-ink-soft">هذه الجلسة ملغاة ولا تدخل في الإحصائيات.</p>
        ) : null}
        <ul className="mx-auto max-w-5xl pb-28">
          {visible.map((m, i) => (
            <MemberRow
              key={m.id}
              name={m.name}
              avatar={m.avatar}
              rec={get(m.id)}
              save={(p) => save(m.id, p)}
              canTap={canTap}
              memoOn={session.memorizationEnabled}
              prepOn={session.preparationEnabled}
              saving={saving[m.id]}
              flash={flash.has(m.id)}
              flashIndex={i}
              focused={i === focus}
              onFocus={() => setFocus(i)}
              detailOpen={detail === m.id}
              setDetail={(open) => setDetail(open ? m.id : null)}
              startTime={session.startLocalTime}
              editorName={(() => {
                const by = get(m.id).updatedBy;
                return by && by !== props.me.id ? props.staffNames[by] : undefined;
              })()}
            />
          ))}
          {visible.length === 0 && (members.length > 0 || props.later.length === 0) ? (
            <li className="p-8 text-center text-ink-soft">
              {query
                ? "لا نتائج لهذا البحث"
                : members.length
                  ? "لا يوجد أعضاء غير مسجّلين"
                  : "لا أعضاء في هذا المجلس بعد"}
            </li>
          ) : null}
          {editable && props.later.length && !query ? (
            <LaterMembers
              councilId={props.councilId}
              day={session.localDate}
              members={props.later}
              all={members.length === 0}
            />
          ) : null}
        </ul>
      </main>

      {/* Thumb-zone action bar */}
      <footer className="border-t border-rule bg-sheet/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-4 py-3">
          {editable ? (
            <>
              <button
                type="button"
                className="btn btn-ghost whitespace-nowrap px-3"
                disabled={!canTap || counts.rest === 0}
                onClick={() => bulk("all_present")}
              >
                <CheckCircle size={20} /> الكل حاضر
              </button>
              <Info k="record.allPresent" className="-ms-1.5" />
              {session.preparationEnabled ? (
                <button
                  type="button"
                  className="btn btn-quiet hidden sm:inline-flex"
                  disabled={!canTap}
                  onClick={() => bulk("all_prepared")}
                >
                  الكل محضّر
                </button>
              ) : null}
              {session.preparationEnabled ? (
                <span className="-ms-1.5 hidden sm:inline">
                  <Info k="record.allPrepared" />
                </span>
              ) : null}
              <div className="flex-1" />
              <Info k="record.close" />
              <button
                type="button"
                className="btn btn-primary whitespace-nowrap px-3"
                disabled={!canTap || status !== "open"}
                onClick={() => setClosing(true)}
              >
                إغلاق الجلسة
              </button>
            </>
          ) : status === "closed" ? (
            <>
              <p className="flex-1 text-sm text-ink-soft">الجلسة مغلقة ومحتسبة في الإحصائيات.</p>
              <Info k="record.reopen" />
              <button type="button" className="btn btn-ghost" onClick={reopen} disabled={!online}>
                إعادة فتح للتعديل
              </button>
            </>
          ) : (
            <p className="text-sm text-ink-soft">لا يمكن التسجيل في هذه الجلسة.</p>
          )}
        </div>
        <p className="mx-auto hidden max-w-5xl px-4 pb-2 text-xs text-ink-faint lg:block">
          لوحة المفاتيح: ↑↓ للتنقل · 1 حاضر · 2 متأخر · 3 غائب{" "}
          {session.memorizationEnabled ? "· 4/5/6 الحفظ " : ""}
          {session.preparationEnabled ? "· 7/8 التحضير " : ""}· / للبحث
        </p>
      </footer>

      <Sheet open={closing} onOpenChange={setClosing} title="إغلاق الجلسة">
        <div className="space-y-4">
          <p>
            حاضر <b className="num">{counts.present}</b> · متأخر <b className="num">{counts.late}</b> · غائب{" "}
            <b className="num">{counts.absent}</b>
          </p>
          {counts.rest > 0 ? (
            <p className="rounded-[var(--radius-ctl)] bg-accent-soft p-3 text-sm">
              {counts.rest} من الأعضاء غير مسجّلين، وسيُسجَّلون «غائب بدون عذر» عند الإغلاق. يمكن تعديل ذلك لاحقًا
              بإعادة فتح الجلسة.
            </p>
          ) : null}
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary flex-1" onClick={closeSession}>
              تأكيد الإغلاق
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setClosing(false)}>
              رجوع
            </button>
          </div>
        </div>
      </Sheet>

      <AnimatePresence>{sealed ? <Seal /> : null}</AnimatePresence>
    </div>
  );
}

/** Members registered after this day: tick those who were already there, and they join the list. */
function LaterMembers(p: {
  councilId: string;
  day: string;
  members: { id: string; name: string }[];
  /** Nobody else in the list (first data entry): everyone is ticked to begin with. */
  all: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [out, setOut] = useState(() => new Set(p.all ? [] : p.members.map((m) => m.id)));
  const [pending, start] = useTransition();
  const chosen = p.members.filter((m) => !out.has(m.id));
  return (
    <li className="m-4 rounded-[var(--radius-card)] border border-dashed border-rule p-4">
      <p className="text-sm text-ink-soft">أُضيف هؤلاء إلى المجلس بعد هذا اليوم. من كان منهم عضوًا آنذاك؟</p>
      <div className="my-3 flex flex-wrap gap-2">
        {p.members.map((m) => (
          <button
            key={m.id}
            type="button"
            className="chip min-h-10"
            aria-pressed={!out.has(m.id)}
            onClick={() =>
              setOut((s) => {
                const next = new Set(s);
                if (!next.delete(m.id)) next.add(m.id);
                return next;
              })
            }
          >
            {m.name}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn btn-primary"
        disabled={pending || chosen.length === 0}
        onClick={() =>
          start(async () => {
            const ids = chosen.map((m) => m.id);
            const r = await backdateMembersAction(p.councilId, ids, p.day).catch(() => null);
            if (r?.ok) router.refresh();
            else toast({ text: r?.error ?? "تعذّر الاتصال", tone: "error" });
          })
        }
      >
        أضفهم إلى هذه الجلسة <span className="num">({chosen.length})</span>
      </button>
    </li>
  );
}

function Counter({
  label,
  value,
  color,
  strong,
}: {
  label: string;
  value: React.ReactNode;
  color?: string;
  strong?: boolean;
}) {
  return (
    <div className="rounded-[var(--radius-ctl)] py-1">
      <motion.div
        key={String(value)}
        initial={{ y: -6, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.25 }}
        className={`num leading-none ${strong ? "font-display text-2xl" : "text-xl font-semibold"}`}
        style={{ color }}
      >
        {value}
      </motion.div>
      <div className="mt-1 text-[11px] text-ink-faint">{label}</div>
    </div>
  );
}

/* ───────────────────────────── One member row ───────────────────────────── */

const ATT: { v: Attendance; label: string; color: string; Icon: typeof CheckCircle }[] = [
  { v: "present", label: "حاضر", color: "var(--st-present)", Icon: CheckCircle },
  { v: "late", label: "متأخر", color: "var(--st-late)", Icon: Clock },
  { v: "absent", label: "غائب", color: "var(--st-unexcused)", Icon: XCircle },
];

function MemberRow(p: {
  name: string;
  avatar: string | null;
  rec: Rec;
  save: (p: Patch) => void;
  canTap: boolean;
  memoOn: boolean;
  prepOn: boolean;
  saving?: "saving" | "saved" | "error";
  flash: boolean;
  flashIndex: number;
  focused: boolean;
  onFocus: () => void;
  detailOpen: boolean;
  setDetail: (open: boolean) => void;
  startTime: string;
  editorName?: string;
}) {
  const { rec } = p;
  const attended = rec.attendance === "present" || rec.attendance === "late";
  const rail = railOf(rec);

  const badge =
    rec.attendance === "late" && rec.lateMinutes != null
      ? `+${rec.lateMinutes} د`
      : rec.attendance === "present" && rec.arrivalTime
        ? rec.arrivalTime.slice(0, 5)
        : rec.attendance === "absent"
          ? rec.absenceExcused
            ? `بعذر${rec.absenceReason ? ` · ${REASONS[rec.absenceReason]}` : ""}`
            : rec.attendanceSource === "auto"
              ? "غياب تلقائي"
              : "بدون عذر"
          : null;

  return (
    <li
      className={`ledger-row px-4 py-2.5 transition-colors duration-500 ${p.flash ? "bg-accent-soft" : ""} ${p.focused ? "lg:bg-sheet" : ""}`}
      style={{ "--rail": rail === "none" ? undefined : rail } as React.CSSProperties}
      data-rail={rail === "none" ? "none" : undefined}
      onPointerDown={p.onFocus}
    >
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:gap-4">
        {/* Line 1: name */}
        <div className="flex min-w-0 items-center gap-2 lg:w-56 lg:shrink-0">
          <Avatar src={p.avatar} name={p.name} size={28} />
          <span className="truncate font-medium">{p.name}</span>
          {badge ? (
            <span className="num shrink-0 rounded-full bg-sheet-2 px-2 py-0.5 text-xs text-ink-soft">
              {badge}
            </span>
          ) : null}
          {p.editorName ? (
            <span className="shrink-0 text-[11px] text-accent">عدّلها: {p.editorName}</span>
          ) : null}
          {rec.attendanceSource === "member" ? (
            <span className="shrink-0 text-[11px] text-lapis">سجّل بنفسه</span>
          ) : null}
          <SaveDot state={p.saving} />
          {rec.attendance === "present" && p.canTap ? (
            <button
              type="button"
              className="ms-auto grid size-8 shrink-0 place-items-center rounded-full text-ink-faint hover:bg-sheet-2 hover:text-ink lg:ms-0"
              aria-label="وقت الوصول"
              title="وقت الوصول"
              onClick={() => p.setDetail(!p.detailOpen)}
            >
              <Clock size={17} />
            </button>
          ) : null}
        </div>

        {/* Line 2: the three axes */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <fieldset className="m-0 flex min-w-0 gap-1 border-0 p-0" aria-label={`حضور ${p.name}`}>
            {ATT.map((a) => {
              const on = rec.attendance === a.v;
              return (
                <motion.button
                  layout
                  transition={{ type: "spring", stiffness: 500, damping: 35 }}
                  key={a.v}
                  type="button"
                  disabled={!p.canTap}
                  aria-pressed={on}
                  aria-label={a.label}
                  onPointerDown={inkOrigin}
                  onClick={() => {
                    if (on && a.v !== "present") return p.setDetail(!p.detailOpen);
                    p.save({ kind: "attendance", attendance: on ? null : a.v });
                    p.setDetail(a.v === "late" || a.v === "absent");
                  }}
                  className="ink-btn flex h-11 min-w-11 items-center justify-center gap-1.5 rounded-[var(--radius-ctl)] border border-rule px-2.5 text-sm font-semibold disabled:opacity-50"
                  style={{ "--ink-color": a.color, color: on ? undefined : a.color } as React.CSSProperties}
                >
                  <a.Icon size={20} weight={on ? "fill" : "regular"} />
                  {on ? (
                    <motion.span
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: "auto" }}
                      className="overflow-hidden whitespace-nowrap"
                    >
                      {a.label}
                    </motion.span>
                  ) : null}
                </motion.button>
              );
            })}
          </fieldset>

          <AnimatePresence initial={false}>
            {attended && (p.memoOn || p.prepOn) ? (
              <motion.div
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.2 }}
                className="flex flex-wrap items-center gap-2"
              >
                {p.memoOn ? (
                  <fieldset className="m-0 min-w-0 border-0 p-0 flex items-center gap-1" aria-label="الحفظ">
                    <span className="me-0.5 text-[11px] text-ink-faint">حفظ</span>
                    {(["mastered", "needs_review", "not_memorized"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!p.canTap}
                        aria-pressed={rec.memorization === v}
                        title={MEMO[v].label}
                        aria-label={MEMO[v].label}
                        onPointerDown={inkOrigin}
                        onClick={() =>
                          p.save({ kind: "memorization", value: rec.memorization === v ? null : v })
                        }
                        className="ink-btn grid size-11 place-items-center rounded-[var(--radius-ctl)] border border-rule text-lg"
                        style={
                          {
                            "--ink-color":
                              v === "not_memorized"
                                ? "var(--st-unexcused)"
                                : v === "needs_review"
                                  ? "var(--accent)"
                                  : "var(--primary)",
                          } as React.CSSProperties
                        }
                      >
                        {MEMO[v].glyph}
                      </button>
                    ))}
                  </fieldset>
                ) : null}
                {p.prepOn ? (
                  <fieldset className="m-0 min-w-0 border-0 p-0 flex items-center gap-1" aria-label="التحضير">
                    <span className="me-0.5 text-[11px] text-ink-faint">تحضير</span>
                    {(["prepared", "not_prepared"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={!p.canTap}
                        aria-pressed={rec.preparation === v}
                        title={v === "prepared" ? "حضّر" : "لم يحضّر"}
                        aria-label={v === "prepared" ? "حضّر" : "لم يحضّر"}
                        onPointerDown={inkOrigin}
                        onClick={() =>
                          p.save({ kind: "preparation", value: rec.preparation === v ? null : v })
                        }
                        className="ink-btn grid h-11 min-w-11 place-items-center rounded-[var(--radius-ctl)] border border-rule px-2 text-sm font-semibold"
                        style={
                          {
                            "--ink-color": v === "prepared" ? "var(--primary)" : "var(--ink-soft)",
                          } as React.CSSProperties
                        }
                      >
                        {v === "prepared" ? "✓" : "—"}
                      </button>
                    ))}
                  </fieldset>
                ) : null}
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* Inline details: no blocking modal */}
      <AnimatePresence initial={false}>
        {p.detailOpen && rec.attendance ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-ctl)] bg-sheet-2 p-2.5">
              {rec.attendance === "late" ? <LateEditor rec={rec} save={p.save} canTap={p.canTap} /> : null}
              {rec.attendance === "present" ? (
                <ArrivalEditor rec={rec} save={p.save} canTap={p.canTap} />
              ) : null}
              {rec.attendance === "absent" ? (
                <AbsenceEditor rec={rec} save={p.save} canTap={p.canTap} />
              ) : null}
              <button
                type="button"
                className="btn btn-quiet ms-auto size-9 min-h-9 px-0"
                aria-label="إغلاق التفاصيل"
                onClick={() => p.setDetail(false)}
              >
                <X size={16} />
              </button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </li>
  );
}

function SaveDot({ state }: { state?: "saving" | "saved" | "error" }) {
  if (!state) return null;
  if (state === "saving")
    return (
      <span
        role="img"
        className="size-1.5 shrink-0 animate-pulse rounded-full bg-ink-faint"
        aria-label="جارٍ الحفظ"
      />
    );
  if (state === "error")
    return <span role="img" className="size-2 shrink-0 rounded-full bg-unexcused" aria-label="لم يُحفظ" />;
  return (
    <motion.span
      initial={{ scale: 0 }}
      animate={{ scale: 1 }}
      role="img"
      className="text-xs text-present"
      aria-label="تم الحفظ"
    >
      ✓
    </motion.span>
  );
}

function LateEditor({ rec, save, canTap }: { rec: Rec; save: (p: Patch) => void; canTap: boolean }) {
  return (
    <>
      <span className="text-xs text-ink-soft">دقائق التأخر</span>
      {[5, 10, 15, 20, 30].map((m) => (
        <button
          key={m}
          type="button"
          disabled={!canTap}
          className="chip num"
          aria-pressed={rec.lateMinutes === m}
          onClick={() => save({ kind: "attendance", attendance: "late", lateMinutes: m })}
        >
          +{m}
        </button>
      ))}
      <TimeInput
        label="أو وقت الوصول"
        value={rec.arrivalTime}
        disabled={!canTap}
        onCommit={(t) => save({ kind: "attendance", attendance: "late", arrivalTime: t })}
      />
    </>
  );
}

function ArrivalEditor({ rec, save, canTap }: { rec: Rec; save: (p: Patch) => void; canTap: boolean }) {
  return (
    <>
      <TimeInput
        label="وقت الوصول (اختياري)"
        value={rec.arrivalTime}
        disabled={!canTap}
        onCommit={(t) => save({ kind: "attendance", attendance: "present", arrivalTime: t })}
      />
      <span className="text-xs text-ink-faint">يُستعمل التبكير لكسر التعادل في لوحة الشرف</span>
    </>
  );
}

function AbsenceEditor({ rec, save, canTap }: { rec: Rec; save: (p: Patch) => void; canTap: boolean }) {
  const [note, setNote] = useState(rec.absenceNote ?? "");
  const [noteOpen, setNoteOpen] = useState(!!rec.absenceNote);
  const send = (patch: Partial<Extract<Patch, { kind: "attendance" }>>) =>
    save({
      kind: "attendance",
      attendance: "absent",
      absenceExcused: rec.absenceExcused,
      absenceReason: rec.absenceReason,
      absenceNote: rec.absenceNote,
      ...patch,
    });
  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className="chip"
          disabled={!canTap}
          aria-pressed={rec.absenceExcused === true}
          onClick={() => send({ absenceExcused: true })}
        >
          بعذر
        </button>
        <button
          type="button"
          className="chip"
          disabled={!canTap}
          aria-pressed={!rec.absenceExcused}
          onClick={() => send({ absenceExcused: false })}
        >
          بدون عذر
        </button>
        <span className="mx-1 w-px self-stretch bg-rule" />
        {(Object.keys(REASONS) as AbsenceReason[]).map((r) => (
          <button
            key={r}
            type="button"
            className="chip"
            disabled={!canTap}
            aria-pressed={rec.absenceReason === r}
            onClick={() => send({ absenceReason: rec.absenceReason === r ? null : r })}
          >
            {REASONS[r]}
          </button>
        ))}
        <button type="button" className="chip" onClick={() => setNoteOpen((v) => !v)} aria-label="ملاحظة">
          <NotePencil size={16} /> ملاحظة
        </button>
      </div>
      {noteOpen ? (
        <input
          className="field"
          placeholder="ملاحظة قصيرة (اختياري)"
          value={note}
          disabled={!canTap}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => note !== (rec.absenceNote ?? "") && send({ absenceNote: note })}
        />
      ) : null}
    </div>
  );
}

function TimeInput({
  label,
  value,
  onCommit,
  disabled,
}: {
  label: string;
  value: string | null;
  onCommit: (t: string) => void;
  disabled: boolean;
}) {
  const [v, setV] = useState(value?.slice(0, 5) ?? "");
  return (
    <label className="flex items-center gap-2 text-xs text-ink-soft">
      {label}
      <input
        type="time"
        dir="ltr"
        className="field num w-28 py-1"
        value={v}
        disabled={disabled}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => v && v !== value?.slice(0, 5) && onCommit(v)}
        onKeyDown={(e) => e.key === "Enter" && v && onCommit(v)}
      />
    </label>
  );
}

/** "خُتمت الجلسة" — the session seal. */
function Seal() {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 grid place-items-center bg-paper/70 backdrop-blur-sm"
    >
      <motion.div
        initial={{ scale: 1.5, rotate: -18, opacity: 0 }}
        animate={{ scale: 1, rotate: -8, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 14 }}
        className="grid size-48 place-items-center rounded-full border-[6px] border-double border-primary text-primary"
      >
        <div className="text-center">
          <Star size={34} className="mx-auto mb-1" />
          <div className="font-display text-2xl">خُتمت الجلسة</div>
        </div>
      </motion.div>
    </motion.div>
  );
}
