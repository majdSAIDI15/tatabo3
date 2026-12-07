"use client";

import { useFormStatus } from "react-dom";

export function Submit({
  children,
  className = "btn btn-primary w-full",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending} aria-busy={pending}>
      {pending ? (
        <span className="size-4 animate-spin rounded-full border-2 border-current border-e-transparent" />
      ) : null}
      {children}
    </button>
  );
}

export function FormError({ state }: { state: { ok: boolean; error?: string } | null }) {
  if (!state || state.ok || !("error" in state)) return null;
  return (
    <p
      role="alert"
      className="rounded-[var(--radius-ctl)] border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger"
    >
      {state.error}
    </p>
  );
}
