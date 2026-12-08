import { PatternBand, Star } from "@/ui/ornament";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden px-4 py-10">
      <PatternBand className="absolute inset-0 text-primary" />
      <div className="relative w-full max-w-sm">
        <header className="mb-6 text-center animate-rise">
          <div className="flex items-center justify-center gap-2">
            <Star size={30} className="text-primary" />
            <span className="font-display text-3xl">مجلس</span>
          </div>
          <p className="mt-1 text-sm text-ink-soft">متابعة مجالس تدارس القرآن الكريم</p>
        </header>
        <div className="card p-6 shadow-[0_20px_60px_-30px_rgb(27_36_32/0.35)] animate-rise [animation-delay:80ms]">
          {children}
        </div>
        <p className="mt-6 text-center font-quran text-base leading-loose text-ink-soft animate-rise [animation-delay:160ms]">
          «وَمَا اجْتَمَعَ قَوْمٌ فِي بَيْتٍ مِنْ بُيُوتِ اللَّهِ يَتْلُونَ كِتَابَ اللَّهِ وَيَتَدَارَسُونَهُ بَيْنَهُمْ إِلَّا نَزَلَتْ عَلَيْهِمُ السَّكِينَةُ»
        </p>
      </div>
    </main>
  );
}
