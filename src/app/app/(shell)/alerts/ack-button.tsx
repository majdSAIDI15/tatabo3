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
      className="btn btn-quiet min-h-9 text-sm"
      onClick={() => start(async () => void (await ackAlertAction(alertKey)))}
    >
      <Check size={16} /> تمت المتابعة
    </button>
  );
}
