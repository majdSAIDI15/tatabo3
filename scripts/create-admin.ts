/**
 * Creates (or resets) the super admin account.
 *   npm run db:create-admin -- "الاسم" admin "password"
 */
import { eq } from "drizzle-orm";
import { hashPassword } from "@/server/crypto";
import { getDb } from "@/server/db/client";
import { staffUsers } from "@/server/db/schema";

async function main() {
  const [name, usernameArg, password] = process.argv.slice(2);
  if (!name || !usernameArg || !password || password.length < 4) {
    console.error('Usage: npm run db:create-admin -- "Name" username "password"');
    process.exit(1);
  }
  const username = usernameArg.trim().toLowerCase();
  const db = await getDb();
  const passwordHash = await hashPassword(password);
  const [existing] = await db.select().from(staffUsers).where(eq(staffUsers.username, username));
  if (existing) {
    await db
      .update(staffUsers)
      .set({ name, passwordHash, role: "super_admin", status: "active" })
      .where(eq(staffUsers.id, existing.id));
    console.log(`Super admin updated: ${username}`);
  } else {
    await db.insert(staffUsers).values({ name, username, passwordHash, role: "super_admin" });
    console.log(`Super admin created: ${username}`);
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
