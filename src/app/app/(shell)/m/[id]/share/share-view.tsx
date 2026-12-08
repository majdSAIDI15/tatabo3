"use client";

import { Copy, LinkBreak, Plus } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { createShareAction, revokeShareAction } from "@/app/actions/admin";
import type { ShareSection } from "@/server/db/schema";
import { EmptyState } from "@/ui/ornament";

const SECTIONS: { v: ShareSection; label: string; hint: string }[] = [
  { v: "stats", label: "الإحصائيات العامة", hint: "أرقام مجمّعة بلا أسماء" },
  { v: "honor", label: "لوحة الشرف", hint: "تظهر فيها أسماء أكثر الأعضاء التزامًا" },
  { v: "calendar", label: "التقويم", hint: "مواعيد الجلسات" },
];

export function ShareView({
  councilId,
  links,
}: {
  councilId: string;
  links: {
    id: string;
    url: string;
    sections: ShareSection[];
    active: boolean;
    createdAt: string;
    qr: string | null;
  }[];
}) {
  const router = useRouter();
  const [sections, setSections] = useState<Set<ShareSection>>(new Set(["stats"]));
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const active = links.filter((l) => l.active);

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
      <section className="card h-fit space-y-3 p-4">
        <h2 className="font-display text-lg">رابط مشاركة جديد</h2>
        {SECTIONS.map((s) => (
          <label key={s.v} className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-5 accent-[var(--primary)]"
              checked={sections.has(s.v)}
              onChange={(e) => {
                const n = new Set(sections);
                if (e.target.checked) n.add(s.v);
                else n.delete(s.v);
                setSections(n);
              }}
            />
            <span>
              <span className="block font-semibold">{s.label}</span>
              <span className="text-sm text-ink-soft">{s.hint}</span>
            </span>
          </label>
        ))}
        {sections.has("honor") ? (
          <p className="rounded-[var(--radius-ctl)] bg-accent-soft p-2 text-sm">
            تنبيه: ستظهر أسماء أعضاء لوحة الشرف لكل من يملك الرابط.
          </p>
        ) : null}
        <button
          type="button"
          disabled={pending || sections.size === 0}
          className="btn btn-primary w-full"
          onClick={() =>
            start(async () => {
              const r = await createShareAction(councilId, [...sections]);
              if (r.ok) router.refresh();
              else setMsg(r.error);
            })
          }
        >
          <Plus size={18} /> إنشاء الرابط
        </button>
        {msg ? <p className="text-sm text-danger">{msg}</p> : null}
      </section>

      <section className="space-y-3">
        {active.length === 0 ? <EmptyState title="لا روابط مشاركة نشطة" /> : null}
        {active.map((l) => (
          <article key={l.id} className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center">
            {l.qr ? (
              <div
                className="size-32 shrink-0 rounded-[var(--radius-ctl)] bg-white p-1"
                dangerouslySetInnerHTML={{ __html: l.qr }}
              />
            ) : null}
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-sm">
                {l.sections.map((s) => SECTIONS.find((x) => x.v === s)?.label).join(" · ")}
              </p>
              <p className="ltr truncate rounded-[var(--radius-ctl)] bg-sheet-2 px-2 py-1 font-mono text-xs">
                {l.url}
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-ghost min-h-9 text-sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(l.url);
                    setCopied(l.id);
                    setTimeout(() => setCopied(null), 1500);
                  }}
                >
                  <Copy size={16} /> {copied === l.id ? "نُسخ ✓" : "نسخ الرابط"}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className="btn btn-danger min-h-9 text-sm"
                  onClick={() =>
                    start(async () => {
                      const r = await revokeShareAction(councilId, l.id);
                      if (r.ok) router.refresh();
                    })
                  }
                >
                  <LinkBreak size={16} /> إيقاف الرابط
                </button>
              </div>
            </div>
          </article>
        ))}
        <p className="text-xs text-ink-faint">لتجديد رابط: أوقفه ثم أنشئ رابطًا جديدًا — يتوقف القديم فورًا.</p>
      </section>
    </div>
  );
}
