import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { redirect } from "next/navigation";
import { memberStats } from "@/domain/stats";
import { currentMember } from "@/server/auth/member";
import { getDb } from "@/server/db/client";
import { membershipsOf } from "@/server/services/membership";
import { computeCouncil, loadCouncilData } from "@/server/services/stats";
import { Avatar } from "@/ui/avatar";
import { fmtDay, fmtPct } from "@/ui/format";
import { CELL, MEMO } from "@/ui/labels";
import { CornerFrame, Star } from "@/ui/ornament";
import { Rings, StatusDot } from "@/ui/viz";
import { type OwnSession, SelfEntry } from "./self-entry";

export const dynamic = "force-dynamic";
export const metadata = { title: "حضوري" };

/**
 * The member fills in their own record, then sees their card (cahier §2): their record in this council only + the council's aggregates.
 * Everything is computed on the server: no other member's name ever reaches this page.
 */
export default async function MemberCard({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const me = await currentMember();
  const mine = me ? (await membershipsOf(db, me)).get(id) : undefined;
  if (!me || !mine || mine.archivedOn) redirect("/");

  const data = await loadCouncilData(db, id);
  const membership = data.memberships.find((m) => m.id === mine.id);
  const s = membership ? memberStats(membership, data.statSessions, data.index) : null;
  const { active, stats } = computeCouncil(data);
  const c = data.council;
  const recent = (s?.timeline ?? [])
    .filter((t) => t.status !== "cancelled")
    .slice(-6)
    .reverse();
  const strip = (s?.timeline ?? []).slice(-12);
  const attended = s ? s.present + s.late : 0;

  const own: OwnSession[] = data.sessions
    .filter((x) => x.status !== "cancelled")
    .sort((a, b) => b.localDate.localeCompare(a.localDate))
    .map((x) => {
      const rec = data.index.get(`${x.id}:${mine.id}`);
      return {
        id: x.id,
        localDate: x.localDate,
        startTime: x.startLocalTime.slice(0, 5),
        memorizationEnabled: x.memorizationEnabled,
        preparationEnabled: x.preparationEnabled,
        record: rec
          ? {
              attendance: rec.attendance,
              attendanceSource: rec.attendanceSource,
              lateMinutes: rec.lateMinutes,
              absenceExcused: rec.absenceExcused,
              absenceReason: rec.absenceReason,
              memorization: rec.memorization,
              memorizationSource: rec.memorizationSource,
              preparation: rec.preparation,
              preparationSource: rec.preparationSource,
            }
          : null,
      };
    });

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 py-3">
      <Link href="/" className="btn btn-quiet mb-1 self-start px-2 text-sm">
        <ArrowRight size={18} /> المجالس
      </Link>
      <SelfEntry sessions={own} today={data.today} />
      <article className="card relative mt-3 overflow-hidden px-6 pt-8 pb-6 animate-rise">
        <CornerFrame />
        <header className="text-center">
          <Avatar
            src={me.avatar ?? membership?.avatar}
            name={me.name}
            size={72}
            className="mx-auto mb-2 shadow-[0_6px_20px_-8px_rgb(27_36_32/0.5)]"
          />
          <p className="eyebrow">{c.name}</p>
          <h1 className="font-display text-2xl">{membership?.name ?? me.name}</h1>
        </header>

        <div className="mt-5 flex items-center justify-center gap-5">
          <Rings
            values={[
              { label: "الحضور", rate: s?.attendanceRate ?? null, color: "var(--st-present)" },
              ...(c.memorizationEnabled
                ? [{ label: "الحفظ", rate: s?.memorizationRate ?? null, color: "var(--accent)" }]
                : []),
              ...(c.preparationEnabled
                ? [{ label: "التحضير", rate: s?.preparationRate ?? null, color: "var(--lapis)" }]
                : []),
            ]}
          />
          <dl className="space-y-1.5 text-sm">
            <Legend color="var(--st-present)" label="الحضور" value={fmtPct(s?.attendanceRate)} />
            {c.memorizationEnabled ? (
              <Legend color="var(--accent)" label="الحفظ" value={fmtPct(s?.memorizationRate)} />
            ) : null}
            {c.preparationEnabled ? (
              <Legend color="var(--lapis)" label="التحضير" value={fmtPct(s?.preparationRate)} />
            ) : null}
          </dl>
        </div>

        <p className="mt-4 text-center text-ink-soft">
          {s?.counted ? (
            <>
              الحضور في <b className="num text-ink">{attended}</b> من أصل{" "}
              <b className="num text-ink">{s.counted}</b> جلسة محتسبة
            </>
          ) : (
            "ستظهر إحصائياتك بعد أول جلسة منجزة"
          )}
        </p>

        <div className="mt-4 flex items-center justify-center gap-2 rounded-[var(--radius-ctl)] bg-accent-soft py-2">
          <Star size={18} className="text-accent" />
          <span>
            سلسلة المواظبة: <b className="num">{s?.currentStreak ?? 0}</b> جلسات متتالية
          </span>
        </div>

        {strip.length ? (
          <div
            role="img"
            className="mt-4 flex justify-center gap-1.5"
            aria-label="آخر الجلسات (الأقدم على اليمين)"
          >
            {strip.map((t) => (
              <StatusDot key={t.sessionId} status={t.status} size={14} />
            ))}
          </div>
        ) : null}
      </article>

      {recent.length ? (
        <section className="card mt-3 divide-y divide-rule">
          {recent.map((t) => (
            <div key={t.sessionId} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <StatusDot status={t.status} />
              <span className="flex-1">{fmtDay(t.localDate)}</span>
              <span className="text-ink-soft">{CELL[t.status].label}</span>
              {t.memorization && c.memorizationEnabled ? (
                <span className="text-xs text-ink-faint">{MEMO[t.memorization].label}</span>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      <section className="mt-3 grid grid-cols-3 gap-2 text-center">
        <Agg label="أعضاء المجلس" value={String(active.length)} />
        <Agg label="جلسات منجزة" value={String(stats.completedSessions)} />
        <Agg label="حضور المجلس" value={fmtPct(stats.attendanceRate)} />
      </section>
    </main>
  );
}

function Legend({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="size-2.5 rounded-full" style={{ background: color }} />
      <dt className="text-ink-soft">{label}</dt>
      <dd className="num ms-auto ps-3 font-display text-lg">{value}</dd>
    </div>
  );
}

function Agg({ label, value }: { label: string; value: string }) {
  return (
    <div className="card py-3">
      <div className="num font-display text-xl">{value}</div>
      <div className="eyebrow">{label}</div>
    </div>
  );
}
