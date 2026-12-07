"use client";

import { X } from "@phosphor-icons/react/dist/ssr";
import { Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";

/**
 * Bottom sheet on mobile, side panel on desktop (PLAN §8.4: sheets instead of pages — context is never lost).
 * Accessible (focus trap, Escape, screen readers) through React Aria.
 */
export function Sheet({
  open,
  onOpenChange,
  title,
  children,
  wide = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <ModalOverlay
      isOpen={open}
      onOpenChange={onOpenChange}
      isDismissable
      className={({ isEntering, isExiting }) =>
        `fixed inset-0 z-40 bg-ink/25 backdrop-blur-[1px] ${isEntering ? "animate-fade-in" : ""} ${isExiting ? "animate-fade-out" : ""}`
      }
    >
      <Modal
        className={({ isEntering, isExiting }) =>
          `fixed inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-2xl bg-sheet pb-[env(safe-area-inset-bottom)] shadow-[var(--shadow-lift)] outline-none
           md:inset-y-0 md:start-0 md:end-auto md:max-h-none ${wide ? "md:w-[min(640px,100vw)]" : "md:w-[min(460px,100vw)]"} md:rounded-none md:border-e md:border-rule
           ${isEntering ? "animate-sheet-in md:animate-fade-in" : ""} ${isExiting ? "animate-sheet-out md:animate-fade-out" : ""}`
        }
      >
        <Dialog className="outline-none">
          {({ close }) => (
            <>
              <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-rule bg-sheet/95 px-5 py-3 backdrop-blur">
                <div className="mx-auto h-1 w-10 rounded-full bg-rule md:hidden absolute inset-x-0 top-1.5" />
                <Heading slot="title" className="font-display text-lg">
                  {title}
                </Heading>
                <button
                  type="button"
                  onClick={close}
                  className="btn btn-quiet -me-2 size-11 px-0"
                  aria-label="إغلاق"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="p-5">{children}</div>
            </>
          )}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
