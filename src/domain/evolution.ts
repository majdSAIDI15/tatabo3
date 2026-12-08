import { isCounted } from "./session-state";
import {
  type MemberStats,
  memberStats,
  type StatMembership,
  type StatRecord,
  type StatSession,
} from "./stats";
import { compareDates, type LocalDate } from "./time";

/** What is counted session by session. */
export const MEASURES = ["attendance", "memorization", "preparation"] as const;
export type Measure = (typeof MEASURES)[number];
/** What can be shown: the three measures, and «النتيجة», which sums them up. */
export type Metric = Measure | "score";

export interface Modules {
  memorizationEnabled: boolean;
  preparationEnabled: boolean;
}

/**
 * «النتيجة العامة»: the average of attendance, memorization and preparation, counting only the modules that are on
 * (and that have something to measure). One number to compare members and to follow over time.
 */
export function overallScore(r: Record<Measure, number | null>, modules: Modules): number | null {
  const parts = [
    r.attendance,
    modules.memorizationEnabled ? r.memorization : null,
    modules.preparationEnabled ? r.preparation : null,
  ].filter((v): v is number => v !== null);
  return parts.length ? parts.reduce((a, v) => a + v, 0) / parts.length : null;
}

/** Rates at one session, averaged over that session and the ones just before it. */
export interface EvolutionPoint extends Record<Metric, number | null> {
  localDate: LocalDate;
}

/** A single session gives a member 0% or 100%; the last four together show a direction. */
export const EVOLUTION_WINDOW = 4;

type Tally = Record<Measure, [good: number, total: number]>;

/** The same counting rules as every other figure: `memberStats` on one session. */
function tally(s: MemberStats): Tally {
  return {
    attendance: [s.present + s.late, s.counted],
    memorization: [s.mastered + s.needsReview, s.mastered + s.needsReview + s.notMemorized],
    preparation: [s.prepared, s.prepared + s.notPrepared],
  };
}

function rolling(dates: LocalDate[], tallies: Tally[][], modules: Modules): EvolutionPoint[] {
  return dates.map((localDate, i) => {
    const recent = tallies.slice(Math.max(0, i - EVOLUTION_WINDOW + 1), i + 1).flat();
    const rate = (m: Measure) => {
      const total = recent.reduce((a, t) => a + t[m][1], 0);
      return total === 0 ? null : recent.reduce((a, t) => a + t[m][0], 0) / total;
    };
    const r = {
      attendance: rate("attendance"),
      memorization: rate("memorization"),
      preparation: rate("preparation"),
    };
    return { localDate, ...r, score: overallScore(r, modules) };
  });
}

/** Evolution over time of the whole council and of each member, oldest session first. */
export function evolution(
  memberships: StatMembership[],
  sessions: StatSession[],
  records: Map<string, StatRecord>,
  modules: Modules = { memorizationEnabled: true, preparationEnabled: true },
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
      modules,
    ),
    members: new Map(
      memberships.map((m, k) => [
        m.id,
        rolling(
          dates,
          (perMember[k] as Tally[]).map((t) => [t]),
          modules,
        ),
      ]),
    ),
  };
}
