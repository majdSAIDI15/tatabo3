import { describe, expect, it } from "vitest";
import { evolution, overallScore } from "@/domain/evolution";
import { indexRecords, type StatRecord, type StatSession } from "@/domain/stats";

const session = (n: number, status: StatSession["status"] = "closed"): StatSession => ({
  id: `s${n}`,
  localDate: `2026-03-0${n}`,
  status,
  memorizationEnabled: true,
  preparationEnabled: true,
});
const rec = (n: number, membershipId: string, attendance: "present" | "absent"): StatRecord => ({
  sessionId: `s${n}`,
  membershipId,
  attendance,
  absenceExcused: false,
  lateMinutes: null,
  earlyMinutes: null,
  memorization: attendance === "present" ? "mastered" : null,
  preparation: null,
});
const member = (id: string, joinedOn = "2026-01-01") => ({ id, name: id, joinedOn, archivedOn: null });

describe("evolution over time", () => {
  it("averages each session with the three before it, for the council and for each member", () => {
    const sessions = [5, 4, 3, 2, 1].map((n) => session(n)); // any order
    const a = ["absent", "present", "present", "present", "present"] as const;
    const records = indexRecords([
      ...a.map((x, i) => rec(i + 1, "a", x)),
      ...[4, 5].map((n) => rec(n, "b", "absent")),
    ]);
    const { council, members } = evolution([member("a"), member("b", "2026-03-04")], sessions, records);
    expect(council.map((p) => p.localDate)).toEqual([1, 2, 3, 4, 5].map((n) => `2026-03-0${n}`));
    expect(members.get("a")?.map((p) => p.attendance)).toEqual([0, 1 / 2, 2 / 3, 3 / 4, 1]);
    // Nothing before the join date.
    expect(members.get("b")?.map((p) => p.attendance)).toEqual([null, null, null, 0, 0]);
    expect(council.at(-1)?.attendance).toBeCloseTo(4 / 6);
    expect(council.at(-1)).toMatchObject({ memorization: 1, preparation: null });
  });

  it("ignores sessions that don't count", () => {
    const { council } = evolution(
      [member("a")],
      [session(1), session(2, "cancelled"), session(3, "pending")],
      indexRecords([rec(1, "a", "present")]),
    );
    expect(council).toHaveLength(1);
  });
});

describe("overall score", () => {
  it("averages the measures of the modules that are on", () => {
    const r = { attendance: 0.9, memorization: 0.6, preparation: 0.75 };
    const all = { memorizationEnabled: true, preparationEnabled: true };
    expect(overallScore(r, all)).toBeCloseTo(0.75);
    expect(overallScore(r, { memorizationEnabled: false, preparationEnabled: true })).toBeCloseTo(0.825);
    // Nothing rated yet: only what exists counts.
    expect(overallScore({ attendance: 0.8, memorization: null, preparation: null }, all)).toBeCloseTo(0.8);
    expect(overallScore({ attendance: null, memorization: null, preparation: null }, all)).toBeNull();
  });
});
