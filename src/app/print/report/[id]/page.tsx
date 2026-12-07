import { compareArabic } from "@/domain/arabic";
import type { CellStatus } from "@/domain/stats";
import { monthBounds } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { fmtDate, fmtMonth, fmtPct } from "@/ui/format";
import { Star } from "@/ui/ornament";
import { StatusDot } from "@/ui/viz";

export const metadata = { title: "تقرير المجلس" };

/**
 * Printable council report. ?period=month|quarter|year|all (default: current month) &ref=YYYY-MM
 */
export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string; ref?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  await requireStaff("council.view", id);
  const db = await getDb();
  const probe = await loadCouncilData(db, id, {}, { reconcile: true });
  const [y, m] = (sp.ref && /^\d{4}-\d{2}$/.test(sp.ref) ? sp.ref : probe.today.slice(0, 7))
    .split("-")
    .map(Number) as [number, number];
  const period = sp.period ?? "month";
  let from: string | undefined;
  let to: string | undefined;
  let title: string;
  if (period === "month") {
    ({ from, to } = monthBounds(y, m));
    title = fmtMonth(y, m);
  } else if (period === "quarter") {
    const q = Math.floor((m - 1) / 3);
    from = monthBounds(y, q * 3 + 1).from;
    to = monthBounds(y, q * 3 + 3).to;
    title = `الربع ${q + 1} — ${y}`;
  } else if (period === "year") {
    from = `${y}-01-01`;
    to = `${y}-12-31`;
    title = `سنة ${y}`;
  } else title = "منذ البداية";

  const data = await loadCouncilData(db, id, { from, to }, { reconcile: false });
  const { perMember, stats, board } = computeCouncil(data);
  const c = data.council;
  const sessions = data.sessions
    .filter((s) => s.status === "closed" || s.status === "cancelled")
    .sort((a, b) => a.localDate.localeCompare(b.localDate));
  const rows = [...perMember].filter((s) => s.timeline.length).sort((a, b) => compareArabic(a.name, b.name));

  return (
    <article className="text-[13px] leading-relaxed">
      <header className="mb-4 flex items-start justify-between border-b-2 border-[#155e4b] pb-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#4c5752]">
            <Star size={12} className="text-[#155e4b]" /> مجلس — تقرير
          </div>
          <h1 className="font-display text-2xl">{c.name}</h1>
          <p className="text-[#4c5752]">{title}</p>
        </div>
        <div className="no-print flex gap-1 text-xs">
          {[
            ["month", "شهري"],
            ["quarter", "فصلي"],
            ["year", "سنوي"],
            ["all", "الكل"],
          ].map(([v, l]) => (
            <a
              key={v}
              href={`?period=${v}&ref=${y}-${String(m).padStart(2, "0")}`}
              className="chip"
              data-selected={period === v}
            >
              {l}
            </a>
          ))}
        </div>
      </header>

      <section className="mb-4 grid grid-cols-4 gap-2 text-center">
        {[
          ["الجلسات المنجزة", String(stats.completedSessions)],
          ["نسبة الحضور", fmtPct(stats.attendanceRate)],
          ["نسبة الحفظ", c.memorizationEnabled ? fmtPct(stats.memorizationRate) : "—"],
          ["نسبة التحضير", c.preparationEnabled ? fmtPct(stats.preparationRate) : "—"],
        ].map(([k, v]) => (
          <div key={k} className="rounded border border-[#e2d9c6] p-2">
            <div className="num font-display text-xl">{v}</div>
            <div className="text-[11px] text-[#7d857f]">{k}</div>
          </div>
        ))}
      </section>

      <h2 className="mb-1 font-display text-base">سجل الحضور</h2>
      <table className="mb-4 w-full border-collapse text-[11px]">
        <thead>
          <tr className="border-b border-[#c9bfa9]">
            <th className="py-1 text-start font-semibold">العضو</th>
            {sessions.map((s) => (
              <th key={s.id} className="num px-0.5 font-normal text-[#7d857f]">
                {s.localDate.slice(8)}/{s.localDate.slice(5, 7)}
              </th>
            ))}
            <th className="px-1 font-semibold">الحضور</th>
            {c.memorizationEnabled ? <th className="px-1 font-semibold">الحفظ</th> : null}
            {c.preparationEnabled ? <th className="px-1 font-semibold">التحضير</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const cells = new Map<string, CellStatus>(r.timeline.map((t) => [t.sessionId, t.status]));
            return (
              <tr key={r.membershipId} className="break-inside-avoid border-b border-[#efe8d9]">
                <td className="py-1 pe-2">{r.name}</td>
                {sessions.map((s) => (
                  <td key={s.id} className="text-center">
                    {cells.get(s.id) ? <StatusDot status={cells.get(s.id) as CellStatus} size={9} /> : null}
                  </td>
                ))}
                <td className="num text-center font-semibold">{fmtPct(r.attendanceRate)}</td>
                {c.memorizationEnabled ? (
                  <td className="num text-center">{fmtPct(r.memorizationRate)}</td>
                ) : null}
                {c.preparationEnabled ? (
                  <td className="num text-center">{fmtPct(r.preparationRate)}</td>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mb-4 text-[10px] text-[#7d857f]">
        ● حاضر (أخضر) · متأخر (ذهبي) · ○ غائب بعذر · ● غائب بدون عذر (طيني) · الدائرة الفارغة الرمادية: جلسة
        ملغاة
      </p>

      {board.length ? (
        <section className="break-inside-avoid">
          <h2 className="mb-1 font-display text-base">لوحة الشرف</h2>
          <ol className="grid grid-cols-2 gap-x-6">
            {board.slice(0, 10).map((e) => (
              <li
                key={e.stats.membershipId}
                className="flex justify-between border-b border-[#efe8d9] py-0.5"
              >
                <span>
                  {e.rank}. {e.stats.name}
                </span>
                <span className="num">{fmtPct(e.rate)}</span>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      <footer className="mt-6 text-[10px] text-[#7d857f]">
        أُنشئ في {fmtDate(probe.today, { day: "numeric", month: "long", year: "numeric" })} — وثيقة داخلية تخص
        المشرفين ومسؤولي المجلس.
      </footer>
    </article>
  );
}
