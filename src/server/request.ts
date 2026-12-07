import "server-only";
import { headers } from "next/headers";

export async function clientInfo(): Promise<{ ip: string; userAgent: string }> {
  const h = await headers();
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return { ip: fwd || h.get("x-real-ip") || "unknown", userAgent: (h.get("user-agent") ?? "").slice(0, 300) };
}

export function appUrl(): string {
  return (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
}
