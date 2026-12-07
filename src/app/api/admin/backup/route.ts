import { NextResponse } from "next/server";
import { audit } from "@/server/audit";
import { currentStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/permissions";
import { dumpDatabase } from "@/server/services/admin";

export const dynamic = "force-dynamic";

/** Manual full export for the super admin. */
export async function GET() {
  const actor = await currentStaff();
  if (!can(actor, "admin.backup") || !actor)
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const db = await getDb();
  const dump = await dumpDatabase(db);
  await audit(db, actor, { action: "admin.export", entity: "database" });
  return new NextResponse(JSON.stringify(dump), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="majlis-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
