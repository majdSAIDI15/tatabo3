import "server-only";
import { and, asc, eq, isNull } from "drizzle-orm";
import { audit } from "../audit";
import { confirmPassword, normalizeUsername, revokeAllSessions } from "../auth/staff-core";
import { hashPassword } from "../crypto";
import type { Db } from "../db/client";
import { councilModerators, people, staffUsers } from "../db/schema";
import { assertCan, type StaffActor } from "../permissions";
import { UserError } from "./common";

export async function listStaff(db: Db) {
  const users = await db
    .select({
      id: staffUsers.id,
      name: staffUsers.name,
      username: staffUsers.username,
      role: staffUsers.role,
      status: staffUsers.status,
    })
    .from(staffUsers)
    .where(isNull(staffUsers.deletedAt))
    .orderBy(asc(staffUsers.name));
  const links = await db.select().from(councilModerators);
  return users.map((u) => ({
    ...u,
    councilIds: links.filter((l) => l.userId === u.id).map((l) => l.councilId),
  }));
}

const MIN_PASSWORD = 4;

export function checkPassword(password: string) {
  if (password.length < MIN_PASSWORD)
    throw new UserError(`كلمة المرور قصيرة: ${MIN_PASSWORD} أحرف على الأقل`);
}

/** The super admin chooses the username and password, and hands them to the moderator. */
export async function createModerator(
  db: Db,
  actor: StaffActor,
  input: { name: string; username: string; password: string; councilIds: string[] },
) {
  assertCan(actor, "staff.manage");
  const username = normalizeUsername(input.username);
  if (username.length < 2 || /\s/.test(username))
    throw new UserError("اسم المستخدم: حرفان على الأقل ودون مسافات");
  checkPassword(input.password);
  const [exists] = await db
    .select({ id: staffUsers.id })
    .from(staffUsers)
    .where(eq(staffUsers.username, username));
  // Members log in through the same form: their usernames are taken too.
  const [member] = await db.select({ id: people.id }).from(people).where(eq(people.username, username));
  if (exists || member) throw new UserError("اسم المستخدم مستعمل مسبقًا");
  return db.transaction(async (tx) => {
    const [u] = await tx
      .insert(staffUsers)
      .values({
        name: input.name.trim(),
        username,
        role: "moderator",
        passwordHash: await hashPassword(input.password),
      })
      .returning();
    if (!u) throw new Error("insert failed");
    if (input.councilIds.length)
      await tx
        .insert(councilModerators)
        .values(input.councilIds.map((councilId) => ({ councilId, userId: u.id })));
    await audit(tx, actor, {
      action: "staff.create",
      entity: "staff",
      entityId: u.id,
      after: { name: u.name, username, councilIds: input.councilIds },
    });
    return u;
  });
}

/** Replaces "forgot password": the super admin sets a new one (their own included). */
export async function setStaffPassword(db: Db, actor: StaffActor, userId: string, password: string) {
  assertCan(actor, "staff.manage");
  checkPassword(password);
  await db.transaction(async (tx) => {
    const [u] = await tx
      .update(staffUsers)
      .set({ passwordHash: await hashPassword(password), updatedAt: new Date() })
      .where(eq(staffUsers.id, userId))
      .returning({ id: staffUsers.id });
    if (!u) throw new UserError("الحساب غير موجود");
    if (userId !== actor.id) await revokeAllSessions(tx, userId);
    await audit(tx, actor, { action: "staff.password", entity: "staff", entityId: userId });
  });
}

export async function setStaffStatus(
  db: Db,
  actor: StaffActor,
  userId: string,
  status: "active" | "disabled",
) {
  assertCan(actor, "staff.manage");
  if (userId === actor.id) throw new UserError("لا يمكنك تعطيل حسابك");
  await db.transaction(async (tx) => {
    await tx.update(staffUsers).set({ status, updatedAt: new Date() }).where(eq(staffUsers.id, userId));
    if (status === "disabled") await revokeAllSessions(tx, userId);
    await audit(tx, actor, {
      action: `staff.${status === "disabled" ? "disable" : "enable"}`,
      entity: "staff",
      entityId: userId,
    });
  });
}

export async function setStaffCouncils(db: Db, actor: StaffActor, userId: string, councilIds: string[]) {
  assertCan(actor, "staff.manage");
  await db.transaction(async (tx) => {
    await tx.delete(councilModerators).where(eq(councilModerators.userId, userId));
    if (councilIds.length)
      await tx.insert(councilModerators).values(councilIds.map((councilId) => ({ councilId, userId })));
    await audit(tx, actor, {
      action: "staff.councils",
      entity: "staff",
      entityId: userId,
      after: { councilIds },
    });
  });
}

/** Permanent deletion of a moderator: requires the super admin's password (cahier §4.9). */
export async function deleteModerator(db: Db, actor: StaffActor, userId: string, password: string) {
  assertCan(actor, "staff.manage");
  if (userId === actor.id) throw new UserError("لا يمكنك حذف حسابك");
  const check = await confirmPassword(db, actor, password);
  if (check === "locked") throw new UserError("محاولات كثيرة خاطئة — أعد المحاولة لاحقًا");
  if (check === "invalid") throw new UserError("كلمة المرور غير صحيحة");
  await db.transaction(async (tx) => {
    const [u] = await tx
      .select()
      .from(staffUsers)
      .where(and(eq(staffUsers.id, userId), eq(staffUsers.role, "moderator")));
    if (!u) throw new UserError("الحساب غير موجود");
    await revokeAllSessions(tx, userId);
    await tx.delete(councilModerators).where(eq(councilModerators.userId, userId));
    await tx.delete(staffUsers).where(eq(staffUsers.id, userId));
    await audit(tx, actor, {
      action: "staff.delete",
      entity: "staff",
      entityId: userId,
      before: { name: u.name, username: u.username },
    });
  });
}
