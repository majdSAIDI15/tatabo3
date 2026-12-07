import { PrintBar } from "./print-bar";

/** A4 print views: the browser's "Save as PDF" renders Arabic perfectly (PLAN §10.1). */
export default function PrintLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-sheet-2 print:bg-white">
      <PrintBar />
      <style>
        {"@page { size: A4; margin: 12mm; } @media print { html, body { background: #fff !important; } }"}
      </style>
      <div className="mx-auto w-full max-w-[210mm] bg-white p-[12mm] text-[#1b2420] shadow-sm print:max-w-none print:p-0 print:shadow-none">
        {children}
      </div>
    </div>
  );
}
