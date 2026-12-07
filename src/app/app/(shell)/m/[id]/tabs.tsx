"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Info } from "@/ui/info";

const TABS = [
  { seg: "", label: "لوحة المتابعة", help: "tab.dashboard" },
  { seg: "/sessions", label: "الجلسات", help: "tab.sessions" },
  { seg: "/members", label: "الأعضاء", help: "tab.members" },
  { seg: "/honor", label: "لوحة الشرف", help: "tab.honor" },
  { seg: "/share", label: "المشاركة", help: "tab.share" },
  { seg: "/settings", label: "الإعدادات", help: "tab.settings" },
] as const;

export function CouncilTabs({ id }: { id: string }) {
  const path = usePathname();
  const base = `/app/m/${id}`;
  return (
    <nav
      className="-mx-4 overflow-x-auto border-b border-rule px-4 md:mx-0 md:px-0"
      aria-label="أقسام المجلس"
    >
      <ul className="flex gap-1">
        {TABS.map((t) => {
          const href = base + t.seg;
          const on = t.seg === "" ? path === base : path.startsWith(href);
          return (
            <li key={t.seg} className="flex items-center">
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={`relative block whitespace-nowrap px-3 py-2.5 text-sm transition-colors ${on ? "font-semibold text-ink" : "text-ink-soft hover:text-ink"}`}
              >
                {t.label}
                {on ? <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" /> : null}
              </Link>
              <Info k={t.help} className="-ms-2 me-1" />
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
