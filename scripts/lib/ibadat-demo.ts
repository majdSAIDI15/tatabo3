import type { Ibadah } from "@/domain/ibadat";
import { addDays, type LocalDate, weekdayOf } from "@/domain/time";

/**
 * A believable calendar of «عبادات» for one demo member: they started 3 weeks to 4 months ago, keep up their
 * morning and evening adhkar more than the night prayer, fast some Mondays and Thursdays, and are getting better,
 * worse, or staying the same.
 */
export function demoIbadat(rand: () => number, personId: string, today: LocalDate) {
  const chance = (p: number) => rand() < p;
  const diligence = 0.35 + rand() * 0.6;
  const trend = [-1, 0, 0, 1][Math.floor(rand() * 4)] ?? 0;
  const startedDaysAgo = 20 + Math.floor(rand() * 100);
  const rows: { personId: string; localDate: LocalDate; kind: Ibadah }[] = [];
  for (let i = startedDaysAgo; i >= 0; i--) {
    const localDate = addDays(today, -i);
    const progress = 1 - i / startedDaysAgo;
    const p = Math.min(0.97, Math.max(0.05, diligence + trend * (progress - 0.5) * 0.5));
    const add = (kind: Ibadah, q: number) => {
      if (chance(q)) rows.push({ personId, localDate, kind });
    };
    add("adhkar_sabah", p);
    add("wird", p * 0.9);
    // Today is not over: the evening and the night are still to come.
    if (i > 0) {
      add("adhkar_masaa", p * 0.85);
      add("qiyam", p * 0.45);
    }
    const wd = weekdayOf(localDate);
    add("siyam", wd === 1 || wd === 4 ? p * 0.55 : 0.02);
  }
  // The first day always has something: it is when they started.
  const first = addDays(today, -startedDaysAgo);
  if (!rows.some((r) => r.localDate === first))
    rows.unshift({ personId, localDate: first, kind: "adhkar_sabah" });
  return rows;
}
