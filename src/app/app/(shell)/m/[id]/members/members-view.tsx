"use client";

import { MagnifyingGlass, Star as StarIcon, UserPlus, UsersThree } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useMemo, useState, useTransition } from "react";
import {
  addBulkAction,
  addMemberAction,
  addPersonAction,
  archiveMemberAction,
  moveMemberAction,
  previewBulkAction,
  trashMemberAction,
  updateMemberAction,
} from "@/app/actions/members";
import { matchesSearch } from "@/domain/arabic";
import type { Ibadah, IbadatStats } from "@/domain/ibadat";
import type { RadarAxis } from "@/domain/radar";
import type { CellStatus } from "@/domain/stats";
import type { Result } from "@/server/result";
import { Avatar } from "@/ui/avatar";
import { AvatarPicker } from "@/ui/avatar-picker";
import { FormError, Submit } from "@/ui/form";
import { fmtDate, fmtPct } from "@/ui/format";
import { Info } from "@/ui/info";
import { EmptyState } from "@/ui/ornament";
import { Sheet } from "@/ui/sheet";
import { Meter, StatusDot } from "@/ui/viz";
import { MemberAccount, MemberIbadat } from "./member-account";
import { MemberCard } from "./member-card";

interface Person {
  id: string;
  fullName: string;
  avatar: string | null;
  /** Their own account, if they opened one (or the staff did). */
  username: string | null;
  /** Councils they belong to (other than this one). */
  councils: string[];
}

interface Member {
  id: string;
  fullName: string;
  avatar: string | null;
  phone: string | null;
  adminNote: string | null;
  joinedOn: string;
  archivedOn: string | null;
  axes: RadarAxis[] | null;
  score: number | null;
  cardToken: string | null;
  /** The member's own login, if any. */
  username: string | null;
  ibadat: IbadatStats | null;
  stats: {
    attendanceRate: number | null;
    memorizationRate: number | null;
    preparationRate: number | null;
    counted: number;
    present: number;
    late: number;
    absentExcused: number;
    absentUnexcused: number;
    currentStreak: number;
    bestStreak: number;
    timeline: { localDate: string; status: CellStatus }[];
  } | null;
}

export function MembersView(p: {
  councilId: string;
  /** The «عبادات» this council counts. */
  ibadatKinds: Ibadah[];
  archived: boolean;
  canManage: boolean;
  today: string;
  otherCouncils: { id: string; name: string }[];
  members: Member[];
  /** Everyone who can be added (`peopleToAdd`). */
  people: Person[];
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [bulk, setBulk] = useState(false);
  const list = useMemo(() => p.members.filter((m) => matchesSearch(m.fullName, q)), [p.members, q]);
  const selected = p.members.find((m) => m.id === open) ?? null;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {/* Phone: search and the archive filter on one line, the add buttons on the next. */}
        <div className="flex min-w-0 flex-1 basis-full items-center gap-2 sm:basis-auto">
          <label className="relative min-w-0 flex-1">
            <MagnifyingGlass
              size={18}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              className="field ps-10"
              type="search"
              placeholder="ابحث بالاسم…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="بحث"
            />
          </label>
          <Link href={p.archived ? "?" : "?archived=1"} className="chip" aria-pressed={p.archived}>
            المؤرشفون
          </Link>
          <Info k="members.archived" className="-ms-1.5" />
        </div>
        {p.canManage && !p.archived ? (
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-primary px-3" onClick={() => setAdding(true)}>
              <UserPlus size={18} /> إضافة أعضاء
            </button>
            <Info k="members.add" className="-ms-1.5" />
            <button
              type="button"
              className="btn btn-ghost px-3"
              onClick={() => setBulk(true)}
              aria-label="إضافة جماعية"
              title="إضافة جماعية"
            >
              <UsersThree size={18} /> <span className="hidden sm:inline">إضافة جماعية</span>
            </button>
            <Info k="members.bulk" className="-ms-1.5" />
          </div>
        ) : null}
      </div>

      {list.length === 0 ? (
        <EmptyState title={p.members.length ? "لا نتائج" : p.archived ? "لا أعضاء مؤرشفون" : "لا أعضاء بعد"}>
          {!p.members.length && !p.archived ? (
            <p>أضف الأعضاء واحدًا واحدًا أو الصق قائمة الأسماء دفعة واحدة.</p>
          ) : null}
        </EmptyState>
      ) : (
        <ul className="card overflow-hidden">
          {list.map((m) => (
            <li key={m.id} className="ledger-row" style={{ "--rail": railFor(m) } as React.CSSProperties}>
              <button
                type="button"
                className="flex w-full items-center gap-3 px-3 py-3 text-start hover:bg-sheet-2"
                onClick={() => setOpen(m.id)}
              >
                <Avatar src={m.avatar} name={m.fullName} size={32} />
                <span className="min-w-0 flex-1 truncate font-medium">{m.fullName}</span>
                <span className="hidden w-32 sm:block">
                  <Meter rate={m.stats?.attendanceRate ?? null} />
                </span>
                <span className="num w-12 text-end text-sm font-semibold">
                  {fmtPct(m.stats?.attendanceRate)}
                </span>
                <span
                  className="num flex w-12 items-center justify-end gap-1 text-sm text-accent"
                  title="سلسلة الحضور المتتالي"
                >
                  {m.stats?.currentStreak ? (
                    <>
                      <StarIcon size={14} weight="fill" />
                      {m.stats.currentStreak}
                    </>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-xs text-ink-faint">
        {list.length} عضو{q ? " مطابق" : ""}
      </p>

      {selected ? <MemberSheet key={selected.id} m={selected} {...p} onClose={() => setOpen(null)} /> : null}
      <AddMemberSheet
        open={adding}
        onOpenChange={setAdding}
        councilId={p.councilId}
        today={p.today}
        people={p.people}
      />
      <BulkSheet open={bulk} onOpenChange={setBulk} councilId={p.councilId} today={p.today} />
    </div>
  );
}

function railFor(m: Member) {
  const last = m.stats?.timeline.filter((t) => t.status !== "cancelled").at(-1)?.status;
  if (!last || last === "unrecorded") return undefined;
  return last === "present"
    ? "var(--st-present)"
    : last === "late"
      ? "var(--st-late)"
      : last === "absent_excused"
        ? "var(--st-excused)"
        : "var(--st-unexcused)";
}

function MemberSheet(p: {
  m: Member;
  councilId: string;
  ibadatKinds: Ibadah[];
  canManage: boolean;
  today: string;
  otherCouncils: { id: string; name: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [target, setTarget] = useState(p.otherCouncils[0]?.id ?? "");
  const [state, action] = useActionState(updateMemberAction.bind(null, p.councilId, p.m.id), null);
  const s = p.m.stats;
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done?: string, close = false) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? (done ?? null) : (r.error ?? "خطأ"));
      if (r.ok) {
        router.refresh();
        if (close) p.onClose();
      }
    });

  return (
    <Sheet open onOpenChange={(o) => !o && p.onClose()} title={p.m.fullName} wide>
      <div className="space-y-5">
        <MemberCard
          councilId={p.councilId}
          membershipId={p.m.id}
          name={p.m.fullName}
          avatar={p.m.avatar}
          axes={p.m.axes}
          score={p.m.score}
          cardToken={p.m.cardToken}
          canManage={p.canManage}
        />
        {s ? (
          <section className="grid grid-cols-3 gap-2 text-center">
            <p className="col-span-3 text-sm text-ink-soft">
              حاضر {s.present} · متأخر {s.late} · غائب بعذر {s.absentExcused} · بدون عذر {s.absentUnexcused} —
              السلسلة الحالية {s.currentStreak} (الأفضل {s.bestStreak})
            </p>
            <div className="col-span-3 flex flex-wrap justify-center gap-1.5">
              {s.timeline.map((t) => (
                <StatusDot key={t.localDate} status={t.status} size={14} />
              ))}
            </div>
          </section>
        ) : null}

        <MemberIbadat kinds={p.ibadatKinds} stats={p.m.ibadat} hasAccount={!!p.m.username} />
        {p.canManage ? (
          <MemberAccount councilId={p.councilId} membershipId={p.m.id} username={p.m.username} />
        ) : null}

        {p.canManage ? (
          <>
            <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="label" htmlFor="fullName">
                  الاسم الكامل
                </label>
                <input id="fullName" name="fullName" defaultValue={p.m.fullName} required className="field" />
              </div>
              <div>
                <label className="label" htmlFor="phone">
                  الهاتف (اختياري)
                </label>
                <input id="phone" name="phone" defaultValue={p.m.phone ?? ""} dir="ltr" className="field" />
              </div>
              <div>
                <label className="label" htmlFor="joinedOn">
                  تاريخ الانضمام
                </label>
                <input
                  id="joinedOn"
                  name="joinedOn"
                  type="date"
                  dir="ltr"
                  defaultValue={p.m.joinedOn}
                  className="field"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="label" htmlFor="adminNote">
                  ملاحظة إدارية (لا تظهر للعضو)
                </label>
                <textarea
                  id="adminNote"
                  name="adminNote"
                  defaultValue={p.m.adminNote ?? ""}
                  rows={2}
                  className="field"
                />
              </div>
              <div className="sm:col-span-2">
                <FormError state={state} />
                {state?.ok ? <p className="text-sm text-primary">تم الحفظ</p> : null}
                <Submit className="btn btn-primary">حفظ</Submit>
              </div>
            </form>

            {p.otherCouncils.length ? (
              <section className="space-y-2 border-t border-rule pt-4">
                <h3 className="font-semibold">
                  نقل أو نسخ إلى مجلس آخر <Info k="members.move" />
                </h3>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="field w-auto flex-1"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    aria-label="المجلس"
                  >
                    {p.otherCouncils.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={pending}
                    className="btn btn-ghost"
                    onClick={() =>
                      run(() => moveMemberAction(p.councilId, p.m.id, target, "copy"), "نُسخ العضو")
                    }
                  >
                    نسخ
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    className="btn btn-ghost"
                    onClick={() =>
                      run(() => moveMemberAction(p.councilId, p.m.id, target, "move"), "نُقل العضو", true)
                    }
                  >
                    نقل
                  </button>
                </div>
                <p className="text-xs text-ink-faint">يبقى سجلّه التاريخي محفوظًا في هذا المجلس.</p>
              </section>
            ) : null}

            <section className="flex flex-wrap items-center gap-2 border-t border-rule pt-4">
              <Info k="members.archive" />
              {p.m.archivedOn ? (
                <button
                  type="button"
                  disabled={pending}
                  className="btn btn-ghost"
                  onClick={() =>
                    run(() => archiveMemberAction(p.councilId, p.m.id, null), "أُعيد العضو", true)
                  }
                >
                  إلغاء الأرشفة
                </button>
              ) : (
                <button
                  type="button"
                  disabled={pending}
                  className="btn btn-ghost"
                  onClick={() =>
                    run(() => archiveMemberAction(p.councilId, p.m.id, p.today), "أُرشف العضو", true)
                  }
                >
                  أرشفة
                </button>
              )}
              <button
                type="button"
                disabled={pending}
                className="btn btn-danger"
                onClick={() => {
                  if (confirm(`نقل «${p.m.fullName}» إلى سلة المحذوفات؟ يمكن استعادته خلال 30 يومًا.`))
                    run(() => trashMemberAction(p.councilId, p.m.id), "حُذف العضو", true);
                }}
              >
                حذف
              </button>
            </section>
            {msg ? <p className="text-sm text-ink-soft">{msg}</p> : null}
          </>
        ) : null}
        <p className="text-xs text-ink-faint">
          انضم في {fmtDate(p.m.joinedOn, { day: "numeric", month: "long", year: "numeric" })}
        </p>
      </div>
    </Sheet>
  );
}

function AddMemberSheet({
  open,
  onOpenChange,
  councilId,
  today,
  people,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  councilId: string;
  today: string;
  people: Person[];
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [byName, setByName] = useState(false);
  const [avatar, setAvatar] = useState("");
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const list = people
    .filter(
      (x) =>
        !added.has(x.id) &&
        (matchesSearch(x.fullName, q) ||
          (!!x.username &&
            q.trim().length > 1 &&
            x.username.includes(q.trim().replace(/^@/, "").toLowerCase()))),
    )
    .slice(0, 60);
  const [state, action] = useActionState(async (prev: Result | null, fd: FormData) => {
    const r = await addMemberAction(councilId, prev, fd);
    if (r.ok) onOpenChange(false);
    return r;
  }, null);
  const add = (x: Person) => {
    setBusy(x.id);
    setError(null);
    start(async () => {
      const r = await addPersonAction(councilId, x.id).catch(() => null);
      setBusy(null);
      if (r?.ok) {
        setAdded((s) => new Set(s).add(x.id));
        router.refresh();
      } else setError(r?.error ?? "تعذّر الاتصال، أعد المحاولة");
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="إضافة أعضاء">
      {!byName ? (
        <div className="space-y-3">
          <label className="relative block">
            <MagnifyingGlass
              size={18}
              className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-faint"
            />
            <input
              className="field ps-10"
              type="search"
              placeholder="ابحث بالاسم أو اسم المستخدم…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="بحث"
              autoFocus
            />
          </label>
          {added.size ? (
            <p className="text-sm text-primary">
              أُضيف <span className="num">{added.size}</span> إلى المجلس
            </p>
          ) : null}
          {list.length ? (
            <ul className="card divide-y divide-rule">
              {list.map((x) => (
                <li key={x.id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar src={x.avatar} name={x.fullName} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{x.fullName}</div>
                    <div className="truncate text-xs text-ink-faint">
                      {x.username ? <span className="ltr me-1.5">@{x.username}</span> : null}
                      {x.councils.length ? x.councils.join("، ") : "ليس عضوًا في أي مجلس"}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost min-h-10 shrink-0 px-3"
                    disabled={busy === x.id}
                    onClick={() => add(x)}
                  >
                    <UserPlus size={18} /> إضافة
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-center text-sm text-ink-soft">
              {people.length ? "لا أحد بهذا الاسم" : "كل المستخدمين أعضاء في هذا المجلس"}
            </p>
          )}
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button type="button" className="btn btn-quiet w-full text-sm" onClick={() => setByName(true)}>
            شخص جديد؟ أنشئه بالاسم
          </button>
        </div>
      ) : (
        <form action={action} className="space-y-3">
          <div>
            <label className="label" htmlFor="n-fullName">
              الاسم الكامل *
            </label>
            <input id="n-fullName" name="fullName" required autoFocus className="field" defaultValue={q} />
          </div>
          <div>
            <label className="label" htmlFor="n-phone">
              الهاتف (اختياري)
            </label>
            <input id="n-phone" name="phone" dir="ltr" className="field" />
          </div>
          <div>
            <label className="label" htmlFor="n-joined">
              تاريخ الانضمام
            </label>
            <input
              id="n-joined"
              name="joinedOn"
              type="date"
              dir="ltr"
              defaultValue={today}
              className="field"
            />
          </div>
          <div>
            <label className="label" htmlFor="n-note">
              ملاحظة إدارية (اختياري)
            </label>
            <textarea id="n-note" name="adminNote" rows={2} className="field" />
          </div>
          <AvatarPicker value={avatar} onChange={setAvatar} />
          <input type="hidden" name="avatar" value={avatar} />
          <FormError state={state} />
          <div className="flex gap-2">
            <Submit className="btn btn-primary flex-1">إضافة</Submit>
            <button type="button" className="btn btn-ghost" onClick={() => setByName(false)}>
              رجوع
            </button>
          </div>
        </form>
      )}
    </Sheet>
  );
}

function BulkSheet({
  open,
  onOpenChange,
  councilId,
  today,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  councilId: string;
  today: string;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<
    { name: string; duplicateOf: string | null; keep: boolean }[] | null
  >(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="إضافة جماعية" wide>
      {!preview ? (
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">الصق قائمة الأسماء، اسمًا في كل سطر.</p>
          <textarea
            className="field min-h-56"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"أحمد بن علي\nيوسف الطرابلسي\n…"}
          />
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={!text.trim() || pending}
            onClick={() =>
              start(async () => {
                const r = await previewBulkAction(councilId, text);
                if (r.ok) setPreview(r.data.map((x) => ({ ...x, keep: !x.duplicateOf })));
                else setMsg(r.error);
              })
            }
          >
            معاينة
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">
            {preview.filter((x) => x.keep).length} من {preview.length} سيُضافون. الأسماء المكررة المحتملة غير
            محددة — حدّدها إن كانت أشخاصًا مختلفين.
          </p>
          <ul className="card max-h-80 divide-y divide-rule overflow-y-auto">
            {preview.map((x, i) => (
              <li key={`${x.name}-${i}`} className="flex items-center gap-3 px-3 py-2">
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--primary)]"
                  checked={x.keep}
                  onChange={(e) =>
                    setPreview(preview.map((y, j) => (j === i ? { ...y, keep: e.target.checked } : y)))
                  }
                  aria-label={x.name}
                />
                <span className="flex-1">{x.name}</span>
                {x.duplicateOf ? (
                  <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs">
                    مكرر محتمل: {x.duplicateOf}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn btn-primary flex-1"
              disabled={pending || !preview.some((x) => x.keep)}
              onClick={() =>
                start(async () => {
                  const r = await addBulkAction(
                    councilId,
                    preview.filter((x) => x.keep).map((x) => x.name),
                    today,
                  );
                  if (r.ok) {
                    setPreview(null);
                    setText("");
                    onOpenChange(false);
                    router.refresh();
                  } else setMsg(r.error);
                })
              }
            >
              إضافة المحدَّدين
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)}>
              رجوع
            </button>
          </div>
        </div>
      )}
      {msg ? <p className="mt-2 text-sm text-danger">{msg}</p> : null}
    </Sheet>
  );
}
