import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { compareArabic, isLikelyDuplicate } from "@/domain/arabic";
import { type LocalDate, localDateIn } from "@/domain/time";
import { avatarUrl, PRESETS } from "@/ui/avatar-url";
import { audit, diff } from "../audit";
import type { Db, Executor } from "../db/client";
import { avatars, councils, memberships, people } from "../db/schema";
import { assertCan, type StaffActor } from "../permissions";
import { getCouncilRow, UserError } from "./common";

export interface MemberInput {
  fullName: string;
  phone?: string | null;
  adminNote?: string | null;
  joinedOn?: LocalDate | null;
}

export async function listMembers(db: Executor, councilId: string, opts: { archived?: boolean } = {}) {
  const rows = await db
    .select({
      id: memberships.id,
      personId: people.id,
      fullName: people.fullName,
      avatar: people.avatar,
      username: people.username,
      phone: people.phone,
      joinedOn: memberships.joinedOn,
      archivedOn: memberships.archivedOn,
      adminNote: memberships.adminNote,
      createdAt: memberships.createdAt,
    })
    .from(memberships)
    .innerJoin(people, eq(people.id, memberships.personId))
    .where(
      and(
        eq(memberships.councilId, councilId),
        isNull(memberships.deletedAt),
        opts.archived ? isNotNull(memberships.archivedOn) : isNull(memberships.archivedOn),
      ),
    )
    .orderBy(asc(people.fullName));
  return rows
    .map((r) => ({ ...r, avatar: avatarUrl(r.personId, r.avatar) }))
    .sort((a, b) => compareArabic(a.fullName, b.fullName));
}

export async function getMembership(db: Executor, id: string) {
  const [row] = await db
    .select({ m: memberships, p: people })
    .from(memberships)
    .innerJoin(people, eq(people.id, memberships.personId))
    .where(and(eq(memberships.id, id), isNull(memberships.deletedAt)));
  if (!row) throw new UserError("العضو غير موجود");
  return row;
}

export async function addMember(
  db: Db,
  actor: StaffActor,
  councilId: string,
  input: MemberInput,
  opts: { personId?: string } = {},
) {
  assertCan(actor, "member.manage", councilId);
  const council = await getCouncilRow(db, councilId);
  const name = input.fullName.trim().replace(/\s+/g, " ");
  if (name.length < 2) throw new UserError("الاسم الكامل مطلوب");
  return db.transaction(async (tx) => {
    let personId = opts.personId;
    if (!personId) {
      const [p] = await tx
        .insert(people)
        .values({ fullName: name, phone: input.phone?.trim() || null })
        .returning();
      personId = p?.id;
    }
    if (!personId) throw new Error("insert failed");
    const [m] = await tx
      .insert(memberships)
      .values({
        personId,
        councilId,
        joinedOn: input.joinedOn || localDateIn(new Date(), council.timezone),
        adminNote: input.adminNote?.trim() || null,
      })
      .returning();
    if (!m) throw new Error("insert failed");
    await audit(tx, actor, {
      action: "member.create",
      entity: "membership",
      entityId: m.id,
      councilId,
      after: { fullName: name, joinedOn: m.joinedOn },
    });
    return m;
  });
}

/**
 * Everyone who could be added to this council: those the staff added elsewhere, and those who opened an account.
 * Same-name rows without an account are one person (see `membershipsOf`).
 */
export async function peopleToAdd(db: Executor, councilId: string) {
  const rows = await db
    .select({
      id: people.id,
      fullName: people.fullName,
      avatar: people.avatar,
      username: people.username,
      councilId: memberships.councilId,
      council: councils.name,
      archivedOn: memberships.archivedOn,
    })
    .from(people)
    .leftJoin(memberships, and(eq(memberships.personId, people.id), isNull(memberships.deletedAt)))
    .leftJoin(councils, and(eq(councils.id, memberships.councilId), isNull(councils.deletedAt)));
  const byPerson = new Map<
    string,
    {
      id: string;
      fullName: string;
      avatar: string | null;
      username: string | null;
      councils: string[];
      here: boolean;
    }
  >();
  for (const r of rows) {
    const p = byPerson.get(r.id) ?? {
      id: r.id,
      fullName: r.fullName,
      avatar: avatarUrl(r.id, r.avatar),
      username: r.username,
      councils: [],
      here: false,
    };
    if (r.councilId === councilId && !r.archivedOn) p.here = true;
    else if (r.council && !r.archivedOn) p.councils.push(r.council);
    byPerson.set(r.id, p);
  }
  return [...byPerson.values()]
    .filter((p) => !p.here)
    .map(({ here: _, ...p }) => p)
    .sort((a, b) => compareArabic(a.fullName, b.fullName));
}

/** Adds someone from `peopleToAdd`; a former member of this council comes back with their history. */
export async function addPerson(db: Db, actor: StaffActor, councilId: string, personId: string) {
  assertCan(actor, "member.manage", councilId);
  const [p] = await db.select().from(people).where(eq(people.id, personId));
  if (!p) throw new UserError("الشخص غير موجود");
  const [old] = await db
    .select()
    .from(memberships)
    .where(
      and(
        eq(memberships.councilId, councilId),
        eq(memberships.personId, personId),
        isNull(memberships.deletedAt),
      ),
    );
  if (old?.archivedOn) return setMemberArchived(db, actor, old.id, null);
  if (old) throw new UserError("هذا الشخص عضو في المجلس مسبقًا");
  await addMember(db, actor, councilId, { fullName: p.fullName }, { personId });
}

/** Bulk paste preview: one name per line, with likely duplicates flagged (cahier §3.2). */
export async function previewBulk(db: Executor, councilId: string, text: string) {
  const existing = await listMembers(db, councilId);
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter((l) => l.length >= 2);
  return lines.map((name, i) => {
    const dupExisting = existing.find((e) => isLikelyDuplicate(e.fullName, name));
    const dupInList = lines.slice(0, i).find((other) => isLikelyDuplicate(other, name));
    return { name, duplicateOf: dupExisting?.fullName ?? dupInList ?? null };
  });
}

export async function addMembersBulk(
  db: Db,
  actor: StaffActor,
  councilId: string,
  names: string[],
  joinedOn?: LocalDate,
) {
  const out = [];
  for (const fullName of names) out.push(await addMember(db, actor, councilId, { fullName, joinedOn }));
  return out;
}

export async function updateMember(db: Db, actor: StaffActor, membershipId: string, input: MemberInput) {
  const { m, p } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  return db.transaction(async (tx) => {
    const [p2] = await tx
      .update(people)
      .set({ fullName: input.fullName.trim(), phone: input.phone?.trim() || null, updatedAt: new Date() })
      .where(eq(people.id, p.id))
      .returning();
    const [m2] = await tx
      .update(memberships)
      .set({
        adminNote: input.adminNote?.trim() || null,
        ...(input.joinedOn ? { joinedOn: input.joinedOn } : {}),
        updatedAt: new Date(),
      })
      .where(eq(memberships.id, m.id))
      .returning();
    await audit(tx, actor, {
      action: "member.update",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
      ...diff({ ...p, ...m }, { ...p2, ...m2 }),
    });
  });
}

/** Entering a past day: these members were already there, so their join date moves back to it. */
export async function backdateMembers(
  db: Db,
  actor: StaffActor,
  councilId: string,
  ids: string[],
  joinedOn: LocalDate,
) {
  assertCan(actor, "member.manage", councilId);
  if (ids.length === 0) return;
  await db.transaction(async (tx) => {
    const rows = await tx
      .update(memberships)
      .set({ joinedOn, updatedAt: new Date() })
      .where(
        and(
          eq(memberships.councilId, councilId),
          inArray(memberships.id, ids),
          gt(memberships.joinedOn, joinedOn),
        ),
      )
      .returning({ id: memberships.id });
    for (const r of rows)
      await audit(tx, actor, {
        action: "member.update",
        entity: "membership",
        entityId: r.id,
        councilId,
        after: { joinedOn },
      });
  });
}

export async function setMemberArchived(
  db: Db,
  actor: StaffActor,
  membershipId: string,
  archivedOn: LocalDate | null,
) {
  const { m } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  await db.transaction(async (tx) => {
    await tx.update(memberships).set({ archivedOn, updatedAt: new Date() }).where(eq(memberships.id, m.id));
    await audit(tx, actor, {
      action: archivedOn ? "member.archive" : "member.unarchive",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
      after: { archivedOn },
    });
  });
}

export async function trashMember(db: Db, actor: StaffActor, membershipId: string) {
  const { m, p } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  await db.transaction(async (tx) => {
    await tx
      .update(memberships)
      .set({ deletedAt: new Date(), deletedBy: actor.id })
      .where(eq(memberships.id, m.id));
    await audit(tx, actor, {
      action: "member.trash",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
      before: { fullName: p.fullName },
    });
  });
}

export async function restoreMember(db: Db, actor: StaffActor, membershipId: string) {
  assertCan(actor, "admin.trash");
  await db.transaction(async (tx) => {
    await tx
      .update(memberships)
      .set({ deletedAt: null, deletedBy: null })
      .where(eq(memberships.id, membershipId));
    await audit(tx, actor, { action: "member.restore", entity: "membership", entityId: membershipId });
  });
}

export async function trashedMembers(db: Executor) {
  return db
    .select({
      id: memberships.id,
      fullName: people.fullName,
      councilId: memberships.councilId,
      deletedAt: memberships.deletedAt,
    })
    .from(memberships)
    .innerJoin(people, eq(people.id, memberships.personId))
    .where(isNotNull(memberships.deletedAt));
}

export async function purgeExpiredMembers(db: Db, before: Date) {
  const rows = await db
    .delete(memberships)
    .where(and(isNotNull(memberships.deletedAt), lt(memberships.deletedAt, before)))
    .returning({ id: memberships.id });
  return rows.length;
}

const MAX_PHOTO_BYTES = 300_000;

/**
 * A member's picture, set by the staff: "preset:<n>" (one of the drawn avatars), a photo as a data URL (resized
 * in the browser), or "" to remove it.
 */
export async function setAvatar(db: Db, actor: StaffActor, membershipId: string, value: string) {
  const { m } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  const me = { id: m.personId };
  let avatar: string | null = null;
  let photo: { mime: string; data: string } | null = null;
  const preset = /^preset:(\d+)$/.exec(value);
  const upload = /^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (preset) {
    if (Number(preset[1]) < 1 || Number(preset[1]) > PRESETS.length) throw new UserError("صورة غير معروفة");
    avatar = value;
  } else if (upload) {
    const data = upload[2] as string;
    if (Buffer.byteLength(data, "base64") > MAX_PHOTO_BYTES) throw new UserError("الصورة كبيرة جدًا");
    photo = { mime: upload[1] as string, data };
    avatar = `upload:${Date.now()}`;
  } else if (value !== "") throw new UserError("صورة غير صالحة");
  await db.transaction(async (tx) => {
    if (photo)
      await tx
        .insert(avatars)
        .values({ personId: me.id, ...photo })
        .onConflictDoUpdate({ target: avatars.personId, set: { ...photo, updatedAt: new Date() } });
    else await tx.delete(avatars).where(eq(avatars.personId, me.id));
    await tx.update(people).set({ avatar, updatedAt: new Date() }).where(eq(people.id, me.id));
    await audit(tx, actor, {
      action: "member.avatar",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
      after: { avatar: avatar?.split(":")[0] ?? null },
    });
  });
  return avatarUrl(me.id, avatar);
}

/** Move (archive here, join there) or copy (join there too). History stays with the original membership. */
export async function moveOrCopyMember(
  db: Db,
  actor: StaffActor,
  membershipId: string,
  targetCouncilId: string,
  mode: "move" | "copy",
) {
  const { m, p } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  assertCan(actor, "member.manage", targetCouncilId);
  if (targetCouncilId === m.councilId) throw new UserError("اختر مجلسًا آخر");
  const target = await getCouncilRow(db, targetCouncilId);
  const today = localDateIn(new Date(), target.timezone);
  const res = await addMember(
    db,
    actor,
    targetCouncilId,
    { fullName: p.fullName, joinedOn: today },
    { personId: p.id },
  );
  if (mode === "move") await setMemberArchived(db, actor, m.id, today);
  return res;
}
