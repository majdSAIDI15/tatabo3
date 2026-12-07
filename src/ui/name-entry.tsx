"use client";

import { ArrowLeft } from "@phosphor-icons/react/dist/ssr";
import { useActionState, useId, useState } from "react";
import { identifyAction } from "@/app/actions/member";
import { FormError, Submit } from "./form";

/** «ما اسمك؟» — asked once per device. With `councilId`, the member joins that council in the same tap. */
export function NameEntry({ councilId, autoFocus = false }: { councilId?: string; autoFocus?: boolean }) {
  const [state, action] = useActionState(identifyAction, null);
  const [name, setName] = useState("");
  const id = useId();
  const suggestions = state?.ok ? state.data.suggestions : [];

  return (
    <form action={action} className="space-y-3">
      {councilId ? <input type="hidden" name="councilId" value={councilId} /> : null}
      <label htmlFor={id} className="block font-display text-lg">
        ما اسمك؟
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          name="name"
          autoComplete="name"
          required
          minLength={2}
          maxLength={80}
          autoFocus={autoFocus}
          placeholder="الاسم الكامل"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="field min-w-0 flex-1"
        />
        <Submit className="btn btn-primary shrink-0 px-4">
          <ArrowLeft size={22} />
          <span className="sr-only">متابعة</span>
        </Submit>
      </div>
      {suggestions.length ? (
        <fieldset className="animate-rise">
          <legend className="mb-2 text-sm text-ink-soft">هل أنت أحد هؤلاء؟</legend>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} type="submit" name="pick" value={s} className="chip min-h-11">
                {s}
              </button>
            ))}
            <button
              type="submit"
              name="isNew"
              value="1"
              className="chip min-h-11 border-dashed text-ink-soft"
            >
              لا، أنا جديد
            </button>
          </div>
        </fieldset>
      ) : (
        <p className="text-xs text-ink-faint">مرة واحدة فقط على هذا الجهاز، دون كلمة مرور.</p>
      )}
      <FormError state={state} />
    </form>
  );
}
