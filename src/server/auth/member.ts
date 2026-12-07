import "server-only";
import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { cache } from "react";
import { z } from "zod";
import { getDb } from "../db/client";
import { people } from "../db/schema";
import type { MemberActor } from "../services/membership";

export const MEMBER_COOKIE = "majlis_me";

/** Members have no password or code: the device simply remembers who they said they are (the owner's choice). */
export const currentMember = cache(async (): Promise<MemberActor | null> => {
  const id = z.uuid().safeParse((await cookies()).get(MEMBER_COOKIE)?.value);
  if (!id.success) return null;
  const [p] = await (await getDb()).select().from(people).where(eq(people.id, id.data));
  return p ? { kind: "member", id: p.id, name: p.fullName } : null;
});

export async function rememberMember(me: MemberActor) {
  (await cookies()).set(MEMBER_COOKIE, me.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 365 * 86_400,
  });
}

export async function forgetMember() {
  (await cookies()).delete(MEMBER_COOKIE);
}
