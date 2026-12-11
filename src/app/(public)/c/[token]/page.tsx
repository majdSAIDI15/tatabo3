import { notFound } from "next/navigation";
import { StatsCard } from "@/app/_card/stats-card";
import { getDb } from "@/server/db/client";
import { resolveCardToken } from "@/server/services/cards";
import { Star } from "@/ui/ornament";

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
  const card = await resolveCardToken(await getDb(), token).catch(() => null);
  if (!card) notFound();
  const content = await StatsCard({ person: card.person, memberships: card.memberships, chosenId: c });
  if (!content) notFound();
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-4 py-6">
      {content}
      <footer className="mt-auto flex items-center justify-center gap-2 pt-6 text-sm text-ink-faint">
        <Star size={16} className="text-primary" /> مجلس
      </footer>
    </main>
  );
}
