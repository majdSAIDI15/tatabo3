import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { IBADAT, type Ibadah } from "../../domain/ibadat";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const deletedAt = () => timestamp("deleted_at", { withTimezone: true });

/* ───────────────────────────── Staff accounts (super admin, moderators) ───────────────────────────── */

export const staffUsers = pgTable(
  "staff_users",
  {
    id: id(),
    name: text("name").notNull(),
    /** Login name, always stored in lower case. */
    username: text("username").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role", { enum: ["super_admin", "moderator"] }).notNull(),
    status: text("status", { enum: ["active", "disabled"] })
      .notNull()
      .default("active"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    deletedBy: uuid("deleted_by"),
  },
  (t) => [uniqueIndex("staff_users_username_uq").on(t.username)],
);

export const staffSessions = pgTable(
  "staff_sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    ip: text("ip"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("staff_sessions_token_uq").on(t.tokenHash),
    index("staff_sessions_user_idx").on(t.userId),
  ],
);

export const authLockouts = pgTable("auth_lockouts", {
  key: text("key").primaryKey(),
  failures: integer("failures").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  lockCount: integer("lock_count").notNull().default(0),
  updatedAt: updatedAt(),
});

export const loginLog = pgTable(
  "login_log",
  {
    id: id(),
    /** "member_code" only appears in old entries. */
    kind: text("kind", { enum: ["staff", "member", "member_code"] }).notNull(),
    identifier: text("identifier").notNull(),
    success: boolean("success").notNull(),
    reason: text("reason"),
    ip: text("ip"),
    userAgent: text("user_agent"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("login_log_at_idx").on(t.at)],
);

/* ───────────────────────────── Councils (المجالس) ───────────────────────────── */

export const councils = pgTable("councils", {
  id: id(),
  name: text("name").notNull(),
  description: text("description"),
  timezone: text("timezone").notNull().default("Africa/Tunis"),
  defaultStartTime: time("default_start_time").notNull().default("18:30"),
  lateThresholdMin: integer("late_threshold_min").notNull().default(10),
  autoCloseHours: integer("auto_close_hours").notNull().default(5),
  memorizationEnabled: boolean("memorization_enabled").notNull().default(true),
  preparationEnabled: boolean("preparation_enabled").notNull().default(true),
  /** The members' «عبادات» this council counts in its statistics (none by default). */
  ibadat: jsonb("ibadat").$type<Ibadah[]>().notNull().default(sql`'[]'::jsonb`),
  /** No longer used: the public home page was dropped. */
  isPublic: boolean("is_public").notNull().default(true),
  absenceAlertStreak: integer("absence_alert_streak").notNull().default(3),
  leaderboardMinSessions: integer("leaderboard_min_sessions").notNull().default(4),
  leaderboardBelowMinMode: text("leaderboard_below_min_mode", { enum: ["hide", "vs_total"] })
    .notNull()
    .default("hide"),
  status: text("status", { enum: ["active", "archived"] })
    .notNull()
    .default("active"),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  lastReconciledAt: timestamp("last_reconciled_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  deletedAt: deletedAt(),
  deletedBy: uuid("deleted_by"),
});

export const councilModerators = pgTable(
  "council_moderators",
  {
    councilId: uuid("council_id")
      .notNull()
      .references(() => councils.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => staffUsers.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.councilId, t.userId] })],
);

/** Weekly schedule, versioned so that changing it never rewrites past sessions. */
export const councilSchedules = pgTable(
  "council_schedules",
  {
    id: id(),
    councilId: uuid("council_id")
      .notNull()
      .references(() => councils.id, { onDelete: "cascade" }),
    /** 0 = Sunday … 6 = Saturday (JS convention). */
    weekday: integer("weekday").notNull(),
    startTime: time("start_time").notNull(),
    validFrom: date("valid_from").notNull(),
    validTo: date("valid_to"),
    createdAt: createdAt(),
  },
  (t) => [index("council_schedules_council_idx").on(t.councilId)],
);

/* ───────────────────────────── People & memberships ───────────────────────────── */

export const people = pgTable(
  "people",
  {
    id: id(),
    fullName: text("full_name").notNull(),
    phone: text("phone"),
    /** "preset:1" … "preset:10" (public/avatars), "upload:<version>" (table avatars), or null (initials). */
    avatar: text("avatar"),
    /**
     * The member's own login (lower case), to note their «عبادات» and see their card. Created by the member
     * («إنشاء حساب») or by the staff, who then hand it over. Null: no account.
     */
    username: text("username"),
    passwordHash: text("password_hash"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("people_name_idx").on(t.fullName), uniqueIndex("people_username_uq").on(t.username)],
);

/** A member's login on a device. */
export const memberSessions = pgTable(
  "member_sessions",
  {
    id: id(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("member_sessions_token_uq").on(t.tokenHash),
    index("member_sessions_person_idx").on(t.personId),
  ],
);

/** One row per practice done on a day («صيام»، «قيام الليل»…). No row: not done. */
export const ibadatEntries = pgTable(
  "ibadat_entries",
  {
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    localDate: date("local_date").notNull(),
    kind: text("kind", { enum: IBADAT }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.personId, t.localDate, t.kind] })],
);

/**
 * «رابط البطاقة»: a public link to one member's stats card (all their councils). Staff create, renew or stop it;
 * the token is kept hashed for lookup and encrypted so the link can be shown again.
 */
export const cardLinks = pgTable(
  "card_links",
  {
    id: id(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    tokenEnc: text("token_enc").notNull(),
    active: boolean("active").notNull().default(true),
    createdBy: uuid("created_by"),
    createdAt: createdAt(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("card_links_token_uq").on(t.tokenHash), index("card_links_person_idx").on(t.personId)],
);

/** Uploaded profile photos, resized on the phone to 256 px (≈ 20 KB): small enough for Postgres. */
export const avatars = pgTable("avatars", {
  personId: uuid("person_id")
    .primaryKey()
    .references(() => people.id, { onDelete: "cascade" }),
  mime: text("mime").notNull(),
  /** base64 */
  data: text("data").notNull(),
  updatedAt: updatedAt(),
});

export const memberships = pgTable(
  "memberships",
  {
    id: id(),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    councilId: uuid("council_id")
      .notNull()
      .references(() => councils.id, { onDelete: "cascade" }),
    joinedOn: date("joined_on").notNull(),
    archivedOn: date("archived_on"),
    adminNote: text("admin_note"),
    importBatchId: uuid("import_batch_id"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    deletedBy: uuid("deleted_by"),
  },
  (t) => [index("memberships_council_idx").on(t.councilId)],
);

/* ───────────────────────────── Sessions (الجلسات) & records ───────────────────────────── */

export const recordVersionSeq = pgSequence("record_version_seq");

export const SESSION_STATUSES = ["scheduled", "open", "pending", "closed", "cancelled"] as const;
export type SessionStatus = (typeof SESSION_STATUSES)[number];

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    councilId: uuid("council_id")
      .notNull()
      .references(() => councils.id, { onDelete: "cascade" }),
    localDate: date("local_date").notNull(),
    startLocalTime: time("start_local_time").notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    kind: text("kind", { enum: ["scheduled", "extra"] })
      .notNull()
      .default("scheduled"),
    status: text("status", { enum: SESSION_STATUSES }).notNull().default("scheduled"),
    cancelReason: text("cancel_reason"),
    isHoliday: boolean("is_holiday").notNull().default(false),
    openedAt: timestamp("opened_at", { withTimezone: true }),
    openedBy: uuid("opened_by"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    closedBy: uuid("closed_by"),
    closeMode: text("close_mode", { enum: ["manual", "auto"] }),
    reopenedAt: timestamp("reopened_at", { withTimezone: true }),
    /** Memorization / preparation enabled when the session was held (module toggles are not retroactive). */
    memorizationEnabled: boolean("memorization_enabled").notNull().default(true),
    preparationEnabled: boolean("preparation_enabled").notNull().default(true),
    version: bigint("version", { mode: "number" }).notNull().default(sql`nextval('record_version_seq')`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
    deletedBy: uuid("deleted_by"),
  },
  (t) => [
    uniqueIndex("sessions_council_day_uq").on(t.councilId, t.localDate).where(sql`${t.deletedAt} is null`),
    index("sessions_status_idx").on(t.status),
  ],
);

export const ATTENDANCE = ["present", "late", "absent"] as const;
export const ABSENCE_REASONS = ["illness", "travel", "exam", "work", "family", "other"] as const;
export const MEMORIZATION = ["mastered", "needs_review", "not_memorized"] as const;
export const PREPARATION = ["prepared", "not_prepared"] as const;
export type Attendance = (typeof ATTENDANCE)[number];
export type AbsenceReason = (typeof ABSENCE_REASONS)[number];
export type Memorization = (typeof MEMORIZATION)[number];
export type Preparation = (typeof PREPARATION)[number];

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => memberships.id, { onDelete: "cascade" }),
    attendance: text("attendance", { enum: ATTENDANCE }),
    attendanceSource: text("attendance_source", { enum: ["manual", "auto", "member"] }),
    arrivalTime: time("arrival_time"),
    lateMinutes: integer("late_minutes"),
    /** Signed: minutes before the start time (negative = after the start, within tolerance). */
    earlyMinutes: integer("early_minutes"),
    absenceExcused: boolean("absence_excused"),
    absenceReason: text("absence_reason", { enum: ABSENCE_REASONS }),
    absenceNote: text("absence_note"),
    memorization: text("memorization", { enum: MEMORIZATION }),
    /** Like attendance_source: what a member entered themselves stays theirs to change. */
    memorizationSource: text("memorization_source", { enum: ["manual", "member"] }),
    preparation: text("preparation", { enum: PREPARATION }),
    preparationSource: text("preparation_source", { enum: ["manual", "member"] }),
    preparationNote: text("preparation_note"),
    version: bigint("version", { mode: "number" }).notNull().default(sql`nextval('record_version_seq')`),
    updatedBy: uuid("updated_by"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.membershipId] }),
    index("records_membership_idx").on(t.membershipId),
    index("records_version_idx").on(t.sessionId, t.version),
  ],
);

/* ───────────────────────────── Sharing, alerts, admin ───────────────────────────── */

export const SHARE_SECTIONS = ["stats", "honor", "calendar"] as const;
export type ShareSection = (typeof SHARE_SECTIONS)[number];

export const shareLinks = pgTable("share_links", {
  id: id(),
  councilId: uuid("council_id")
    .notNull()
    .references(() => councils.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  /** Kept encrypted so the moderator can copy the link again. */
  tokenEnc: text("token_enc").notNull(),
  sections: jsonb("sections").$type<ShareSection[]>().notNull(),
  active: boolean("active").notNull().default(true),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdBy: uuid("created_by"),
  createdAt: createdAt(),
});

export const alertAcks = pgTable(
  "alert_acks",
  {
    alertKey: text("alert_key").notNull(),
    userId: uuid("user_id").notNull(),
    ackedAt: timestamp("acked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.alertKey, t.userId] })],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    actorType: text("actor_type", { enum: ["staff", "member", "system"] }).notNull(),
    actorId: uuid("actor_id"),
    actorName: text("actor_name"),
    action: text("action").notNull(),
    entity: text("entity").notNull(),
    entityId: text("entity_id"),
    councilId: uuid("council_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip"),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_entity_idx").on(t.entity, t.entityId), index("audit_at_idx").on(t.at)],
);

export const importBatches = pgTable("import_batches", {
  id: id(),
  sourceFile: text("source_file").notNull(),
  createdBy: uuid("created_by").notNull(),
  stats: jsonb("stats"),
  rolledBackAt: timestamp("rolled_back_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedAt: updatedAt(),
});
