import type { MemberStats } from "./stats";

/**
 * In-app smart alerts (cahier §3.5). Computed on read, never sent outside the app.
 * Each alert has a stable key (rule + subject + last session) so "تمت المتابعة" hides it until something new happens.
 */
export type AlertRule =
  | "absence_streak"
  | "repeated_late"
  | "no_preparation"
  | "no_memorization"
  | "member_drop"
  | "dropout_risk"
  | "pending_session"
  | "council_drop";

export interface Alert {
  key: string;
  rule: AlertRule;
  membershipId?: string;
  memberName?: string;
  sessionId?: string;
  localDate?: string;
  /** Number shown in the message (streak length, drop in points…). */
  value: number;
}

export interface AlertOptions {
  absenceStreak: number;
  lateCount?: number; // in the last 5 sessions
  missStreak?: number; // consecutive sessions without preparation / memorization
  dropPoints?: number;
}

function trailing<T>(items: T[], pred: (t: T) => boolean): number {
  let n = 0;
  for (let i = items.length - 1; i >= 0; i--) {
    if (!pred(items[i] as T)) break;
    n++;
  }
  return n;
}

function rate(cells: { status: string }[]): number | null {
  const counted = cells.filter((c) => c.status !== "cancelled" && c.status !== "unrecorded");
  if (counted.length === 0) return null;
  return counted.filter((c) => c.status === "present" || c.status === "late").length / counted.length;
}

export function memberAlerts(
  st: MemberStats,
  records: {
    sessionId: string;
    preparation: string | null;
    memorization: string | null;
    attended: boolean;
  }[],
  opts: AlertOptions,
): Alert[] {
  const out: Alert[] = [];
  const cells = st.timeline.filter((c) => c.status !== "cancelled" && c.status !== "unrecorded");
  const last = cells[cells.length - 1];
  if (!last) return out;
  const base = { membershipId: st.membershipId, memberName: st.name, sessionId: last.sessionId };
  const key = (rule: AlertRule) => `${rule}:${st.membershipId}:${last.sessionId}`;

  const absStreak = trailing(cells, (c) => c.status.startsWith("absent"));
  if (absStreak >= opts.absenceStreak)
    out.push({ key: key("absence_streak"), rule: "absence_streak", value: absStreak, ...base });

  const last5 = cells.slice(-5);
  const lates = last5.filter((c) => c.status === "late").length;
  if (lates >= (opts.lateCount ?? 3))
    out.push({ key: key("repeated_late"), rule: "repeated_late", value: lates, ...base });

  const attended = records.filter((r) => r.attended);
  const noPrep = trailing(
    attended.filter((r) => r.preparation !== null),
    (r) => r.preparation === "not_prepared",
  );
  if (noPrep >= (opts.missStreak ?? 3))
    out.push({ key: key("no_preparation"), rule: "no_preparation", value: noPrep, ...base });
  const noMem = trailing(
    attended.filter((r) => r.memorization !== null),
    (r) => r.memorization === "not_memorized",
  );
  if (noMem >= (opts.missStreak ?? 3))
    out.push({ key: key("no_memorization"), rule: "no_memorization", value: noMem, ...base });

  if (cells.length >= 8) {
    const recent = rate(cells.slice(-4));
    const before = rate(cells.slice(-16, -4));
    if (recent !== null && before !== null) {
      const drop = Math.round((before - recent) * 100);
      // A single absence after a perfect record is a 25-point drop: not yet a trend.
      const recentAbsences = cells.slice(-4).filter((c) => c.status.startsWith("absent")).length;
      if (drop >= (opts.dropPoints ?? 25) && recentAbsences >= 2)
        out.push({ key: key("member_drop"), rule: "member_drop", value: drop, ...base });
    }
  }

  const last3Abs = cells.slice(-3).filter((c) => c.status.startsWith("absent")).length;
  if (last3Abs >= 2 && absStreak < opts.absenceStreak) {
    out.push({ key: key("dropout_risk"), rule: "dropout_risk", value: last3Abs, ...base });
  }
  return out;
}

export function councilDropAlert(
  councilId: string,
  trend: { sessionId: string; rate: number | null }[],
  dropPoints = 25,
): Alert | null {
  const rates = trend.filter((t) => t.rate !== null) as { sessionId: string; rate: number }[];
  if (rates.length < 8) return null;
  const avg = (xs: { rate: number }[]) => xs.reduce((a, x) => a + x.rate, 0) / xs.length;
  const drop = Math.round((avg(rates.slice(-16, -4)) - avg(rates.slice(-4))) * 100);
  const last = rates[rates.length - 1] as { sessionId: string };
  if (drop < dropPoints) return null;
  return {
    key: `council_drop:${councilId}:${last.sessionId}`,
    rule: "council_drop",
    value: drop,
    sessionId: last.sessionId,
  };
}
