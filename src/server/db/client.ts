import "server-only";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import * as schema from "./schema";
import { databaseUrl } from "./url";

export type Schema = typeof schema;
export type Db = PgDatabase<PgQueryResultHKT, Schema>;
export type Tx = PgTransaction<PgQueryResultHKT, Schema, ExtractTablesWithRelations<Schema>>;
/** Anything that can run queries: the database or an open transaction. */
export type Executor = Db | Tx;

const g = globalThis as unknown as { __majlisDb?: Promise<Db> };

async function createDb(): Promise<Db> {
  const url = databaseUrl();
  if (url) {
    // Production (Neon). WebSocket pool → interactive transactions are supported.
    const { Pool, neonConfig } = await import("@neondatabase/serverless");
    const { drizzle } = await import("drizzle-orm/neon-serverless");
    const ws = (await import("ws")).default;
    neonConfig.webSocketConstructor = ws;
    const pool = new Pool({ connectionString: url });
    return drizzle({ client: pool, schema }) as unknown as Db;
  }
  // Local development: PGlite, a real Postgres stored in ./.data/pglite (no server, no Docker).
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const dir = process.env.PGLITE_DIR ?? "./.data/pglite";
  (await import("node:fs")).mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: "./drizzle" });
  return db as unknown as Db;
}

export function getDb(): Promise<Db> {
  if (!g.__majlisDb) g.__majlisDb = createDb();
  return g.__majlisDb;
}

/** Tests inject an in-memory PGlite database. */
export function setDbForTests(db: Db) {
  g.__majlisDb = Promise.resolve(db);
}
