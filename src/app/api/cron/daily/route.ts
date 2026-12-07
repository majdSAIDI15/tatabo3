import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { runBackup } from "@/server/backup";
import { safeEqual } from "@/server/crypto";
import { getDb } from "@/server/db/client";
import { councils } from "@/server/db/schema";
import { housekeeping } from "@/server/services/admin";
import { reconcileCouncil } from "@/server/services/sessions";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Daily job (vercel.json, once a day on the Hobby plan):
 * safety-net reconciliation of every council, trash purge, and the backup.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const db = await getDb();
  const list = await db
    .select({ id: councils.id })
    .from(councils)
    .where(and(isNull(councils.deletedAt), eq(councils.status, "active")));
  const errors: string[] = [];
  for (const c of list) {
    try {
      await reconcileCouncil(db, c.id, { force: true });
    } catch (e) {
      errors.push(`${c.id}: ${(e as Error).message}`);
    }
  }
  const purged = await housekeeping(db);
  const backup = await runBackup(db);
  return NextResponse.json({ reconciled: list.length, errors, purged, backup });
}
