import { requireStaff } from "@/server/auth/session";
import { AdminTabs } from "./tabs";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireStaff("admin.audit");
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 md:px-8">
      <h1 className="font-display text-3xl">الإدارة</h1>
      <AdminTabs />
      <div className="mt-5">{children}</div>
    </div>
  );
}
