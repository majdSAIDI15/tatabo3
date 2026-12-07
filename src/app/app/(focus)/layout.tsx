import { requireStaff } from "@/server/auth/session";

/** Full-screen pages (recording screen): no app chrome, still behind staff login. */
export default async function FocusLayout({ children }: { children: React.ReactNode }) {
  await requireStaff();
  return children;
}
