import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { listStaff } from "@/server/services/staff";
import { NewCouncilForm } from "./new-form";

export const metadata = { title: "مجلس جديد" };

export default async function NewCouncilPage() {
  await requireStaff("council.create");
  const staff = (await listStaff(await getDb())).filter(
    (s) => s.role === "moderator" && s.status === "active",
  );
  return (
    <main className="mx-auto max-w-2xl px-4 py-6 md:px-8">
      <h1 className="mb-5 font-display text-3xl">مجلس جديد</h1>
      <NewCouncilForm staff={staff.map((s) => ({ id: s.id, name: s.name }))} />
    </main>
  );
}
