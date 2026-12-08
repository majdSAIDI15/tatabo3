"use client";

import { Info as InfoIcon } from "@phosphor-icons/react/dist/ssr";
import { useEffect, useRef, useState } from "react";
import { Popover } from "react-aria-components";
import { HELP, type HelpKey } from "./help";

/**
 * «ⓘ»: what a tab or a button does. Opens on hover (mouse) or on tap (phone); a tap elsewhere or Escape closes it.
 * Pass `k` for a text of `HELP`, or the text as children.
 */
export function Info({
  k,
  children,
  className = "",
}: {
  k?: HelpKey;
  children?: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const text = children ?? (k ? HELP[k] : null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !bubble.current?.contains(t)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!text) return null;
  return (
    <>
      <button
        ref={ref}
        type="button"
        aria-label="شرح"
        aria-expanded={open}
        onPointerEnter={(e) => e.pointerType === "mouse" && setOpen(true)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setOpen(false)}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={`no-print relative inline-grid size-6 shrink-0 place-items-center rounded-full align-middle after:absolute after:-inset-2 after:rounded-full text-ink-faint transition-colors hover:text-primary focus-visible:text-primary ${open ? "text-primary" : ""} ${className}`}
      >
        <InfoIcon size={16} weight={open ? "fill" : "regular"} />
      </button>
      <Popover
        triggerRef={ref}
        isOpen={open}
        onOpenChange={setOpen}
        isNonModal
        placement="top"
        offset={6}
        className="z-50 max-w-[min(18rem,calc(100vw-1.5rem))] outline-none data-[entering]:animate-pop-in"
      >
        <div
          ref={bubble}
          role="tooltip"
          className="rounded-[var(--radius-ctl)] bg-ink px-3 py-2 text-sm leading-relaxed text-paper shadow-lg"
        >
          {text}
        </div>
      </Popover>
    </>
  );
}
