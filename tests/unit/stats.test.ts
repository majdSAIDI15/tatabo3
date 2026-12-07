import { describe, expect, it } from "vitest";
import {
  councilStats,
  indexRecords,
  leaderboard,
  memberStats,
  type StatMembership,
  type StatRecord,
  type StatSession,
} from "@/domain/stats";

const ses = (
  id: string,
  localDate: string,
  status: StatSession["status"] = "closed",
  extra: Partial<StatSession> = {},
): StatSession => ({
  id,
  localDate,
  status,
  memorizationEnabled: true,
  preparationEnabled: true,
  ...extra,
});

const mem = (
  id: string,
  name = id,
  joinedOn = "2026-01-01",
  archivedOn: string | null = null,
): StatMembership => ({
  id,
  name,
  joinedOn,
  archivedOn,
});

const rec = (sessionId: string, membershipId: string, r: Partial<StatRecord>): StatRecord => ({
  sessionId,
  membershipId,
  attendance: null,
  lateMinutes: null,
  earlyMinutes: null,
  absenceExcused: null,
  memorization: null,
  preparation: null,
  ...r,
});

describe("memberStats — attendance rate (cahier §4.1–4.2)", () => {
  it("counts late as present in the attendance rate", () => {
    const sessions = [
      ses("s1", "2026-02-01"),
      ses("s2", "2026-02-08"),
      ses("s3", "2026-02-15"),
      ses("s4", "2026-02-22"),
    ];
    const records = indexRecords([
      rec("s1", "m", { attendance: "present" }),
      rec("s2", "m", { attendance: "late", lateMinutes: 12 }),
      rec("s3", "m", { attendance: "absent", absenceExcused: true }),
      rec("s4", "m", { attendance: "absent", absenceExcused: false }),
    ]);
    const s = memberStats(mem("m"), sessions, records);
    expect(s.counted).toBe(4);
    expect(s.attendanceRate).toBe(0.5);
    expect(s.late).toBe(1);
    expect(s.totalLateMinutes).toBe(12);
    expect(s.absentExcused).toBe(1);
    expect(s.absentUnexcused).toBe(1);
  });

  it("excludes future, cancelled, holiday and pending sessions (§4.4)", () => {
    const sessions = [
      ses("s1", "2026-02-01"),
      ses("s2", "2026-02-08", "cancelled"),
      ses("s3", "2026-02-15", "cancelled", { isHoliday: true }),
      ses("s4", "2026-02-22", "pending"),
      ses("s5", "2026-03-01", "scheduled"),
      ses("s6", "2026-03-08", "open"),
    ];
    const records = indexRecords([
      rec("s1", "m", { attendance: "present" }),
      rec("s6", "m", { attendance: "absent" }),
    ]);
    const s = memberStats(mem("m"), sessions, records);
    expect(s.counted).toBe(1);
    expect(s.attendanceRate).toBe(1);
  });

  it("ignores sessions before the join date and after archiving (§4.5)", () => {
    const sessions = [ses("s1", "2026-01-10"), ses("s2", "2026-02-10"), ses("s3", "2026-03-10")];
    const records = indexRecords([
      rec("s1", "m", { attendance: "absent" }),
      rec("s2", "m", { attendance: "present" }),
      rec("s3", "m", { attendance: "absent" }),
    ]);
    const s = memberStats(mem("m", "m", "2026-02-01", "2026-02-28"), sessions, records);
    expect(s.counted).toBe(1);
    expect(s.attendanceRate).toBe(1);
  });

  it("returns null rates before any counted session", () => {
    const s = memberStats(mem("m"), [ses("s1", "2026-02-01", "scheduled")], new Map());
    expect(s.attendanceRate).toBeNull();
    expect(s.memorizationRate).toBeNull();
  });

  it("does not hold a closed session without any record against the member", () => {
    const s = memberStats(mem("m"), [ses("s1", "2026-02-01")], new Map());
    expect(s.counted).toBe(0);
  });
});

describe("memberStats — memorization & preparation (§4.3)", () => {
  it("uses only attended sessions with a rating, both positive levels counted", () => {
    const sessions = [
      ses("s1", "2026-02-01"),
      ses("s2", "2026-02-08"),
      ses("s3", "2026-02-15"),
      ses("s4", "2026-02-22"),
      ses("s5", "2026-03-01"),
    ];
    const records = indexRecords([
      rec("s1", "m", { attendance: "present", memorization: "mastered", preparation: "prepared" }),
      rec("s2", "m", { attendance: "late", memorization: "needs_review", preparation: "not_prepared" }),
      rec("s3", "m", { attendance: "present", memorization: "not_memorized", preparation: "prepared" }),
      rec("s4", "m", { attendance: "present" }), // not rated: not in the denominator
      rec("s5", "m", { attendance: "absent" }), // absent: excluded
    ]);
    const s = memberStats(mem("m"), sessions, records);
    expect(s.memorizationRate).toBeCloseTo(2 / 3);
    expect(s.mastered).toBe(1);
    expect(s.needsReview).toBe(1);
    expect(s.preparationRate).toBeCloseTo(2 / 3);
  });

  it("excludes sessions held while the module was disabled", () => {
    const sessions = [
      ses("s1", "2026-02-01", "closed", { memorizationEnabled: false }),
      ses("s2", "2026-02-08"),
    ];
    const records = indexRecords([
      rec("s1", "m", { attendance: "present", memorization: "not_memorized" }),
      rec("s2", "m", { attendance: "present", memorization: "mastered" }),
    ]);
    expect(memberStats(mem("m"), sessions, records).memorizationRate).toBe(1);
  });
});

describe("memberStats — streak (§4.6)", () => {
  it("grows on present/late, is unchanged by cancelled sessions, resets on any absence", () => {
    const sessions = [
      ses("s1", "2026-02-01"),
      ses("s2", "2026-02-08"),
      ses("s3", "2026-02-15"),
      ses("s4", "2026-02-22", "cancelled"),
      ses("s5", "2026-03-01"),
      ses("s6", "2026-03-08"),
      ses("s7", "2026-03-15"),
    ];
    const records = indexRecords([
      rec("s1", "m", { attendance: "present" }),
      rec("s2", "m", { attendance: "late" }),
      rec("s3", "m", { attendance: "present" }),
      rec("s5", "m", { attendance: "present" }),
      rec("s6", "m", { attendance: "absent", absenceExcused: true }),
      rec("s7", "m", { attendance: "present" }),
    ]);
    const s = memberStats(mem("m"), sessions, records);
    expect(s.bestStreak).toBe(4);
    expect(s.currentStreak).toBe(1);
  });
});

describe("leaderboard (§4.7)", () => {
  const sessions = [
    ses("s1", "2026-02-01"),
    ses("s2", "2026-02-08"),
    ses("s3", "2026-02-15"),
    ses("s4", "2026-02-22"),
  ];
  const build = (records: StatRecord[], members: StatMembership[]) => {
    const idx = indexRecords(records);
    return members.map((m) => memberStats(m, sessions, idx));
  };

  it("sorts by attendance rate then breaks ties: earliness, memorization, preparation, late minutes", () => {
    const all = (id: string, r: Partial<StatRecord>) => sessions.map((s) => rec(s.id, id, r));
    const stats = build(
      [
        ...all("a", { attendance: "present", earlyMinutes: 5, memorization: "mastered" }),
        ...all("b", { attendance: "present", earlyMinutes: 10, memorization: "not_memorized" }),
        ...all("c", { attendance: "present", earlyMinutes: 5, memorization: "not_memorized" }),
        ...all("d", { attendance: "late", lateMinutes: 5, earlyMinutes: null }),
        ...all("e", { attendance: "late", lateMinutes: 20, earlyMinutes: null }),
      ],
      [mem("a"), mem("b"), mem("c"), mem("d"), mem("e")],
    );
    const board = leaderboard(stats, { minSessions: 1, belowMinMode: "hide", totalCompleted: 4 });
    expect(board.map((e) => e.stats.membershipId)).toEqual(["b", "a", "c", "d", "e"]);
    expect(board[0]?.rank).toBe(1);
  });

  it("hides members below the minimum, or rates them against all completed sessions", () => {
    const stats = build(
      [
        rec("s1", "x", { attendance: "present" }),
        ...sessions.map((s) => rec(s.id, "y", { attendance: s.id === "s1" ? "absent" : "present" })),
      ],
      [mem("x"), mem("y")],
    );
    const hidden = leaderboard(stats, { minSessions: 3, belowMinMode: "hide", totalCompleted: 4 });
    expect(hidden.map((e) => e.stats.membershipId)).toEqual(["y"]);
    const relative = leaderboard(stats, { minSessions: 3, belowMinMode: "vs_total", totalCompleted: 4 });
    expect(relative.map((e) => [e.stats.membershipId, e.rate])).toEqual([
      ["y", 0.75],
      ["x", 0.25],
    ]);
    expect(relative[1]?.belowMinimum).toBe(true);
  });
});

describe("councilStats", () => {
  it("aggregates rates, distribution and per-session trend", () => {
    const sessions = [ses("s1", "2026-02-01"), ses("s2", "2026-02-08"), ses("s3", "2026-02-15", "open")];
    const records = indexRecords([
      rec("s1", "a", { attendance: "present" }),
      rec("s1", "b", { attendance: "absent" }),
      rec("s2", "a", { attendance: "late" }),
      rec("s2", "b", { attendance: "present" }),
    ]);
    const c = councilStats([mem("a"), mem("b")], sessions, records);
    expect(c.completedSessions).toBe(2);
    expect(c.attendanceRate).toBe(0.75);
    expect(c.trend.map((t) => t.rate)).toEqual([0.5, 1]);
    expect(c.distribution).toEqual({ present: 2, late: 1, absentExcused: 0, absentUnexcused: 1 });
  });
});
