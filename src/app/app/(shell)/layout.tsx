import { requireStaff } from "@/server/auth/session";
import { Nav } from "./nav";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireStaff();
  return (
    <div className="min-h-dvh md:grid md:grid-cols-[232px_1fr]">
      <Nav name={actor.name} role={actor.role} />
      <div className="min-w-0 pb-24 md:pb-0">{children}</div>
    </div>
  );
}
