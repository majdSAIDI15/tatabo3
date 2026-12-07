import "server-only";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { currentStaff } from "./auth/session";
import { ForbiddenError, type StaffActor } from "./permissions";
import { UserError } from "./services/common";
import { ConflictError } from "./services/sessions";

/** JSON route wrapper: staff auth + error mapping. */
export function staffRoute<C>(fn: (actor: StaffActor, req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    const actor = await currentStaff();
    if (!actor) return NextResponse.json({ error: "انتهت الجلسة — سجّل الدخول من جديد" }, { status: 401 });
    try {
      return NextResponse.json(await fn(actor, req, ctx), { headers: { "Cache-Control": "no-store" } });
    } catch (e) {
      if (e instanceof ConflictError)
        return NextResponse.json({ error: e.message, current: e.current }, { status: 409 });
      if (e instanceof UserError) return NextResponse.json({ error: e.message }, { status: 422 });
      if (e instanceof ForbiddenError)
        return NextResponse.json({ error: "ليست لديك صلاحية" }, { status: 403 });
      if (e instanceof ZodError) return NextResponse.json({ error: "بيانات غير صالحة" }, { status: 400 });
      console.error(e);
      return NextResponse.json({ error: "حدث خطأ غير متوقع" }, { status: 500 });
    }
  };
}
