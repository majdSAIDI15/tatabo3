import { notFound } from "next/navigation";
import { addDays } from "@/domain/time";
import { getDb } from "@/server/db/client";
import { listSessions } from "@/server/services/sessions";
import { resolveShareToken } from "@/server/services/share";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { fmtDay, fmtPct } from "@/ui/format";
import { HonorBoard } from "@/ui/honor";
import { Star } from "@/ui/ornament";
import { Sparkline, StatTile } from "@/ui/viz";

export const dynamic = "force-dynamic";
export const metadata = { title: "مجلس", robots: { index: false } };

/** A council's share link: only the sections its moderator allowed (cahier §3.7). */
export default async function SharedPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const link = await resolveShareToken(db, token);
  if (!link) notFound();
  const sections = new Set(link.link.sections);
  const data = await loadCouncilData(db, link.council.id);
  const { active, stats, board } = computeCouncil(data);
  const upcoming = sections.has("calendar")
    ? (await listSessions(db, link.council.id, data.today, addDays(data.today, 35))).filter(
        (s) => s.status !== "cancelled",
      )
    : [];
  const c = data.council;

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <header className="mb-6 flex items-center gap-3">
        <Star size={28} className="text-primary" />
        <div>
          <p className="eyebrow">مجلس</p>
          <h1 className="font-display text-3xl">{c.name}</h1>
        </div>
      </header>

      {sections.has("stats") ? (
        <section className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="نسبة الحضور" value={fmtPct(stats.attendanceRate)}>
            <Sparkline values={stats.trend.slice(-10).map((t) => t.rate)} />
          </StatTile>
          <StatTile label="الأعضاء" value={active.length} />
          <StatTile label="الجلسات المنجزة" value={stats.completedSessions} />
          {c.memorizationEnabled ? (
            <StatTile label="نسبة الحفظ" value={fmtPct(stats.memorizationRate)} />
          ) : (
            <StatTile label="نسبة التحضير" value={fmtPct(stats.preparationRate)} />
          )}
        </section>
      ) : null}

      {sections.has("honor") ? (
        <section className="mb-6">
          <h2 className="mb-3 font-display text-xl">لوحة الشرف</h2>
          <HonorBoard board={board} council={c} />
        </section>
      ) : null}

      {sections.has("calendar") ? (
        <section>
          <h2 className="mb-3 font-display text-xl">الجلسات القادمة</h2>
          <ul className="flex flex-wrap gap-2">
            {upcoming.map((s) => (
              <li key={s.id} className="chip">
                {fmtDay(s.localDate)}{" "}
                <span className="ltr num text-ink-faint">{s.startLocalTime.slice(0, 5)}</span>
              </li>
            ))}
            {upcoming.length === 0 ? <li className="text-sm text-ink-soft">لا جلسات مجدولة قريبًا.</li> : null}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
