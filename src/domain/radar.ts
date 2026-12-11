import { type Ibadah, tracksDaily } from "./ibadat";
import type { MemberStats } from "./stats";

export interface RadarAxis {
  key: "attendance" | "punctuality" | "memorization" | "mastery" | "preparation" | "ibadat" | "regularity";
  label: string;
  /** 0–1, or null when there is nothing to measure yet. */
  value: number | null;
  hint: string;
}

/** Sessions looked at for «المواظبة» (recent regularity). */
export const RECENT_SESSIONS = 8;

const ratio = (a: number, b: number) => (b === 0 ? null : a / b);

/**
 * The sides of the member's card: an hexagon, plus «العبادات» when the council counts them. An axis disappears when
 * its module is off in that council, so the shape becomes a pentagon or a square.
 * `ibadat` is the member's average rate of the daily practices (`ibadatStats(…).overall`).
 */
export function radarAxes(
  s: MemberStats,
  modules: { memorizationEnabled: boolean; preparationEnabled: boolean; ibadat?: readonly Ibadah[] },
  ibadat: number | null = null,
): RadarAxis[] {
  const attended = s.present + s.late;
  const rated = s.mastered + s.needsReview + s.notMemorized;
  const recent = s.timeline
    .filter((t) => t.status !== "cancelled" && t.status !== "unrecorded" && t.status !== "not_member")
    .slice(-RECENT_SESSIONS);
  const axes: RadarAxis[] = [
    {
      key: "attendance",
      label: "الحضور",
      value: s.attendanceRate,
      hint: "حاضر أو متأخر من الجلسات المحتسبة",
    },
    {
      key: "punctuality",
      label: "الانضباط",
      value: ratio(s.present, attended),
      hint: "الحضور في الوقت دون تأخر",
    },
  ];
  if (modules.memorizationEnabled)
    axes.push(
      { key: "memorization", label: "الحفظ", value: s.memorizationRate, hint: "متقن أو يحتاج مراجعة" },
      { key: "mastery", label: "الإتقان", value: ratio(s.mastered, rated), hint: "«متقن» فقط" },
    );
  if (modules.preparationEnabled)
    axes.push({ key: "preparation", label: "التحضير", value: s.preparationRate, hint: "حضّر قبل الجلسة" });
  if (modules.ibadat && tracksDaily(modules.ibadat))
    axes.push({
      key: "ibadat",
      label: "العبادات",
      value: ibadat,
      hint: "ما يسجّله العضو بنفسه كل يوم من حسابه",
    });
  axes.push({
    key: "regularity",
    label: "المواظبة",
    value: ratio(recent.filter((t) => t.status === "present" || t.status === "late").length, recent.length),
    hint: `الحضور في آخر ${RECENT_SESSIONS} جلسات`,
  });
  return axes;
}
