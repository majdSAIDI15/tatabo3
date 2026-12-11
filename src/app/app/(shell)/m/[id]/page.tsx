import { FileXls, Printer } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { evolution, type Metric, overallScore } from "@/domain/evolution";
import { IBADAT_WINDOW_DAYS, membershipIbadat, tracksDaily } from "@/domain/ibadat";
import type { CellStatus } from "@/domain/stats";
import { addDays } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { loadIbadat } from "@/server/services/ibadat";
import { listSessions } from "@/server/services/sessions";
import { alertsForCouncil, computeCouncil, loadCouncilData } from "@/server/services/stats";
import { Avatar } from "@/ui/avatar";
import { arCount, fmtDay, fmtPct } from "@/ui/format";
import { Info } from "@/ui/info";
import { ALERT_TEXT } from "@/ui/labels";
import { EmptyState, Star } from "@/ui/ornament";
import { Heatmap, StackBar } from "@/ui/viz";
import { Evolution } from "./evolution";

const PERIODS = [
  { key: "1m", label: "شهر", days: 30 },
  { key: "3m", label: "3 أشهر", days: 91 },
  { key: "1y", label: "سنة", days: 365 },
  { key: "all", label: "الكل", days: null },
];

export default async function CouncilOverview({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ p?: string }>;
}) {
  const { id } = await params;
  const asked = (await searchParams).p;
  const period = PERIODS.find((x) => x.key === asked) ?? PERIODS[1];
  await requireStaff("council.view", id);
  const db = await getDb();
  // Everything on the page follows the chosen period, except the alerts, which need the whole history.
  const all = await loadCouncilData(db, id);
  const alerts = alertsForCouncil(all, computeCouncil(all).perMember);
  const from = period?.days ? addDays(all.today, -period.days) : "";
  const data = {
    ...all,
    sessions: all.sessions.filter((s) => s.localDate >= from),
    statSessions: all.statSessions.filter((s) => s.localDate >= from),
  };
  const { active, perMember, stats, board } = computeCouncil(data);
  const { council } = data;
  // The members' «عبادات», when the council counts them: the period, and 28 days before it for the curve.
  const kinds = council.ibadat;
  const ib = tracksDaily(kinds)
    ? await loadIbadat(
        db,
        all.memberships.map((m) => m.personId),
        kinds,
        from ? addDays(from, -IBADAT_WINDOW_DAYS) : undefined,
      )
    : null;
  const ibadatOf = new Map(
    all.memberships.map((m) => [
      m.id,
      ib
        ? (membershipIbadat(
            ib.entries.get(m.personId) ?? [],
            ib.since.get(m.personId) ?? null,
            m,
            kinds,
            data.today,
            from || undefined,
          )?.overall ?? null)
        : null,
    ]),
  );
  const councilIbadat = (() => {
    const values = active.map((m) => ibadatOf.get(m.id)).filter((v): v is number => typeof v === "number");
    return values.length ? values.reduce((a, v) => a + v, 0) / values.length : null;
  })();
  const evo = evolution(all.memberships, all.statSessions, all.index, council, ib ?? undefined);

  // Statistics only load past sessions; the next one is looked up separately.
  const upcoming = await listSessions(db, id, data.today, addDays(data.today, 60));
  const next = upcoming.find((s) => s.status !== "cancelled" && s.status !== "closed");
  const lastClosed = data.sessions
    .filter((s) => s.status === "closed" || s.status === "cancelled")
    .sort((a, b) => a.localDate.localeCompare(b.localDate))
    .slice(-12);

  const statsByMember = new Map(perMember.map((s) => [s.membershipId, s]));
  const heatRows = active.map((m) => {
    const st = statsByMember.get(m.id);
    return {
      id: m.id,
      name: m.name,
      avatar: m.avatar ?? null,
      cells: new Map<string, CellStatus>(st?.timeline.map((t) => [t.sessionId, t.status]) ?? []),
    };
  });

  const metrics: Metric[] = [
    "score",
    "attendance",
    ...(council.memorizationEnabled ? (["memorization"] as const) : []),
    ...(council.preparationEnabled ? (["preparation"] as const) : []),
    ...(ib ? (["ibadat"] as const) : []),
  ];
  const ratesOf = (
    s: {
      attendanceRate: number | null;
      memorizationRate: number | null;
      preparationRate: number | null;
    },
    ibadat: number | null,
  ) => {
    const r = {
      attendance: s.attendanceRate,
      memorization: s.memorizationRate,
      preparation: s.preparationRate,
      ibadat,
    };
    return { ...r, score: overallScore(r, council) };
  };

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-4">
      <div className="flex flex-wrap items-center gap-2 lg:col-span-4">
        {PERIODS.map((x) => (
          <Link
            key={x.key}
            href={`?p=${x.key}`}
            scroll={false}
            className="chip"
            data-selected={x === period}
            aria-current={x === period ? "true" : undefined}
          >
            {x.label}
          </Link>
        ))}
        <Info k="dash.period" className="-ms-1" />
        <span className="eyebrow">
          {arCount(stats.completedSessions, "جلسة منجزة", "جلستان منجزتان", "جلسات منجزة", "جلسة منجزة")}
        </span>
        {next ? (
          <Link
            href={`/app/m/${id}/s/${next.localDate}`}
            className="ms-auto text-sm text-ink-soft hover:underline"
          >
            الجلسة القادمة: <b className="text-ink">{fmtDay(next.localDate)}</b>{" "}
            <span className="ltr num">{next.startLocalTime.slice(0, 5)}</span>
          </Link>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-3 lg:col-span-4">
        <Evolution
          metrics={metrics}
          rates={ratesOf(stats, councilIbadat)}
          points={evo.council.filter((x) => x.localDate >= from)}
          people={active.flatMap((m) => {
            const s = statsByMember.get(m.id);
            return s
              ? [
                  {
                    id: m.id,
                    name: m.name,
                    avatar: m.avatar ?? null,
                    rates: ratesOf(s, ibadatOf.get(m.id) ?? null),
                    points: (evo.members.get(m.id) ?? []).filter((x) => x.localDate >= from),
                    recent: s.timeline.slice(-16).map((t) => ({ localDate: t.localDate, status: t.status })),
                    attended: s.present + s.late,
                    counted: s.counted,
                    streak: s.currentStreak,
                  },
                ]
              : [];
          })}
        />
      </div>

      {/* Heatmap */}
      <section className="card p-4 lg:col-span-3">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-lg">
            خريطة المواظبة <Info k="dash.heatmap" />
          </h2>
          <span className="eyebrow">آخر {lastClosed.length} جلسات · الأقدم على اليمين</span>
        </div>
        {active.length && lastClosed.length ? (
          <Heatmap rows={heatRows} sessions={lastClosed} />
        ) : (
          <EmptyState title="لا توجد جلسات منجزة بعد" />
        )}
      </section>

      {/* Alerts */}
      <section className="card p-4">
        <h2 className="mb-2 font-display text-lg">
          التنبيهات <Info k="dash.alerts" />
        </h2>
        {alerts.length === 0 ? (
          <p className="text-sm text-ink-soft">لا تنبيهات — الحمد لله.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {alerts.slice(0, 6).map((a) => (
              <li key={a.key} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                {a.rule === "pending_session" && a.localDate ? (
                  <Link className="hover:underline" href={`/app/m/${id}/s/${a.localDate}`}>
                    {ALERT_TEXT[a.rule]?.(a.value)} ({fmtDay(a.localDate)})
                  </Link>
                ) : (
                  <span>{ALERT_TEXT[a.rule]?.(a.value, a.memberName)}</span>
                )}
              </li>
            ))}
            {alerts.length > 6 ? (
              <li>
                <Link href="/app/alerts" className="text-lapis hover:underline">
                  كل التنبيهات ({alerts.length})
                </Link>
              </li>
            ) : null}
          </ul>
        )}
      </section>

      {/* Distribution */}
      <section className="card p-4 lg:col-span-3">
        <h2 className="mb-3 font-display text-lg">
          توزيع الحالات <Info k="dash.distribution" />
        </h2>
        <StackBar
          parts={[
            { label: "حاضر", value: stats.distribution.present, color: "var(--st-present)" },
            { label: "متأخر", value: stats.distribution.late, color: "var(--st-late)" },
            { label: "غائب بعذر", value: stats.distribution.absentExcused, color: "var(--st-excused)" },
            {
              label: "غائب بدون عذر",
              value: stats.distribution.absentUnexcused,
              color: "var(--st-unexcused)",
            },
          ]}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`/print/report/${id}`} className="btn btn-ghost min-h-9 text-sm" target="_blank">
            <Printer size={18} /> تقرير PDF
          </Link>
          <a href={`/api/export/${id}`} className="btn btn-ghost min-h-9 text-sm">
            <FileXls size={18} /> تصدير Excel
          </a>
        </div>
      </section>

      {/* Honor top 3 */}
      <section className="card p-4">
        <h2 className="mb-2 font-display text-lg">
          لوحة الشرف <Info k="dash.honor" />
        </h2>
        {board.length === 0 ? (
          <p className="text-sm text-ink-soft">تظهر بعد استيفاء الحد الأدنى من الجلسات.</p>
        ) : (
          <ol className="space-y-2">
            {board.slice(0, 3).map((e) => (
              <li key={e.stats.membershipId} className="flex items-center gap-2">
                <Star size={16} className={e.rank === 1 ? "text-accent" : "text-ink-faint"} />
                <Avatar src={e.stats.avatar} name={e.stats.name} size={24} />
                <span className="flex-1 truncate">{e.stats.name}</span>
                <span className="num text-sm font-semibold">{fmtPct(e.rate)}</span>
              </li>
            ))}
          </ol>
        )}
        <Link href={`/app/m/${id}/honor`} className="mt-3 inline-block text-sm text-lapis hover:underline">
          اللوحة كاملة
        </Link>
      </section>
    </div>
  );
}
