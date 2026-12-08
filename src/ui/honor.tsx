import type { LeaderboardEntry } from "@/domain/stats";
import { Avatar } from "./avatar";
import { fmtPct } from "./format";
import { EmptyState, Star } from "./ornament";

/**
 * لوحة الشرف: only the top of the ranking, never a bottom list (dignity principle, PLAN §8.7).
 */
export function HonorBoard({
  board,
  council,
  limit = 10,
}: {
  board: LeaderboardEntry[];
  council: { memorizationEnabled: boolean; preparationEnabled: boolean; leaderboardMinSessions: number };
  limit?: number;
}) {
  const top = board.slice(0, limit);
  const streaks = [...board]
    .sort((a, b) => b.stats.bestStreak - a.stats.bestStreak)
    .filter((e) => e.stats.bestStreak >= 3)
    .slice(0, 5);
  if (top.length === 0)
    return (
      <EmptyState title="لوحة الشرف فارغة بعد">
        تظهر الأسماء بعد استيفاء الحد الأدنى من الجلسات ({council.leaderboardMinSessions}).
      </EmptyState>
    );
  const [first, second, third] = top;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_300px]">
      <section>
        {/* Podium */}
        <div className="mb-4 grid grid-cols-3 items-end gap-2 text-center">
          {[second, first, third].map((e, i) =>
            e ? (
              <div
                key={e.stats.membershipId}
                className={`card relative px-2 pb-3 animate-rise ${i === 1 ? "pt-6" : "pt-4"}`}
                style={{ animationDelay: `${i * 90}ms`, minHeight: i === 1 ? 168 : 136 }}
              >
                <div className="relative mx-auto mb-2 w-fit">
                  <Avatar src={e.stats.avatar} name={e.stats.name} size={i === 1 ? 56 : 44} />
                  <Star
                    size={i === 1 ? 22 : 18}
                    className={`absolute -bottom-1 -end-1 ${e.rank === 1 ? "text-accent" : "text-ink-faint"}`}
                  />
                </div>
                <div className="line-clamp-2 font-semibold leading-snug">{e.stats.name}</div>
                <div className="num mt-1 font-display text-2xl">{fmtPct(e.rate)}</div>
                <div className="eyebrow">المرتبة {e.rank}</div>
              </div>
            ) : (
              <div key={i} />
            ),
          )}
        </div>
        <ol className="card divide-y divide-rule">
          {top.slice(3).map((e) => (
            <li key={e.stats.membershipId} className="flex items-center gap-3 px-4 py-2.5">
              <span className="num w-6 text-center text-ink-faint">{e.rank}</span>
              <Avatar src={e.stats.avatar} name={e.stats.name} size={24} />
              <span className="flex-1 truncate">{e.stats.name}</span>
              {council.memorizationEnabled ? (
                <span className="num hidden text-xs text-ink-soft sm:inline">
                  حفظ {fmtPct(e.stats.memorizationRate)}
                </span>
              ) : null}
              {council.preparationEnabled ? (
                <span className="num hidden text-xs text-ink-soft sm:inline">
                  تحضير {fmtPct(e.stats.preparationRate)}
                </span>
              ) : null}
              <span className="num w-12 text-end font-semibold">{fmtPct(e.rate)}</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-xs text-ink-faint">
          الترتيب حسب نسبة الحضور، ثم التبكير، ثم الحفظ، ثم التحضير، ثم أقل دقائق تأخر. الحد الأدنى:{" "}
          {council.leaderboardMinSessions} جلسات.
        </p>
      </section>
      <aside className="card h-fit p-4">
        <h2 className="mb-3 font-display text-lg">أطول سلاسل الحضور</h2>
        <ul className="space-y-2">
          {streaks.map((e) => (
            <li key={e.stats.membershipId} className="flex items-center gap-2">
              <Star size={14} className="text-accent" />
              <Avatar src={e.stats.avatar} name={e.stats.name} size={24} />
              <span className="flex-1 truncate">{e.stats.name}</span>
              <span className="num text-sm font-semibold">{e.stats.bestStreak} جلسة</span>
            </li>
          ))}
          {streaks.length === 0 ? <li className="text-sm text-ink-soft">لا سلاسل طويلة بعد.</li> : null}
        </ul>
      </aside>
    </div>
  );
}
