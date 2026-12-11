"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { loginAction } from "@/app/actions/auth";
import { FormError, Submit } from "@/ui/form";

export function LoginForm() {
  const [state, action] = useActionState(loginAction, null);
  // Controlled, so that a wrong password does not also wipe the username (React resets uncontrolled fields).
  const [username, setUsername] = useState("");
  return (
    <form action={action} className="space-y-4">
      <h1 className="font-display text-xl">تسجيل الدخول</h1>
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
          dir="ltr"
          autoComplete="current-password"
          required
          className="field"
        />
      </div>
      <FormError state={state} />
      <Submit>دخول</Submit>
      <p className="text-center text-sm text-ink-soft">
        عضو في مجلس وليس لديك حساب؟{" "}
        <Link href="/signup" className="font-semibold text-primary hover:underline">
          أنشئ حسابك
        </Link>
      </p>
    </form>
  );
}
