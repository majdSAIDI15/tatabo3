"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Info } from "@/ui/info";

const TABS = [
  { href: "/app/admin", label: "مقارنة المجالس", exact: true, help: "admin.compare" },
  { href: "/app/admin/moderators", label: "المسؤولون", help: "admin.moderators" },
  { href: "/app/admin/audit", label: "سجل التدقيق", help: "admin.audit" },
  { href: "/app/admin/logins", label: "سجل الدخول", help: "admin.logins" },
  { href: "/app/admin/trash", label: "المحذوفات", help: "admin.trash" },
  { href: "/app/admin/backups", label: "النسخ الاحتياطي", help: "admin.backups" },
] as const;

export function AdminTabs() {
  const path = usePathname();
  return (
    <nav className="-mx-4 mt-3 overflow-x-auto border-b border-rule px-4 md:mx-0 md:px-0">
      <ul className="flex gap-1">
        {TABS.map((t) => {
          const on = "exact" in t ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href} className="flex items-center">
              <Link
                href={t.href}
                className={`relative block whitespace-nowrap px-3 py-2.5 text-sm ${on ? "font-semibold" : "text-ink-soft hover:text-ink"}`}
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
