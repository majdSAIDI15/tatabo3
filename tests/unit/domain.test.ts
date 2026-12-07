import { describe, expect, it } from "vitest";
import { memberAlerts } from "@/domain/alerts";
import { isLikelyDuplicate, matchesSearch, normalizeArabic } from "@/domain/arabic";
import { arrivalFromLateMinutes, classifyArrival } from "@/domain/attendance-rules";
import { plannedSessions } from "@/domain/schedule";
import { applyManual, canApply, canRecord, timedTransition } from "@/domain/session-state";
import { indexRecords, memberStats } from "@/domain/stats";
import { addDays, localDateIn, weekdayOf, zonedInstant } from "@/domain/time";

describe("arabic normalization", () => {
  it("ignores tashkeel, tatweel and letter variants", () => {
    expect(normalizeArabic("أَحْمَد")).toBe("احمد");
    expect(normalizeArabic("فاطمـــة")).toBe("فاطمه");
    expect(normalizeArabic("مصطفى")).toBe("مصطفي");
  });
  it("matches partial words", () => {
    expect(matchesSearch("أحمد بن علي", "احم")).toBe(true);
    expect(matchesSearch("أحمد بن علي", "علي احمد")).toBe(true);
    expect(matchesSearch("أحمد بن علي", "يوسف")).toBe(false);
  });
  it("flags likely duplicates", () => {
    expect(isLikelyDuplicate("أحمد بن علي", "احمد بن علي")).toBe(true);
    expect(isLikelyDuplicate("محمد الطرابلسي", "محمد الطرابلسى")).toBe(true);
    expect(isLikelyDuplicate("علي", "عمر")).toBe(false);
  });
});

describe("arrival rules (§3.4)", () => {
  it("turns present into late past the threshold", () => {
    expect(classifyArrival("18:30", "18:20", 10)).toEqual({ attendance: "present", earlyMinutes: 10 });
    expect(classifyArrival("18:30", "18:40", 10)).toEqual({ attendance: "present", earlyMinutes: -10 });
    expect(classifyArrival("18:30:00", "18:41", 10)).toEqual({ attendance: "late", lateMinutes: 11 });
    expect(arrivalFromLateMinutes("18:30", 15)).toBe("18:45");
  });
});

describe("time helpers", () => {
  it("computes instants in the council timezone", () => {
    expect(zonedInstant("2026-12-08", "18:30", "Africa/Tunis").toISOString()).toBe(
      "2026-12-08T17:30:00.000Z",
    );
    expect(zonedInstant("2026-07-08", "18:30", "Europe/Paris").toISOString()).toBe(
      "2026-07-08T16:30:00.000Z",
    );
    expect(localDateIn(new Date("2026-12-08T23:30:00Z"), "Africa/Tunis")).toBe("2026-12-09");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(weekdayOf("2026-12-08")).toBe(2); // Tuesday
  });
});

describe("schedule", () => {
  it("generates one session per matching weekday, honouring validity and one-per-day", () => {
    const out = plannedSessions(
      [
        { weekday: 2, startTime: "18:30", validFrom: "2026-12-01", validTo: null },
        { weekday: 2, startTime: "09:00", validFrom: "2026-12-10", validTo: null },
        { weekday: 4, startTime: "19:00", validFrom: "2026-12-01", validTo: "2026-12-05" },
      ],
      "2026-12-01",
      "2026-12-16",
    );
    expect(out).toEqual([
      { localDate: "2026-12-01", startLocalTime: "18:30" },
      { localDate: "2026-12-03", startLocalTime: "19:00" },
      { localDate: "2026-12-08", startLocalTime: "18:30" },
      { localDate: "2026-12-15", startLocalTime: "09:00" },
    ]);
  });
});

describe("session state machine (§3.3)", () => {
  const startsAt = new Date("2026-12-08T17:30:00Z");
  const at = (h: number) => new Date(startsAt.getTime() + h * 3_600_000);

  it("auto-closes an open session with records after the delay", () => {
    expect(timedTransition({ status: "open", startsAt }, 5, true, at(4.9))).toBeNull();
    expect(timedTransition({ status: "open", startsAt }, 5, true, at(5))).toBe("closed");
  });
  it("never turns a forgotten session into a mass absence", () => {
    expect(timedTransition({ status: "scheduled", startsAt }, 5, false, at(6))).toBe("pending");
    expect(timedTransition({ status: "open", startsAt }, 5, false, at(6))).toBe("pending");
  });
  it("leaves time to enter a past day afterwards", () => {
    const openedAt = at(72);
    expect(timedTransition({ status: "open", startsAt, openedAt }, 5, true, at(73))).toBeNull();
    expect(timedTransition({ status: "open", startsAt, openedAt }, 5, true, at(77))).toBe("closed");
    // Opened during the session: still 5 h after its start.
    expect(timedTransition({ status: "open", startsAt, openedAt: at(1) }, 5, true, at(5))).toBe("closed");
  });
  it("restarts the delay from the reopening time", () => {
    const reopenedAt = at(10);
    expect(timedTransition({ status: "open", startsAt, reopenedAt }, 5, true, at(12))).toBeNull();
    expect(timedTransition({ status: "open", startsAt, reopenedAt }, 5, true, at(15))).toBe("closed");
  });
  it("leaves closed, pending and cancelled sessions alone", () => {
    for (const status of ["closed", "pending", "cancelled"] as const)
      expect(timedTransition({ status, startsAt }, 5, true, at(30))).toBeNull();
  });
  it("guards manual actions", () => {
    expect(canApply("open", "scheduled", "2026-12-09", "2026-12-08")).toBe(false);
    expect(canApply("open", "pending", "2026-12-01", "2026-12-08")).toBe(true);
    expect(canApply("close", "scheduled", "2026-12-08", "2026-12-08")).toBe(false);
    expect(canApply("reopen", "closed", "2026-12-01", "2026-12-08")).toBe(true);
    expect(canApply("cancel", "closed", "2026-12-01", "2026-12-08")).toBe(false);
    expect(applyManual("uncancel", "2026-12-01", "2026-12-08")).toBe("pending");
    expect(applyManual("uncancel", "2026-12-15", "2026-12-08")).toBe("scheduled");
    expect(canRecord("scheduled", "2026-12-09", "2026-12-08")).toBe(false);
    expect(canRecord("closed", "2026-12-08", "2026-12-08")).toBe(false);
    expect(canRecord("pending", "2026-12-01", "2026-12-08")).toBe(true);
  });
});

describe("alerts (§3.5)", () => {
  it("detects an absence streak and repeated lateness", () => {
    const sessions = ["01", "08", "15", "22", "29"].map((d, i) => ({
      id: `s${i}`,
      localDate: `2026-03-${d}`,
      status: "closed" as const,
      memorizationEnabled: true,
      preparationEnabled: true,
    }));
    const statuses = ["late", "late", "absent", "absent", "absent"] as const;
    const records = sessions.map((s, i) => ({
      sessionId: s.id,
      membershipId: "m",
      attendance: statuses[i] ?? null,
      lateMinutes: null,
      earlyMinutes: null,
      absenceExcused: false,
      memorization: null,
      preparation: null,
    }));
    const st = memberStats(
      { id: "m", name: "م", joinedOn: "2026-01-01", archivedOn: null },
      sessions,
      indexRecords(records),
    );
    const alerts = memberAlerts(st, [], { absenceStreak: 3, lateCount: 2 });
    expect(alerts.map((a) => a.rule).sort()).toEqual(["absence_streak", "repeated_late"]);
    expect(alerts.find((a) => a.rule === "absence_streak")?.key).toBe("absence_streak:m:s4");
  });
});
