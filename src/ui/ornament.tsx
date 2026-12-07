/** The eight-pointed star (khatam) of zellige: logo, loader, streak medal. Never placed under text. */
export function Star({
  size = 24,
  className = "",
  spin = false,
  title,
}: {
  size?: number;
  className?: string;
  spin?: boolean;
  title?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className={`${className} ${spin ? "motion-safe:animate-[spin_2.4s_linear_infinite]" : ""}`}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <rect x="5" y="5" width="14" height="14" fill="currentColor" />
      <rect x="5" y="5" width="14" height="14" fill="currentColor" transform="rotate(45 12 12)" />
      <circle cx="12" cy="12" r="3.2" fill="var(--paper)" />
    </svg>
  );
}

/** Thin zellige corner ornaments for the member card frame (an ijaza-like certificate). */
export function CornerFrame() {
  const corner = (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className="text-accent">
      <path d="M2 26V8a6 6 0 0 1 6-6h18" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <g transform="translate(9 9) scale(0.42)">
        <rect x="5" y="5" width="14" height="14" fill="currentColor" />
        <rect x="5" y="5" width="14" height="14" fill="currentColor" transform="rotate(45 12 12)" />
      </g>
    </svg>
  );
  return (
    <div aria-hidden className="pointer-events-none absolute inset-2">
      <div className="absolute top-0 left-0">{corner}</div>
      <div className="absolute top-0 right-0 -scale-x-100">{corner}</div>
      <div className="absolute bottom-0 left-0 -scale-y-100">{corner}</div>
      <div className="absolute right-0 bottom-0 -scale-x-100 -scale-y-100">{corner}</div>
    </div>
  );
}

/** Very light geometric pattern for empty states. */
export function PatternBand({ className = "" }: { className?: string }) {
  return (
    <svg className={className} width="100%" height="100%" aria-hidden>
      <defs>
        <pattern id="zellige" width="40" height="40" patternUnits="userSpaceOnUse">
          <g opacity="0.08" fill="currentColor" transform="translate(8 8) scale(1)">
            <rect x="5" y="5" width="14" height="14" />
            <rect x="5" y="5" width="14" height="14" transform="rotate(45 12 12)" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#zellige)" />
    </svg>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="relative grid place-items-center overflow-hidden rounded-[var(--radius-card)] border border-dashed border-rule px-6 py-12 text-center">
      <PatternBand className="absolute inset-0 text-ink" />
      <div className="relative">
        <Star size={28} className="mx-auto mb-3 text-accent" />
        <p className="font-display text-lg">{title}</p>
        {children ? <div className="mt-2 text-sm text-ink-soft">{children}</div> : null}
      </div>
    </div>
  );
}
