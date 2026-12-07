import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { hashPassword } from "@/server/crypto";
import type { Db } from "@/server/db/client";
import * as schema from "@/server/db/schema";
import type { StaffActor } from "@/server/permissions";

export async function testDb(): Promise<Db> {
  const client = new PGlite();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return db as unknown as Db;
}

export async function makeStaff(
  db: Db,
  role: "super_admin" | "moderator",
  username: string,
  password = "correct horse battery",
): Promise<StaffActor> {
  const [u] = await db
    .insert(schema.staffUsers)
    .values({ name: username, username, role, passwordHash: await hashPassword(password) })
    .returning();
  if (!u) throw new Error("insert failed");
  return { kind: "staff", id: u.id, name: u.name, username: u.username, role, councilIds: new Set() };
}

export const withCouncils = (a: StaffActor, ...ids: string[]): StaffActor => ({
  ...a,
  councilIds: new Set(ids),
});
