import { ArrowLeft, Bell, Plus } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { addDays } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { can } from "@/server/permissions";
import { listCouncils } from "@/server/services/councils";
import { listSessions } from "@/server/services/sessions";
import { alertsForCouncil, computeCouncil, loadCouncilData } from "@/server/services/stats";
import { DayPicker } from "@/ui/day-picker";
import { arCount, fmtDate, fmtDay, fmtHijri, fmtPct } from "@/ui/format";
import { Info } from "@/ui/info";
import { SESSION_STATUS } from "@/ui/labels";
import { EmptyState, Star } from "@/ui/ornament";
import { Sparkline } from "@/ui/viz";

export const metadata = { title: "اليوم" };

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ forbidden?: string }> }) {
  const actor = await requireStaff();
  const db = await getDb();
  const { forbidden } = await searchParams;
  const councils = await listCouncils(db, actor);

  const cards = await Promise.all(
    councils.map(async (c) => {
      const data = await loadCouncilData(db, c.id);
      const { active, perMember, stats } = computeCouncil(data);
      const todaySession = data.sessions.find((s) => s.localDate === data.today);
      const recorded = todaySession
        ? data.records.filter((r) => r.sessionId === todaySession.id && r.attendance).length
        : 0;
      const pending = data.sessions.filter((s) => s.status === "pending");
      const week = await listSessions(db, c.id, addDays(data.today, 1), addDays(data.today, 7));
      const alerts = alertsForCouncil(data, perMember).filter((a) => a.rule !== "pending_session");
      return {
        council: data.council,
        today: data.today,
        todaySession,
        recorded,
        members: active.length,
        pending,
        week,
        stats,
        alerts: alerts.length,
      };
    }),
  );

  const anyToday = cards.find((c) => c.todaySession && c.todaySession.status !== "cancelled");
  const today = anyToday?.today ?? cards[0]?.today;

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 md:px-8 md:py-8">
      <header className="mb-6 flex items-end justify-between gap-4">
        <div>
          <p className="eyebrow">السلام عليكم، {actor.name}</p>
          <h1 className="font-display text-3xl">{today ? fmtDate(today) : "اليوم"}</h1>
          {today ? <p className="text-sm text-ink-soft">{fmtHijri(today)}</p> : null}
        </div>
        {can(actor, "council.create") ? (
          <Link href="/app/m/new" className="btn btn-ghost hidden sm:inline-flex">
            <Plus size={18} /> مجلس جديد
          </Link>
        ) : null}
      </header>

      {forbidden ? (
        <p className="mb-4 rounded-[var(--radius-ctl)] bg-accent-soft p-3 text-sm">
          ليست لديك صلاحية لفتح تلك الصفحة.
        </p>
      ) : null}

      {cards.length === 0 ? (
        <EmptyState title="لا توجد مجالس بعد">
          {can(actor, "council.create") ? (
            <Link href="/app/m/new" className="btn btn-primary mt-3">
              إنشاء أول مجلس
            </Link>
          ) : (
            <p>لم يُسند إليك أي مجلس بعد — تواصل مع المشرف العام.</p>
          )}
        </EmptyState>
      ) : null}

      {/* Today's sessions, and the calendar to enter any other day */}
      <section className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <div className="grid grid-cols-1 gap-3">
          {cards
            .filter((c) => c.todaySession && c.todaySession.status !== "cancelled")
            .map(({ council, todaySession, recorded, members }) => {
              if (!todaySession) return null;
              const st = SESSION_STATUS[todaySession.status];
              const progress = members ? recorded / members : 0;
              const label =
                todaySession.status === "closed"
                  ? "عرض الجلسة"
                  : recorded
                    ? "متابعة التسجيل"
                    : "ابدأ التسجيل";
              return (
                <article key={council.id} className="card relative overflow-hidden p-5 animate-rise">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="eyebrow">جلسة اليوم</p>
                      <h2 className="font-display text-2xl">{council.name}</h2>
                      <p className="text-sm text-ink-soft">
                        <span className="ltr num">{todaySession.startLocalTime.slice(0, 5)}</span> ·{" "}
                        <span style={{ color: st.tone }}>{st.label}</span>
                      </p>
                    </div>
                    <ProgressRing value={progress} label={`${recorded}/${members}`} />
                  </div>
                  <Link
                    href={`/app/m/${council.id}/s/${todaySession.localDate}`}
                    className="btn btn-primary mt-5 w-full text-lg"
                  >
                    {label} <ArrowLeft size={20} />
                  </Link>
                </article>
              );
            })}
          {cards.length > 0 && !anyToday ? (
            <div className="card flex items-center gap-4 p-5">
              <Star size={28} className="text-accent" />
              <div>
                <p className="font-display text-lg">لا توجد جلسة اليوم</p>
                <p className="text-sm text-ink-soft">اختر من التقويم يوم الجلسة التي تريد تسجيلها.</p>
              </div>
            </div>
          ) : null}
          {/* To do */}
          {cards.some((c) => c.pending.length || c.alerts) ? (
            <section className="mt-3">
              <h2 className="eyebrow mb-2">
                للمتابعة <Info k="today.followup" />
              </h2>
              <ul className="card divide-y divide-rule">
                {cards.flatMap((c) =>
                  c.pending.map((s) => (
                    <li key={s.id}>
                      <Link
                        href={`/app/m/${c.council.id}/s/${s.localDate}`}
                        className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sheet-2"
                      >
                        <span>
                          <span className="me-2 inline-block size-2 rounded-full bg-accent" />
                          جلسة معلّقة: {c.council.name} — {fmtDay(s.localDate)}
                        </span>
                        <ArrowLeft size={18} className="text-ink-faint" />
                      </Link>
                    </li>
                  )),
                )}
                {cards.some((c) => c.alerts) ? (
                  <li>
                    <Link
                      href="/app/alerts"
                      className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-sheet-2"
                    >
                      <span className="flex items-center gap-2">
                        <Bell size={18} className="text-accent" />{" "}
                        {arCount(
                          cards.reduce((a, c) => a + c.alerts, 0),
                          "تنبيه واحد يحتاج",
                          "تنبيهان يحتاجان",
                          "تنبيهات تحتاج",
                          "تنبيهًا يحتاج",
                        )}{" "}
                        متابعة
                      </span>
                      <ArrowLeft size={18} className="text-ink-faint" />
                    </Link>
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}
        </div>
        {cards.length ? (
          <div className="card p-4">
            <h2 className="mb-2 font-display text-lg">
              تسجيل جلسة <Info k="today.picker" />
            </h2>
            <DayPicker
              councils={cards.map((c) => ({
                id: c.council.id,
                name: c.council.name,
                today: c.today,
                defaultTime: c.council.defaultStartTime.slice(0, 5),
              }))}
            />
          </div>
        ) : null}
      </section>

      {/* This week + trend per council */}
      {cards.length ? (
        <section className="mt-6">
          <h2 className="eyebrow mb-2">هذا الأسبوع</h2>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {cards.map((c) => (
              <li key={c.council.id} className="card p-4">
                <Link href={`/app/m/${c.council.id}`} className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{c.council.name}</span>
                  <span className="flex items-center gap-2 text-sm text-ink-soft">
                    <Sparkline values={c.stats.trend.slice(-8).map((t) => t.rate)} width={80} height={24} />
                    <span className="num font-semibold text-ink">{fmtPct(c.stats.attendanceRate)}</span>
                  </span>
                </Link>
                <div className="mt-3 flex gap-2 overflow-x-auto">
                  {c.week.length === 0 ? (
                    <span className="text-sm text-ink-faint">لا جلسات خلال 7 أيام</span>
                  ) : null}
                  {c.week.map((s) => (
                    <Link
                      key={s.id}
                      href={`/app/m/${c.council.id}/s/${s.localDate}`}
                      className="chip shrink-0"
                      style={
                        s.status === "cancelled"
                          ? { textDecoration: "line-through", opacity: 0.6 }
                          : undefined
                      }
                    >
                      {fmtDay(s.localDate)}{" "}
                      <span className="ltr num text-ink-faint">{s.startLocalTime.slice(0, 5)}</span>
                    </Link>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

function ProgressRing({ value, label }: { value: number; label: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid size-16 place-items-center">
      <svg width="64" height="64" className="-rotate-90" aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--rule)" strokeWidth="5" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="5"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value)}
        />
      </svg>
      <span className="num absolute text-xs font-semibold">{label}</span>
    </div>
  );
}
