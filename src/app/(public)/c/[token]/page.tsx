import Link from "next/link";
import { notFound } from "next/navigation";
import { overallScore } from "@/domain/evolution";
import { radarAxes } from "@/domain/radar";
import { memberStats } from "@/domain/stats";
import { getDb } from "@/server/db/client";
import { resolveCardToken } from "@/server/services/cards";
import { loadCouncilData } from "@/server/services/stats";
import { Avatar } from "@/ui/avatar";
import { fmtDay } from "@/ui/format";
import { CELL } from "@/ui/labels";
import { CornerFrame, Star } from "@/ui/ornament";
import { COUNCIL_COLORS, Radar } from "@/ui/radar";
import { StatusDot } from "@/ui/viz";

export const dynamic = "force-dynamic";
export const metadata = { title: "بطاقة الإحصائيات", robots: { index: false } };

/**
 * «رابط البطاقة»: one member's stats as an hexagon, for the council chosen with the chips.
 * Opened by whoever has the link (created by the staff); no other member's name appears.
 */
export default async function CardPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ c?: string }>;
}) {
  const [{ token }, { c }] = await Promise.all([params, searchParams]);
  const db = await getDb();
  const card = await resolveCardToken(db, token).catch(() => null);
  if (!card) notFound();
  const index = Math.max(
    0,
    card.memberships.findIndex((m) => m.membershipId === c),
  );
  const chosen = card.memberships[index] ?? card.memberships[0];
  if (!chosen) notFound();
  const data = await loadCouncilData(
    db,
    chosen.council.id,
    {},
    { reconcile: chosen.council.status === "active" },
  );
  const m = data.memberships.find((x) => x.id === chosen.membershipId);
  if (!m) notFound();
  const s = memberStats(m, data.statSessions, data.index);
  const axes = radarAxes(s, data.council);
  const score = overallScore(
    { attendance: s.attendanceRate, memorization: s.memorizationRate, preparation: s.preparationRate },
    data.council,
  );
  const color = COUNCIL_COLORS[index % COUNCIL_COLORS.length];
  const strip = s.timeline.filter((t) => t.status !== "cancelled").slice(-12);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 py-6">
      <article className="card relative overflow-hidden px-5 pt-7 pb-5 animate-rise">
        <CornerFrame />
        <header className="text-center">
          <Avatar
            src={card.person.avatar}
            name={card.person.name}
            size={84}
            className="mx-auto mb-2 shadow-[0_6px_20px_-8px_rgb(27_36_32/0.5)]"
          />
          <h1 className="font-display text-2xl">{card.person.name}</h1>
          <p className="eyebrow">بطاقة الإحصائيات</p>
        </header>

        {card.memberships.length > 1 ? (
          <nav className="mt-4 flex flex-wrap justify-center gap-2" aria-label="المجلس">
            {card.memberships.map((x, i) => (
              <Link
                key={x.membershipId}
                href={`?c=${x.membershipId}`}
                scroll={false}
                replace
                className="chip"
                aria-current={i === index ? "true" : undefined}
                data-selected={i === index}
              >
                <span
                  className="size-2 rounded-full"
                  style={{ background: COUNCIL_COLORS[i % COUNCIL_COLORS.length] }}
                />
                {x.council.name}
              </Link>
            ))}
          </nav>
        ) : (
          <p className="mt-1 text-center text-sm text-ink-soft">{chosen.council.name}</p>
        )}

        <div className="mt-4 flex flex-col items-center" key={`score-${chosen.membershipId}`}>
          <div
            className="grid size-24 place-items-center rounded-full border-4 animate-rise"
            style={{ borderColor: color }}
          >
            <div className="text-center leading-none">
              <div className="num font-display text-3xl">
                {score === null ? "—" : Math.round(score * 100)}
              </div>
              <div className="mt-1 text-[11px] text-ink-faint">من 100</div>
            </div>
          </div>
          <p className="mt-1.5 text-sm font-semibold">النتيجة العامة</p>
          <p className="text-xs text-ink-faint">
            معدّل الحضور{data.council.memorizationEnabled ? " والحفظ" : ""}
            {data.council.preparationEnabled ? " والتحضير" : ""}
          </p>
        </div>

        <div className="mt-1" key={chosen.membershipId}>
          <Radar
            axes={axes}
            color={color}
            size={320}
            label={`إحصائيات ${card.person.name} في ${chosen.council.name}`}
          />
        </div>

        <dl className="mt-2 grid grid-cols-3 divide-x divide-rule text-center">
          <div>
            <dd className="num font-display text-xl">
              {s.present + s.late}/{s.counted}
            </dd>
            <dt className="eyebrow">جلسات الحضور</dt>
          </div>
          <div>
            <dd className="num font-display text-xl">{s.currentStreak}</dd>
            <dt className="eyebrow">السلسلة الحالية</dt>
          </div>
          <div>
            <dd className="num font-display text-xl">{s.bestStreak}</dd>
            <dt className="eyebrow">أطول سلسلة</dt>
          </div>
        </dl>

        {strip.length ? (
          <div className="mt-4 flex flex-wrap justify-center gap-1.5" role="img" aria-label="آخر الجلسات">
            {strip.map((t) => (
              <span key={t.sessionId} title={`${fmtDay(t.localDate)}: ${CELL[t.status].label}`}>
                <StatusDot status={t.status} size={14} />
              </span>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-center text-sm text-ink-soft">تظهر الإحصائيات بعد أول جلسة منجزة.</p>
        )}
        {chosen.archivedOn || chosen.council.status === "archived" ? (
          <p className="mt-3 text-center text-xs text-ink-faint">
            {chosen.council.status === "archived" ? "مجلس مؤرشف" : "لم يعد عضوًا في هذا المجلس"} — السجل محفوظ
          </p>
        ) : null}
      </article>
      <footer className="mt-auto flex items-center justify-center gap-2 pt-6 text-sm text-ink-faint">
        <Star size={16} className="text-primary" /> مجلس
      </footer>
    </main>
  );
}
