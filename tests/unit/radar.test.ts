import { describe, expect, it } from "vitest";
import { radarAxes } from "@/domain/radar";
import { indexRecords, memberStats, type StatRecord, type StatSession } from "@/domain/stats";

const sessions: StatSession[] = [1, 2, 3, 4].map((n) => ({
  id: `s${n}`,
  localDate: `2026-03-0${n}`,
  status: "closed",
  memorizationEnabled: true,
  preparationEnabled: true,
}));
const rec = (
  n: number,
  attendance: "present" | "late" | "absent",
  memorization: StatRecord["memorization"] = null,
) => ({
  sessionId: `s${n}`,
  membershipId: "m",
  attendance,
  absenceExcused: false,
  lateMinutes: attendance === "late" ? 10 : null,
  earlyMinutes: null,
  memorization,
  preparation: attendance === "absent" ? null : ("prepared" as const),
});

describe("the member card hexagon", () => {
  const s = memberStats(
    { id: "m", name: "m", joinedOn: "2026-01-01", archivedOn: null },
    sessions,
    indexRecords([
      rec(1, "present", "mastered"),
      rec(2, "late", "needs_review"),
      rec(3, "present", "not_memorized"),
      rec(4, "absent"),
    ]),
  );

  it("has six axes with every module on", () => {
    const axes = radarAxes(s, { memorizationEnabled: true, preparationEnabled: true });
    expect(Object.fromEntries(axes.map((a) => [a.key, a.value]))).toEqual({
      attendance: 3 / 4,
      punctuality: 2 / 3, // on time among the sessions attended
      memorization: 2 / 3,
      mastery: 1 / 3,
      preparation: 1,
      regularity: 3 / 4,
    });
  });

  it("loses the axes of a module that is off", () => {
    expect(radarAxes(s, { memorizationEnabled: false, preparationEnabled: true })).toHaveLength(4);
    expect(radarAxes(s, { memorizationEnabled: true, preparationEnabled: false })).toHaveLength(5);
  });
});
