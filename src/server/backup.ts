import "server-only";
import { gzipSync } from "node:zlib";
import type { Db } from "./db/client";
import { dumpDatabase } from "./services/admin";

const PREFIX = "backups/";
const KEEP = 30;

const enabled = () => !!process.env.BLOB_READ_WRITE_TOKEN;

/** Daily backup into a PRIVATE Vercel Blob store, keeping the last 30 copies (cahier §3.8). */
export async function runBackup(db: Db) {
  if (!enabled()) return { skipped: true as const };
  const { put, list, del } = await import("@vercel/blob");
  const dump = await dumpDatabase(db);
  const body = gzipSync(Buffer.from(JSON.stringify(dump)));
  const name = `${PREFIX}${new Date().toISOString().slice(0, 10)}.json.gz`;
  await put(name, body, {
    access: "private",
    contentType: "application/gzip",
    allowOverwrite: true,
    addRandomSuffix: false,
  });
  const { blobs } = await list({ prefix: PREFIX, limit: 1000 });
  const old = blobs.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime()).slice(KEEP);
  if (old.length) await del(old.map((b) => b.url));
  return { skipped: false as const, name, size: body.length, deleted: old.length };
}

export async function listBackups() {
  if (!enabled()) return null;
  const { list } = await import("@vercel/blob");
  const { blobs } = await list({ prefix: PREFIX, limit: 100 });
  return blobs.sort((a, b) => b.uploadedAt.getTime() - a.uploadedAt.getTime());
}
