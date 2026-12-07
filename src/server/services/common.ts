import "server-only";
import { and, eq, gte, isNull, lte, or, sql } from "drizzle-orm";
import type { LocalDate } from "@/domain/time";
import type { Executor } from "../db/client";
import { councils, memberships, people } from "../db/schema";

export class UserError extends Error {
  /** Arabic message safe to show to the user. */
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

export async function getCouncilRow(db: Executor, id: string) {
  const [c] = await db
    .select()
    .from(councils)
    .where(and(eq(councils.id, id), isNull(councils.deletedAt)));
  if (!c) throw new UserError("المجلس غير موجود");
  return c;
}

export type CouncilRow = Awaited<ReturnType<typeof getCouncilRow>>;

/** Members belonging to the council on a given day (join date ≤ day ≤ archive date). */
export async function activeMembershipsOn(db: Executor, councilId: string, day: LocalDate) {
  return db
    .select({
      id: memberships.id,
      name: people.fullName,
      personId: people.id,
      avatar: people.avatar,
      joinedOn: memberships.joinedOn,
      archivedOn: memberships.archivedOn,
    })
    .from(memberships)
    .innerJoin(people, eq(people.id, memberships.personId))
    .where(
      and(
        eq(memberships.councilId, councilId),
        isNull(memberships.deletedAt),
        lte(memberships.joinedOn, day),
        or(isNull(memberships.archivedOn), gte(memberships.archivedOn, day)),
      ),
    );
}

export const nextVersion = sql`nextval('record_version_seq')`;
