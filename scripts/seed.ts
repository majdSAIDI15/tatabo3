/**
 * Demo data for local development: one super admin, one moderator, two councils with ~10 weeks of history.
 *   npm run db:seed
 * Logins: admin / admin-majlis-2026, mod / mod-majlis-2026, and members member / member-majlis-2026 (+ member2…)
 */
import { eq } from "drizzle-orm";
import type { Ibadah } from "@/domain/ibadat";
import { addDays, localDateIn, weekdayOf } from "@/domain/time";
import { hashPassword } from "@/server/crypto";
import { getDb } from "@/server/db/client";
import {
  councilModerators,
  councilSchedules,
  councils,
  ibadatEntries,
  people,
  sessions,
  staffUsers,
} from "@/server/db/schema";
import type { StaffActor } from "@/server/permissions";
import { addMember } from "@/server/services/members";
import { reconcileCouncil, sessionAction, writeRecord } from "@/server/services/sessions";
import { demoIbadat } from "./lib/ibadat-demo";

const TZ = "Africa/Tunis";
let seed = 7;
const rand = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

const MEN = [
  "أحمد بن علي",
  "يوسف الطرابلسي",
  "محمد الأمين الصغير",
  "عبد الرحمن القاسمي",
  "إبراهيم الحداد",
  "خالد بن عمر",
  "عمر الفارسي",
  "سليم بوزيد",
  "أنس الشريف",
  "حمزة المنصوري",
  "بلال العياري",
  "زكرياء الهمامي",
  "طارق الجلاصي",
  "مالك الزغلامي",
];
const WOMEN = [
  "فاطمة الزهراء العلوي",
  "مريم بن صالح",
  "خديجة الرياحي",
  "عائشة القروي",
  "سارة المرزوقي",
  "آمنة الدريدي",
  "نور الهدى الكافي",
  "أسماء التليلي",
  "هاجر بن يوسف",
];

async function staff(
  db: Awaited<ReturnType<typeof getDb>>,
  name: string,
  username: string,
  role: "super_admin" | "moderator",
  password: string,
) {
  const [existing] = await db.select().from(staffUsers).where(eq(staffUsers.username, username));
  if (existing) return existing;
  const [u] = await db
    .insert(staffUsers)
    .values({ name, username, role, passwordHash: await hashPassword(password) })
    .returning();
  if (!u) throw new Error("insert failed");
  return u;
}

async function main() {
  const db = await getDb();
  if ((await db.select().from(councils)).length > 0) {
    console.log("Database already has councils — seed skipped. Delete .data/pglite to start over.");
    return;
  }
  const adminRow = await staff(db, "المشرف العام", "admin", "super_admin", "admin-majlis-2026");
  const modRow = await staff(db, "يوسف", "mod", "moderator", "mod-majlis-2026");
  const admin: StaffActor = {
    kind: "staff",
    id: adminRow.id,
    name: adminRow.name,
    username: adminRow.username,
    role: "super_admin",
    councilIds: new Set(),
  };
  const today = localDateIn(new Date(), TZ);
  const start = addDays(today, -70);

  const specs = [
    {
      name: "مجلس النور",
      description: "تدارس سورة البقرة — مجلس الرجال",
      names: MEN,
      weekdays: [2, 5],
      time: "18:30",
      isPublic: true,
      ibadat: ["qiyam", "wird", "adhkar_sabah", "adhkar_masaa", "siyam"] as Ibadah[],
    },
    {
      name: "مجلس الهدى",
      description: "مجلس الأخوات — تلاوة وتدبر",
      names: WOMEN,
      weekdays: [6],
      time: "10:00",
      isPublic: true,
      noMemo: true,
      ibadat: ["wird", "adhkar_sabah", "adhkar_masaa"] as Ibadah[],
    },
  ];

  for (const spec of specs) {
    const [c] = await db
      .insert(councils)
      .values({
        name: spec.name,
        description: spec.description,
        timezone: TZ,
        defaultStartTime: spec.time,
        isPublic: spec.isPublic,
        ibadat: spec.ibadat,
        memorizationEnabled: !spec.noMemo,
        createdAt: new Date(Date.now() - 70 * 86_400_000),
      })
      .returning();
    if (!c) throw new Error("insert failed");
    await db.insert(councilModerators).values({ councilId: c.id, userId: modRow.id });
    await db.insert(councilSchedules).values(
      spec.weekdays.map((weekday) => ({
        councilId: c.id,
        weekday,
        startTime: spec.time,
        validFrom: start,
      })),
    );
    const members = [];
    for (const n of spec.names)
      members.push(await addMember(db, admin, c.id, { fullName: n, joinedOn: start }));
    await reconcileCouncil(db, c.id, { force: true });

    const past = (await db.select().from(sessions).where(eq(sessions.councilId, c.id)))
      .filter((s) => s.localDate < today)
      .sort((a, b) => a.localDate.localeCompare(b.localDate));
    for (const [i, s] of past.entries()) {
      if (i === past.length - 1) continue; // leave the most recent one "pending" to show the flow
      if (i === 3) {
        await sessionAction(db, admin, s.id, "cancel", { reason: "عطلة", isHoliday: true });
        continue;
      }
      for (const [k, m] of members.entries()) {
        const profile = k % 5; // a few steady members, a few irregular ones
        const r = rand();
        const pAbsent = profile === 4 ? 0.45 : profile === 3 ? 0.2 : 0.06;
        if (r < pAbsent) {
          await writeRecord(db, admin, s.id, m.id, {
            kind: "attendance",
            attendance: "absent",
            absenceExcused: rand() < 0.5,
            absenceReason: rand() < 0.5 ? "work" : "illness",
          });
          continue;
        }
        const late = rand() < 0.15;
        await writeRecord(
          db,
          admin,
          s.id,
          m.id,
          late
            ? { kind: "attendance", attendance: "late", lateMinutes: 5 + Math.floor(rand() * 20) }
            : {
                kind: "attendance",
                attendance: "present",
                arrivalTime: rand() < 0.4 ? addMinutes(s.startLocalTime, -Math.floor(rand() * 15)) : null,
              },
        );
        if (s.memorizationEnabled) {
          const q = rand();
          await writeRecord(db, admin, s.id, m.id, {
            kind: "memorization",
            value: q < 0.6 ? "mastered" : q < 0.85 ? "needs_review" : "not_memorized",
          });
        }
        await writeRecord(db, admin, s.id, m.id, {
          kind: "preparation",
          value: rand() < 0.78 ? "prepared" : "not_prepared",
        });
      }
      await sessionAction(db, admin, s.id, "close");
    }
    console.log(`${spec.name}: ${members.length} members, ${past.length} past sessions`);
  }

  // Members' accounts: half of them, with a few months of «عبادات».
  const memberHash = await hashPassword("member-majlis-2026");
  const all = await db.select({ id: people.id }).from(people);
  let n = 0;
  for (const [i, p] of all.entries()) {
    if (i % 2) continue;
    n++;
    await db
      .update(people)
      .set({ username: n === 1 ? "member" : `member${n}`, passwordHash: memberHash })
      .where(eq(people.id, p.id));
    if (n % 5 === 4) continue; // has an account, never ticked anything
    await db.insert(ibadatEntries).values(demoIbadat(rand, p.id, today));
  }
  console.log("\nDone. Weekday of today:", weekdayOf(today));
  console.log("Super admin: admin / admin-majlis-2026");
  console.log("Moderator:   mod / mod-majlis-2026");
  console.log(`Members:     member / member-majlis-2026 (and member2 … member${n})`);
}

function addMinutes(t: string, m: number) {
  const [h, mm] = t.split(":").map(Number);
  const total = (h ?? 0) * 60 + (mm ?? 0) + m;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  },
);
