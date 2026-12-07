import "server-only";
import { and, asc, eq, gt, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { arrivalFromLateMinutes, classifyArrival } from "@/domain/attendance-rules";
import { plannedSessions } from "@/domain/schedule";
import { selfLocks } from "@/domain/self-entry";
import { applyManual, canApply, canRecord, type ManualAction, timedTransition } from "@/domain/session-state";
import {
  addDays,
  compareDates,
  type LocalDate,
  localDateIn,
  timeToMinutes,
  zonedInstant,
} from "@/domain/time";
import { audit, diff } from "../audit";
import type { Db, Executor } from "../db/client";
import {
  type AbsenceReason,
  type Attendance,
  attendanceRecords,
  councilSchedules,
  councils,
  type Memorization,
  memberships,
  type Preparation,
  sessions,
} from "../db/schema";
import { assertCan, type StaffActor } from "../permissions";
import { activeMembershipsOn, type CouncilRow, getCouncilRow, nextVersion, UserError } from "./common";
import { type MemberActor, membershipsOf } from "./membership";

const HORIZON_DAYS = 56;

export type SessionRow = typeof sessions.$inferSelect;
export type RecordRow = typeof attendanceRecords.$inferSelect;

/* ───────────────────────────── Lazy reconciliation (PLAN §4.4) ───────────────────────────── */

/**
 * Brings a council's sessions up to date at read time: generates sessions from the weekly schedule and applies
 * time-driven transitions (auto-close, pending). Idempotent and safe to run concurrently.
 */
export async function reconcileCouncil(
  db: Db,
  councilId: string,
  opts: { now?: Date; force?: boolean } = {},
) {
  const now = opts.now ?? new Date();
  const council = await getCouncilRow(db, councilId);
  if (!opts.force && council.lastReconciledAt && now.getTime() - council.lastReconciledAt.getTime() < 60_000)
    return;
  if (council.status === "archived") return;

  const today = localDateIn(now, council.timezone);
  await generateSessions(db, council, today);

  const candidates = await db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.councilId, councilId),
        isNull(sessions.deletedAt),
        inArray(sessions.status, ["scheduled", "open"]),
        lte(sessions.startsAt, now),
      ),
    );
  for (const s of candidates) {
    const [{ n, byStaff } = { n: 0, byStaff: 0 }] = await db
      .select({
        n: sql<number>`count(*)::int`,
        byStaff: sql<number>`(count(*) filter (where ${attendanceRecords.attendanceSource} = 'manual'))::int`,
      })
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.sessionId, s.id), sql`${attendanceRecords.attendance} is not null`));
    const next = timedTransition(s, council.autoCloseHours, n > 0, now);
    if (!next) continue;
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(sessions)
        .set({
          status: next,
          ...(next === "closed" ? { closedAt: now, closeMode: "auto" as const, closedBy: null } : {}),
          version: nextVersion,
          updatedAt: now,
        })
        .where(and(eq(sessions.id, s.id), eq(sessions.status, s.status)))
        .returning({ id: sessions.id });
      if (updated.length === 0) return; // someone else already moved it
      // Only members filled in their own record: the others are unknown, not absent.
      if (next === "closed" && byStaff > 0) await fillAbsences(tx, council, s, "auto", null);
      await audit(tx, "system", {
        action: next === "closed" ? "session.auto_close" : "session.pending",
        entity: "session",
        entityId: s.id,
        councilId,
        before: { status: s.status },
        after: { status: next },
      });
    });
  }
  await db.update(councils).set({ lastReconciledAt: now }).where(eq(councils.id, councilId));
}

async function generateSessions(db: Db, council: CouncilRow, today: LocalDate) {
  const slots = await db.select().from(councilSchedules).where(eq(councilSchedules.councilId, council.id));
  if (slots.length === 0) return;
  const created = localDateIn(council.createdAt, council.timezone);
  const earliest = slots.map((s) => s.validFrom).sort()[0] as LocalDate;
  const from = compareDates(earliest, created) > 0 ? earliest : created;
  const to = addDays(today, HORIZON_DAYS);
  const plan = plannedSessions(slots, from, to);
  const planByDate = new Map(plan.map((p) => [p.localDate, p]));

  // Includes deleted sessions: a session moved to the trash must not be re-created by the schedule.
  const existing = await db
    .select()
    .from(sessions)
    .where(
      and(eq(sessions.councilId, council.id), gte(sessions.localDate, from), lte(sessions.localDate, to)),
    );
  const existingDates = new Set(existing.map((s) => s.localDate));

  const missing = plan.filter((p) => !existingDates.has(p.localDate));
  if (missing.length > 0) {
    await db
      .insert(sessions)
      .values(
        missing.map((p) => ({
          councilId: council.id,
          localDate: p.localDate,
          startLocalTime: p.startLocalTime,
          startsAt: zonedInstant(p.localDate, p.startLocalTime, council.timezone),
          memorizationEnabled: council.memorizationEnabled,
          preparationEnabled: council.preparationEnabled,
        })),
      )
      .onConflictDoNothing();
  }

  // Future, untouched scheduled sessions follow schedule changes.
  for (const s of existing) {
    if (
      s.deletedAt ||
      s.kind !== "scheduled" ||
      s.status !== "scheduled" ||
      compareDates(s.localDate, today) <= 0
    )
      continue;
    const p = planByDate.get(s.localDate);
    if (!p) {
      await db.delete(sessions).where(and(eq(sessions.id, s.id), eq(sessions.status, "scheduled")));
    } else if (timeToMinutes(p.startLocalTime) !== timeToMinutes(s.startLocalTime)) {
      await db
        .update(sessions)
        .set({
          startLocalTime: p.startLocalTime,
          startsAt: zonedInstant(s.localDate, p.startLocalTime, council.timezone),
        })
        .where(eq(sessions.id, s.id));
    }
  }
}

/** On close, every active member without an attendance becomes "absent without excuse" (cahier §3.3). */
async function fillAbsences(
  tx: Executor,
  council: CouncilRow,
  s: SessionRow,
  source: "auto" | "manual",
  by: string | null,
) {
  const members = await activeMembershipsOn(tx, council.id, s.localDate);
  if (members.length === 0) return 0;
  const recs = await tx.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, s.id));
  const recorded = new Set(recs.filter((r) => r.attendance).map((r) => r.membershipId));
  const toFill = members.filter((m) => !recorded.has(m.id));
  for (const m of toFill) {
    await tx
      .insert(attendanceRecords)
      .values({
        sessionId: s.id,
        membershipId: m.id,
        attendance: "absent",
        attendanceSource: source === "auto" ? "auto" : "manual",
        absenceExcused: false,
        updatedBy: by,
      })
      .onConflictDoUpdate({
        target: [attendanceRecords.sessionId, attendanceRecords.membershipId],
        set: {
          attendance: "absent",
          attendanceSource: source === "auto" ? "auto" : "manual",
          absenceExcused: false,
          memorization: null,
          preparation: null,
          version: nextVersion,
          updatedBy: by,
          updatedAt: new Date(),
        },
        setWhere: sql`${attendanceRecords.attendance} is null`,
      });
  }
  return toFill.length;
}

/* ───────────────────────────── Reading ───────────────────────────── */

export async function listSessions(db: Executor, councilId: string, from: LocalDate, to: LocalDate) {
  return db
    .select()
    .from(sessions)
    .where(
      and(
        eq(sessions.councilId, councilId),
        isNull(sessions.deletedAt),
        gte(sessions.localDate, from),
        lte(sessions.localDate, to),
      ),
    )
    .orderBy(asc(sessions.localDate));
}

export async function getSessionByDate(db: Executor, councilId: string, date: LocalDate) {
  const [s] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.councilId, councilId), eq(sessions.localDate, date), isNull(sessions.deletedAt)));
  return s ?? null;
}

async function getSession(db: Executor, id: string) {
  const [s] = await db
    .select()
    .from(sessions)
    .where(and(eq(sessions.id, id), isNull(sessions.deletedAt)));
  if (!s) throw new UserError("الجلسة غير موجودة");
  return s;
}

/** Everything the recording screen needs. */
export async function recordingState(db: Executor, sessionId: string) {
  const session = await getSession(db, sessionId);
  const council = await getCouncilRow(db, session.councilId);
  const members = await activeMembershipsOn(db, council.id, session.localDate);
  const records = await db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, sessionId));
  const version = Math.max(session.version, ...records.map((r) => r.version));
  return { session, council, members, records, version };
}

/** Polling endpoint for concurrent moderators (PLAN §4.5). */
export async function changesSince(db: Executor, sessionId: string, since: number) {
  const session = await getSession(db, sessionId);
  const records = await db
    .select()
    .from(attendanceRecords)
    .where(and(eq(attendanceRecords.sessionId, sessionId), gt(attendanceRecords.version, since)));
  const version = Math.max(since, session.version, ...records.map((r) => r.version));
  return { session, records, version };
}

/* ───────────────────────────── Session actions ───────────────────────────── */

export async function sessionAction(
  db: Db,
  actor: StaffActor,
  sessionId: string,
  action: ManualAction,
  opts: { reason?: string; isHoliday?: boolean; now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  const s = await getSession(db, sessionId);
  assertCan(actor, "session.manage", s.councilId);
  const council = await getCouncilRow(db, s.councilId);
  const today = localDateIn(now, council.timezone);
  if (!canApply(action, s.status, s.localDate, today))
    throw new UserError("لا يمكن تنفيذ هذا الإجراء على الجلسة في حالتها الحالية");
  const status = applyManual(action, s.localDate, today);
  return db.transaction(async (tx) => {
    const patch: Partial<typeof sessions.$inferInsert> = { status, updatedAt: now };
    if (action === "open") Object.assign(patch, { openedAt: now, openedBy: actor.id });
    if (action === "close") Object.assign(patch, { closedAt: now, closedBy: actor.id, closeMode: "manual" });
    if (action === "reopen") Object.assign(patch, { reopenedAt: now, closedAt: null, closeMode: null });
    if (action === "cancel")
      Object.assign(patch, { cancelReason: opts.reason?.trim() || null, isHoliday: !!opts.isHoliday });
    if (action === "uncancel") Object.assign(patch, { cancelReason: null, isHoliday: false });
    const [updated] = await tx
      .update(sessions)
      .set({ ...patch, version: nextVersion })
      .where(and(eq(sessions.id, s.id), eq(sessions.status, s.status)))
      .returning();
    if (!updated) throw new UserError("تغيّرت حالة الجلسة للتو، أعد المحاولة");
    let filled = 0;
    if (action === "close") filled = await fillAbsences(tx, council, s, "manual", actor.id);
    await audit(tx, actor, {
      action: `session.${action}`,
      entity: "session",
      entityId: s.id,
      councilId: s.councilId,
      before: { status: s.status },
      after: {
        status,
        ...(opts.reason ? { reason: opts.reason } : {}),
        ...(filled ? { autoAbsent: filled } : {}),
      },
    });
    return updated;
  });
}

export async function addExtraSession(
  db: Db,
  actor: StaffActor,
  councilId: string,
  date: LocalDate,
  time: string,
) {
  assertCan(actor, "session.manage", councilId);
  const council = await getCouncilRow(db, councilId);
  if (await getSessionByDate(db, councilId, date))
    throw new UserError("توجد جلسة في هذا اليوم مسبقًا (جلسة واحدة في اليوم)");
  return db.transaction(async (tx) => {
    const [s] = await tx
      .insert(sessions)
      .values({
        councilId,
        localDate: date,
        startLocalTime: time,
        startsAt: zonedInstant(date, time, council.timezone),
        kind: "extra",
        memorizationEnabled: council.memorizationEnabled,
        preparationEnabled: council.preparationEnabled,
      })
      .returning();
    if (!s) throw new Error("insert failed");
    await audit(tx, actor, {
      action: "session.create_extra",
      entity: "session",
      entityId: s.id,
      councilId,
      after: { date, time },
    });
    return s;
  });
}

/* ───────────────────────────── Field-level recording (PLAN §4.5) ───────────────────────────── */

export type RecordPatch =
  | {
      kind: "attendance";
      attendance: Attendance | null;
      arrivalTime?: string | null;
      lateMinutes?: number | null;
      absenceExcused?: boolean | null;
      absenceReason?: AbsenceReason | null;
      absenceNote?: string | null;
    }
  | { kind: "memorization"; value: Memorization | null }
  | { kind: "preparation"; value: Preparation | null; note?: string | null };

export class ConflictError extends UserError {
  constructor(
    message: string,
    public current: RecordRow | null,
  ) {
    super(message);
    this.name = "ConflictError";
  }
}

/** Opens a scheduled/pending session on its first record. */
async function ensureRecordable(
  tx: Executor,
  actor: StaffActor | MemberActor,
  s: SessionRow,
  council: CouncilRow,
  now: Date,
) {
  // Members can complete their own record after the closing (`selfLocks` protects what was entered for them).
  if (actor.kind === "member" && s.status === "closed") return;
  const today = localDateIn(now, council.timezone);
  if (!canRecord(s.status, s.localDate, today)) {
    throw new UserError(
      s.status === "closed" ? "الجلسة مغلقة — أعد فتحها للتعديل" : "لا يمكن التسجيل في هذه الجلسة",
    );
  }
  if (s.status !== "open") {
    await tx
      .update(sessions)
      .set({
        status: "open",
        openedAt: now,
        openedBy: actor.kind === "staff" ? actor.id : null,
        version: nextVersion,
        updatedAt: now,
      })
      .where(eq(sessions.id, s.id));
    await audit(tx, actor, {
      action: "session.open",
      entity: "session",
      entityId: s.id,
      councilId: s.councilId,
      before: { status: s.status },
      after: { status: "open" },
    });
  }
}

export async function writeRecord(
  db: Db,
  actor: StaffActor,
  sessionId: string,
  membershipId: string,
  patch: RecordPatch,
  now = new Date(),
): Promise<RecordRow> {
  const s = await getSession(db, sessionId);
  assertCan(actor, "record.write", s.councilId);
  const council = await getCouncilRow(db, s.councilId);
  const members = await activeMembershipsOn(db, council.id, s.localDate);
  if (!members.some((m) => m.id === membershipId))
    throw new UserError("العضو ليس من أعضاء المجلس في تاريخ هذه الجلسة");
  return db.transaction((tx) => saveRecord(tx, actor, s, council, membershipId, patch, now));
}

/** A member fills in their own record, on any past or current session of a council they belong to. */
export async function writeOwnRecord(
  db: Db,
  me: MemberActor,
  sessionId: string,
  patch: RecordPatch,
  now = new Date(),
): Promise<RecordRow> {
  const s = await getSession(db, sessionId);
  const council = await getCouncilRow(db, s.councilId);
  return db.transaction(async (tx) => {
    const m = (await membershipsOf(tx, me)).get(s.councilId);
    if (!m || m.archivedOn || council.status !== "active") throw new UserError("لست عضوًا في هذا المجلس");
    if (compareDates(m.joinedOn, s.localDate) > 0) {
      // They were there before being registered.
      await tx
        .update(memberships)
        .set({ joinedOn: s.localDate, updatedAt: now })
        .where(eq(memberships.id, m.id));
      await audit(tx, me, {
        action: "member.update",
        entity: "membership",
        entityId: m.id,
        councilId: s.councilId,
        before: { joinedOn: m.joinedOn },
        after: { joinedOn: s.localDate },
      });
    }
    // The row must exist to be locked: a moderator may be recording this member at the same moment.
    await tx.insert(attendanceRecords).values({ sessionId, membershipId: m.id }).onConflictDoNothing();
    return saveRecord(tx, me, s, council, m.id, patch, now);
  });
}

async function saveRecord(
  tx: Executor,
  actor: StaffActor | MemberActor,
  s: SessionRow,
  council: CouncilRow,
  membershipId: string,
  patch: RecordPatch,
  now: Date,
): Promise<RecordRow> {
  const sessionId = s.id;
  const source = actor.kind === "member" ? ("member" as const) : ("manual" as const);
  await ensureRecordable(tx, actor, s, council, now);
  const [before] = await tx
    .select()
    .from(attendanceRecords)
    .where(and(eq(attendanceRecords.sessionId, sessionId), eq(attendanceRecords.membershipId, membershipId)))
    .for("update");

  if (actor.kind === "member" && selfLocks(before)[patch.kind])
    throw new ConflictError("سجّلها المسؤول — اطلب منه تعديلها", before ?? null);

  let set: Partial<typeof attendanceRecords.$inferInsert>;
  if (patch.kind === "attendance") {
    set = attendanceGroup(patch, s.startLocalTime, council.lateThresholdMin);
    if (set.attendance) set.attendanceSource = source;
  } else {
    const attended = before?.attendance === "present" || before?.attendance === "late";
    if (!attended) throw new ConflictError("العضو غير مسجّل حاضرًا — سجّل حضوره أولًا", before ?? null);
    if (patch.kind === "memorization") {
      if (!s.memorizationEnabled) throw new UserError("متابعة الحفظ معطّلة في هذه الجلسة");
      set = { memorization: patch.value, memorizationSource: source };
    } else {
      if (!s.preparationEnabled) throw new UserError("متابعة التحضير معطّلة في هذه الجلسة");
      set = {
        preparation: patch.value,
        preparationSource: source,
        ...(patch.note !== undefined ? { preparationNote: patch.note?.trim() || null } : {}),
      };
    }
  }
  const values = { ...set, updatedBy: actor.id, updatedAt: now };
  const [row] = await tx
    .insert(attendanceRecords)
    .values({ sessionId, membershipId, ...values })
    .onConflictDoUpdate({
      target: [attendanceRecords.sessionId, attendanceRecords.membershipId],
      set: { ...values, version: nextVersion },
    })
    .returning();
  if (!row) throw new Error("upsert failed");
  const d = diff(before ?? null, row as unknown as Record<string, unknown>);
  await audit(tx, actor, {
    action: `record.${patch.kind}`,
    entity: "record",
    entityId: `${sessionId}:${membershipId}`,
    councilId: s.councilId,
    ...d,
  });
  return row;
}

/** Builds the attendance field group, applying the cahier's automatic rules. */
export function attendanceGroup(
  p: Extract<RecordPatch, { kind: "attendance" }>,
  startTime: string,
  threshold: number,
): Partial<typeof attendanceRecords.$inferInsert> {
  const cleared = {
    arrivalTime: null,
    lateMinutes: null,
    earlyMinutes: null,
    absenceExcused: null,
    absenceReason: null,
    absenceNote: null,
  };
  if (p.attendance === null) {
    return {
      ...cleared,
      attendance: null,
      attendanceSource: null,
      memorization: null,
      preparation: null,
      preparationNote: null,
    };
  }
  if (p.attendance === "absent") {
    // An absent member's memorization and preparation are "not recorded", never a shortfall.
    return {
      ...cleared,
      attendance: "absent",
      attendanceSource: "manual",
      absenceExcused: p.absenceExcused ?? false,
      absenceReason: p.absenceExcused ? (p.absenceReason ?? null) : (p.absenceReason ?? null),
      absenceNote: p.absenceNote?.trim() || null,
      memorization: null,
      preparation: null,
      preparationNote: null,
    };
  }
  if (p.attendance === "late") {
    const arrival =
      p.arrivalTime ?? (p.lateMinutes != null ? arrivalFromLateMinutes(startTime, p.lateMinutes) : null);
    const lateMinutes = arrival ? Math.max(0, timeToMinutes(arrival) - timeToMinutes(startTime)) : null;
    return { ...cleared, attendance: "late", attendanceSource: "manual", arrivalTime: arrival, lateMinutes };
  }
  // present
  if (p.arrivalTime) {
    const c = classifyArrival(startTime, p.arrivalTime, threshold);
    return c.attendance === "late"
      ? {
          ...cleared,
          attendance: "late",
          attendanceSource: "manual",
          arrivalTime: p.arrivalTime,
          lateMinutes: c.lateMinutes,
        }
      : {
          ...cleared,
          attendance: "present",
          attendanceSource: "manual",
          arrivalTime: p.arrivalTime,
          earlyMinutes: c.earlyMinutes,
        };
  }
  return { ...cleared, attendance: "present", attendanceSource: "manual" };
}

/** "تعيين الكل حاضر": only members without an attendance yet; returns their ids for undo. */
export async function markAllPresent(db: Db, actor: StaffActor, sessionId: string, now = new Date()) {
  const s = await getSession(db, sessionId);
  assertCan(actor, "record.write", s.councilId);
  const council = await getCouncilRow(db, s.councilId);
  const members = await activeMembershipsOn(db, council.id, s.localDate);
  return db.transaction(async (tx) => {
    await ensureRecordable(tx, actor, s, council, now);
    const recs = await tx.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, sessionId));
    const recorded = new Set(recs.filter((r) => r.attendance).map((r) => r.membershipId));
    const ids = members.filter((m) => !recorded.has(m.id)).map((m) => m.id);
    for (const id of ids) {
      const values = {
        attendance: "present" as const,
        attendanceSource: "manual" as const,
        updatedBy: actor.id,
        updatedAt: now,
      };
      await tx
        .insert(attendanceRecords)
        .values({ sessionId, membershipId: id, ...values })
        .onConflictDoUpdate({
          target: [attendanceRecords.sessionId, attendanceRecords.membershipId],
          set: { ...values, version: nextVersion },
        });
    }
    if (ids.length)
      await audit(tx, actor, {
        action: "record.mark_all_present",
        entity: "session",
        entityId: sessionId,
        councilId: s.councilId,
        after: { count: ids.length, membershipIds: ids },
      });
    return ids;
  });
}

/** Undo of "mark all present": clears only rows still untouched since. */
export async function undoMarkAllPresent(
  db: Db,
  actor: StaffActor,
  sessionId: string,
  membershipIds: string[],
) {
  const s = await getSession(db, sessionId);
  assertCan(actor, "record.write", s.councilId);
  if (membershipIds.length === 0) return 0;
  return db.transaction(async (tx) => {
    const res = await tx
      .update(attendanceRecords)
      .set({
        attendance: null,
        attendanceSource: null,
        version: nextVersion,
        updatedBy: actor.id,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(attendanceRecords.sessionId, sessionId),
          inArray(attendanceRecords.membershipId, membershipIds),
          eq(attendanceRecords.attendance, "present"),
          isNull(attendanceRecords.arrivalTime),
          isNull(attendanceRecords.memorization),
          isNull(attendanceRecords.preparation),
        ),
      )
      .returning({ id: attendanceRecords.membershipId });
    await audit(tx, actor, {
      action: "record.undo_mark_all_present",
      entity: "session",
      entityId: sessionId,
      councilId: s.councilId,
      after: { count: res.length },
    });
    return res.length;
  });
}

/** "الكل محضّر": present/late members whose preparation isn't recorded yet. */
export async function markAllPrepared(db: Db, actor: StaffActor, sessionId: string, now = new Date()) {
  const s = await getSession(db, sessionId);
  assertCan(actor, "record.write", s.councilId);
  if (!s.preparationEnabled) throw new UserError("متابعة التحضير معطّلة في هذه الجلسة");
  const council = await getCouncilRow(db, s.councilId);
  return db.transaction(async (tx) => {
    await ensureRecordable(tx, actor, s, council, now);
    const res = await tx
      .update(attendanceRecords)
      .set({
        preparation: "prepared",
        preparationSource: "manual",
        version: nextVersion,
        updatedBy: actor.id,
        updatedAt: now,
      })
      .where(
        and(
          eq(attendanceRecords.sessionId, sessionId),
          inArray(attendanceRecords.attendance, ["present", "late"]),
          isNull(attendanceRecords.preparation),
        ),
      )
      .returning({ id: attendanceRecords.membershipId });
    if (res.length)
      await audit(tx, actor, {
        action: "record.mark_all_prepared",
        entity: "session",
        entityId: sessionId,
        councilId: s.councilId,
        after: { count: res.length },
      });
    return res.map((r) => r.id);
  });
}
