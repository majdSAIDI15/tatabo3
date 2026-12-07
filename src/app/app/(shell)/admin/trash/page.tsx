import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { trashedCouncils } from "@/server/services/councils";
import { trashedMembers } from "@/server/services/members";
import { fmtDateTime } from "@/ui/format";
import { EmptyState } from "@/ui/ornament";
import { PurgeCouncil, RestoreButton } from "./trash-actions";

export const metadata = { title: "سلة المحذوفات" };

export default async function TrashPage() {
  await requireStaff("admin.trash");
  const db = await getDb();
  const [councils, members] = await Promise.all([trashedCouncils(db), trashedMembers(db)]);
  const daysLeft = (d: Date | null) =>
    d ? Math.max(0, 30 - Math.floor((Date.now() - d.getTime()) / 86_400_000)) : 30;
  if (!councils.length && !members.length) return <EmptyState title="سلة المحذوفات فارغة" />;
  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-soft">تُحذف العناصر نهائيًا بعد 30 يومًا من حذفها.</p>
      {councils.length ? (
        <section>
          <h2 className="eyebrow mb-2">مجالس</h2>
          <ul className="card divide-y divide-rule">
            {councils.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="flex-1 font-semibold">{c.name}</span>
                <span className="text-xs text-ink-faint">
                  حُذف {c.deletedAt ? fmtDateTime(c.deletedAt) : ""} · يبقى {daysLeft(c.deletedAt)} يومًا
                </span>
                <RestoreButton kind="council" id={c.id} />
                <PurgeCouncil id={c.id} name={c.name} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {members.length ? (
        <section>
          <h2 className="eyebrow mb-2">أعضاء</h2>
          <ul className="card divide-y divide-rule">
            {members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <span className="flex-1">{m.fullName}</span>
                <span className="text-xs text-ink-faint">يبقى {daysLeft(m.deletedAt)} يومًا</span>
                <RestoreButton kind="member" id={m.id} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
