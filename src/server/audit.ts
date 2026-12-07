import "server-only";
import type { Executor } from "./db/client";
import { auditLog } from "./db/schema";
import type { StaffActor } from "./permissions";
import type { MemberActor } from "./services/membership";

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  councilId?: string | null;
  before?: unknown;
  after?: unknown;
}

/** Keeps only the fields that changed, so the log stays compact and readable. */
export function diff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
) {
  if (!before || !after) return { before: before ?? null, after: after ?? null };
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (k === "updatedAt" || k === "version") continue;
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      b[k] = before[k];
      a[k] = after[k];
    }
  }
  return { before: b, after: a };
}

/** Must be called with the transaction that performs the change (cahier §3.8). */
export async function audit(
  tx: Executor,
  actor: StaffActor | MemberActor | "system",
  entry: AuditEntry,
  ip?: string,
) {
  await tx.insert(auditLog).values({
    actorType: actor === "system" ? "system" : actor.kind,
    actorId: actor === "system" ? null : actor.id,
    actorName: actor === "system" ? null : actor.name,
    action: entry.action,
    entity: entry.entity,
    entityId: entry.entityId ?? null,
    councilId: entry.councilId ?? null,
    before: entry.before ?? null,
    after: entry.after ?? null,
    ip: ip ?? null,
  });
}
