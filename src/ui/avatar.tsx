/** Round profile picture next to a name; the first letter on a soft colour when there is none. */
export function Avatar({
  src,
  name,
  size = 28,
  className = "",
}: {
  src?: string | null;
  name: string;
  size?: number;
  className?: string;
}) {
  const style = { width: size, height: size };
  if (src)
    return (
      // biome-ignore lint/performance/noImgElement: tiny avatars, already sized; next/image adds nothing here
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        className={`shrink-0 rounded-full object-cover ring-1 ring-rule ${className}`}
        style={style}
      />
    );
  const tones = [
    ["var(--primary-soft)", "var(--primary)"],
    ["var(--accent-soft)", "var(--accent)"],
    ["color-mix(in oklab, var(--lapis) 16%, var(--sheet))", "var(--lapis)"],
  ] as const;
  let h = 0;
  for (const ch of name) h = (h * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  const [bg, fg] = tones[h % tones.length] as (typeof tones)[number];
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center rounded-full font-semibold leading-none ${className}`}
      style={{ ...style, background: bg, color: fg, fontSize: size * 0.46 }}
    >
      {name.trim().charAt(0)}
    </span>
  );
}
