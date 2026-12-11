import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { auditEntries } from "@/server/services/admin";
import { fmtDateTime } from "@/ui/format";

export const metadata = { title: "سجل التدقيق" };

const ACTIONS: Record<string, string> = {
  "record.attendance": "تسجيل حضور",
  "record.memorization": "تسجيل حفظ",
  "record.preparation": "تسجيل تحضير",
  "record.mark_all_present": "تعيين الكل حاضر",
  "record.undo_mark_all_present": "تراجع عن «الكل حاضر»",
  "record.mark_all_prepared": "الكل محضّر",
  "session.open": "فتح جلسة",
  "session.close": "إغلاق جلسة",
  "session.auto_close": "إغلاق تلقائي",
  "session.pending": "جلسة معلّقة",
  "session.reopen": "إعادة فتح جلسة",
  "session.cancel": "إلغاء جلسة",
  "session.uncancel": "تراجع عن الإلغاء",
  "session.create_extra": "جلسة استثنائية",
  "council.create": "إنشاء مجلس",
  "council.update": "تعديل إعدادات",
  "council.schedule": "تعديل المواعيد",
  "council.moderators": "إسناد المسؤولين",
  "council.archive": "أرشفة مجلس",
  "council.unarchive": "إعادة مجلس",
  "council.trash": "حذف مجلس",
  "council.restore": "استعادة مجلس",
  "council.purge": "حذف نهائي",
  "member.create": "إضافة عضو",
  "member.update": "تعديل عضو",
  "member.archive": "أرشفة عضو",
  "member.unarchive": "إعادة عضو",
  "member.trash": "حذف عضو",
  "member.restore": "استعادة عضو",
  "member.join": "انضمام عضو",
  "member.avatar": "صورة عضو",
  "card.create": "رابط بطاقة",
  "account.create": "إنشاء حساب عضو",
  "account.update": "تعديل حساب عضو",
  "account.delete": "حذف حساب عضو",
  "account.signup": "عضو أنشأ حسابه",
  "account.password": "عضو غيّر كلمة مروره",
  "card.revoke": "إيقاف رابط بطاقة",
  "member.leave": "مغادرة عضو",
  "staff.create": "إنشاء مسؤول",
  "staff.disable": "تعطيل حساب",
  "staff.enable": "تفعيل حساب",
  "staff.password": "تغيير كلمة مرور",
  "staff.delete": "حذف حساب",
  "staff.councils": "إسناد مجالس",
  "share.create": "رابط مشاركة",
  "share.revoke": "إيقاف رابط",
};

const show = (v: unknown) => {
  if (v === null || v === undefined) return "—";
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 80)}…` : s;
};

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ entity?: string; before?: string }>;
}) {
  await requireStaff("admin.audit");
  const sp = await searchParams;
  const rows = await auditEntries(await getDb(), {
    entity: sp.entity,
    before: sp.before ? new Date(sp.before) : undefined,
    limit: 100,
  });
  const last = rows.at(-1);
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-2">
        {[
          ["", "الكل"],
          ["record", "التسجيل"],
          ["session", "الجلسات"],
          ["membership", "الأعضاء"],
          ["council", "المجالس"],
          ["staff", "الحسابات"],
        ].map(([v, l]) => (
          <Link
            key={v}
            href={v ? `?entity=${v}` : "?"}
            className="chip"
            aria-pressed={(sp.entity ?? "") === v}
          >
            {l}
          </Link>
        ))}
      </div>
      <ul className="card divide-y divide-rule text-sm">
        {rows.map((r) => {
          const before = (r.before ?? {}) as Record<string, unknown>;
          const after = (r.after ?? {}) as Record<string, unknown>;
          const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].slice(0, 6);
          return (
            <li key={r.id} className="grid grid-cols-1 gap-1 px-4 py-2.5 md:grid-cols-[170px_150px_1fr]">
              <span className="num text-ink-faint">{fmtDateTime(r.at)}</span>
              <span>
                <b>{r.actorType === "system" ? "النظام" : (r.actorName ?? "—")}</b>
                {r.actorType === "member" ? <span className="text-ink-faint"> (عضو)</span> : null}
              </span>
              <span>
                {ACTIONS[r.action] ?? r.action}
                {keys.length ? (
                  <span className="ms-2 text-xs text-ink-soft">
                    {keys.map((k) => (
                      <span key={k} className="me-3 inline-block">
                        <span className="ltr font-mono">{k}</span>:{" "}
                        <s className="text-ink-faint">{show(before[k])}</s> ←{" "}
                        <span className="ltr">{show(after[k])}</span>
                      </span>
                    ))}
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
      {last && rows.length === 100 ? (
        <Link
          href={`?${new URLSearchParams({ ...(sp.entity ? { entity: sp.entity } : {}), before: last.at.toISOString() })}`}
          className="btn btn-ghost mt-3"
        >
          الأقدم
        </Link>
      ) : null}
    </div>
  );
}
