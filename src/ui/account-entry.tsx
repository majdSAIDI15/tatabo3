"use client";

import { useActionState, useId, useState } from "react";
import { signInAction, signupAction } from "@/app/actions/member";
import { AvatarPicker } from "./avatar-picker";
import { FormError, Submit } from "./form";

/**
 * «دخول / حساب جديد» — one form for everyone (members and staff).
 * With `councilId`, the member joins that council in the same step.
 */
export function AccountEntry({
  councilId,
  initial = "signin",
  autoFocus = false,
}: {
  councilId?: string;
  initial?: "signin" | "signup";
  autoFocus?: boolean;
}) {
  const [mode, setMode] = useState(initial);
  return (
    <div>
      <div className="mb-4 grid grid-cols-2 rounded-[var(--radius-ctl)] bg-sheet-2 p-1" role="tablist">
        {(
          [
            ["signin", "دخول"],
            ["signup", "حساب جديد"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={mode === k}
            onClick={() => setMode(k)}
            className={`min-h-10 rounded-[5px] text-sm font-semibold transition-colors ${mode === k ? "bg-sheet text-ink shadow-sm" : "text-ink-soft"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "signin" ? (
        <SignIn councilId={councilId} autoFocus={autoFocus} />
      ) : (
        <SignUp councilId={councilId} autoFocus={autoFocus} />
      )}
    </div>
  );
}

function SignIn({ councilId, autoFocus }: { councilId?: string; autoFocus: boolean }) {
  const [state, action] = useActionState(signInAction, null);
  const id = useId();
  return (
    <form action={action} className="space-y-3">
      {councilId ? <input type="hidden" name="councilId" value={councilId} /> : null}
      <Field id={`${id}u`} label="اسم المستخدم">
        <input
          id={`${id}u`}
          name="username"
          dir="ltr"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          autoFocus={autoFocus}
          className="field"
        />
      </Field>
      <Field id={`${id}p`} label="كلمة المرور">
        <input
          id={`${id}p`}
          name="password"
          type="password"
          dir="ltr"
          autoComplete="current-password"
          required
          className="field"
        />
      </Field>
      <FormError state={state} />
      <Submit>دخول</Submit>
    </form>
  );
}

function SignUp({ councilId, autoFocus }: { councilId?: string; autoFocus: boolean }) {
  const [state, action] = useActionState(signupAction, null);
  // Controlled, so that the fields survive the "is this you?" round trip.
  const [v, setV] = useState({ fullName: "", username: "", password: "" });
  const [avatar, setAvatar] = useState("");
  const id = useId();
  const suggestions = state?.ok ? state.data.suggestions : [];
  const bind = (k: keyof typeof v) => ({
    name: k,
    value: v[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }),
  });
  return (
    <form action={action} className="space-y-3">
      {councilId ? <input type="hidden" name="councilId" value={councilId} /> : null}
      <input type="hidden" name="avatar" value={avatar} />
      <Field id={`${id}n`} label="الاسم الكامل">
        <input
          id={`${id}n`}
          {...bind("fullName")}
          autoComplete="name"
          required
          minLength={2}
          maxLength={80}
          autoFocus={autoFocus}
          className="field"
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field id={`${id}u`} label="اسم المستخدم">
          <input
            id={`${id}u`}
            {...bind("username")}
            dir="ltr"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            className="field"
          />
        </Field>
        <Field id={`${id}p`} label="كلمة المرور">
          <input
            id={`${id}p`}
            {...bind("password")}
            type="password"
            dir="ltr"
            autoComplete="new-password"
            required
            minLength={4}
            className="field"
          />
        </Field>
      </div>
      <AvatarPicker value={avatar} onChange={setAvatar} />
      {suggestions.length ? (
        <fieldset className="animate-rise rounded-[var(--radius-ctl)] bg-accent-soft p-3">
          <legend className="sr-only">هل أنت أحد هؤلاء؟</legend>
          <p className="mb-2 text-sm">سجّلك المسؤول باسم قريب. هل أنت أحد هؤلاء؟ سيبقى سجلّك محفوظًا.</p>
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
      ) : null}
      <FormError state={state} />
      <Submit>إنشاء الحساب</Submit>
    </form>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}
