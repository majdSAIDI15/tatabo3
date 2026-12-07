"use client";

import { Printer } from "@phosphor-icons/react/dist/ssr";

export function PrintBar() {
  return (
    <div className="no-print sticky top-0 z-10 flex items-center justify-center gap-3 border-b border-rule bg-sheet/95 p-3 backdrop-blur">
      <button type="button" className="btn btn-primary" onClick={() => window.print()}>
        <Printer size={18} /> طباعة / حفظ PDF
      </button>
      <span className="text-sm text-ink-soft">اختر «حفظ بصيغة PDF» في نافذة الطباعة.</span>
    </div>
  );
}
