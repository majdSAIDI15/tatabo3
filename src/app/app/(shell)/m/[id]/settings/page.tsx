import { localDateIn } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/permissions";
import { councilModeratorsOf, councilSchedule, getCouncil } from "@/server/services/councils";
import { listStaff } from "@/server/services/staff";
import { SettingsForm } from "./settings-form";

export default async function SettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireStaff("council.settings", id);
  const db = await getDb();
  const council = await getCouncil(db, actor, id);
  const schedule = await councilSchedule(db, id, localDateIn(new Date(), council.timezone));
  const isSuper = can(actor, "staff.manage");
  const [mods, staff] = await Promise.all([
    councilModeratorsOf(db, id),
    isSuper ? listStaff(db) : Promise.resolve([]),
  ]);
  return (
    <SettingsForm
      council={{
        id: council.id,
        name: council.name,
        description: council.description,
        timezone: council.timezone,
        defaultStartTime: council.defaultStartTime.slice(0, 5),
        lateThresholdMin: council.lateThresholdMin,
        autoCloseHours: council.autoCloseHours,
        memorizationEnabled: council.memorizationEnabled,
        preparationEnabled: council.preparationEnabled,
        isPublic: council.isPublic,
        absenceAlertStreak: council.absenceAlertStreak,
        leaderboardMinSessions: council.leaderboardMinSessions,
        leaderboardBelowMinMode: council.leaderboardBelowMinMode,
        status: council.status,
      }}
      schedule={schedule.map((s) => ({ weekday: s.weekday, startTime: s.startTime.slice(0, 5) }))}
      isSuper={isSuper}
      moderators={mods.map((m) => m.id)}
      staff={staff
        .filter((s) => s.role === "moderator")
        .map((s) => ({ id: s.id, name: s.name, username: s.username }))}
    />
  );
}
