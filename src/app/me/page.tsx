import { eq } from "drizzle-orm";
import { StatsCard } from "@/app/_card/stats-card";
import { memberLogoutAction } from "@/app/actions/auth";
import { addDays } from "@/domain/time";
import { requireMember } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { people } from "@/server/db/schema";
import { personMemberships } from "@/server/services/cards";
import { ibadatOf, memberToday } from "@/server/services/ibadat";
import { Avatar } from "@/ui/avatar";
import { avatarUrl } from "@/ui/avatar-url";
import { Star } from "@/ui/ornament";
import { IbadatView } from "./ibadat-view";
import { PasswordForm } from "./password-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "حسابي", robots: { index: false } };

/** Days of ticks sent with the page: the current month, and enough before it for the streaks. */
const PRELOAD_DAYS = 120;

/** «حسابي»: the member notes their «عبادات» day by day, and sees their stats card. */
export default async function MePage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const me = await requireMember();
  const { c } = await searchParams;
  const db = await getDb();
  const [today, [person], memberships] = await Promise.all([
    memberToday(db, me.id),
    db.select().from(people).where(eq(people.id, me.id)),
    personMemberships(db, me.id),
  ]);
  const entries = await ibadatOf(db, me.id, addDays(today, -PRELOAD_DAYS), today);
  const avatar = avatarUrl(me.id, person?.avatar ?? null);
  const counting = memberships
    .filter((m) => !m.archivedOn && m.council.status === "active" && m.council.ibadat.length)
    .map((m) => m.council.name);
  const card = memberships.length
    ? await StatsCard({ person: { id: me.id, name: me.name, avatar }, memberships, chosenId: c })
    : null;

  return (
    <main className="mx-auto max-w-md px-4 pt-4 pb-10">
      <header className="mb-4 flex items-center gap-3">
        <Avatar src={avatar} name={me.name} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-lg leading-tight">{me.name}</p>
          <p className="ltr text-xs text-ink-faint">@{me.username}</p>
        </div>
        <form action={memberLogoutAction}>
          <button type="submit" className="btn btn-ghost min-h-9 px-3 text-sm">
            خروج
          </button>
        </form>
      </header>

      <IbadatView today={today} entries={entries} counting={counting} />

      <section className="mt-6" aria-label="بطاقتي">
        {card ?? (
          <div className="card p-5 text-center">
            <Star size={22} className="mx-auto mb-2 text-primary" />
            <p className="font-semibold">لم تُضَف إلى أي مجلس بعد</p>
            <p className="mt-1 text-sm text-ink-soft">
              أعطِ مسؤول مجلسك اسم المستخدم <b className="ltr">@{me.username}</b> ليضيفك، فتظهر هنا بطاقة
              إحصائياتك.
            </p>
          </div>
        )}
      </section>

      <PasswordForm />
    </main>
  );
}
