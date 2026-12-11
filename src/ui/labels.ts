import type { Ibadah } from "@/domain/ibadat";
import type { CellStatus } from "@/domain/stats";
import type { AbsenceReason, Memorization, Preparation, SessionStatus } from "@/server/db/schema";

export const SESSION_STATUS: Record<SessionStatus, { label: string; tone: string }> = {
  scheduled: { label: "مجدولة", tone: "var(--ink-faint)" },
  open: { label: "مفتوحة", tone: "var(--primary)" },
  pending: { label: "معلّقة بانتظار التأكيد", tone: "var(--accent)" },
  closed: { label: "مغلقة", tone: "var(--ink-soft)" },
  cancelled: { label: "ملغاة", tone: "var(--st-excused)" },
};

export const CELL: Record<CellStatus, { label: string; color: string }> = {
  present: { label: "حاضر", color: "var(--st-present)" },
  late: { label: "متأخر", color: "var(--st-late)" },
  absent_excused: { label: "غائب بعذر", color: "var(--st-excused)" },
  absent_unexcused: { label: "غائب بدون عذر", color: "var(--st-unexcused)" },
  unrecorded: { label: "غير مسجّل", color: "var(--st-none)" },
  cancelled: { label: "ملغاة", color: "transparent" },
  not_member: { label: "—", color: "transparent" },
};

export const MEMO: Record<Memorization, { label: string; short: string; glyph: string }> = {
  mastered: { label: "متقن", short: "متقن", glyph: "●" },
  needs_review: { label: "يحتاج مراجعة", short: "مراجعة", glyph: "◐" },
  not_memorized: { label: "غير حافظ", short: "غير حافظ", glyph: "○" },
};

export const PREP: Record<Preparation, { label: string }> = {
  prepared: { label: "حضّر" },
  not_prepared: { label: "لم يحضّر" },
};

export const REASONS: Record<AbsenceReason, string> = {
  illness: "مرض",
  travel: "سفر",
  exam: "امتحان",
  work: "عمل",
  family: "ظرف عائلي",
  other: "آخر",
};

export const ALERT_TEXT: Record<string, (v: number, name?: string) => string> = {
  absence_streak: (v, n) => `${n} غاب ${v} جلسات متتالية — قد يحتاج إلى تواصل`,
  repeated_late: (v, n) => `${n} تأخّر في ${v} من آخر 5 جلسات`,
  no_preparation: (v, n) => `${n} لم يحضّر في ${v} جلسات متتالية`,
  no_memorization: (v, n) => `${n} لم يحفظ في ${v} جلسات متتالية`,
  member_drop: (v, n) => `انخفض التزام ${n} بنحو ${v} نقطة مقارنة بمعدله`,
  dropout_risk: (_v, n) => `${n} غاب مرتين في آخر 3 جلسات — قد يحتاج إلى تواصل`,
  pending_session: () => "جلسة مضى موعدها دون تسجيل — سجّلها أو ألغِها",
  council_drop: (v) => `انخفضت نسبة حضور المجلس بنحو ${v} نقطة`,
};

/** «العبادات», in the order they are shown. */
export const IBADAH: Record<Ibadah, { label: string; short: string; color: string }> = {
  siyam: { label: "الصيام", short: "صيام", color: "var(--ib-siyam)" },
  qiyam: { label: "قيام الليل", short: "قيام", color: "var(--ib-qiyam)" },
  wird: { label: "الورد", short: "ورد", color: "var(--ib-wird)" },
  adhkar_sabah: { label: "أذكار الصباح", short: "الصباح", color: "var(--ib-sabah)" },
  adhkar_masaa: { label: "أذكار المساء", short: "المساء", color: "var(--ib-masaa)" },
};
