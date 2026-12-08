"use client";

import { useActionState } from "react";
import { createCouncilAction } from "@/app/actions/council";
import { FormError, Submit } from "@/ui/form";
import { ScheduleFields, TIMEZONES } from "../[id]/settings/settings-form";

export function NewCouncilForm({ staff }: { staff: { id: string; name: string }[] }) {
  const [state, action] = useActionState(createCouncilAction, null);
  return (
    <form action={action} className="card space-y-4 p-5">
      <div>
        <label className="label" htmlFor="name">
          اسم المجلس *
        </label>
        <input id="name" name="name" required autoFocus className="field" placeholder="مثال: مجلس النور" />
      </div>
      <div>
        <label className="label" htmlFor="description">
          الوصف
        </label>
        <textarea id="description" name="description" rows={2} className="field" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className="label" htmlFor="defaultStartTime">
            وقت البدء
          </label>
          <input
            id="defaultStartTime"
            name="defaultStartTime"
            type="time"
            dir="ltr"
            defaultValue="18:30"
            className="field num"
          />
        </div>
        <div>
          <label className="label" htmlFor="lateThresholdMin">
            حد التأخر (دقائق)
          </label>
          <input
            id="lateThresholdMin"
            name="lateThresholdMin"
            type="number"
            dir="ltr"
            min={0}
            max={120}
            defaultValue={10}
            className="field num"
          />
        </div>
        <div>
          <label className="label" htmlFor="timezone">
            المنطقة الزمنية
          </label>
          <select id="timezone" name="timezone" dir="ltr" className="field">
            {TIMEZONES.map((tz) => (
              <option key={tz}>{tz}</option>
            ))}
          </select>
        </div>
      </div>
      <ScheduleFields schedule={[]} defaultTime="18:30" />
      {staff.length ? (
        <fieldset>
          <legend className="label">المسؤولون المسندون</legend>
          <div className="flex flex-wrap gap-2">
            {staff.map((s) => (
              <label key={s.id} className="chip has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
                <input type="checkbox" name="moderatorIds" value={s.id} className="accent-[var(--primary)]" />
                {s.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <FormError state={state} />
      <Submit>إنشاء المجلس</Submit>
    </form>
  );
}
