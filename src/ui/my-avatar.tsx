"use client";

import { useState, useTransition } from "react";
import { avatarAction } from "@/app/actions/member";
import { Avatar } from "./avatar";
import { AvatarPicker } from "./avatar-picker";
import { Sheet } from "./sheet";

/** The signed-in member's picture; tapping it changes it. */
export function MyAvatar({ src, name, size = 48 }: { src: string | null; name: string; size?: number }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(
    src?.startsWith("/avatars/") ? `preset:${src.match(/(\d+)\.svg/)?.[1]}` : "",
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="shrink-0 rounded-full transition-transform active:scale-95"
        aria-label="تغيير صورتي"
        title="تغيير صورتي"
      >
        <Avatar src={src} name={name} size={size} />
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="صورتي">
        <div className="space-y-4">
          <AvatarPicker value={value} onChange={setValue} current={src} />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await avatarAction(value).catch(() => null);
                if (r?.ok) setOpen(false);
                else setError(r?.error ?? "تعذّر الحفظ، أعد المحاولة");
              })
            }
          >
            حفظ
          </button>
        </div>
      </Sheet>
    </>
  );
}
