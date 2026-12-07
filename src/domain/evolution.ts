import { isCounted } from "./session-state";
import {
  type MemberStats,
  memberStats,
  type StatMembership,
  type StatRecord,
  type StatSession,
} from "./stats";
import { compareDates, type LocalDate } from "./time";

export const METRICS = ["attendance", "memorization", "preparation"] as const;
export type Metric = (typeof METRICS)[number];

/** Rates at one session, averaged over that session and the ones just before it. */
export interface EvolutionPoint extends Record<Metric, number | null> {
  localDate: LocalDate;
}

/** A single session gives a member 0% or 100%; the last four together show a direction. */
export const EVOLUTION_WINDOW = 4;

type Tally = Record<Metric, [good: number, total: number]>;

/** The same counting rules as every other figure: `memberStats` on one session. */
function tally(s: MemberStats): Tally {
  return {
    attendance: [s.present + s.late, s.counted],
    memorization: [s.mastered + s.needsReview, s.mastered + s.needsReview + s.notMemorized],
    preparation: [s.prepared, s.prepared + s.notPrepared],
  };
}

function rolling(dates: LocalDate[], tallies: Tally[][]): EvolutionPoint[] {
  return dates.map((localDate, i) => {
    const recent = tallies.slice(Math.max(0, i - EVOLUTION_WINDOW + 1), i + 1).flat();
    const rate = (m: Metric) => {
      const total = recent.reduce((a, t) => a + t[m][1], 0);
      return total === 0 ? null : recent.reduce((a, t) => a + t[m][0], 0) / total;
    };
    return {
      localDate,
      attendance: rate("attendance"),
      memorization: rate("memorization"),
      preparation: rate("preparation"),
    };
  });
}

/** Evolution over time of the whole council and of each member, oldest session first. */
export function evolution(
  memberships: StatMembership[],
  sessions: StatSession[],
  records: Map<string, StatRecord>,
): { council: EvolutionPoint[]; members: Map<string, EvolutionPoint[]> } {
  const closed = sessions
    .filter((s) => isCounted(s.status))
    .sort((a, b) => compareDates(a.localDate, b.localDate));
  const dates = closed.map((s) => s.localDate);
  const perMember = memberships.map((m) => closed.map((s) => tally(memberStats(m, [s], records))));
  return {
    council: rolling(
      dates,
      closed.map((_, i) => perMember.map((t) => t[i] as Tally)),
    ),
    members: new Map(
      memberships.map((m, k) => [
        m.id,
        rolling(
          dates,
          (perMember[k] as Tally[]).map((t) => [t]),
        ),
      ]),
    ),
  };
}
