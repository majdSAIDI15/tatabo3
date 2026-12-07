import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db/client";
import { avatars } from "@/server/db/schema";

/** An uploaded profile photo. The URL carries a version (`?v=`), so it can be cached for good. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return new Response(null, { status: 404 });
  const [a] = await (await getDb()).select().from(avatars).where(eq(avatars.personId, id.data));
  if (!a) return new Response(null, { status: 404 });
  return new Response(Buffer.from(a.data, "base64"), {
    headers: { "Content-Type": a.mime, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
