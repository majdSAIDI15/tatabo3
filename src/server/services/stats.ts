import "server-only";
import { and, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { type Alert, councilDropAlert, memberAlerts } from "@/domain/alerts";
import {
  councilStats,
  indexRecords,
  leaderboard,
  type MemberStats,
  memberStats,
  type StatMembership,
  type StatSession,
} from "@/domain/stats";
import { type LocalDate, localDateIn } from "@/domain/time";
import { avatarUrl } from "@/ui/avatar-url";
import type { Db, Executor } from "../db/client";
import { alertAcks, attendanceRecords, councils, memberships, people, sessions } from "../db/schema";
import type { StaffActor } from "../permissions";
import { can } from "../permissions";
import { type CouncilRow, getCouncilRow } from "./common";
import { reconcileCouncil } from "./sessions";

export interface Period {
  from?: LocalDate;
  to?: LocalDate;
}

/** Loads one council's sessions, memberships and records for a period, after reconciling. */
export async function loadCouncilData(
  db: Db,
  councilId: string,
  period: Period = {},
  opts: { reconcile?: boolean } = {},
) {
  if (opts.reconcile !== false) await reconcileCouncil(db, councilId);
  const council = await getCouncilRow(db, councilId);
  const today = localDateIn(new Date(), council.timezone);
  const conds = [
    eq(sessions.councilId, councilId),
    isNull(sessions.deletedAt),
    lte(sessions.localDate, period.to ?? today),
  ];
  if (period.from) conds.push(gte(sessions.localDate, period.from));
  const sessionRows = await db
    .select()
    .from(sessions)
    .where(and(...conds));
  const memberRows = await db
    .select({
      id: memberships.id,
      name: people.fullName,
      personId: people.id,
      avatar: people.avatar,
      joinedOn: memberships.joinedOn,
      archivedOn: memberships.archivedOn,
    })
    .from(memberships)
    .innerJoin(people, eq(people.id, memberships.personId))
    .where(and(eq(memberships.councilId, councilId), isNull(memberships.deletedAt)));
  const ids = sessionRows.map((s) => s.id);
  const recordRows = ids.length
    ? await db.select().from(attendanceRecords).where(inArray(attendanceRecords.sessionId, ids))
    : [];
  return {
    council,
    today,
    sessions: sessionRows,
    statSessions: sessionRows as StatSession[],
    memberships: memberRows.map((m) => ({
      ...m,
      avatar: avatarUrl(m.personId, m.avatar),
    })) as StatMembership[],
    records: recordRows,
    index: indexRecords(recordRows),
  };
}

export type CouncilData = Awaited<ReturnType<typeof loadCouncilData>>;

export function computeCouncil(data: CouncilData) {
  const active = data.memberships.filter((m) => m.archivedOn === null);
  const perMember = data.memberships.map((m) => memberStats(m, data.statSessions, data.index));
  const stats = councilStats(data.memberships, data.statSessions, data.index);
  const board = leaderboard(
    perMember.filter((s) => active.some((a) => a.id === s.membershipId)),
    {
      minSessions: data.council.leaderboardMinSessions,
      belowMinMode: data.council.leaderboardBelowMinMode,
      totalCompleted: stats.completedSessions,
    },
  );
  return { active, perMember, stats, board };
}

export function alertsForCouncil(data: CouncilData, perMember: MemberStats[]): Alert[] {
  const out: Alert[] = [];
  const sorted = [...data.sessions].sort((a, b) => a.localDate.localeCompare(b.localDate));
  for (const st of perMember) {
    const m = data.memberships.find((x) => x.id === st.membershipId);
    if (!m || m.archivedOn) continue;
    const recs = sorted
      .filter((s) => s.status === "closed")
      .map((s) => data.index.get(`${s.id}:${st.membershipId}`))
      .filter((r) => r?.attendance)
      .map((r) => ({
        sessionId: r?.sessionId as string,
        preparation: r?.preparation ?? null,
        memorization: r?.memorization ?? null,
        attended: r?.attendance === "present" || r?.attendance === "late",
      }));
    out.push(...memberAlerts(st, recs, { absenceStreak: data.council.absenceAlertStreak }));
  }
  for (const s of sorted)
    if (s.status === "pending")
      out.push({
        key: `pending_session:${s.id}`,
        rule: "pending_session",
        sessionId: s.id,
        localDate: s.localDate,
        value: 0,
      });
  const drop = councilDropAlert(
    data.council.id,
    councilStats(data.memberships, data.statSessions, data.index).trend,
  );
  if (drop) out.push(drop);
  return out;
}

/** Alerts across every council the actor can see, minus the ones already acknowledged. */
export async function alertsFor(db: Db, actor: StaffActor) {
  const list = await db
    .select()
    .from(councils)
    .where(and(isNull(councils.deletedAt), eq(councils.status, "active")));
  const visible = list.filter((c) => can(actor, "council.view", c.id));
  const acks = new Set(
    (await db.select().from(alertAcks).where(eq(alertAcks.userId, actor.id))).map((a) => a.alertKey),
  );
  const out: { council: CouncilRow; alert: Alert }[] = [];
  for (const c of visible) {
    const data = await loadCouncilData(db, c.id);
    const { perMember } = computeCouncil(data);
    for (const a of alertsForCouncil(data, perMember))
      if (!acks.has(a.key)) out.push({ council: data.council, alert: a });
  }
  return out;
}

export async function ackAlert(db: Executor, actor: StaffActor, key: string) {
  await db.insert(alertAcks).values({ alertKey: key, userId: actor.id }).onConflictDoNothing();
}

/** Home page: listed councils plus the visitor's own ones, as aggregates, never a name (cahier §3.7). */
export async function publicOverview(db: Db, mine: string[] = []) {
  const list = await db
    .select()
    .from(councils)
    .where(
      and(
        isNull(councils.deletedAt),
        eq(councils.status, "active"),
        or(eq(councils.isPublic, true), inArray(councils.id, mine)),
      ),
    );
  let members = 0;
  let completed = 0;
  let attended = 0;
  let counted = 0;
  const items = [];
  for (const c of list) {
    const data = await loadCouncilData(db, c.id);
    const { active, perMember, stats } = computeCouncil(data);
    members += active.length;
    completed += stats.completedSessions;
    for (const s of perMember) {
      attended += s.present + s.late;
      counted += s.counted;
    }
    items.push({ council: data.council, today: data.today, members: active.length, stats });
  }
  return {
    councils: items,
    totals: {
      councils: list.length,
      members,
      completed,
      attendanceRate: counted ? attended / counted : null,
    },
  };
}
