import type { AbsenceReason, Attendance, Memorization, Preparation, SessionStatus } from "@/server/db/schema";
import { compareArabic } from "./arabic";
import { isCounted } from "./session-state";
import { compareDates, type LocalDate } from "./time";

/**
 * The calculation engine (cahier §4, PLAN §6). Pure functions, single source of truth for every
 * figure shown in the app, the exports and the public pages.
 */

export interface StatSession {
  id: string;
  localDate: LocalDate;
  status: SessionStatus;
  isHoliday?: boolean;
  memorizationEnabled: boolean;
  preparationEnabled: boolean;
}

export interface StatMembership {
  id: string;
  name: string;
  /** Image URL, or null for initials. */
  avatar?: string | null;
  joinedOn: LocalDate;
  archivedOn: LocalDate | null;
}

export interface StatRecord {
  sessionId: string;
  membershipId: string;
  attendance: Attendance | null;
  lateMinutes: number | null;
  earlyMinutes: number | null;
  absenceExcused: boolean | null;
  absenceReason?: AbsenceReason | null;
  memorization: Memorization | null;
  preparation: Preparation | null;
}

export type CellStatus =
  | "present"
  | "late"
  | "absent_excused"
  | "absent_unexcused"
  | "unrecorded"
  | "cancelled"
  | "not_member";

export interface MemberStats {
  membershipId: string;
  name: string;
  avatar: string | null;
  counted: number;
  present: number;
  late: number;
  absentExcused: number;
  absentUnexcused: number;
  /** 0–1, null when no counted session yet. */
  attendanceRate: number | null;
  mastered: number;
  needsReview: number;
  notMemorized: number;
  memorizationRate: number | null;
  prepared: number;
  notPrepared: number;
  preparationRate: number | null;
  currentStreak: number;
  bestStreak: number;
  /** Mean signed early-arrival minutes over attended sessions with a recorded time; null if none. */
  avgEarlyMinutes: number | null;
  totalLateMinutes: number;
  /** Chronological (oldest first) statuses over the given sessions. */
  timeline: {
    sessionId: string;
    localDate: LocalDate;
    status: CellStatus;
    memorization: Memorization | null;
  }[];
}

export const recordKey = (sessionId: string, membershipId: string) => `${sessionId}:${membershipId}`;

export function indexRecords<T extends StatRecord>(records: T[]): Map<string, T> {
  return new Map(records.map((r) => [recordKey(r.sessionId, r.membershipId), r]));
}

export function inMembershipWindow(m: Pick<StatMembership, "joinedOn" | "archivedOn">, d: LocalDate) {
  return compareDates(d, m.joinedOn) >= 0 && (m.archivedOn === null || compareDates(d, m.archivedOn) <= 0);
}

function cellOf(rec: StatRecord | undefined): CellStatus {
  if (!rec?.attendance) return "unrecorded";
  if (rec.attendance === "absent") return rec.absenceExcused ? "absent_excused" : "absent_unexcused";
  return rec.attendance;
}

const ratio = (num: number, den: number) => (den === 0 ? null : num / den);

/**
 * @param sessions all sessions of the period, any status, sorted or not.
 */
export function memberStats(
  m: StatMembership,
  sessions: StatSession[],
  records: Map<string, StatRecord>,
): MemberStats {
  const sorted = [...sessions].sort((a, b) => compareDates(a.localDate, b.localDate));
  const s: MemberStats = {
    membershipId: m.id,
    name: m.name,
    avatar: m.avatar ?? null,
    counted: 0,
    present: 0,
    late: 0,
    absentExcused: 0,
    absentUnexcused: 0,
    attendanceRate: null,
    mastered: 0,
    needsReview: 0,
    notMemorized: 0,
    memorizationRate: null,
    prepared: 0,
    notPrepared: 0,
    preparationRate: null,
    currentStreak: 0,
    bestStreak: 0,
    avgEarlyMinutes: null,
    totalLateMinutes: 0,
    timeline: [],
  };
  let earlySum = 0;
  let earlyCount = 0;

  for (const ses of sorted) {
    const inWindow = inMembershipWindow(m, ses.localDate);
    const rec = records.get(recordKey(ses.id, m.id));

    if (ses.status === "cancelled") {
      // Cancelled sessions and holidays neither count nor break the streak (cahier §4.6).
      if (inWindow)
        s.timeline.push({
          sessionId: ses.id,
          localDate: ses.localDate,
          status: "cancelled",
          memorization: null,
        });
      continue;
    }
    if (!inWindow) continue;
    if (!isCounted(ses.status)) continue;

    const cell = cellOf(rec);
    s.timeline.push({
      sessionId: ses.id,
      localDate: ses.localDate,
      status: cell,
      memorization: rec?.memorization ?? null,
    });
    // A closed session where the member has no record (e.g. join date moved back afterwards) is not held
    // against them.
    if (cell === "unrecorded" || !rec) continue;

    s.counted++;
    if (cell === "present" || cell === "late") {
      if (cell === "present") s.present++;
      else s.late++;
      s.currentStreak++;
      s.bestStreak = Math.max(s.bestStreak, s.currentStreak);
      s.totalLateMinutes += rec.lateMinutes ?? 0;
      if (rec.earlyMinutes !== null && rec.earlyMinutes !== undefined) {
        earlySum += rec.earlyMinutes;
        earlyCount++;
      }
      // Memorization / preparation: only sessions attended, with the module on and a rating recorded.
      if (ses.memorizationEnabled && rec.memorization) {
        if (rec.memorization === "mastered") s.mastered++;
        else if (rec.memorization === "needs_review") s.needsReview++;
        else s.notMemorized++;
      }
      if (ses.preparationEnabled && rec.preparation) {
        if (rec.preparation === "prepared") s.prepared++;
        else s.notPrepared++;
      }
    } else {
      // Any absence, excused or not, resets the streak.
      if (cell === "absent_excused") s.absentExcused++;
      else s.absentUnexcused++;
      s.currentStreak = 0;
    }
  }

  s.attendanceRate = ratio(s.present + s.late, s.counted);
  s.memorizationRate = ratio(s.mastered + s.needsReview, s.mastered + s.needsReview + s.notMemorized);
  s.preparationRate = ratio(s.prepared, s.prepared + s.notPrepared);
  s.avgEarlyMinutes = earlyCount === 0 ? null : earlySum / earlyCount;
  return s;
}

/* ───────────────────────────── Honor board (cahier §4.7) ───────────────────────────── */

export interface LeaderboardOptions {
  minSessions: number;
  belowMinMode: "hide" | "vs_total";
  /** Completed (closed) sessions of the council over the period, for the "vs_total" mode. */
  totalCompleted: number;
  limit?: number;
}

export interface LeaderboardEntry {
  rank: number;
  stats: MemberStats;
  /** Rate used for ranking (may be relative to all completed sessions in "vs_total" mode). */
  rate: number;
  belowMinimum: boolean;
}

export function compareForLeaderboard(
  a: { rate: number; stats: MemberStats },
  b: { rate: number; stats: MemberStats },
): number {
  return (
    b.rate - a.rate ||
    (b.stats.avgEarlyMinutes ?? 0) - (a.stats.avgEarlyMinutes ?? 0) ||
    (b.stats.memorizationRate ?? 0) - (a.stats.memorizationRate ?? 0) ||
    (b.stats.preparationRate ?? 0) - (a.stats.preparationRate ?? 0) ||
    a.stats.totalLateMinutes - b.stats.totalLateMinutes ||
    compareArabic(a.stats.name, b.stats.name)
  );
}

export function leaderboard(all: MemberStats[], opts: LeaderboardOptions): LeaderboardEntry[] {
  const rows: Omit<LeaderboardEntry, "rank">[] = [];
  for (const st of all) {
    if (st.counted === 0) continue;
    const below = st.counted < opts.minSessions;
    if (below && opts.belowMinMode === "hide") continue;
    const rate =
      below && opts.totalCompleted > 0
        ? (st.present + st.late) / opts.totalCompleted
        : (st.attendanceRate ?? 0);
    rows.push({ stats: st, rate, belowMinimum: below });
  }
  rows.sort(compareForLeaderboard);
  const limited = opts.limit ? rows.slice(0, opts.limit) : rows;
  return limited.map((r, i) => ({ ...r, rank: i + 1 }));
}

/* ───────────────────────────── Council aggregates ───────────────────────────── */

export interface CouncilStats {
  completedSessions: number;
  attendanceRate: number | null;
  memorizationRate: number | null;
  preparationRate: number | null;
  distribution: { present: number; late: number; absentExcused: number; absentUnexcused: number };
  /** Attendance rate of each completed session, oldest first. */
  trend: { sessionId: string; localDate: LocalDate; rate: number | null }[];
}

export function councilStats(
  memberships: StatMembership[],
  sessions: StatSession[],
  records: Map<string, StatRecord>,
): CouncilStats {
  const perMember = memberships.map((m) => memberStats(m, sessions, records));
  const sum = (f: (s: MemberStats) => number) => perMember.reduce((acc, s) => acc + f(s), 0);
  const counted = sum((s) => s.counted);
  const attended = sum((s) => s.present + s.late);
  const memRated = sum((s) => s.mastered + s.needsReview + s.notMemorized);
  const prepRated = sum((s) => s.prepared + s.notPrepared);

  const closed = [...sessions]
    .filter((s) => isCounted(s.status))
    .sort((a, b) => compareDates(a.localDate, b.localDate));
  const trend = closed.map((ses) => {
    let den = 0;
    let num = 0;
    for (const m of memberships) {
      if (!inMembershipWindow(m, ses.localDate)) continue;
      const rec = records.get(recordKey(ses.id, m.id));
      if (!rec?.attendance) continue;
      den++;
      if (rec.attendance !== "absent") num++;
    }
    return { sessionId: ses.id, localDate: ses.localDate, rate: ratio(num, den) };
  });

  return {
    completedSessions: closed.length,
    attendanceRate: ratio(attended, counted),
    memorizationRate: ratio(
      sum((s) => s.mastered + s.needsReview),
      memRated,
    ),
    preparationRate: ratio(
      sum((s) => s.prepared),
      prepRated,
    ),
    distribution: {
      present: sum((s) => s.present),
      late: sum((s) => s.late),
      absentExcused: sum((s) => s.absentExcused),
      absentUnexcused: sum((s) => s.absentUnexcused),
    },
    trend,
  };
}

/** Rounded percentage for display only (calculations stay exact). */
export function pct(rate: number | null | undefined): string {
  return rate === null || rate === undefined ? "—" : `${Math.round(rate * 100)}%`;
}
