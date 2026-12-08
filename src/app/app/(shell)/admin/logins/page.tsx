import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { loginEntries, loginStats } from "@/server/services/admin";
import { fmtDateTime } from "@/ui/format";

export const metadata = { title: "سجل الدخول" };

const KIND = { staff: "دخول مسؤول", member: "دخول عضو", member_code: "رمز عضو" } as const;
const REASON: Record<string, string> = {
  locked: "موقوف مؤقتًا",
  unknown: "حساب غير موجود",
  disabled: "حساب معطّل",
  password: "كلمة مرور خاطئة",
  invalid: "رمز خاطئ",
};

export default async function LoginsPage() {
  await requireStaff("admin.audit");
  const db = await getDb();
  const [rows, stats] = await Promise.all([
    loginEntries(db),
    loginStats(db, new Date(Date.now() - 7 * 86_400_000)),
  ]);
  return (
    <div>
      <p className="mb-3 text-sm text-ink-soft">
        آخر 7 أيام: <b className="num text-present">{stats.ok}</b> ناجحة ·{" "}
        <b className="num text-unexcused">{stats.failed}</b> فاشلة
      </p>
      <ul className="card divide-y divide-rule text-sm">
        {rows.map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 md:grid md:grid-cols-[170px_120px_1fr_200px]"
          >
            <span className="num text-ink-faint">{fmtDateTime(r.at)}</span>
            <span>{KIND[r.kind]}</span>
            <span className="ltr truncate">{r.identifier}</span>
            <span className={r.success ? "text-present" : "text-unexcused"}>
              {r.success ? "ناجح" : "فاشل"}
              {r.reason ? ` · ${REASON[r.reason] ?? r.reason}` : ""}
              <span className="ms-2 text-xs text-ink-faint">
                <span className="ltr">{r.ip}</span>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
