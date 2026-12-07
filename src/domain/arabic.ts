/**
 * Arabic-aware text normalization for search and duplicate detection.
 * Ignores short vowels (tashkeel) and tatweel, unifies alef / ta marbuta / alef maqsura variants.
 */
export function normalizeArabic(input: string): string {
  return input
    .normalize("NFC")
    .replace(/[ً-ٰٟۖ-ۭ]/g, "") // tashkeel & Quranic marks
    .replace(/ـ/g, "") // tatweel
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** True when every word of the query is a prefix of some word of the text. */
export function matchesSearch(text: string, query: string): boolean {
  const q = normalizeArabic(query);
  if (!q) return true;
  const words = normalizeArabic(text).split(" ");
  return q
    .split(" ")
    .every((part) => words.some((w) => w.startsWith(part)) || normalizeArabic(text).includes(part));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0] as number;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j] as number;
      prev[j] = Math.min(
        (prev[j] as number) + 1,
        (prev[j - 1] as number) + 1,
        diag + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      diag = tmp;
    }
  }
  return prev[b.length] as number;
}

/** Likely the same person: identical once normalized, or one typo apart for longer names. */
export function isLikelyDuplicate(a: string, b: string): boolean {
  const na = normalizeArabic(a);
  const nb = normalizeArabic(b);
  if (na === nb) return true;
  return Math.min(na.length, nb.length) >= 8 && levenshtein(na, nb) <= 1;
}

/** Arabic alphabetical comparison on normalized names. */
export function compareArabic(a: string, b: string): number {
  return normalizeArabic(a).localeCompare(normalizeArabic(b), "ar");
}
