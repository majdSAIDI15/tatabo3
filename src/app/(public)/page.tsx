import { eq } from "drizzle-orm";
import Link from "next/link";
import { currentStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { councilSchedules } from "@/server/db/schema";
import { publicOverview } from "@/server/services/stats";
import { arCount, fmtPct, WEEKDAYS } from "@/ui/format";
import { EmptyState, PatternBand, Star } from "@/ui/ornament";

export const dynamic = "force-dynamic";

/** "الثلاثاء والجمعة 18:30", or day by day when the times differ. */
function scheduleLabel(rows: { weekday: number; startTime: string }[]) {
  const slots = [...rows]
    .sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7))
    .map((r) => ({ day: WEEKDAYS[r.weekday], time: r.startTime.slice(0, 5) }));
  const times = new Set(slots.map((s) => s.time));
  return times.size === 1
    ? `${slots.map((s) => s.day).join(" و")} ${slots[0]?.time}`
    : slots.map((s) => `${s.day} ${s.time}`).join(" · ");
}

/** Public page: the listed councils and their aggregated figures, never a name (cahier §3.7). */
export default async function Home() {
  const db = await getDb();
  const [staff, { councils, totals }] = await Promise.all([currentStaff(), publicOverview(db)]);
  const items = await Promise.all(
    councils.map(async ({ council, today, members, stats }) => {
      const rows = await db.select().from(councilSchedules).where(eq(councilSchedules.councilId, council.id));
      return {
        council,
        members,
        rate: stats.attendanceRate,
        schedule: scheduleLabel(
          rows.filter((r) => r.validFrom <= today && (r.validTo === null || r.validTo >= today)),
        ),
      };
    }),
  );
  items.sort((a, b) => a.council.name.localeCompare(b.council.name, "ar"));

  return (
    <main className="min-h-dvh pb-8">
      <section className="relative overflow-hidden border-b border-rule bg-sheet">
        <PatternBand className="absolute inset-0 text-primary" />
        <div className="relative mx-auto max-w-5xl px-5 pt-4 pb-8">
          <div className="flex items-center gap-2">
            <Star size={26} className="text-primary" />
            <span className="font-display text-2xl">مجلس</span>
            <Link href={staff ? "/app" : "/login"} className="btn btn-ghost ms-auto bg-sheet px-3 text-sm">
              {staff ? "لوحة التسيير" : "دخول المسؤولين"}
            </Link>
          </div>
          <h1 className="mt-6 font-display text-2xl leading-snug md:text-3xl animate-rise">
            مجالس تدارس القرآن الكريم
          </h1>
          <p className="mt-2 max-w-3xl font-quran text-lg leading-loose text-ink-soft md:text-xl animate-rise [animation-delay:100ms]">
            «وَمَا اجْتَمَعَ قَوْمٌ فِي بَيْتٍ مِنْ بُيُوتِ اللَّهِ يَتْلُونَ كِتَابَ اللَّهِ وَيَتَدَارَسُونَهُ بَيْنَهُمْ إِلَّا نَزَلَتْ عَلَيْهِمُ السَّكِينَةُ»
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-5">
        <dl className="mb-5 grid grid-cols-4 divide-x divide-rule text-center">
          {[
            ["المجالس", totals.councils],
            ["الأعضاء", totals.members],
            ["الجلسات", totals.completed],
            ["الحضور", fmtPct(totals.attendanceRate)],
          ].map(([k, v]) => (
            <div key={String(k)}>
              <dd className="num font-display text-2xl">{v}</dd>
              <dt className="eyebrow">{k}</dt>
            </div>
          ))}
        </dl>
        {items.length ? (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {items.map(({ council, members, rate, schedule }, i) => (
              <li
                key={council.id}
                className="card flex items-center gap-4 p-4 animate-rise"
                style={{ animationDelay: `${120 + i * 60}ms` }}
              >
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-lg leading-snug">{council.name}</h2>
                  {council.description ? (
                    <p className="truncate text-sm text-ink-soft">{council.description}</p>
                  ) : null}
                  <p className="mt-1 text-sm text-ink-soft">
                    {schedule || "لا مواعيد ثابتة"} ·{" "}
                    <span className="text-ink-faint">
                      {arCount(members, "عضو واحد", "عضوان", "أعضاء", "عضوًا")}
                    </span>
                  </p>
                </div>
                {rate !== null ? (
                  <div className="text-center">
                    <div className="num font-display text-xl">{fmtPct(rate)}</div>
                    <div className="eyebrow">حضور</div>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="لا مجالس معلنة بعد" />
        )}
      </section>
    </main>
  );
}
