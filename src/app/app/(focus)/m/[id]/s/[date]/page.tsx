import { inArray } from "drizzle-orm";
import { notFound } from "next/navigation";
import { compareArabic } from "@/domain/arabic";
import { canRecord } from "@/domain/session-state";
import { compareDates, localDateIn } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { staffUsers } from "@/server/db/schema";
import { getCouncil } from "@/server/services/councils";
import { listMembers } from "@/server/services/members";
import { getSessionByDate, reconcileCouncil, recordingState } from "@/server/services/sessions";
import { avatarUrl } from "@/ui/avatar-url";
import { NoSession } from "./no-session";
import { type Rec, Recorder } from "./recorder";

export const metadata = { title: "تسجيل الجلسة" };

export default async function SessionPage({ params }: { params: Promise<{ id: string; date: string }> }) {
  const { id, date } = await params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) notFound();
  const actor = await requireStaff("council.view", id);
  const db = await getDb();
  const council = await getCouncil(db, actor, id);
  await reconcileCouncil(db, id);
  const s = await getSessionByDate(db, id, date);
  if (!s)
    return (
      <NoSession
        councilId={id}
        councilName={council.name}
        date={date}
        defaultTime={council.defaultStartTime.slice(0, 5)}
      />
    );

  const state = await recordingState(db, s.id);
  const today = localDateIn(new Date(), council.timezone);
  const editorIds = [...new Set(state.records.map((r) => r.updatedBy).filter((x): x is string => !!x))];
  const editors = editorIds.length
    ? await db
        .select({ id: staffUsers.id, name: staffUsers.name })
        .from(staffUsers)
        .where(inArray(staffUsers.id, editorIds))
    : [];

  const editable = canRecord(s.status, s.localDate, today);
  // Entering a past day: members registered since then may have been there too.
  const later = editable ? (await listMembers(db, id)).filter((m) => m.joinedOn > s.localDate) : [];

  const records: Rec[] = state.records.map((r) => ({
    membershipId: r.membershipId,
    attendance: r.attendance,
    attendanceSource: r.attendanceSource,
    arrivalTime: r.arrivalTime,
    lateMinutes: r.lateMinutes,
    earlyMinutes: r.earlyMinutes,
    absenceExcused: r.absenceExcused,
    absenceReason: r.absenceReason,
    absenceNote: r.absenceNote,
    memorization: r.memorization,
    preparation: r.preparation,
    version: r.version,
    updatedBy: r.updatedBy,
  }));

  return (
    <Recorder
      key={s.id}
      councilId={id}
      councilName={council.name}
      lateThresholdMin={council.lateThresholdMin}
      session={{
        id: s.id,
        localDate: s.localDate,
        startLocalTime: s.startLocalTime,
        status: s.status,
        memorizationEnabled: s.memorizationEnabled,
        preparationEnabled: s.preparationEnabled,
      }}
      members={state.members
        .map((m) => ({ id: m.id, name: m.name, avatar: avatarUrl(m.personId, m.avatar) }))
        .sort((a, b) => compareArabic(a.name, b.name))}
      records={records}
      version={state.version}
      later={later.map((m) => ({ id: m.id, name: m.fullName }))}
      today={today}
      defaultTime={council.defaultStartTime.slice(0, 5)}
      editable={editable}
      isFuture={compareDates(s.localDate, today) > 0}
      me={{ id: actor.id }}
      staffNames={Object.fromEntries(editors.map((e) => [e.id, e.name]))}
    />
  );
}
