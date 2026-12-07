import Link from "next/link";
import { PatternBand, Star } from "@/ui/ornament";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <PatternBand className="absolute inset-0 text-primary" />
      <div className="relative w-full max-w-sm">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2">
          <Star size={30} className="text-primary" />
          <span className="font-display text-3xl">مجلس</span>
        </Link>
        <div className="card p-6 shadow-[0_20px_60px_-30px_rgb(27_36_32/0.35)] animate-rise">{children}</div>
      </div>
    </main>
  );
}
