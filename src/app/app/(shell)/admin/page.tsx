import Link from "next/link";
import { timeToMinutes, weekdayOf } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { listCouncils } from "@/server/services/councils";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { fmtPct, WEEKDAYS } from "@/ui/format";
import { Meter, Sparkline } from "@/ui/viz";

export const metadata = { title: "مقارنة المجالس" };

/** Super admin comparison: rates, growth & dropout, best days and times (cahier §3.6). */
export default async function ComparePage() {
  const actor = await requireStaff("admin.compare");
  const db = await getDb();
  const councils = await listCouncils(db, actor);
  const rows = await Promise.all(
    councils.map(async (c) => {
      const data = await loadCouncilData(db, c.id);
      const { active, stats } = computeCouncil(data);
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
      const joined = data.memberships.filter((m) => m.joinedOn >= since).length;
      const left = data.memberships.filter((m) => m.archivedOn && m.archivedOn >= since).length;
      return { c, data, members: active.length, stats, joined, left };
    }),
  );

  // Best days × time slots, across all councils.
  const slots = new Map<string, { att: number; total: number }>();
  for (const { data } of rows) {
    for (const s of data.sessions.filter((x) => x.status === "closed")) {
      const recs = data.records.filter((r) => r.sessionId === s.id && r.attendance);
      const key = `${weekdayOf(s.localDate)}:${Math.floor(timeToMinutes(s.startLocalTime) / 120) * 2}`;
      const cur = slots.get(key) ?? { att: 0, total: 0 };
      cur.total += recs.length;
      cur.att += recs.filter((r) => r.attendance !== "absent").length;
      slots.set(key, cur);
    }
  }
  const hours = [...new Set([...slots.keys()].map((k) => Number(k.split(":")[1])))].sort((a, b) => a - b);
  const days = [1, 2, 3, 4, 5, 6, 0];

  rows.sort((a, b) => (b.stats.attendanceRate ?? 0) - (a.stats.attendanceRate ?? 0));

  return (
    <div className="space-y-5">
      <section className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="eyebrow text-start">
            <tr className="border-b border-rule">
              <th className="p-3 text-start font-normal">المجلس</th>
              <th className="p-3 text-start font-normal">الحضور</th>
              <th className="p-3 text-start font-normal">الاتجاه</th>
              <th className="p-3 text-start font-normal">الحفظ</th>
              <th className="p-3 text-start font-normal">التحضير</th>
              <th className="p-3 text-start font-normal">الأعضاء</th>
              <th className="p-3 text-start font-normal">الحركة (90 يومًا)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ c, stats, members, joined, left }) => (
              <tr key={c.id} className="border-b border-rule last:border-0">
                <td className="p-3">
                  <Link href={`/app/m/${c.id}`} className="font-semibold hover:underline">
                    {c.name}
                  </Link>
                </td>
                <td className="p-3">
                  <div className="flex items-center gap-2">
                    <span className="num w-10 font-semibold">{fmtPct(stats.attendanceRate)}</span>
                    <span className="w-24">
                      <Meter rate={stats.attendanceRate} />
                    </span>
                  </div>
                </td>
                <td className="p-3">
                  <Sparkline values={stats.trend.slice(-12).map((t) => t.rate)} width={90} height={24} />
                </td>
                <td className="num p-3">{c.memorizationEnabled ? fmtPct(stats.memorizationRate) : "—"}</td>
                <td className="num p-3">{c.preparationEnabled ? fmtPct(stats.preparationRate) : "—"}</td>
                <td className="num p-3">{members}</td>
                <td className="num p-3">
                  <span className="text-present">
                    انضم <b className="ltr">{joined}</b>
                  </span>{" "}
                  ·{" "}
                  <span className="text-unexcused">
                    غادر <b className="ltr">{left}</b>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card p-4">
        <h2 className="mb-1 font-display text-lg">أفضل الأيام والأوقات حضورًا</h2>
        <p className="mb-3 text-xs text-ink-faint">نسبة الحضور حسب يوم الجلسة وساعة بدايتها (كل المجالس).</p>
        {hours.length === 0 ? (
          <p className="text-sm text-ink-soft">لا بيانات بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="border-separate text-sm" style={{ borderSpacing: 4 }}>
              <thead>
                <tr>
                  <th />
                  {hours.map((h) => (
                    <th key={h} className="eyebrow num font-normal">
                      {String(h).padStart(2, "0")}:00
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d}>
                    <th className="pe-2 text-start font-normal">{WEEKDAYS[d]}</th>
                    {hours.map((h) => {
                      const v = slots.get(`${d}:${h}`);
                      const r = v?.total ? v.att / v.total : null;
                      return (
                        <td key={h}>
                          <div
                            className="num grid h-10 w-16 place-items-center rounded-[var(--radius-ctl)] text-xs"
                            style={{
                              background:
                                r === null
                                  ? "transparent"
                                  : `color-mix(in oklab, var(--primary) ${Math.round(r * 85)}%, var(--sheet))`,
                              color: r !== null && r > 0.6 ? "var(--on-primary)" : undefined,
                              border: r === null ? "1px dashed var(--rule)" : undefined,
                            }}
                          >
                            {r === null ? "" : fmtPct(r)}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
