"use client";

import { Check } from "@phosphor-icons/react/dist/ssr";
import { useTransition } from "react";
import { ackAlertAction } from "@/app/actions/council";

export function AckButton({ alertKey }: { alertKey: string }) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-quiet min-h-10 shrink-0 px-2.5 text-sm"
      aria-label="تمت المتابعة"
      title="تمت المتابعة"
      onClick={() => start(async () => void (await ackAlertAction(alertKey)))}
    >
      <Check size={18} /> <span className="hidden sm:inline">تمت المتابعة</span>
    </button>
  );
}
