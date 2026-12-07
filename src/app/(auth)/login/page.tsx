import { AccountEntry } from "@/ui/account-entry";

export const metadata = { title: "الدخول" };

/** Same form for members and staff: the account decides where it leads. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const { new: isNew } = await searchParams;
  return <AccountEntry initial={isNew ? "signup" : "signin"} autoFocus />;
}
