/**
 * The Postgres URL. Vercel's Neon integration names it DATABASE_URL, or <PREFIX>_DATABASE_URL when a prefix was
 * chosen while connecting the database.
 */
export function databaseUrl(opts: { direct?: boolean } = {}): string | undefined {
  const env = process.env;
  const find = (suffix: string) =>
    env[suffix] ?? Object.entries(env).find(([k, v]) => k.endsWith(`_${suffix}`) && v)?.[1];
  const url =
    (opts.direct ? find("DATABASE_URL_UNPOOLED") : undefined) ?? find("DATABASE_URL") ?? env.POSTGRES_URL;
  if (url) return url;
  // On Vercel the local fallback (PGlite in ./.data) can't work: say what is missing instead of failing later.
  if (env.VERCEL)
    throw new Error(
      "DATABASE_URL is missing: connect the Neon database to this project (Vercel → Storage), then redeploy.",
    );
  return undefined;
}
