import { overallScore } from "@/domain/evolution";
import { membershipIbadat } from "@/domain/ibadat";
import { radarAxes } from "@/domain/radar";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/permissions";
import { cardTokens } from "@/server/services/cards";
import { listCouncils } from "@/server/services/councils";
import { loadIbadat } from "@/server/services/ibadat";
import { listMembers, peopleToAdd } from "@/server/services/members";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { MembersView } from "./members-view";

export default async function MembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ archived?: string }>;
}) {
  const { id } = await params;
  const archived = (await searchParams).archived === "1";
  const actor = await requireStaff("council.view", id);
  const db = await getDb();
  const canManage = can(actor, "member.manage", id);
  const [members, data, councils, people] = await Promise.all([
    listMembers(db, id, { archived }),
    loadCouncilData(db, id),
    listCouncils(db, actor),
    canManage ? peopleToAdd(db, id) : [],
  ]);
  const { perMember } = computeCouncil(data);
  const tokens = canManage
    ? await cardTokens(
        db,
        members.map((m) => m.personId),
      )
    : new Map<string, string>();
  const byId = new Map(perMember.map((s) => [s.membershipId, s]));
  const kinds = data.council.ibadat;
  const ib = await loadIbadat(
    db,
    members.map((m) => m.personId),
    kinds,
  );
  return (
    <MembersView
      councilId={id}
      ibadatKinds={kinds}
      archived={archived}
      canManage={canManage}
      people={people}
      today={data.today}
      otherCouncils={councils.filter((c) => c.id !== id).map((c) => ({ id: c.id, name: c.name }))}
      members={members.map((m) => {
        const s = byId.get(m.id);
        const ibadat = kinds.length
          ? membershipIbadat(
              ib.entries.get(m.personId) ?? [],
              ib.since.get(m.personId) ?? null,
              m,
              kinds,
              data.today,
            )
          : null;
        return {
          id: m.id,
          username: m.username,
          ibadat,
          fullName: m.fullName,
          avatar: m.avatar,
          phone: m.phone,
          adminNote: m.adminNote,
          joinedOn: m.joinedOn,
          archivedOn: m.archivedOn,
          axes: s ? radarAxes(s, data.council, ibadat?.overall ?? null) : null,
          score: s
            ? overallScore(
                {
                  attendance: s.attendanceRate,
                  memorization: s.memorizationRate,
                  preparation: s.preparationRate,
                  ibadat: ibadat?.overall ?? null,
                },
                data.council,
              )
            : null,
          cardToken: tokens.get(m.personId) ?? null,
          stats: s
            ? {
                attendanceRate: s.attendanceRate,
                memorizationRate: s.memorizationRate,
                preparationRate: s.preparationRate,
                counted: s.counted,
                present: s.present,
                late: s.late,
                absentExcused: s.absentExcused,
                absentUnexcused: s.absentUnexcused,
                currentStreak: s.currentStreak,
                bestStreak: s.bestStreak,
                timeline: s.timeline.slice(-16).map((t) => ({ localDate: t.localDate, status: t.status })),
              }
            : null,
        };
      })}
    />
  );
}
