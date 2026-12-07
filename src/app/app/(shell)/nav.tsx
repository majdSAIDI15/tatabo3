"use client";

import { Bell, CalendarCheck, GearSix, SignOut, SquaresFour } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { logoutAction } from "@/app/actions/auth";
import { Star } from "@/ui/ornament";

const items = (role: string) => [
  { href: "/app", label: "اليوم", Icon: CalendarCheck, exact: true },
  { href: "/app/m", label: "المجالس", Icon: SquaresFour },
  { href: "/app/alerts", label: "التنبيهات", Icon: Bell },
  ...(role === "super_admin" ? [{ href: "/app/admin", label: "الإدارة", Icon: GearSix }] : []),
];

export function Nav({ name, role }: { name: string; role: string }) {
  const path = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? path === href : path.startsWith(href));
  return (
    <>
      {/* Desktop: sidebar on the start (right) side */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-e border-rule bg-sheet px-3 py-5 md:flex">
        <Link href="/app" className="mb-8 flex items-center gap-2 px-3">
          <Star size={26} className="text-primary" />
          <span className="font-display text-2xl">مجلس</span>
        </Link>
        <nav className="flex flex-col gap-1">
          {items(role).map((it) => (
            <Link
              key={it.href}
              href={it.href}
              className={`flex items-center gap-3 rounded-[var(--radius-ctl)] px-3 py-2.5 transition-colors ${
                active(it.href, it.exact)
                  ? "bg-primary-soft font-semibold text-primary"
                  : "text-ink-soft hover:bg-sheet-2 hover:text-ink"
              }`}
            >
              <it.Icon size={20} weight={active(it.href, it.exact) ? "fill" : "regular"} />
              {it.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-rule px-3 pt-4">
          <div className="text-sm font-semibold">{name}</div>
          <div className="eyebrow">{role === "super_admin" ? "المشرف العام" : "مسؤول مجلس"}</div>
          <form action={logoutAction}>
            <button type="submit" className="btn btn-quiet -ms-3 mt-2 min-h-9 text-sm">
              <SignOut size={18} /> خروج
            </button>
          </form>
        </div>
      </aside>

      {/* Mobile: bottom tab bar, in the thumb zone */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-sheet/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <ul className="flex">
          {items(role).map((it) => {
            const on = active(it.href, it.exact);
            return (
              <li key={it.href} className="flex-1">
                <Link
                  href={it.href}
                  className={`flex flex-col items-center gap-0.5 py-2 text-[11px] ${on ? "text-primary" : "text-ink-faint"}`}
                >
                  <it.Icon size={24} weight={on ? "fill" : "regular"} />
                  {it.label}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <form action={logoutAction}>
              <button
                type="submit"
                className="flex w-full flex-col items-center gap-0.5 py-2 text-[11px] text-ink-faint"
              >
                <SignOut size={24} />
                خروج
              </button>
            </form>
          </li>
        </ul>
      </nav>
    </>
  );
}
