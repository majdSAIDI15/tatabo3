import { localDateIn, monthBounds } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/permissions";
import { getCouncil } from "@/server/services/councils";
import { listSessions, reconcileCouncil } from "@/server/services/sessions";
import { Calendar } from "./calendar";

export default async function SessionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ month?: string }>;
}) {
  const { id } = await params;
  const { month } = await searchParams;
  const actor = await requireStaff("council.view", id);
  const db = await getDb();
  const council = await getCouncil(db, actor, id);
  await reconcileCouncil(db, id);
  const today = localDateIn(new Date(), council.timezone);
  const shown = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today.slice(0, 7);
  const [y, m] = shown.split("-").map(Number) as [number, number];
  const { from, to } = monthBounds(y, m);
  const sessions = await listSessions(db, id, from, to);
  return (
    <Calendar
      councilId={id}
      month={shown}
      today={today}
      defaultTime={council.defaultStartTime.slice(0, 5)}
      canManage={can(actor, "session.manage", id)}
      sessions={sessions.map((s) => ({
        id: s.id,
        localDate: s.localDate,
        startLocalTime: s.startLocalTime.slice(0, 5),
        status: s.status,
        kind: s.kind,
        isHoliday: s.isHoliday,
        cancelReason: s.cancelReason,
      }))}
    />
  );
}
