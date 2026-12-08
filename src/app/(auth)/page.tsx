import { redirect } from "next/navigation";
import { currentStaff } from "@/server/auth/session";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

/** The home page is the login page: members have no access, so there is nothing else to show here. */
export default async function Home() {
  if (await currentStaff()) redirect("/app");
  return <LoginForm />;
}
