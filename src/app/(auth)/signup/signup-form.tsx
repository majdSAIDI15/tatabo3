"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signupAction } from "@/app/actions/auth";
import { FormError, Submit } from "@/ui/form";

export function SignupForm() {
  const [state, action, pending] = useActionState(signupAction, null);
  // Controlled, so that the fields survive a round trip (an error, or the "is it you?" step).
  const [fullName, setFullName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const suggestions = state?.ok ? state.data.suggestions : [];

  return (
    <form action={action} className="space-y-4">
      <div>
        <h1 className="font-display text-xl">إنشاء حساب</h1>
        <p className="text-sm text-ink-soft">لتسجّل عباداتك وترى بطاقة إحصائياتك.</p>
      </div>
      <div>
        <label className="label" htmlFor="fullName">
          الاسم الكامل
        </label>
        <input
          id="fullName"
          name="fullName"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          autoComplete="name"
          required
          className="field"
        />
        <p className="mt-1 text-xs text-ink-faint">كما يعرفك به مسؤول مجلسك، ليرتبط حسابك بسجلّك.</p>
      </div>
      <div>
        <label className="label" htmlFor="username">
          اسم المستخدم
        </label>
        <input
          id="username"
          name="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          dir="ltr"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          className="field"
        />
      </div>
      <div>
        <label className="label" htmlFor="password">
          كلمة المرور
        </label>
        <input
          id="password"
          name="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          dir="ltr"
          autoComplete="new-password"
          required
          className="field"
        />
      </div>

      {suggestions.length ? (
        <fieldset className="space-y-2 rounded-[var(--radius-card)] bg-sheet-2 p-3 animate-rise">
          <legend className="sr-only">هل أنت أحد هؤلاء؟</legend>
          <p className="text-sm font-semibold">هل أنت أحد هؤلاء؟</p>
          <div className="flex flex-wrap gap-2">
            {suggestions.map((n) => (
              <button key={n} type="submit" name="pick" value={n} className="chip" disabled={pending}>
                {n}
              </button>
            ))}
          </div>
          <button
            type="submit"
            name="isNew"
            value="1"
            className="btn btn-ghost min-h-9 w-full text-sm"
            disabled={pending}
          >
            لا، أنا «{fullName.trim()}» — عضو جديد
          </button>
        </fieldset>
      ) : (
        <>
          <FormError state={state} />
          <Submit>إنشاء الحساب</Submit>
        </>
      )}
      <p className="text-center text-sm text-ink-soft">
        لديك حساب؟{" "}
        <Link href="/" className="font-semibold text-primary hover:underline">
          ادخل
        </Link>
      </p>
    </form>
  );
}
