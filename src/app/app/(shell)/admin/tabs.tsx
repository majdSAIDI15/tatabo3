"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/app/admin", label: "مقارنة المجالس", exact: true },
  { href: "/app/admin/moderators", label: "المسؤولون" },
  { href: "/app/admin/audit", label: "سجل التدقيق" },
  { href: "/app/admin/logins", label: "سجل الدخول" },
  { href: "/app/admin/trash", label: "المحذوفات" },
  { href: "/app/admin/backups", label: "النسخ الاحتياطي" },
];

export function AdminTabs() {
  const path = usePathname();
  return (
    <nav className="-mx-4 mt-3 overflow-x-auto border-b border-rule px-4 md:mx-0 md:px-0">
      <ul className="flex gap-1">
        {TABS.map((t) => {
          const on = t.exact ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                className={`relative block whitespace-nowrap px-3 py-2.5 text-sm ${on ? "font-semibold" : "text-ink-soft hover:text-ink"}`}
              >
                {t.label}
                {on ? <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" /> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
