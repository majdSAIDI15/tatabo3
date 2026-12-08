import { Plus } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/permissions";
import { listCouncils } from "@/server/services/councils";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { fmtDay, fmtPct } from "@/ui/format";
import { EmptyState } from "@/ui/ornament";
import { Sparkline } from "@/ui/viz";

export const metadata = { title: "المجالس" };

export default async function CouncilsPage({
  searchParams,
}: {
  searchParams: Promise<{ archived?: string }>;
}) {
  const actor = await requireStaff();
  const archived = (await searchParams).archived === "1";
  const db = await getDb();
  const councils = await listCouncils(db, actor, { archived });
  const cards = await Promise.all(
    councils.map(async (c) => {
      const data = await loadCouncilData(db, c.id);
      const { active, stats } = computeCouncil(data);
      const last = data.sessions
        .filter((s) => s.status === "closed")
        .sort((a, b) => b.localDate.localeCompare(a.localDate))[0];
      return { c, members: active.length, stats, last };
    }),
  );
  return (
    <main className="mx-auto max-w-6xl px-4 py-6 md:px-8">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl">المجالس</h1>
        <div className="flex gap-2">
          <Link href={archived ? "/app/m" : "/app/m?archived=1"} className="chip" aria-pressed={archived}>
            الأرشيف
          </Link>
          {can(actor, "council.create") ? (
            <Link href="/app/m/new" className="btn btn-primary">
              <Plus size={18} /> مجلس جديد
            </Link>
          ) : null}
        </div>
      </header>
      {cards.length === 0 ? <EmptyState title={archived ? "لا مجالس مؤرشفة" : "لا مجالس بعد"} /> : null}
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(({ c, members, stats, last }, i) => (
          <li key={c.id} className="animate-rise" style={{ animationDelay: `${i * 50}ms` }}>
            <Link
              href={`/app/m/${c.id}`}
              className="card group block p-5 transition-colors hover:border-primary"
            >
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display text-xl group-hover:text-primary">{c.name}</h2>
                <span className="eyebrow shrink-0">{c.isPublic ? "معلن" : "خاص"}</span>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div>
                  <div className="num font-display text-3xl leading-none">{fmtPct(stats.attendanceRate)}</div>
                  <div className="eyebrow mt-1">نسبة الحضور</div>
                </div>
                <Sparkline values={stats.trend.slice(-10).map((t) => t.rate)} />
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 border-t border-rule pt-3 text-sm">
                <div>
                  <dt className="eyebrow">الأعضاء</dt>
                  <dd className="num font-semibold">{members}</dd>
                </div>
                <div>
                  <dt className="eyebrow">الجلسات</dt>
                  <dd className="num font-semibold">{stats.completedSessions}</dd>
                </div>
                <div>
                  <dt className="eyebrow">آخر نشاط</dt>
                  <dd className="font-semibold">{last ? fmtDay(last.localDate) : "—"}</dd>
                </div>
              </dl>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
