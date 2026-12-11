/**
 * Single source of truth for who may do what (cahier §2, PLAN §7.1).
 * Every server action and route handler goes through `can` / `assertCan`; tests cover every role × action.
 */

export interface StaffActor {
  kind: "staff";
  id: string;
  name: string;
  username: string;
  role: "super_admin" | "moderator";
  /** Councils assigned to a moderator. Ignored for the super admin. */
  councilIds: ReadonlySet<string>;
}

/**
 * A member signed in with their own account. They only ever act on their own data (their «عبادات»), so they go
 * through no `can` check: services take their id from the session, never from the request.
 */
export interface MemberActor {
  kind: "member";
  /** people.id */
  id: string;
  name: string;
  username: string;
}

export type Action =
  // Super admin only
  | "council.create"
  | "council.archive"
  | "council.delete"
  | "staff.manage"
  | "admin.audit"
  | "admin.import"
  | "admin.backup"
  | "admin.trash"
  | "admin.compare"
  // Super admin, or a moderator of that council
  | "council.view"
  | "council.settings"
  | "member.manage"
  | "session.manage"
  | "record.write"
  | "share.manage";

const SUPER_ONLY: ReadonlySet<Action> = new Set([
  "council.create",
  "council.archive",
  "council.delete",
  "staff.manage",
  "admin.audit",
  "admin.import",
  "admin.backup",
  "admin.trash",
  "admin.compare",
]);

export function can(actor: StaffActor | null | undefined, action: Action, councilId?: string): boolean {
  if (!actor) return false;
  if (actor.role === "super_admin") return true;
  if (SUPER_ONLY.has(action)) return false;
  // Council-scoped actions need the council to be one of the moderator's.
  return councilId !== undefined && actor.councilIds.has(councilId);
}

export class ForbiddenError extends Error {
  constructor(action: Action) {
    super(`Forbidden: ${action}`);
    this.name = "ForbiddenError";
  }
}

export function assertCan(
  actor: StaffActor | null | undefined,
  action: Action,
  councilId?: string,
): asserts actor is StaffActor {
  if (!can(actor, action, councilId)) throw new ForbiddenError(action);
}
