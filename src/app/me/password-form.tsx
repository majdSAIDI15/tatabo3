"use client";

import { useActionState } from "react";
import { changePasswordAction } from "@/app/actions/me";
import { FormError, Submit } from "@/ui/form";

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, null);
  return (
    <details className="mt-6 rounded-[var(--radius-card)] border border-rule bg-sheet">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">تغيير كلمة المرور</summary>
      <form action={action} className="space-y-3 px-4 pb-4">
        <div>
          <label className="label" htmlFor="current">
            كلمة المرور الحالية
          </label>
          <input
            id="current"
            name="current"
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            className="field"
          />
        </div>
        <div>
          <label className="label" htmlFor="next">
            كلمة المرور الجديدة
          </label>
          <input
            id="next"
            name="next"
            type="password"
            dir="ltr"
            autoComplete="new-password"
            required
            className="field"
          />
        </div>
        <FormError state={state} />
        {state?.ok ? <p className="text-sm text-primary">تم تغيير كلمة المرور</p> : null}
        <Submit className="btn btn-ghost w-full">حفظ</Submit>
      </form>
    </details>
  );
}
