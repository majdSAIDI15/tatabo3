"use client";

import { ArrowSquareOut, Copy, LinkSimple } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { cardLinkAction, memberAvatarAction } from "@/app/actions/members";
import type { RadarAxis } from "@/domain/radar";
import { Avatar } from "@/ui/avatar";
import { AvatarPicker } from "@/ui/avatar-picker";
import { Info } from "@/ui/info";
import { Radar } from "@/ui/radar";

/** Top of the member sheet: picture (changeable), the hexagon, and the card's share link. */
export function MemberCard(p: {
  councilId: string;
  membershipId: string;
  name: string;
  avatar: string | null;
  axes: RadarAxis[] | null;
  score: number | null;
  cardToken: string | null;
  canManage: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picking, setPicking] = useState(false);
  const [value, setValue] = useState(
    p.avatar?.startsWith("/avatars/") ? `preset:${p.avatar.match(/(\d+)\.svg/)?.[1]}` : "",
  );
  const [msg, setMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url =
    p.cardToken && typeof window !== "undefined" ? `${window.location.origin}/c/${p.cardToken}` : null;
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn().catch(() => null);
      if (r?.ok) {
        setMsg(null);
        after?.();
        router.refresh();
      } else setMsg(r?.error ?? "تعذّر الاتصال، أعد المحاولة");
    });

  return (
    <section className="space-y-3">
      <div className="flex flex-col items-center gap-1">
        {p.canManage ? (
          <button
            type="button"
            onClick={() => setPicking((v) => !v)}
            className="rounded-full transition-transform active:scale-95"
            aria-label="تغيير الصورة"
            title="تغيير الصورة"
          >
            <Avatar src={p.avatar} name={p.name} size={72} />
          </button>
        ) : (
          <Avatar src={p.avatar} name={p.name} size={72} />
        )}
        {p.canManage ? (
          <button
            type="button"
            className="rounded-full px-3 py-1.5 text-xs text-ink-soft hover:bg-sheet-2 hover:underline"
            onClick={() => setPicking((v) => !v)}
          >
            تغيير الصورة
          </button>
        ) : null}
      </div>
      {picking ? (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-rule p-3 animate-rise">
          <AvatarPicker value={value} onChange={setValue} current={p.avatar} />
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={pending}
            onClick={() =>
              act(
                () => memberAvatarAction(p.councilId, p.membershipId, value),
                () => setPicking(false),
              )
            }
          >
            حفظ الصورة
          </button>
        </div>
      ) : null}

      {p.axes ? (
        <>
          <p className="text-center">
            <span className="text-sm text-ink-soft">النتيجة العامة </span>
            <b className="num font-display text-2xl">{p.score === null ? "—" : Math.round(p.score * 100)}</b>
            <span className="text-sm text-ink-faint"> / 100</span>
          </p>
          <Radar axes={p.axes} size={280} label={`إحصائيات ${p.name}`} />
        </>
      ) : null}

      {p.canManage ? (
        <div className="rounded-[var(--radius-card)] bg-sheet-2 p-3">
          <div className="mb-2 flex items-center gap-1 font-semibold">
            <LinkSimple size={18} /> رابط البطاقة <Info k="members.card" />
          </div>
          {url ? (
            <>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={url}
                  dir="ltr"
                  className="field min-w-0 flex-1 text-sm"
                  onFocus={(e) => e.target.select()}
                />
                <button
                  type="button"
                  className="btn btn-ghost shrink-0 px-3"
                  onClick={async () => {
                    await navigator.clipboard?.writeText(url).catch(() => {});
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  <Copy size={18} /> {copied ? "نُسخ" : "نسخ"}
                </button>
                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-ghost shrink-0 px-3"
                  aria-label="فتح البطاقة"
                >
                  <ArrowSquareOut size={18} />
                </a>
              </div>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  className="btn btn-quiet min-h-9 text-sm"
                  disabled={pending}
                  onClick={() => act(() => cardLinkAction(p.councilId, p.membershipId, "create"))}
                >
                  رابط جديد
                </button>
                <button
                  type="button"
                  className="btn btn-quiet min-h-9 text-sm text-danger"
                  disabled={pending}
                  onClick={() => act(() => cardLinkAction(p.councilId, p.membershipId, "revoke"))}
                >
                  إيقاف الرابط
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-primary w-full"
              disabled={pending}
              onClick={() => act(() => cardLinkAction(p.councilId, p.membershipId, "create"))}
            >
              إنشاء رابط البطاقة
            </button>
          )}
        </div>
      ) : null}
      {msg ? <p className="text-sm text-danger">{msg}</p> : null}
    </section>
  );
}
