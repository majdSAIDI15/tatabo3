"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { addExtraSessionAction } from "@/app/actions/sessions";
import { fmtDate } from "@/ui/format";
import { EmptyState } from "@/ui/ornament";

export function NoSession({
  councilId,
  councilName,
  date,
  defaultTime,
}: {
  councilId: string;
  councilName: string;
  date: string;
  defaultTime: string;
}) {
  const router = useRouter();
  const [time, setTime] = useState(defaultTime);
  const [error, setError] = useState<string | null>(null);
  return (
    <main className="mx-auto max-w-lg p-6">
      <Link href={`/app/m/${councilId}/sessions`} className="text-sm text-ink-soft">
        → {councilName}
      </Link>
      <div className="mt-6">
        <EmptyState title={`لا توجد جلسة يوم ${fmtDate(date)}`}>
          <p>يمكنك إضافة جلسة استثنائية في هذا اليوم.</p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <input
              type="time"
              dir="ltr"
              className="field num w-32"
              value={time}
              onChange={(e) => setTime(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={async () => {
                const r = await addExtraSessionAction(councilId, date, time);
                if (r.ok) router.refresh();
                else setError(r.error);
              }}
            >
              إضافة جلسة
            </button>
          </div>
          {error ? <p className="mt-2 text-danger">{error}</p> : null}
        </EmptyState>
      </div>
    </main>
  );
}
