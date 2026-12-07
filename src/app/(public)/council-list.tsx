"use client";

import { CheckCircle, Plus } from "@phosphor-icons/react/dist/ssr";
import { motion } from "motion/react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { membershipAction } from "@/app/actions/member";
import { AccountEntry } from "@/ui/account-entry";
import { arCount, fmtPct } from "@/ui/format";
import { HELP } from "@/ui/help";
import { Info } from "@/ui/info";
import { Sheet } from "@/ui/sheet";
import { ToastProvider, useToast } from "@/ui/toast";

export interface CouncilItem {
  id: string;
  name: string;
  description: string | null;
  schedule: string;
  members: number;
  rate: number | null;
  joined: boolean;
  /** Unlisted councils can be left but not joined again from here. */
  listed: boolean;
}

export function CouncilList(p: { councils: CouncilItem[]; known: boolean }) {
  return (
    <ToastProvider>
      <List {...p} />
    </ToastProvider>
  );
}

function List({ councils, known }: { councils: CouncilItem[]; known: boolean }) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [, start] = useTransition();
  const [asking, setAsking] = useState<CouncilItem | null>(null);

  const change = (c: CouncilItem, join: boolean) => {
    setBusy(c.id);
    start(async () => {
      const r = await membershipAction(c.id, join).catch(() => null);
      setBusy(null);
      if (!r?.ok) toast({ tone: "error", text: r?.error ?? "تعذّر الاتصال، أعد المحاولة" });
      else if (join) toast({ tone: "info", text: `انضممت إلى ${c.name}` });
      else
        toast(
          {
            tone: "info",
            text: `غادرت ${c.name}`,
            action: c.listed ? { label: "تراجع", run: () => change(c, true) } : undefined,
          },
          7000,
        );
    });
  };

  return (
    <>
      <ul className="grid gap-3 md:grid-cols-2">
        {councils.map((c) => (
          <motion.li
            layout="position"
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            key={c.id}
            className="card ledger-row flex flex-col gap-3 p-4 ps-5"
            style={{ "--rail": c.joined ? "var(--primary)" : "transparent" } as React.CSSProperties}
          >
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-lg leading-snug">{c.name}</h3>
                {c.description ? <p className="truncate text-sm text-ink-soft">{c.description}</p> : null}
              </div>
              {c.rate !== null ? (
                <div className="text-center">
                  <div className="num font-display text-lg leading-snug">{fmtPct(c.rate)}</div>
                  <div className="eyebrow">حضور</div>
                </div>
              ) : null}
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-2">
              <p className="min-w-0 flex-1 text-sm text-ink-soft">
                {c.schedule || "لا مواعيد ثابتة"}
                <br />
                <span className="text-ink-faint">
                  {arCount(c.members, "عضو واحد", "عضوان", "أعضاء", "عضوًا")}
                </span>
              </p>
              {c.joined ? (
                <>
                  <Info>
                    {HELP["home.mine"]} {HELP["home.leave"]}
                  </Info>
                  <button
                    type="button"
                    className="btn btn-quiet px-1.5 text-sm"
                    disabled={busy === c.id}
                    onClick={() => change(c, false)}
                  >
                    مغادرة
                  </button>
                  <Link href={`/m/${c.id}`} className="btn btn-primary px-3">
                    <CheckCircle size={18} /> حضوري
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy === c.id}
                  onClick={() => (known ? change(c, true) : setAsking(c))}
                >
                  <Plus size={18} weight="bold" /> انضمام
                </button>
              )}
            </div>
          </motion.li>
        ))}
      </ul>
      <Sheet
        open={asking !== null && !known}
        onOpenChange={(o) => !o && setAsking(null)}
        title={`الانضمام إلى ${asking?.name ?? ""}`}
      >
        {asking ? <AccountEntry councilId={asking.id} initial="signup" autoFocus /> : null}
      </Sheet>
    </>
  );
}
