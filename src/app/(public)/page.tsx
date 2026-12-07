import { eq } from "drizzle-orm";
import Link from "next/link";
import { memberLogoutAction } from "@/app/actions/member";
import { currentMember } from "@/server/auth/member";
import { currentStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { councilSchedules } from "@/server/db/schema";
import { membershipsOf } from "@/server/services/membership";
import { publicOverview } from "@/server/services/stats";
import { AccountEntry } from "@/ui/account-entry";
import { fmtPct, WEEKDAYS } from "@/ui/format";
import { MyAvatar } from "@/ui/my-avatar";
import { EmptyState, PatternBand, Star } from "@/ui/ornament";
import { type CouncilItem, CouncilList } from "./council-list";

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

/** The councils: see them, join or leave them in one tap. Aggregated figures only, never another member's name. */
export default async function Home() {
  const db = await getDb();
  const [me, staff] = await Promise.all([currentMember(), currentStaff()]);
  const mine = new Set(
    me
      ? [...(await membershipsOf(db, me)).values()].filter((m) => !m.archivedOn).map((m) => m.councilId)
      : [],
  );
  const { councils, totals } = await publicOverview(db, [...mine]);
  const items: CouncilItem[] = await Promise.all(
    councils.map(async ({ council, today, members, stats }) => {
      const rows = await db.select().from(councilSchedules).where(eq(councilSchedules.councilId, council.id));
      return {
        id: council.id,
        name: council.name,
        description: council.description,
        schedule: scheduleLabel(
          rows.filter((r) => r.validFrom <= today && (r.validTo === null || r.validTo >= today)),
        ),
        members,
        rate: stats.attendanceRate,
        joined: mine.has(council.id),
        listed: council.isPublic,
      };
    }),
  );
  items.sort((a, b) => Number(b.joined) - Number(a.joined) || a.name.localeCompare(b.name, "ar"));

  return (
    <main className="min-h-dvh pb-8">
      <section className="relative overflow-hidden border-b border-rule bg-sheet">
        <PatternBand className="absolute inset-0 text-primary" />
        <div className="relative mx-auto max-w-5xl px-5 pt-4 pb-6">
          <div className="flex items-center gap-2">
            <Star size={26} className="text-primary" />
            <span className="font-display text-2xl">مجلس</span>
            {staff ? (
              <Link href="/app" className="btn btn-ghost ms-auto bg-sheet px-3 text-sm">
                لوحة التسيير
              </Link>
            ) : null}
          </div>
          {me ? (
            <div className="mt-5 flex flex-wrap items-center gap-x-3 animate-rise">
              <MyAvatar src={me.avatar ?? null} name={me.name} />
              <h1 className="font-display text-2xl leading-snug">السلام عليكم، {me.name}</h1>
              <form action={memberLogoutAction}>
                <button
                  type="submit"
                  className="min-h-11 text-sm text-ink-soft underline-offset-4 hover:underline"
                >
                  خروج
                </button>
              </form>
            </div>
          ) : (
            <div className="mt-5 grid gap-5 md:grid-cols-[1.2fr_1fr] md:items-center">
              <div className="animate-rise">
                <h1 className="font-display text-2xl leading-snug md:text-3xl">مجالس تدارس القرآن الكريم</h1>
                <p className="mt-2 hidden font-quran text-xl leading-loose text-ink-soft md:block">
                  «وَمَا اجْتَمَعَ قَوْمٌ فِي بَيْتٍ مِنْ بُيُوتِ اللَّهِ يَتْلُونَ كِتَابَ اللَّهِ وَيَتَدَارَسُونَهُ بَيْنَهُمْ إِلَّا نَزَلَتْ عَلَيْهِمُ السَّكِينَةُ»
                </p>
              </div>
              <div className="card p-4 animate-rise [animation-delay:120ms]">
                <AccountEntry />
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-5 py-5">
        <h2 className="sr-only">المجالس المتاحة</h2>
        {items.length ? (
          <CouncilList councils={items} known={me !== null} />
        ) : (
          <EmptyState title="لا مجالس متاحة بعد" />
        )}

        <dl className="mt-5 grid grid-cols-4 divide-x divide-rule text-center">
          {[
            ["المجالس", totals.councils],
            ["الأعضاء", totals.members],
            ["الجلسات", totals.completed],
            ["الحضور", fmtPct(totals.attendanceRate)],
          ].map(([k, v]) => (
            <div key={String(k)}>
              <dd className="num font-display text-xl">{v}</dd>
              <dt className="eyebrow">{k}</dt>
            </div>
          ))}
        </dl>
      </section>
    </main>
  );
}
