"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { purgeCouncilAction, restoreCouncilAction } from "@/app/actions/council";
import { restoreMemberAction } from "@/app/actions/members";
import { FormError, Submit } from "@/ui/form";
import { Sheet } from "@/ui/sheet";

export function RestoreButton({ kind, id }: { kind: "council" | "member"; id: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className="btn btn-ghost min-h-9 text-sm"
      onClick={() =>
        start(async () => {
          const r = kind === "council" ? await restoreCouncilAction(id) : await restoreMemberAction(id);
          if (r.ok) router.refresh();
        })
      }
    >
      استعادة
    </button>
  );
}

/** Permanent deletion: password + typing the exact name (cahier §3.1). */
export function PurgeCouncil({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(purgeCouncilAction.bind(null, id), null);
  if (state?.ok && open) {
    setOpen(false);
    router.refresh();
  }
  return (
    <>
      <button type="button" className="btn btn-danger min-h-9 text-sm" onClick={() => setOpen(true)}>
        حذف نهائي
      </button>
      <Sheet open={open} onOpenChange={setOpen} title="حذف نهائي">
        <form action={action} className="space-y-3">
          <p className="text-sm">
            سيُحذف «{name}» وكل سجلاته نهائيًا ولا يمكن التراجع. اكتب اسم المجلس ثم كلمة مرورك للتأكيد.
          </p>
          <input name="name" required className="field" placeholder={name} aria-label="اسم المجلس" />
          <input
            name="password"
            type="password"
            dir="ltr"
            required
            className="field"
            placeholder="كلمة المرور"
            autoComplete="current-password"
          />
          <FormError state={state} />
          <Submit className="btn btn-danger w-full">حذف نهائي</Submit>
        </form>
      </Sheet>
    </>
  );
}
