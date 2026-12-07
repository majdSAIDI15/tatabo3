import "server-only";
import { and, desc, eq, isNull } from "drizzle-orm";
import { audit } from "../audit";
import { decrypt, encrypt, randomToken, sha256 } from "../crypto";
import type { Db, Executor } from "../db/client";
import { councils, type ShareSection, shareLinks } from "../db/schema";
import { assertCan, type StaffActor } from "../permissions";
import { UserError } from "./common";

export async function listShareLinks(db: Executor, councilId: string) {
  const rows = await db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.councilId, councilId))
    .orderBy(desc(shareLinks.createdAt));
  return rows.map((r) => ({ ...r, token: decrypt(r.tokenEnc) }));
}

export async function createShareLink(
  db: Db,
  actor: StaffActor,
  councilId: string,
  sections: ShareSection[],
) {
  assertCan(actor, "share.manage", councilId);
  if (sections.length === 0) throw new UserError("اختر قسمًا واحدًا على الأقل");
  const token = randomToken(16); // 128 bits
  return db.transaction(async (tx) => {
    const [row] = await tx
      .insert(shareLinks)
      .values({
        councilId,
        tokenHash: sha256(token),
        tokenEnc: encrypt(token),
        sections,
        createdBy: actor.id,
      })
      .returning();
    await audit(tx, actor, {
      action: "share.create",
      entity: "share_link",
      entityId: row?.id,
      councilId,
      after: { sections },
    });
    return { ...row, token };
  });
}

export async function revokeShareLink(db: Db, actor: StaffActor, linkId: string) {
  const [link] = await db.select().from(shareLinks).where(eq(shareLinks.id, linkId));
  if (!link) throw new UserError("الرابط غير موجود");
  assertCan(actor, "share.manage", link.councilId);
  await db.transaction(async (tx) => {
    await tx
      .update(shareLinks)
      .set({ active: false, revokedAt: new Date() })
      .where(eq(shareLinks.id, linkId));
    await audit(tx, actor, {
      action: "share.revoke",
      entity: "share_link",
      entityId: linkId,
      councilId: link.councilId,
    });
  });
}

export async function resolveShareToken(db: Executor, token: string) {
  const [row] = await db
    .select({ link: shareLinks, council: councils })
    .from(shareLinks)
    .innerJoin(councils, eq(councils.id, shareLinks.councilId))
    .where(
      and(eq(shareLinks.tokenHash, sha256(token)), eq(shareLinks.active, true), isNull(councils.deletedAt)),
    );
  return row ?? null;
}
