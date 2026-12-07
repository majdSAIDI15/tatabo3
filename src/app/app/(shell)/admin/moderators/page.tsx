import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { listCouncils } from "@/server/services/councils";
import { listStaff } from "@/server/services/staff";
import { ModeratorsView } from "./moderators-view";

export const metadata = { title: "المسؤولون" };

export default async function ModeratorsPage() {
  const actor = await requireStaff("staff.manage");
  const db = await getDb();
  const [staff, councils] = await Promise.all([listStaff(db), listCouncils(db, actor)]);
  return (
    <ModeratorsView
      me={actor.id}
      staff={staff}
      councils={councils.map((c) => ({ id: c.id, name: c.name }))}
    />
  );
}
