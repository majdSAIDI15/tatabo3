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
    <nav className="-mx-4 mt-3 overflow-x-auto overflow-y-hidden border-b border-rule px-4 py-2 md:mx-0 md:px-0">
      <ul className="flex gap-1.5">
        {TABS.map((t) => {
          const on = "exact" in t ? path === t.href : path.startsWith(t.href);
          return (
            <li key={t.href} className="flex items-center">
              <Link
                href={t.href}
                className={`block whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition-colors ${on ? "bg-primary font-semibold text-on-primary shadow-sm" : "text-ink-soft hover:bg-sheet-2 hover:text-ink"}`}
              >
                {t.label}
              </Link>
              <Info k={t.help} className="-ms-1 me-1" />
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
