"use client";

import { UserPlus } from "@phosphor-icons/react/dist/ssr";
import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import {
  createModeratorAction,
  deleteModeratorAction,
  setStaffCouncilsAction,
  setStaffPasswordAction,
  setStaffStatusAction,
} from "@/app/actions/admin";
import { FormError, Submit } from "@/ui/form";
import { Sheet } from "@/ui/sheet";

interface Staff {
  id: string;
  name: string;
  username: string;
  role: "super_admin" | "moderator";
  status: "active" | "disabled";
  councilIds: string[];
}

export function ModeratorsView({
  me,
  staff,
  councils,
}: {
  me: string;
  staff: Staff[];
  councils: { id: string; name: string }[];
}) {
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<Staff | null>(null);
  const [state, action] = useActionState(createModeratorAction, null);
  const name = (id: string) => councils.find((c) => c.id === id)?.name;
  return (
    <div>
      <div className="mb-3 flex justify-end">
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          <UserPlus size={18} /> مسؤول جديد
        </button>
      </div>
      <ul className="card divide-y divide-rule">
        {staff.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => setEdit(s)}
              className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-start hover:bg-sheet-2"
            >
              <span className="font-semibold">{s.name}</span>
              <span className="ltr text-sm text-ink-faint">{s.username}</span>
              {s.role === "super_admin" ? <span className="chip min-h-6 text-xs">المشرف العام</span> : null}
              {s.status === "disabled" ? (
                <span className="chip min-h-6 text-xs text-danger">معطّل</span>
              ) : null}
              <span className="flex-1 text-end text-sm text-ink-soft">
                {s.councilIds.map(name).filter(Boolean).join("، ")}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={adding} onOpenChange={setAdding} title="مسؤول جديد">
        {state?.ok ? (
          <div className="space-y-3">
            <p>أُنشئ الحساب. سلّم المسؤول اسم المستخدم وكلمة المرور.</p>
            <button type="button" className="btn btn-ghost w-full" onClick={() => setAdding(false)}>
              تم
            </button>
          </div>
        ) : (
          <form action={action} className="space-y-3">
            <div>
              <label className="label" htmlFor="m-name">
                الاسم
              </label>
              <input id="m-name" name="name" required className="field" />
            </div>
            <div>
              <label className="label" htmlFor="m-username">
                اسم المستخدم
              </label>
              <input
                id="m-username"
                name="username"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="none"
                required
                className="field"
              />
            </div>
            <div>
              <label className="label" htmlFor="m-password">
                كلمة المرور
              </label>
              <input
                id="m-password"
                name="password"
                dir="ltr"
                autoComplete="off"
                autoCapitalize="none"
                minLength={4}
                required
                className="field"
              />
            </div>
            <fieldset>
              <legend className="label">المجالس المسندة</legend>
              <div className="flex flex-wrap gap-2">
                {councils.map((c) => (
                  <label
                    key={c.id}
                    className="chip has-[:checked]:border-primary has-[:checked]:bg-primary-soft"
                  >
                    <input
                      type="checkbox"
                      name="councilIds"
                      value={c.id}
                      className="accent-[var(--primary)]"
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            </fieldset>
            <FormError state={state} />
            <Submit>إنشاء الحساب</Submit>
          </form>
        )}
      </Sheet>

      {edit ? (
        <EditSheet key={edit.id} s={edit} me={me} councils={councils} onClose={() => setEdit(null)} />
      ) : null}
    </div>
  );
}

function EditSheet({
  s,
  me,
  councils,
  onClose,
}: {
  s: Staff;
  me: string;
  councils: { id: string; name: string }[];
  onClose: () => void;
}) {
  const router = useRouter();
  const [ids, setIds] = useState(new Set(s.councilIds));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [del, delAction] = useActionState(deleteModeratorAction.bind(null, s.id), null);
  const [pw, pwAction] = useActionState(setStaffPasswordAction.bind(null, s.id), null);
  if (del?.ok) {
    onClose();
    router.refresh();
  }
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, done: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? done : (r.error ?? ""));
      if (r.ok) router.refresh();
    });
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()} title={s.name}>
      <div className="space-y-5">
        <form action={pwAction} className="space-y-2">
          <label className="label" htmlFor="e-password">
            كلمة مرور جديدة
          </label>
          <div className="flex gap-2">
            <input
              id="e-password"
              name="password"
              dir="ltr"
              autoComplete="off"
              autoCapitalize="none"
              minLength={4}
              required
              className="field min-w-0 flex-1"
            />
            <Submit className="btn btn-ghost">تغيير</Submit>
          </div>
          <FormError state={pw} />
          {pw?.ok ? <p className="text-sm text-primary">تم تغيير كلمة المرور</p> : null}
        </form>
        {s.role === "moderator" ? (
          <section className="border-t border-rule pt-4">
            <h3 className="mb-2 font-semibold">المجالس المسندة</h3>
            <div className="flex flex-wrap gap-2">
              {councils.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip"
                  aria-pressed={ids.has(c.id)}
                  onClick={() => {
                    const n = new Set(ids);
                    if (n.has(c.id)) n.delete(c.id);
                    else n.add(c.id);
                    setIds(n);
                  }}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={pending}
              className="btn btn-ghost mt-3 w-full"
              onClick={() => run(() => setStaffCouncilsAction(s.id, [...ids]), "حُفظ الإسناد")}
            >
              حفظ
            </button>
          </section>
        ) : null}
        {s.id !== me && s.role === "moderator" ? (
          <section className="space-y-2 border-t border-rule pt-4">
            <button
              type="button"
              disabled={pending}
              className="btn btn-ghost w-full"
              onClick={() =>
                run(
                  () => setStaffStatusAction(s.id, s.status === "active" ? "disabled" : "active"),
                  s.status === "active" ? "عُطّل الحساب وأُنهيت جلساته" : "فُعّل الحساب",
                )
              }
            >
              {s.status === "active" ? "تعطيل الحساب (ينهي جلسة دخوله فورًا)" : "تفعيل الحساب"}
            </button>
            <form
              action={delAction}
              className="space-y-2 rounded-[var(--radius-ctl)] border border-danger/30 p-3"
            >
              <p className="text-sm text-danger">حذف نهائي — أدخل كلمة مرورك للتأكيد</p>
              <input
                name="password"
                type="password"
                dir="ltr"
                required
                className="field"
                autoComplete="current-password"
                aria-label="كلمة المرور"
              />
              <FormError state={del} />
              <Submit className="btn btn-danger w-full">حذف الحساب نهائيًا</Submit>
            </form>
          </section>
        ) : null}
        {msg ? <p className="text-sm text-ink-soft">{msg}</p> : null}
      </div>
    </Sheet>
  );
}
