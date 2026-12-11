import { describe, expect, it } from "vitest";
import { evolution, overallScore } from "@/domain/evolution";
import {
  daysBetween,
  type Ibadah,
  type IbadahEntry,
  ibadahStreak,
  ibadatSeries,
  ibadatStats,
  membershipIbadat,
} from "@/domain/ibadat";
import { radarAxes } from "@/domain/radar";
import { indexRecords, memberStats, type StatSession } from "@/domain/stats";
import { addDays } from "@/domain/time";

const e = (localDate: string, ...kinds: Ibadah[]): IbadahEntry[] =>
  kinds.map((kind) => ({ localDate, kind }));

describe("«العبادات»", () => {
  it("counts days from the first entry, and a day without a tick as not done", () => {
    const entries = [
      ...e("2026-03-03", "qiyam", "wird"),
      ...e("2026-03-04", "wird"),
      ...e("2026-03-05", "wird", "siyam"),
    ];
    const s = ibadatStats(entries, { from: "2026-03-01", to: "2026-03-06", since: "2026-03-03" }, [
      "qiyam",
      "wird",
      "siyam",
    ]);
    // 3 → 6 March: 4 days, the 1st and 2nd come before the member started.
    expect(s?.days).toBe(4);
    expect(s?.done).toMatchObject({ qiyam: 1, wird: 3, siyam: 1 });
    expect(s?.rates.wird).toBe(3 / 4);
    // Fasting is shown in days, never averaged (nobody fasts every day).
    expect(s?.overall).toBeCloseTo((1 / 4 + 3 / 4) / 2);
  });

  it("is null for someone who never noted anything, or a council counting fasting only", () => {
    expect(ibadatStats([], { to: "2026-03-06", since: null })).toBeNull();
    const fasting = ibadatStats(e("2026-03-02", "siyam"), { to: "2026-03-06", since: "2026-03-01" }, [
      "siyam",
    ]);
    expect(fasting?.done.siyam).toBe(1);
    expect(fasting?.overall).toBeNull();
  });

  it("counts nothing before the member joined the council, nor after they left", () => {
    const entries = [...e("2026-03-01", "wird"), ...e("2026-03-10", "wird"), ...e("2026-03-20", "wird")];
    const s = membershipIbadat(
      entries,
      "2026-03-01",
      { joinedOn: "2026-03-10", archivedOn: "2026-03-14" },
      ["wird"],
      "2026-03-31",
    );
    expect(s?.days).toBe(5);
    expect(s?.done.wird).toBe(1);
  });

  it("follows each session over the 28 days before it", () => {
    const entries: IbadahEntry[] = [];
    for (let i = 0; i < 28; i++) entries.push(...e(addDays("2026-03-01", i), "wird"));
    const values = ibadatSeries(entries, "2026-03-01", ["2026-03-07", "2026-04-11"], ["wird", "qiyam"]);
    // Every day of the wird, no qiyam: half of the daily ticks.
    expect(values[0]).toBe(0.5);
    // 11 April: the 28 days before it start on 15 March, and the wird stopped on the 28th.
    expect(values[1]).toBeCloseTo(14 / 28 / 2);
    expect(ibadatSeries(entries, null, ["2026-03-07"], ["wird"])).toEqual([null]);
  });

  it("joins the overall score and the hexagon only when the council counts a daily practice", () => {
    const r = { attendance: 1, memorization: null, preparation: null, ibadat: 0.5 };
    const modules = { memorizationEnabled: false, preparationEnabled: false };
    expect(overallScore(r, modules)).toBe(1);
    expect(overallScore(r, { ...modules, ibadat: ["siyam"] })).toBe(1);
    expect(overallScore(r, { ...modules, ibadat: ["wird"] })).toBe(0.75);
    // A member who never noted them is judged on the rest.
    expect(overallScore({ ...r, ibadat: null }, { ...modules, ibadat: ["wird"] })).toBe(1);

    const sessions: StatSession[] = [
      {
        id: "s1",
        localDate: "2026-03-02",
        status: "closed",
        memorizationEnabled: false,
        preparationEnabled: false,
      },
    ];
    const m = { id: "m", name: "m", joinedOn: "2026-01-01", archivedOn: null };
    const stats = memberStats(m, sessions, indexRecords([]));
    expect(radarAxes(stats, modules).map((a) => a.key)).not.toContain("ibadat");
    expect(
      radarAxes(stats, { ...modules, ibadat: ["qiyam"] }, 0.4).find((a) => a.key === "ibadat")?.value,
    ).toBe(0.4);
  });

  it("puts the members' practices on the council's curve", () => {
    const sessions: StatSession[] = [
      {
        id: "s1",
        localDate: "2026-03-10",
        status: "closed",
        memorizationEnabled: false,
        preparationEnabled: false,
      },
    ];
    const a = { id: "a", personId: "pa", name: "a", joinedOn: "2026-03-01", archivedOn: null };
    const b = { id: "b", personId: "pb", name: "b", joinedOn: "2026-03-01", archivedOn: null };
    const entries = new Map<string, IbadahEntry[]>();
    const days = Array.from({ length: 10 }, (_, i) => addDays("2026-03-01", i));
    entries.set(
      "pa",
      days.flatMap((d) => e(d, "wird")),
    );
    const since = new Map([["pa", "2026-03-01"]]);
    const { council, members } = evolution(
      [a, b],
      sessions,
      indexRecords([]),
      { memorizationEnabled: false, preparationEnabled: false, ibadat: ["wird"] },
      { entries, since },
    );
    expect(members.get("a")?.[0]?.ibadat).toBe(1);
    // b never noted anything: not counted in the council's average.
    expect(members.get("b")?.[0]?.ibadat).toBeNull();
    expect(council[0]?.ibadat).toBe(1);
  });

  it("counts streaks up to today, or up to yesterday while today is not ticked yet", () => {
    const done = new Set(["2026-03-08", "2026-03-09", "2026-03-10"]);
    expect(ibadahStreak((d) => done.has(d), "2026-03-10")).toBe(3);
    expect(ibadahStreak((d) => done.has(d), "2026-03-11")).toBe(3);
    expect(ibadahStreak((d) => done.has(d), "2026-03-12")).toBe(0);
    expect(daysBetween("2026-02-27", "2026-03-02")).toBe(4);
  });
});
