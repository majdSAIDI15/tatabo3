import { redirect } from "next/navigation";
import { currentMember, currentStaff } from "@/server/auth/session";
import { SignupForm } from "./signup-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "إنشاء حساب" };

/** «إنشاء حساب»: a member opens their own account (the staff can also create it for them). */
export default async function SignupPage() {
  if (await currentStaff()) redirect("/app");
  if (await currentMember()) redirect("/me");
  return <SignupForm />;
}
