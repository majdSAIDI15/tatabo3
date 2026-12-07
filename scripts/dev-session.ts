/**
 * LOCAL DEVELOPMENT ONLY: prints a ready staff session cookie for automated checks (curl, Playwright).
 *   npm run dev:session -- mod
 * Refuses to run against a real database. Stop `npm run dev` first: PGlite allows one process at a time.
 */
import { eq } from "drizzle-orm";
import { randomToken, sha256 } from "@/server/crypto";
import { getDb } from "@/server/db/client";
import { staffSessions, staffUsers } from "@/server/db/schema";

async function main() {
  if (process.env.DATABASE_URL) throw new Error("dev-session only works with the local PGlite database");
  const username = process.argv[2] ?? "mod";
  const db = await getDb();
  const [u] = await db.select().from(staffUsers).where(eq(staffUsers.username, username));
  if (!u) throw new Error(`No staff user ${username}`);
  const token = randomToken();
  await db.insert(staffSessions).values({
    userId: u.id,
    tokenHash: sha256(token),

    expiresAt: new Date(Date.now() + 86_400_000),
  });
  console.log(`majlis_staff=${token}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
