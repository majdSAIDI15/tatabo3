"use client";

import { Copy, Key } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { memberAccountAction } from "@/app/actions/members";
import { DAILY_IBADAT, type Ibadah, type IbadatStats } from "@/domain/ibadat";
import { arCount, fmtPct } from "@/ui/format";
import { Info } from "@/ui/info";
import { IBADAH } from "@/ui/labels";
import { Meter } from "@/ui/viz";

/** Easy to read aloud or to type on a phone: no 0/O, 1/l/I. */
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
function newPassword(length = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/**
 * «حساب العضو»: the staff create the member's login (or change its password, or remove it), then hand the
 * username and password over. The password is shown once, right after it is set: it is not kept readable.
 */
export function MemberAccount(p: { councilId: string; membershipId: string; username: string | null }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [username, setUsername] = useState(p.username ?? "");
  const [password, setPassword] = useState("");
  const [handover, setHandover] = useState<{ username: string; password: string } | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const open = () => {
    setUsername(p.username ?? "");
    setPassword(newPassword());
    setHandover(null);
    setEditing(true);
  };
  const save = () =>
    start(async () => {
      const r = await memberAccountAction(p.councilId, p.membershipId, "set", { username, password }).catch(
        () => null,
      );
      if (!r?.ok) return setMsg(r?.error ?? "تعذّر الاتصال، أعد المحاولة");
      setMsg(null);
      setEditing(false);
      setHandover({ username: username.trim().toLowerCase(), password });
      router.refresh();
    });
  const remove = () =>
    start(async () => {
      const r = await memberAccountAction(p.councilId, p.membershipId, "remove").catch(() => null);
      if (!r?.ok) return setMsg(r?.error ?? "تعذّر الاتصال، أعد المحاولة");
      setMsg(null);
      setConfirmRemove(false);
      setHandover(null);
      router.refresh();
    });
  const copy = async (h: { username: string; password: string }) => {
    const text = `${window.location.origin}\nاسم المستخدم: ${h.username}\nكلمة المرور: ${h.password}`;
    await navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="rounded-[var(--radius-card)] bg-sheet-2 p-3">
      <div className="mb-2 flex items-center gap-1 font-semibold">
        <Key size={18} /> حساب العضو <Info k="members.account" />
      </div>

      {handover ? (
        <div className="mb-2 space-y-2 rounded-[var(--radius-ctl)] border border-primary bg-primary-soft p-3 animate-rise">
          <p className="text-sm">أرسل له بيانات الدخول (لن تظهر كلمة المرور مرة أخرى):</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-sm">
            <dt className="text-ink-soft">اسم المستخدم</dt>
            <dd className="ltr font-semibold">{handover.username}</dd>
            <dt className="text-ink-soft">كلمة المرور</dt>
            <dd className="ltr font-semibold">{handover.password}</dd>
          </dl>
          <button
            type="button"
            className="btn btn-primary min-h-9 w-full text-sm"
            onClick={() => copy(handover)}
          >
            <Copy size={18} /> {copied ? "نُسخت" : "نسخ بيانات الدخول"}
          </button>
        </div>
      ) : null}

      {editing ? (
        <div className="space-y-2 animate-rise">
          <div>
            <label className="label" htmlFor={`u-${p.membershipId}`}>
              اسم المستخدم
            </label>
            <input
              id={`u-${p.membershipId}`}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              dir="ltr"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="ahmad.b"
              className="field"
            />
          </div>
          <div>
            <label className="label" htmlFor={`p-${p.membershipId}`}>
              {p.username ? "كلمة مرور جديدة" : "كلمة المرور"}
            </label>
            <div className="flex gap-2">
              <input
                id={`p-${p.membershipId}`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                dir="ltr"
                autoCapitalize="none"
                spellCheck={false}
                className="field min-w-0 flex-1"
              />
              <button
                type="button"
                className="btn btn-ghost shrink-0 px-3 text-sm"
                onClick={() => setPassword(newPassword())}
              >
                أخرى
              </button>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-primary flex-1" disabled={pending} onClick={save}>
              {p.username ? "حفظ" : "إنشاء الحساب"}
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setEditing(false)}>
              إلغاء
            </button>
          </div>
        </div>
      ) : p.username ? (
        <>
          <p className="text-sm">
            اسم المستخدم: <b className="ltr">{p.username}</b>
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-quiet min-h-9 text-sm" onClick={open}>
              تغيير كلمة المرور
            </button>
            <button
              type="button"
              className="btn btn-quiet min-h-9 text-sm text-danger"
              disabled={pending}
              onClick={() => (confirmRemove ? remove() : setConfirmRemove(true))}
            >
              {confirmRemove ? "تأكيد حذف الحساب؟" : "حذف الحساب"}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mb-2 text-sm text-ink-soft">
            لا حساب له بعد: أنشئه وأرسل له اسم المستخدم وكلمة المرور.
          </p>
          <button type="button" className="btn btn-primary w-full" onClick={open}>
            إنشاء حساب
          </button>
        </>
      )}
      {msg ? <p className="mt-2 text-sm text-danger">{msg}</p> : null}
    </div>
  );
}

/** The member's «عبادات» as this council counts them. */
export function MemberIbadat(p: { kinds: Ibadah[]; stats: IbadatStats | null; hasAccount: boolean }) {
  if (p.kinds.length === 0) return null;
  const s = p.stats;
  return (
    <div className="rounded-[var(--radius-card)] bg-sheet-2 p-3">
      <div className="mb-2 flex items-center gap-1 font-semibold">
        العبادات <Info k="members.ibadat" />
        {s ? (
          <span className="ms-auto text-xs font-normal text-ink-faint">
            على {arCount(s.days, "يوم واحد", "يومين", "أيام", "يومًا")}
          </span>
        ) : null}
      </div>
      {s ? (
        <ul className="space-y-2">
          {p.kinds.map((k) => (
            <li key={k} className="text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: IBADAH[k].color }} />
                  {IBADAH[k].label}
                </span>
                {DAILY_IBADAT.includes(k) ? (
                  <span className="num font-semibold">{fmtPct(s.rates[k])}</span>
                ) : (
                  <span className="text-ink-soft">
                    {s.done[k] ? arCount(s.done[k], "يوم واحد", "يومان", "أيام", "يومًا") : "لا أيام"}
                  </span>
                )}
              </div>
              {DAILY_IBADAT.includes(k) ? <Meter rate={s.rates[k]} color={IBADAH[k].color} /> : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">
          {p.hasAccount
            ? "لم يسجّل عباداته بعد."
            : "يسجّلها العضو بنفسه من حسابه: أنشئ له حسابًا، أو ينشئه بنفسه من الصفحة الرئيسية."}
        </p>
      )}
    </div>
  );
}
