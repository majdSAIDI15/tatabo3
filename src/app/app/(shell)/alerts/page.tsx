import Link from "next/link";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { alertsFor } from "@/server/services/stats";
import { fmtDay } from "@/ui/format";
import { Info } from "@/ui/info";
import { ALERT_TEXT } from "@/ui/labels";
import { EmptyState } from "@/ui/ornament";
import { AckButton } from "./ack-button";

export const metadata = { title: "التنبيهات" };

export default async function AlertsPage() {
  const actor = await requireStaff();
  const items = await alertsFor(await getDb(), actor);
  const byCouncil = new Map<string, typeof items>();
  for (const it of items) byCouncil.set(it.council.id, [...(byCouncil.get(it.council.id) ?? []), it]);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 md:px-8">
      <h1 className="font-display text-3xl">
        التنبيهات <Info k="alerts.ack" />
      </h1>
      <p className="mb-5 text-sm text-ink-soft">تظهر للمسؤولين فقط داخل التطبيق، ولا تُرسل أي رسالة خارجية.</p>
      {items.length === 0 ? <EmptyState title="لا تنبيهات">كل شيء على ما يرام.</EmptyState> : null}
      <div className="space-y-5">
        {[...byCouncil.values()].map((list) => {
          const council = list[0]?.council;
          if (!council) return null;
          return (
            <section key={council.id}>
              <h2 className="eyebrow mb-2">{council.name}</h2>
              <ul className="card divide-y divide-rule">
                {list.map(({ alert: a }) => (
                  <li key={a.key} className="flex items-center gap-3 px-4 py-3">
                    <span className="size-2 shrink-0 rounded-full bg-accent" />
                    <span className="flex-1">
                      {a.rule === "pending_session" && a.localDate ? (
                        <Link href={`/app/m/${council.id}/s/${a.localDate}`} className="hover:underline">
                          {ALERT_TEXT[a.rule]?.(a.value)} — {fmtDay(a.localDate)}
                        </Link>
                      ) : (
                        ALERT_TEXT[a.rule]?.(a.value, a.memberName)
                      )}
                    </span>
                    {a.rule !== "pending_session" ? <AckButton alertKey={a.key} /> : null}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </main>
  );
}
