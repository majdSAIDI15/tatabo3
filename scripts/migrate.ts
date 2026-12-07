/** Applies Drizzle migrations to DATABASE_URL (Neon) or to the local PGlite store. */
import { getDb } from "@/server/db/client";

async function main() {
  if (!process.env.DATABASE_URL) {
    await getDb(); // PGlite migrates itself on open
    console.log("PGlite (.data/pglite) is up to date.");
    return;
  }
  const { Pool, neonConfig } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-serverless");
  const { migrate } = await import("drizzle-orm/neon-serverless/migrator");
  neonConfig.webSocketConstructor = (await import("ws")).default;
  // Migrations need a direct (non-pooled) connection when available.
  const pool = new Pool({ connectionString: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL });
  await migrate(drizzle({ client: pool }), { migrationsFolder: "./drizzle" });
  await pool.end();
  console.log("Neon database migrated.");
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
