"use client";

import { Camera } from "@phosphor-icons/react/dist/ssr";
import { useRef, useState } from "react";
import { PRESETS } from "./avatar-url";

const SIZE = 256;

/** Square crop from the centre, 256 px, WebP (JPEG where the browser can't encode WebP): ≈ 20 KB. */
async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  canvas
    .getContext("2d")
    ?.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  const webp = canvas.toDataURL("image/webp", 0.85);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.85);
}

/**
 * «صورتك»: your own photo, or one of the 10 drawn avatars. `value` is "preset:<n>", a data URL, or "".
 * `current` is the image already saved, shown on the photo tile.
 */
export function AvatarPicker({
  value,
  onChange,
  current,
}: {
  value: string;
  onChange: (v: string) => void;
  current?: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const photo = value.startsWith("data:")
    ? value
    : current && !current.startsWith("/avatars/")
      ? current
      : null;
  const tile = (on: boolean) =>
    `relative size-12 shrink-0 overflow-hidden rounded-full transition-transform active:scale-95 ${on ? "ring-[3px] ring-primary ring-offset-2 ring-offset-sheet" : "ring-1 ring-rule"}`;
  return (
    <fieldset>
      <legend className="label">صورتك (اختياري)</legend>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          className={`${tile(!!photo && !value.startsWith("preset:"))} grid place-items-center bg-sheet-2 text-ink-soft`}
          onClick={() => input.current?.click()}
          aria-label="رفع صورة من الهاتف"
        >
          {photo ? (
            // biome-ignore lint/performance/noImgElement: local preview of a data URL
            <img src={photo} alt="" className="size-full object-cover" />
          ) : (
            <Camera size={22} />
          )}
        </button>
        {PRESETS.map((label, i) => {
          const v = `preset:${i + 1}`;
          return (
            <button
              key={v}
              type="button"
              className={tile(value === v)}
              aria-pressed={value === v}
              aria-label={label}
              title={label}
              onClick={() => onChange(value === v ? "" : v)}
            >
              {/* biome-ignore lint/performance/noImgElement: static SVG */}
              <img src={`/avatars/${i + 1}.svg`} alt="" className="size-full" />
            </button>
          );
        })}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          try {
            setError(null);
            onChange(await shrink(f));
          } catch {
            setError("تعذّر فتح هذه الصورة، جرّب صورة أخرى");
          }
        }}
      />
      {error ? <p className="mt-1 text-sm text-danger">{error}</p> : null}
    </fieldset>
  );
}
