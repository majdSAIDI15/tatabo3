"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "@/app/actions/auth";
import { FormError, Submit } from "@/ui/form";

export default function LoginPage() {
  const [state, action] = useActionState(loginAction, null);
  return (
    <form action={action} className="space-y-4">
      <h1 className="font-display text-xl">دخول المسؤولين</h1>
      <div>
        <label className="label" htmlFor="username">
          اسم المستخدم
        </label>
        <input
          id="username"
          name="username"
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
          dir="ltr"
          autoComplete="current-password"
          required
          className="field"
        />
      </div>
      <FormError state={state} />
      <Submit>دخول</Submit>
      <Link href="/" className="block text-center text-sm text-ink-soft hover:underline">
        العودة إلى المجالس
      </Link>
    </form>
  );
}
