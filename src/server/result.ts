import "server-only";
import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { ForbiddenError } from "./permissions";
import { UserError } from "./services/common";

export type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

/** Runs a mutation and turns known errors into Arabic messages for the UI. */
export async function run<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    unstable_rethrow(e); // let redirect() / notFound() through
    if (e instanceof UserError) return { ok: false, error: e.message };
    if (e instanceof ForbiddenError) return { ok: false, error: "ليست لديك صلاحية لهذا الإجراء" };
    if (e instanceof ZodError) return { ok: false, error: e.issues[0]?.message ?? "بيانات غير صالحة" };
    console.error(e);
    return { ok: false, error: "حدث خطأ غير متوقع، أعد المحاولة" };
  }
}

export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v : "";
};
