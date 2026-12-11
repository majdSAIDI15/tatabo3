import { redirect } from "next/navigation";
import { currentMember, currentStaff } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

/** The home page is the login page, for the staff and the members alike. */
export default async function Home() {
  if (await currentStaff()) redirect("/app");
  if (await currentMember()) redirect("/me");
  return <LoginForm />;
}
