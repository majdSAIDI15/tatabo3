import "server-only";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { isLikelyDuplicate, matchesSearch, normalizeArabic } from "@/domain/arabic";
import { audit } from "../audit";
import { revokeMemberSessions } from "../auth/member-core";
import { normalizeUsername } from "../auth/staff-core";
import { hashPassword, verifyPassword } from "../crypto";
import type { Db, Executor } from "../db/client";
import { memberships, people, staffUsers } from "../db/schema";
import { assertCan, type MemberActor, type StaffActor } from "../permissions";
import { UserError } from "./common";
import { getMembership } from "./members";
import { checkPassword } from "./staff";

export function checkUsername(input: string) {
  const username = normalizeUsername(input);
  if (username.length < 2 || /\s/.test(username))
    throw new UserError("اسم المستخدم: حرفان على الأقل ودون مسافات");
  return username;
}

/** Usernames are unique across the staff and the members: one login form serves everyone. */
export async function usernameTaken(db: Executor, username: string, exceptPersonId?: string) {
  const [staff] = await db
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(eq(staffUsers.username, username));
  if (staff) return true;
  const [member] = await db
    .select({ id: people.id })
    .from(people)
    .where(
      exceptPersonId
        ? and(eq(people.username, username), ne(people.id, exceptPersonId))
        : eq(people.username, username),
    );
  return !!member;
}

const MAX_SUGGESTIONS = 5;

/**
 * «إنشاء حساب» by the member: full name, username and password.
 * A member the staff already added under that exact name (and who has no account yet) gets the account, with
 * their history. When only similar names exist, returns them (at most 5) so the person can pick theirs instead of
 * creating a duplicate; `isNew` skips that step.
 */
export async function signup(
  db: Db,
  input: { fullName: string; username: string; password: string; isNew?: boolean },
): Promise<{ me: MemberActor } | { suggestions: string[] }> {
  const username = checkUsername(input.username);
  checkPassword(input.password);
  const name = input.fullName.trim().replace(/\s+/g, " ").slice(0, 80);
  if (normalizeArabic(name).length < 2) throw new UserError("اكتب اسمك الكامل");
  if (await usernameTaken(db, username)) throw new UserError("اسم المستخدم مستعمل مسبقًا، اختر غيره");

  const free = await db
    .select({ id: people.id, fullName: people.fullName })
    .from(people)
    .where(isNull(people.username));
  const exact = free.filter((p) => normalizeArabic(p.fullName) === normalizeArabic(name));
  if (exact.length === 0 && !input.isNew) {
    const similar = free
      .map((p) => p.fullName)
      .filter((n) => isLikelyDuplicate(n, name) || matchesSearch(n, name));
    if (similar.length) return { suggestions: [...new Set(similar)].slice(0, MAX_SUGGESTIONS) };
  }
  // Several rows of that name (added by name in two councils): the one in the most councils.
  let personId: string | undefined;
  if (exact.length) {
    const rows = await db
      .select({ personId: memberships.personId })
      .from(memberships)
      .where(
        and(
          inArray(
            memberships.personId,
            exact.map((p) => p.id),
          ),
          isNull(memberships.deletedAt),
        ),
      );
    const count = (id: string) => rows.filter((r) => r.personId === id).length;
    personId = [...exact].sort((a, b) => count(b.id) - count(a.id))[0]?.id;
  }
  const passwordHash = await hashPassword(input.password);
  return db.transaction(async (tx) => {
    if (!personId) {
      const [p] = await tx.insert(people).values({ fullName: name }).returning({ id: people.id });
      personId = p?.id;
    }
    if (!personId) throw new Error("insert failed");
    const claimed = await tx
      .update(people)
      .set({ username, passwordHash, updatedAt: new Date() })
      .where(and(eq(people.id, personId), isNull(people.username)))
      .returning({ id: people.id, fullName: people.fullName });
    const row = claimed[0];
    if (!row) throw new UserError("أعد المحاولة");
    const me: MemberActor = { kind: "member", id: row.id, name: row.fullName, username };
    await audit(tx, me, {
      action: "account.signup",
      entity: "person",
      entityId: row.id,
      after: { username, existing: exact.length > 0 },
    });
    return { me };
  });
}

/**
 * The staff create the member's account, or change its username or password, then hand them to the member.
 * Changing the password signs the member out everywhere.
 */
export async function setMemberAccount(
  db: Db,
  actor: StaffActor,
  membershipId: string,
  input: { username: string; password?: string },
) {
  const { m, p } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  const username = checkUsername(input.username);
  const password = input.password?.trim() || "";
  if (!p.passwordHash && !password) throw new UserError("اختر كلمة مرور");
  if (password) checkPassword(password);
  if (await usernameTaken(db, username, p.id)) throw new UserError("اسم المستخدم مستعمل مسبقًا، اختر غيره");
  const passwordHash = password ? await hashPassword(password) : undefined;
  await db.transaction(async (tx) => {
    await tx
      .update(people)
      .set({ username, ...(passwordHash ? { passwordHash } : {}), updatedAt: new Date() })
      .where(eq(people.id, p.id));
    if (passwordHash && p.passwordHash) await revokeMemberSessions(tx, p.id);
    await audit(tx, actor, {
      action: p.username ? "account.update" : "account.create",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
      before: p.username ? { username: p.username } : null,
      after: { username, ...(password ? { password: "•••" } : {}) },
    });
  });
}

/** Removes the login only: the member, their history and their «عبادات» stay. */
export async function removeMemberAccount(db: Db, actor: StaffActor, membershipId: string) {
  const { m, p } = await getMembership(db, membershipId);
  assertCan(actor, "member.manage", m.councilId);
  if (!p.username) return;
  await db.transaction(async (tx) => {
    await tx
      .update(people)
      .set({ username: null, passwordHash: null, updatedAt: new Date() })
      .where(eq(people.id, p.id));
    await revokeMemberSessions(tx, p.id);
    await audit(tx, actor, {
      action: "account.delete",
      entity: "membership",
      entityId: m.id,
      councilId: m.councilId,
      before: { username: p.username },
    });
  });
}

/** The member changes their own password (they must know the current one). */
export async function changeOwnPassword(db: Db, me: MemberActor, current: string, next: string) {
  const [p] = await db.select().from(people).where(eq(people.id, me.id));
  if (!p?.passwordHash || !(await verifyPassword(current, p.passwordHash)))
    throw new UserError("كلمة المرور الحالية غير صحيحة");
  checkPassword(next);
  const passwordHash = await hashPassword(next);
  await db.transaction(async (tx) => {
    await tx.update(people).set({ passwordHash, updatedAt: new Date() }).where(eq(people.id, me.id));
    await audit(tx, me, { action: "account.password", entity: "person", entityId: me.id });
  });
}
