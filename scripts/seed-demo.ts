/**
 * Rich demo data, to show everything the app can do: 6 councils, ~100 members, 20 weeks of history,
 * every kind of alert, a holiday, a pending session, a session open tonight, member pictures…
 *
 *   Local:       npx tsx --env-file-if-exists=.env.local --conditions=react-server scripts/seed-demo.ts
 *   Production:  npx tsx --env-file=.env.neon --conditions=react-server scripts/seed-demo.ts
 *
 * Refuses to run when the database already has councils, unless --force (existing data is never changed).
 * --ibadat-only: on a database that already has this demo, only adds the members' accounts and «عبادات».
 * Demo password for the moderators and the members' accounts: "demo1234".
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Ibadah } from "@/domain/ibadat";
import { plannedSessions } from "@/domain/schedule";
import {
  addDays,
  type LocalDate,
  localDateIn,
  minutesToTime,
  timeToMinutes,
  zonedInstant,
} from "@/domain/time";
import { hashPassword } from "@/server/crypto";
import { getDb } from "@/server/db/client";
import {
  attendanceRecords,
  auditLog,
  councilModerators,
  councilSchedules,
  councils,
  ibadatEntries,
  loginLog,
  memberships,
  people,
  sessions,
  staffUsers,
} from "@/server/db/schema";
import { reconcileCouncil } from "@/server/services/sessions";
import { demoIbadat } from "./lib/ibadat-demo";

const TZ = "Africa/Tunis";
let seed = 20261207;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)] as T;
const chance = (p: number) => rand() < p;

/* ───────────── People ───────────── */

const MEN: [string, string][] = [
  ["أحمد بن علي", "ahmed.benali"],
  ["يوسف الطرابلسي", "youssef.t"],
  ["محمد الأمين الصغير", "amine"],
  ["عبد الرحمن القاسمي", "abderrahmen"],
  ["إبراهيم الحداد", "ibrahim"],
  ["خالد بن عمر", "khaled"],
  ["عمر الفارسي", "omar.f"],
  ["سليم بوزيد", "slim"],
  ["أنس الشريف", "anas"],
  ["حمزة المنصوري", "hamza"],
  ["بلال العياري", "bilel"],
  ["زكرياء الهمامي", "zakaria"],
  ["طارق الجلاصي", "tarek"],
  ["مالك الزغلامي", "malek"],
  ["نزار الدريدي", "nizar"],
  ["هيثم بن سالم", "haythem"],
  ["معاذ الكافي", "mouadh"],
  ["أيوب الرياحي", "ayoub"],
  ["عبد الله المرزوقي", "abdallah"],
  ["إسماعيل التليلي", "ismail"],
  ["مصطفى بن يوسف", "mustapha"],
  ["فارس العلوي", "fares"],
  ["سفيان القروي", "sofiane"],
  ["وليد الحمروني", "walid"],
  ["رضا الشابي", "ridha"],
  ["كريم بن عمار", "karim"],
  ["لطفي السعيدي", "lotfi"],
  ["منير الجبالي", "mounir"],
  ["صالح بن حسين", "salah"],
  ["عادل الورغي", "adel"],
  ["ياسين المؤدب", "yassine"],
  ["أسامة البجاوي", "oussama"],
  ["عزيز الخماسي", "aziz"],
  ["جلال بن رمضان", "jalel"],
  ["حسام الدين العبيدي", "houssem"],
  ["مهدي الفقي", "mehdi"],
  ["رامي القلال", "rami"],
  ["عماد الزواري", "imed"],
  ["نبيل بن عاشور", "nabil"],
  ["شكري الماجري", "chokri"],
  ["إلياس بن منصور", "elyes"],
  ["آدم الشريف", "adam"],
];
const WOMEN: [string, string][] = [
  ["فاطمة الزهراء العلوي", "fatma"],
  ["مريم بن صالح", "meriem.bs"],
  ["خديجة الرياحي", "khadija"],
  ["عائشة القروي", "aicha"],
  ["سارة المرزوقي", "sarra"],
  ["آمنة الدريدي", "amina"],
  ["نور الهدى الكافي", "nourelhouda"],
  ["أسماء التليلي", "asma"],
  ["هاجر بن يوسف", "hajer"],
  ["زينب الجلاصي", "zeineb"],
  ["رقية المنصوري", "roukaya"],
  ["سمية العياري", "soumaya"],
  ["حفصة بن عمر", "hafsa"],
  ["إيمان الهمامي", "imen"],
  ["سلمى الطرابلسي", "salma"],
  ["ياسمين القاسمي", "yasmine"],
  ["أميرة الزغلامي", "amira"],
  ["رحمة بوزيد", "rahma"],
  ["شيماء الحداد", "chaima"],
  ["وفاء الشابي", "wafa"],
  ["هند السعيدي", "hend"],
  ["منى الجبالي", "mouna"],
  ["سناء بن حسين", "sana"],
  ["ليلى الورغي", "leila"],
  ["دعاء المؤدب", "doaa"],
  ["إسراء البجاوي", "israa"],
  ["بشرى الخماسي", "bochra"],
  ["عفاف بن رمضان", "afef"],
  ["مروى العبيدي", "marwa"],
  ["نسرين الفقي", "nesrine"],
];

/* ───────────── Member profiles: each one triggers something on the dashboard ───────────── */

type Profile =
  | "champion" // never absent, always early: top of the honor board
  | "steady"
  | "good"
  | "irregular"
  | "declining" // good, then mostly absent lately → member_drop
  | "absent_streak" // the last 3 sessions absent → absence_streak
  | "dropout" // 2 of the last 3 absent → dropout_risk
  | "late" // late at most recent sessions → repeated_late
  | "unprepared" // not prepared lately → no_preparation
  | "not_memorized"; // not memorized lately → no_memorization

const SPECIAL: Profile[] = ["declining", "absent_streak", "dropout", "late", "unprepared", "not_memorized"];
function profiles(n: number): Profile[] {
  const out: Profile[] = ["champion", "champion", ...SPECIAL];
  while (out.length < n) out.push(pick(["steady", "steady", "good", "good", "irregular"] as const));
  return out.sort(() => rand() - 0.5);
}

interface Member {
  personId: string;
  membershipId: string;
  profile: Profile;
  joinedOn: LocalDate;
  archivedOn: LocalDate | null;
}

type Rec = typeof attendanceRecords.$inferInsert;

/** One member at one session; `fromEnd` = 0 for the most recent session. */
function record(
  m: Member,
  s: { id: string; startLocalTime: string; memorizationEnabled: boolean; preparationEnabled: boolean },
  fromEnd: number,
  opts: { councilSlump: boolean; modId: string },
): Rec {
  const p = m.profile;
  let pAbs = { champion: 0, steady: 0.02, good: 0.05, irregular: 0.13 }[p as "steady"] ?? 0.04;
  let pLate = p === "champion" ? 0 : p === "irregular" ? 0.12 : 0.06;
  if (p === "declining" && fromEnd < 4) pAbs = 0.85;
  if (p === "late" && fromEnd < 5) pLate = 0.8;
  if (opts.councilSlump && fromEnd < 4) pAbs += 0.28;
  let absent = chance(pAbs);
  if (p === "absent_streak") absent = fromEnd < 3 || chance(0.05);
  if (p === "dropout") absent = fromEnd === 1 || fromEnd === 2 || (fromEnd > 2 && chance(0.08));
  if (p === "champion") absent = false;

  const base: Rec = {
    sessionId: s.id,
    membershipId: m.membershipId,
    attendanceSource: "manual",
    updatedBy: opts.modId,
  };
  if (absent) {
    const excused = chance(0.45);
    return {
      ...base,
      attendance: "absent",
      absenceExcused: excused,
      absenceReason: excused ? pick(["illness", "travel", "exam", "work", "family", "other"] as const) : null,
      absenceNote:
        excused && chance(0.25) ? pick(["أبلغ مسبقًا", "امتحانات الثلاثي", "سفر عائلي", "وعكة صحية"]) : null,
    };
  }
  const start = timeToMinutes(s.startLocalTime);
  const late = chance(pLate);
  const att: Partial<Rec> = late
    ? (() => {
        const lm = 5 + Math.floor(rand() * 25);
        return { attendance: "late", lateMinutes: lm, arrivalTime: minutesToTime(start + lm) };
      })()
    : p === "champion" || chance(0.35)
      ? (() => {
          const early = p === "champion" ? 8 + Math.floor(rand() * 10) : Math.floor(rand() * 12);
          return { attendance: "present", earlyMinutes: early, arrivalTime: minutesToTime(start - early) };
        })()
      : { attendance: "present" };
  const memo = !s.memorizationEnabled
    ? null
    : p === "not_memorized" && fromEnd < 4
      ? "not_memorized"
      : (() => {
          const q = rand();
          const good = p === "champion" ? 0.85 : 0.6;
          return q < good ? "mastered" : q < good + 0.28 ? "needs_review" : "not_memorized";
        })();
  const prep = !s.preparationEnabled
    ? null
    : p === "unprepared" && fromEnd < 4
      ? "not_prepared"
      : chance(p === "champion" ? 0.95 : 0.8)
        ? "prepared"
        : "not_prepared";
  return {
    ...base,
    ...att,
    memorization: memo as Rec["memorization"],
    memorizationSource: memo ? "manual" : null,
    preparation: prep as Rec["preparation"],
    preparationSource: prep ? "manual" : null,
  } as Rec;
}

/* ───────────── Councils ───────────── */

interface Spec {
  name: string;
  description: string;
  timezone?: string;
  slots: { weekday: number; time: string }[];
  members: [string, string][];
  memo?: boolean;
  prep?: boolean;
  isPublic?: boolean;
  /** The «عبادات» this council counts. */
  ibadat?: Ibadah[];
  mods: string[];
  /** Overall attendance falls in the last 4 sessions → council_drop. */
  slump?: boolean;
  /** Most recent past session left unrecorded → pending_session. */
  pending?: boolean;
  /** An extra session tonight, half recorded. */
  liveTonight?: boolean;
  /** One session closed automatically, its missing members marked absent by the app. */
  autoClosed?: boolean;
  archived?: { from: LocalDate; to: LocalDate };
  lateThreshold?: number;
}

async function main() {
  const db = await getDb();
  if (process.argv.includes("--ibadat-only")) return addIbadatDemo(db, localDateIn(new Date(), TZ));
  // --force: add the demo next to councils that already exist (they are left untouched).
  if (!process.argv.includes("--force") && (await db.select({ id: councils.id }).from(councils)).length) {
    console.log(
      "Cette base a déjà des مجالس : rien n'est ajouté (le script ne mélange pas démo et vraies données).",
    );
    return;
  }
  const today = localDateIn(new Date(), TZ);
  const start = addDays(today, -140); // 20 weeks
  const now = new Date();
  const modHash = await hashPassword("demo1234");

  // Moderators
  const MODS = [
    ["يوسف الحامدي", "youssef"],
    ["مريم القصيبي", "mariem"],
    ["أنس بن خليفة", "anas.mod"],
  ] as const;
  const mods = new Map<string, string>();
  for (const [name, username] of MODS) {
    const [u] = await db
      .insert(staffUsers)
      .values({ name, username, role: "moderator", passwordHash: modHash })
      .onConflictDoNothing()
      .returning();
    const id = u?.id ?? (await db.select().from(staffUsers).where(eq(staffUsers.username, username)))[0]?.id;
    if (id) mods.set(username, id);
  }
  const [admin] = await db.select().from(staffUsers).where(eq(staffUsers.role, "super_admin"));

  // People: one row per name, shared by every council they belong to.
  const personByName = new Map<string, { id: string }>();
  async function person([name]: [string, string]) {
    const known = personByName.get(name);
    if (known) return known;
    const [p] = await db
      .insert(people)
      .values({
        fullName: name,
        avatar: chance(0.45) ? `preset:${1 + Math.floor(rand() * 10)}` : null,
        createdAt: new Date(Date.now() - 140 * 86_400_000),
      })
      .returning({ id: people.id });
    const out = { id: p?.id as string };
    personByName.set(name, out);
    return out;
  }

  const SPECS: Spec[] = [
    {
      name: "مجلس النور",
      description: "تدارس سورة البقرة — مجلس الرجال، جامع الزيتونة",
      slots: [
        { weekday: 2, time: "18:30" },
        { weekday: 5, time: "18:30" },
      ],
      members: MEN.slice(0, 28),
      mods: ["youssef"],
      liveTonight: true,
      ibadat: ["qiyam", "wird", "adhkar_sabah", "adhkar_masaa", "siyam"],
    },
    {
      name: "حلقة الفجر",
      description: "حفظ جزء عمّ بعد صلاة الفجر — للشباب",
      slots: [
        { weekday: 1, time: "06:00" },
        { weekday: 3, time: "06:00" },
        { weekday: 4, time: "06:00" },
      ],
      members: [...MEN.slice(20, 40), ...MEN.slice(0, 4)],
      mods: ["youssef"],
      ibadat: ["adhkar_sabah", "wird"],
      autoClosed: true,
      lateThreshold: 5,
    },
    {
      name: "مجلس الهدى",
      description: "مجلس الأخوات — تلاوة وتدبّر",
      slots: [{ weekday: 6, time: "10:00" }],
      members: WOMEN.slice(0, 26),
      memo: false,
      mods: ["mariem"],
      ibadat: ["wird", "adhkar_sabah", "adhkar_masaa", "siyam"],
      pending: true,
    },
    {
      name: "مجلس الأنصار — باريس",
      description: "مجلس الجالية عن بعد، بتوقيت باريس",
      timezone: "Europe/Paris",
      slots: [{ weekday: 0, time: "15:00" }],
      members: [...MEN.slice(28, 38), ...WOMEN.slice(20, 30)],
      prep: false,
      mods: ["anas.mod"],
    },
    {
      name: "مجلس الإتقان",
      description: "مراجعة الحفظ المتقن — بالدعوة فقط",
      slots: [{ weekday: 4, time: "20:00" }],
      members: [...MEN.slice(0, 6), ...MEN.slice(20, 24), ...WOMEN.slice(0, 4)],
      isPublic: false,
      mods: ["anas.mod", "youssef"],
      slump: true,
    },
    {
      name: "دورة رمضان 1447",
      description: "دورة مكثّفة في شهر رمضان — مؤرشفة",
      slots: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, time: "22:00" })),
      members: [...MEN.slice(8, 20), ...WOMEN.slice(8, 14)],
      mods: ["youssef"],
      archived: { from: "2026-02-19", to: "2026-03-19" },
    },
  ];

  const audits: (typeof auditLog.$inferInsert)[] = [];
  const say = (council: string, msg: string) => console.log(`  ${council}: ${msg}`);

  for (const spec of SPECS) {
    const tz = spec.timezone ?? TZ;
    const from = spec.archived?.from ?? start;
    // Today's session too when it has already started (حلقة الفجر at 06:00).
    const to = spec.archived?.to ?? today;
    const modId = mods.get(spec.mods[0] as string) as string;
    const [c] = await db
      .insert(councils)
      .values({
        name: spec.name,
        description: spec.description,
        timezone: tz,
        defaultStartTime: spec.slots[0]?.time ?? "18:30",
        memorizationEnabled: spec.memo ?? true,
        preparationEnabled: spec.prep ?? true,
        isPublic: spec.isPublic ?? true,
        ibadat: spec.ibadat ?? [],
        lateThresholdMin: spec.lateThreshold ?? 10,
        status: spec.archived ? "archived" : "active",
        archivedAt: spec.archived ? zonedInstant(spec.archived.to, "23:00", tz) : null,
        createdAt: zonedInstant(from, "08:00", tz),
      })
      .returning();
    if (!c) throw new Error("insert failed");
    await db
      .insert(councilModerators)
      .values(spec.mods.map((m) => ({ councilId: c.id, userId: mods.get(m) as string })));
    await db.insert(councilSchedules).values(
      spec.slots.map((s) => ({
        councilId: c.id,
        weekday: s.weekday,
        startTime: s.time,
        validFrom: from,
        validTo: spec.archived ? spec.archived.to : null,
      })),
    );
    audits.push({
      actorType: "staff",
      actorId: admin?.id ?? null,
      actorName: admin?.name ?? null,
      action: "council.create",
      entity: "council",
      entityId: c.id,
      councilId: c.id,
      after: { name: spec.name },
      at: zonedInstant(from, "08:00", tz),
    });

    // Members: most since the start, a few newcomers, one who left, one in the trash.
    const profs = profiles(spec.members.length);
    const members: Member[] = [];
    for (const [i, entry] of spec.members.entries()) {
      const p = await person(entry);
      const newcomer = !spec.archived && i === spec.members.length - 1;
      const left = !spec.archived && i === spec.members.length - 2;
      const joinedOn = newcomer ? addDays(today, -20) : addDays(from, Math.floor(rand() * 5));
      const archivedOn = left ? addDays(today, -35) : null;
      const [m] = await db
        .insert(memberships)
        .values({
          personId: p.id,
          councilId: c.id,
          joinedOn,
          archivedOn,
          adminNote: i === 3 ? "يحفظ بسرعة، يمكن تكليفه بالمراجعة مع الجدد" : null,
          createdAt: zonedInstant(joinedOn, "09:00", tz),
        })
        .returning({ id: memberships.id });
      members.push({
        personId: p.id,
        membershipId: m?.id as string,
        profile: (newcomer ? "good" : profs[i]) as Profile,
        joinedOn,
        archivedOn,
      });
      audits.push({
        actorType: "staff",
        actorId: modId,
        actorName: spec.mods[0],
        action: "member.create",
        entity: "membership",
        entityId: m?.id ?? null,
        councilId: c.id,
        after: { fullName: entry[0], joinedOn },
        at: zonedInstant(joinedOn, "09:00", tz),
      });
    }

    // Sessions from the weekly schedule.
    const planned = plannedSessions(
      spec.slots.map((s) => ({ weekday: s.weekday, startTime: s.time, validFrom: from, validTo: to })),
      from,
      to,
    ).filter(
      (p) => zonedInstant(p.localDate, p.startLocalTime, tz).getTime() < now.getTime() - 2 * 3_600_000,
    );
    const rows = await db
      .insert(sessions)
      .values(
        planned.map((p) => ({
          councilId: c.id,
          localDate: p.localDate,
          startLocalTime: p.startLocalTime,
          startsAt: zonedInstant(p.localDate, p.startLocalTime, tz),
          status: "closed" as const,
          openedAt: zonedInstant(p.localDate, p.startLocalTime, tz),
          openedBy: modId,
          closedAt: new Date(zonedInstant(p.localDate, p.startLocalTime, tz).getTime() + 90 * 60_000),
          closedBy: modId,
          closeMode: "manual" as const,
          memorizationEnabled: spec.memo ?? true,
          preparationEnabled: spec.prep ?? true,
        })),
      )
      .returning();
    rows.sort((a, b) => a.localDate.localeCompare(b.localDate));

    // Holiday (المولد النبوي), one cancelled session, an extra session, the pending one, one auto-closed.
    const holiday = rows.filter((r) => r.localDate >= "2026-08-24" && r.localDate <= "2026-08-26");
    for (const r of holiday)
      Object.assign(r, { status: "cancelled", isHoliday: true, cancelReason: "عطلة المولد النبوي الشريف" });
    if (spec.name === "مجلس النور" && rows[9])
      Object.assign(rows[9], { status: "cancelled", cancelReason: "سفر الشيخ المؤطّر" });
    const pendingRow = spec.pending ? rows[rows.length - 1] : undefined;
    if (pendingRow)
      Object.assign(pendingRow, {
        status: "pending",
        closedAt: null,
        closedBy: null,
        closeMode: null,
        openedAt: null,
        openedBy: null,
      });
    const autoRow = spec.autoClosed ? rows[rows.length - 6] : undefined;
    if (autoRow) Object.assign(autoRow, { closeMode: "auto", closedBy: null });
    for (const r of [...holiday, ...rows.filter((x) => x.status !== "closed")])
      await db
        .update(sessions)
        .set({
          status: r.status,
          isHoliday: r.isHoliday,
          cancelReason: r.cancelReason,
          closedAt: r.closedAt,
          closedBy: r.closedBy,
          closeMode: r.closeMode,
          openedAt: r.openedAt,
          openedBy: r.openedBy,
        })
        .where(eq(sessions.id, r.id));
    if (autoRow)
      await db.update(sessions).set({ closeMode: "auto", closedBy: null }).where(eq(sessions.id, autoRow.id));
    if (spec.name === "مجلس النور") {
      const extraDay = addDays(today, -45);
      const [extra] = await db
        .insert(sessions)
        .values({
          councilId: c.id,
          localDate: extraDay,
          startLocalTime: "20:30",
          startsAt: zonedInstant(extraDay, "20:30", tz),
          kind: "extra",
          status: "closed",
          closedAt: zonedInstant(extraDay, "22:00", tz),
          closedBy: modId,
          closeMode: "manual",
        })
        .onConflictDoNothing()
        .returning();
      if (extra) rows.push(extra);
      rows.sort((a, b) => a.localDate.localeCompare(b.localDate));
    }

    // Records for every closed session.
    const closed = rows.filter((r) => r.status === "closed");
    const recs: Rec[] = [];
    for (const [k, s] of closed.entries()) {
      const fromEnd = closed.length - 1 - k;
      for (const m of members) {
        if (s.localDate < m.joinedOn || (m.archivedOn && s.localDate > m.archivedOn)) continue;
        const r = record(m, s, fromEnd, { councilSlump: !!spec.slump, modId });
        if (s.id === autoRow?.id && r.attendance === "absent") {
          Object.assign(r, {
            attendanceSource: "auto",
            absenceExcused: false,
            absenceReason: null,
            absenceNote: null,
            updatedBy: null,
          });
        }
        recs.push(r);
      }
    }
    for (let i = 0; i < recs.length; i += 400)
      await db.insert(attendanceRecords).values(recs.slice(i, i + 400));
    for (const s of closed.slice(-6))
      audits.push({
        actorType: s.closeMode === "auto" ? "system" : "staff",
        actorId: s.closeMode === "auto" ? null : modId,
        actorName: s.closeMode === "auto" ? null : spec.mods[0],
        action: s.closeMode === "auto" ? "session.auto_close" : "session.close",
        entity: "session",
        entityId: s.id,
        councilId: c.id,
        after: { status: "closed" },
        at: s.closedAt ?? now,
      });

    // Tonight: an extra session, open, half recorded — the live recording screen.
    if (spec.liveTonight) {
      const t = minutesToTime(Math.max(0, timeToMinutes(localTime(now, tz)) - 40));
      const [live] = await db
        .insert(sessions)
        .values({
          councilId: c.id,
          localDate: today,
          startLocalTime: t,
          startsAt: zonedInstant(today, t, tz),
          kind: "extra",
          status: "open",
          openedAt: now,
          openedBy: modId,
        })
        .onConflictDoNothing()
        .returning();
      if (live) {
        const half = members.filter((m) => !m.archivedOn && m.joinedOn <= today).slice(0, 15);
        await db
          .insert(attendanceRecords)
          .values(half.map((m) => record(m, live, 0, { councilSlump: false, modId })));
      }
    }

    // One member in the trash (restorable for 30 days).
    const trashed = members.find((m) => m.profile === "irregular" && !m.archivedOn);
    if (trashed && !spec.archived)
      await db
        .update(memberships)
        .set({ deletedAt: new Date(Date.now() - 3 * 86_400_000), deletedBy: modId })
        .where(eq(memberships.id, trashed.membershipId));

    if (!spec.archived) await reconcileCouncil(db, c.id, { force: true }); // upcoming sessions
    say(spec.name, `${members.length} membres, ${rows.length} séances, ${recs.length} enregistrements`);
  }

  // A week of logins, for the logins page.
  const logins: (typeof loginLog.$inferInsert)[] = [];
  for (let d = 0; d < 7; d++)
    for (let i = 0; i < 6; i++) {
      const ok = chance(0.9);
      logins.push({
        kind: "staff",
        identifier: pick(["youssef", "mariem", "anas.mod", "admin"]),
        success: ok,
        reason: ok ? null : "password",
        ip: `41.226.${Math.floor(rand() * 250)}.${Math.floor(rand() * 250)}`,
        userAgent: chance(0.6) ? "Mozilla/5.0 (Linux; Android 14) Mobile" : "Mozilla/5.0 (Windows NT 10.0)",
        at: new Date(Date.now() - d * 86_400_000 - Math.floor(rand() * 86_400_000)),
      });
    }
  await db.insert(loginLog).values(logins);
  for (let i = 0; i < audits.length; i += 300) await db.insert(auditLog).values(audits.slice(i, i + 300));

  console.log(`\nTerminé : ${personByName.size} personnes.`);
  console.log("Responsables : youssef / mariem / anas.mod — mot de passe demo1234");
  await addIbadatDemo(db, today);
}

const IBADAT_OF: Record<string, Ibadah[]> = {
  "مجلس النور": ["qiyam", "wird", "adhkar_sabah", "adhkar_masaa", "siyam"],
  "حلقة الفجر": ["adhkar_sabah", "wird"],
  "مجلس الهدى": ["wird", "adhkar_sabah", "adhkar_masaa", "siyam"],
};

/**
 * Two members out of three get an account (their demo username, password "demo1234") and a few months of
 * «عبادات»; three councils count them. Safe to run again: people who already have an account are left alone.
 */
async function addIbadatDemo(db: Awaited<ReturnType<typeof getDb>>, today: LocalDate) {
  for (const [name, kinds] of Object.entries(IBADAT_OF))
    await db
      .update(councils)
      .set({ ibadat: kinds })
      .where(and(eq(councils.name, name), isNull(councils.deletedAt)));
  const slugs = new Map([...MEN, ...WOMEN]);
  const free = await db
    .select({ id: people.id, fullName: people.fullName })
    .from(people)
    .where(isNull(people.username));
  const taken = new Set([
    ...(await db.select({ u: staffUsers.username }).from(staffUsers)).map((r) => r.u),
    ...(await db.select({ u: people.username }).from(people)).map((r) => r.u),
  ]);
  const hash = await hashPassword("demo1234");
  const opened: { id: string; username: string }[] = [];
  for (const p of free) {
    const username = slugs.get(p.fullName);
    if (!username || taken.has(username) || !chance(0.67)) continue;
    await db.update(people).set({ username, passwordHash: hash }).where(eq(people.id, p.id));
    taken.add(username);
    opened.push({ id: p.id, username });
  }
  const already = new Set(
    opened.length
      ? (
          await db
            .select({ id: ibadatEntries.personId })
            .from(ibadatEntries)
            .where(
              inArray(
                ibadatEntries.personId,
                opened.map((o) => o.id),
              ),
            )
        ).map((r) => r.id)
      : [],
  );
  let ticks = 0;
  for (const o of opened) {
    if (already.has(o.id)) continue;
    // One in eight opened an account but never ticked anything.
    if (chance(0.12)) continue;
    const rows = demoIbadat(rand, o.id, today);
    for (let i = 0; i < rows.length; i += 500) await db.insert(ibadatEntries).values(rows.slice(i, i + 500));
    ticks += rows.length;
  }
  const logins = opened.slice(0, 12).map((o, i) => ({
    kind: "member" as const,
    identifier: o.username,
    success: i % 6 !== 5,
    reason: i % 6 !== 5 ? null : "password",
    ip: `41.226.${Math.floor(rand() * 250)}.${Math.floor(rand() * 250)}`,
    userAgent: "Mozilla/5.0 (Linux; Android 14) Mobile",
    at: new Date(Date.now() - Math.floor(rand() * 6 * 86_400_000)),
  }));
  if (logins.length) await db.insert(loginLog).values(logins);
  console.log(`\nعبادات : ${opened.length} comptes membres, ${ticks} cases cochées.`);
  console.log(
    `Membres : ${opened
      .slice(0, 4)
      .map((o) => o.username)
      .join(" / ")} … — mot de passe demo1234`,
  );
}

function localTime(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  }).format(d);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
