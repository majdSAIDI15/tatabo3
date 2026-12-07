/** The 10 avatars drawn for the app (public/avatars), for members who don't upload a photo. */
export const PRESETS = [
  "نجمة",
  "هلال",
  "مسجد",
  "فانوس",
  "مصحف",
  "محراب",
  "نخلة",
  "زليج",
  "سبحة",
  "الكعبة",
] as const;

/** `people.avatar` → an image URL, or null to show initials. */
export function avatarUrl(personId: string, avatar: string | null | undefined): string | null {
  if (!avatar) return null;
  const preset = /^preset:(\d+)$/.exec(avatar);
  if (preset) return `/avatars/${preset[1]}.svg`;
  const upload = /^upload:(\d+)$/.exec(avatar);
  return upload ? `/api/avatar/${personId}?v=${upload[1]}` : null;
}
