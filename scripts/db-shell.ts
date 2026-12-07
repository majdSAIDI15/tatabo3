/**
 * Console for the production database (Neon). Double-click db-shell.cmd, or:
 *   npx tsx --env-file=.env.neon --conditions=react-server scripts/db-shell.ts
 * SQL ends with ";"; commands start with ".". Anything other than a read asks for confirmation.
 */
import { createInterface } from "node:readline/promises";
import { neonConfig, Pool } from "@neondatabase/serverless";
import ws from "ws";
import { hashPassword } from "@/server/crypto";

const HELP = `
  .tables   tables et nombre de lignes
  .admin    créer un super admin, ou changer son mot de passe
  .q        quitter
  SELECT …; n'importe quelle requête SQL, terminée par « ; »
`;
const READ = /^\s*(select|with|show|explain|table|values)\b/i;

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL manquante : remplis le fichier .env.neon");
  neonConfig.webSocketConstructor = ws;
  const pool = new Pool({ connectionString: url });
  const host = new URL(url).hostname;
  await pool.query("select 1");
  console.log(`\n  Connecté à la base de PRODUCTION (${host})${HELP}`);

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q: string) => rl.question(q);
  let buffer = "";
  for (;;) {
    const line = await ask(buffer ? "   …> " : "neon> ").catch(() => ".q");
    const cmd = line.trim();
    if (!buffer && cmd === ".q") break;
    if (!buffer && cmd === "") continue;
    try {
      if (!buffer && cmd === ".tables") {
        const { rows } = await pool.query(
          "select relname as table, n_live_tup as lignes from pg_stat_user_tables order by relname",
        );
        console.table(rows);
        continue;
      }
      if (!buffer && cmd === ".admin") {
        const name = (await ask("  Nom affiché : ")).trim();
        const username = (await ask("  Nom d'utilisateur : ")).trim().toLowerCase();
        const password = await ask("  Mot de passe (4 caractères min.) : ");
        if (!name || !username || password.length < 4) {
          console.log("  Annulé : il manque une information.");
          continue;
        }
        const { rows } = await pool.query(
          `insert into staff_users (name, username, password_hash, role)
           values ($1, $2, $3, 'super_admin')
           on conflict (username) do update
             set name = excluded.name, password_hash = excluded.password_hash,
                 role = 'super_admin', status = 'active', updated_at = now()
           returning (xmax = 0) as created`,
          [name, username, await hashPassword(password)],
        );
        console.log(`  Super admin ${rows[0]?.created ? "créé" : "mis à jour"} : ${username}`);
        continue;
      }
      if (!buffer && cmd.startsWith(".")) {
        console.log(HELP);
        continue;
      }
      buffer += `${line}\n`;
      if (!cmd.endsWith(";")) continue;
      const sql = buffer;
      buffer = "";
      if (
        !READ.test(sql) &&
        (await ask("  ⚠ Cette requête modifie la base. Taper « oui » pour continuer : ")).trim() !== "oui"
      ) {
        console.log("  Annulé.");
        continue;
      }
      const res = await pool.query(sql);
      const results = Array.isArray(res) ? res : [res];
      for (const r of results) {
        if (r.rows?.length) {
          console.table(r.rows.slice(0, 50));
          if (r.rows.length > 50) console.log(`  … ${r.rows.length - 50} lignes de plus`);
        } else console.log(`  ${r.command ?? "OK"} — ${r.rowCount ?? 0} ligne(s)`);
      }
    } catch (e) {
      buffer = "";
      console.log(`  Erreur : ${(e as Error).message}`);
    }
  }
  rl.close();
  await pool.end();
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(`\n  ${(e as Error).message}`);
    process.exit(1);
  },
);
