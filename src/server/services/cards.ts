import "server-only";
import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { avatarUrl } from "@/ui/avatar-url";
import { audit } from "../audit";
import { decrypt, encrypt, randomToken, sha256 } from "../crypto";
import type { Db, Executor } from "../db/client";
import { cardLinks, councils, memberships, people } from "../db/schema";
import { assertCan, type StaffActor } from "../permissions";
import { UserError } from "./common";
import { getMembership } from "./members";

/** The active card link of each of these people, as a token (to build the URL). */
export async function cardTokens(db: Executor, personIds: string[]) {
  if (personIds.length === 0) return new Map<string, string>();
  const rows = await db
    .select({ personId: cardLinks.personId, tokenEnc: cardLinks.tokenEnc })
    .from(cardLinks)
    .where(eq(cardLinks.active, true))
    .orderBy(desc(cardLinks.createdAt));
  const wanted = new Set(personIds);
  const out = new Map<string, string>();
  for (const r of rows)
    if (wanted.has(r.personId) && !out.has(r.personId)) out.set(r.personId, decrypt(r.tokenEnc));
  return out;
}

/** «رابط البطاقة»: a new link to the member's card. The previous one stops working. */
export async function createCardLink(db: Db, actor: StaffActor, membershipId: string) {
  const { m } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  const token = randomToken(16); // 128 bits
  return db.transaction(async (tx) => {
    await tx
      .update(cardLinks)
      .set({ active: false, revokedAt: new Date() })
      .where(and(eq(cardLinks.personId, m.personId), eq(cardLinks.active, true)));
    const [row] = await tx
      .insert(cardLinks)
      .values({
        personId: m.personId,
        tokenHash: sha256(token),
        tokenEnc: encrypt(token),
        createdBy: actor.id,
      })
      .returning({ id: cardLinks.id });
    await audit(tx, actor, {
      action: "card.create",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
    });
    return { id: row?.id, token };
  });
}

export async function revokeCardLink(db: Db, actor: StaffActor, membershipId: string) {
  const { m } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  await db.transaction(async (tx) => {
    await tx
      .update(cardLinks)
      .set({ active: false, revokedAt: new Date() })
      .where(and(eq(cardLinks.personId, m.personId), eq(cardLinks.active, true)));
    await audit(tx, actor, {
      action: "card.revoke",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
    });
  });
}

/** The councils a person's card can show (current and past ones), by name. */
export async function personMemberships(db: Executor, personId: string) {
  return db
    .select({ membershipId: memberships.id, council: councils, archivedOn: memberships.archivedOn })
    .from(memberships)
    .innerJoin(councils, eq(councils.id, memberships.councilId))
    .where(and(eq(memberships.personId, personId), isNull(memberships.deletedAt), isNull(councils.deletedAt)))
    .orderBy(asc(councils.name));
}

export type CardMembership = Awaited<ReturnType<typeof personMemberships>>[number];

/** The person behind a card link, and the councils their card can show. */
export async function resolveCardToken(db: Executor, token: string) {
  const [row] = await db
    .select({ person: people })
    .from(cardLinks)
    .innerJoin(people, eq(people.id, cardLinks.personId))
    .where(and(eq(cardLinks.tokenHash, sha256(token)), eq(cardLinks.active, true)));
  if (!row) return null;
  const list = await personMemberships(db, row.person.id);
  if (list.length === 0) throw new UserError("لا مجالس لهذا العضو");
  return {
    person: {
      id: row.person.id,
      name: row.person.fullName,
      avatar: avatarUrl(row.person.id, row.person.avatar),
    },
    memberships: list,
  };
}
