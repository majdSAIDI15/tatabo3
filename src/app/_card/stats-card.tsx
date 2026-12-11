import Link from "next/link";
import { overallScore } from "@/domain/evolution";
import { membershipIbadat, tracksDaily } from "@/domain/ibadat";
import { radarAxes } from "@/domain/radar";
import { memberStats } from "@/domain/stats";
import { getDb } from "@/server/db/client";
import type { CardMembership } from "@/server/services/cards";
import { loadIbadat } from "@/server/services/ibadat";
import { loadCouncilData } from "@/server/services/stats";
import { Avatar } from "@/ui/avatar";
import { fmtDay } from "@/ui/format";
import { CELL } from "@/ui/labels";
import { CornerFrame } from "@/ui/ornament";
import { COUNCIL_COLORS, Radar } from "@/ui/radar";
import { StatusDot } from "@/ui/viz";

/**
 * A member's stats card: the score, the hexagon and the last sessions, for the council chosen with the chips
 * (`?c=<membershipId>`). Shown by a card link («رابط البطاقة») and in the member's own space. Never shows anyone
 * else.
 */
export async function StatsCard({
  person,
  memberships,
  chosenId,
}: {
  person: { id: string; name: string; avatar: string | null };
  memberships: CardMembership[];
  chosenId?: string;
}) {
  // The one asked for; by default a council they still attend.
  const asked = memberships.findIndex((m) => m.membershipId === chosenId);
  const current = memberships.findIndex((m) => !m.archivedOn && m.council.status === "active");
  const index = asked >= 0 ? asked : Math.max(0, current);
  const chosen = memberships[index];
  if (!chosen) return null;
  const db = await getDb();
  const data = await loadCouncilData(
    db,
    chosen.council.id,
    {},
    { reconcile: chosen.council.status === "active" },
  );
  const m = data.memberships.find((x) => x.id === chosen.membershipId);
  if (!m) return null;
  const s = memberStats(m, data.statSessions, data.index);
  const kinds = data.council.ibadat;
  const ib = tracksDaily(kinds) ? await loadIbadat(db, [person.id], kinds) : null;
  const ibadat = ib
    ? (membershipIbadat(
        ib.entries.get(person.id) ?? [],
        ib.since.get(person.id) ?? null,
        m,
        kinds,
        data.today,
      )?.overall ?? null)
    : null;
  const axes = radarAxes(s, data.council, ibadat);
  const score = overallScore(
    {
      attendance: s.attendanceRate,
      memorization: s.memorizationRate,
      preparation: s.preparationRate,
      ibadat,
    },
    data.council,
  );
  const parts = [
    "الحضور",
    data.council.memorizationEnabled ? "الحفظ" : null,
    data.council.preparationEnabled ? "التحضير" : null,
    tracksDaily(kinds) ? "العبادات" : null,
  ].filter(Boolean);
  const color = COUNCIL_COLORS[index % COUNCIL_COLORS.length];
  const strip = s.timeline.filter((t) => t.status !== "cancelled").slice(-12);

  return (
    <article className="card relative overflow-hidden px-5 pt-7 pb-5 animate-rise">
      <CornerFrame />
      <header className="text-center">
        <Avatar
          src={person.avatar}
          name={person.name}
          size={84}
          className="mx-auto mb-2 shadow-[0_6px_20px_-8px_rgb(27_36_32/0.5)]"
        />
        <h1 className="font-display text-2xl">{person.name}</h1>
        <p className="eyebrow">بطاقة الإحصائيات</p>
      </header>

      {memberships.length > 1 ? (
        <nav className="mt-4 flex flex-wrap justify-center gap-2" aria-label="المجلس">
          {memberships.map((x, i) => (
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
            <div className="num font-display text-3xl">{score === null ? "—" : Math.round(score * 100)}</div>
            <div className="mt-1 text-[11px] text-ink-faint">من 100</div>
          </div>
        </div>
        <p className="mt-1.5 text-sm font-semibold">النتيجة العامة</p>
        <p className="text-xs text-ink-faint">
          معدّل {parts.slice(0, -1).join(" و")}
          {parts.length > 1 ? " و" : ""}
          {parts.at(-1)}
        </p>
      </div>

      <div className="mt-1" key={chosen.membershipId}>
        <Radar
          axes={axes}
          color={color}
          size={320}
          label={`إحصائيات ${person.name} في ${chosen.council.name}`}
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
  );
}
