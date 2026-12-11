import { type Ibadah, type IbadahEntry, ibadatSeries, tracksDaily } from "./ibadat";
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
/** What can be shown: the three measures, the members' «عبادات», and «النتيجة», which sums them up. */
export type Metric = Measure | "ibadat" | "score";

export interface Modules {
  memorizationEnabled: boolean;
  preparationEnabled: boolean;
  /** The «عبادات» the council counts; their daily ones join the score. */
  ibadat?: readonly Ibadah[];
}

/**
 * «النتيجة العامة»: the average of attendance, memorization, preparation and the daily «عبادات», counting only the
 * modules that are on (and that have something to measure: a member who never noted their «عبادات» is judged on
 * the rest). One number to compare members and to follow over time.
 */
export function overallScore(
  r: Record<Measure, number | null> & { ibadat?: number | null },
  modules: Modules,
): number | null {
  const parts = [
    r.attendance,
    modules.memorizationEnabled ? r.memorization : null,
    modules.preparationEnabled ? r.preparation : null,
    modules.ibadat && tracksDaily(modules.ibadat) ? (r.ibadat ?? null) : null,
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

function rolling(
  dates: LocalDate[],
  tallies: Tally[][],
  modules: Modules,
  ibadat: (number | null)[],
): EvolutionPoint[] {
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
      ibadat: ibadat[i] ?? null,
    };
    return { localDate, ...r, score: overallScore(r, modules) };
  });
}

/** The members' ticks, by person (see `loadIbadat`). */
export interface IbadatInput {
  entries: Map<string, IbadahEntry[]>;
  since: Map<string, LocalDate>;
}

/**
 * Evolution over time of the whole council and of each member, oldest session first. For the «عبادات», each point
 * looks at the 28 days before that session; the council's is the average of the members who note them.
 */
export function evolution(
  memberships: (StatMembership & { personId?: string })[],
  sessions: StatSession[],
  records: Map<string, StatRecord>,
  modules: Modules = { memorizationEnabled: true, preparationEnabled: true },
  ibadat?: IbadatInput,
): { council: EvolutionPoint[]; members: Map<string, EvolutionPoint[]> } {
  const closed = sessions
    .filter((s) => isCounted(s.status))
    .sort((a, b) => compareDates(a.localDate, b.localDate));
  const dates = closed.map((s) => s.localDate);
  const perMember = memberships.map((m) => closed.map((s) => tally(memberStats(m, [s], records))));
  const kinds = modules.ibadat ?? [];
  const series = memberships.map((m) => {
    if (!ibadat || !m.personId || !tracksDaily(kinds)) return dates.map(() => null);
    const values = ibadatSeries(
      ibadat.entries.get(m.personId) ?? [],
      ibadat.since.get(m.personId) ?? null,
      dates,
      kinds,
      m.joinedOn,
    );
    return values.map((v, i) =>
      m.archivedOn && compareDates(dates[i] as LocalDate, m.archivedOn) > 0 ? null : v,
    );
  });
  const councilIbadat = dates.map((_, i) => {
    const values = series.map((s) => s[i]).filter((v): v is number => v !== null && v !== undefined);
    return values.length ? values.reduce((a, v) => a + v, 0) / values.length : null;
  });
  return {
    council: rolling(
      dates,
      closed.map((_, i) => perMember.map((t) => t[i] as Tally)),
      modules,
      councilIbadat,
    ),
    members: new Map(
      memberships.map((m, k) => [
        m.id,
        rolling(
          dates,
          (perMember[k] as Tally[]).map((t) => [t]),
          modules,
          series[k] ?? [],
        ),
      ]),
    ),
  };
}
