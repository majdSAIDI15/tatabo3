"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import {
  archiveCouncilAction,
  setModeratorsAction,
  trashCouncilAction,
  updateSettingsAction,
} from "@/app/actions/council";
import { IBADAT, type Ibadah } from "@/domain/ibadat";
import { FormError, Submit } from "@/ui/form";
import { WEEKDAYS } from "@/ui/format";
import { Info } from "@/ui/info";
import { IBADAH } from "@/ui/labels";

export const TIMEZONES = [
  "Africa/Tunis",
  "Africa/Algiers",
  "Africa/Casablanca",
  "Africa/Tripoli",
  "Africa/Cairo",
  "Europe/Paris",
  "Europe/Brussels",
  "Asia/Riyadh",
  "Asia/Dubai",
];

export function ScheduleFields({
  schedule,
  defaultTime,
}: {
  schedule: { weekday: number; startTime: string }[];
  defaultTime: string;
}) {
  const byDay = new Map(schedule.map((s) => [s.weekday, s.startTime]));
  const [on, setOn] = useState(() => new Set(schedule.map((s) => s.weekday)));
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <fieldset>
      <legend className="label">أيام انعقاد المجلس</legend>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {order.map((d) => (
          <div
            key={d}
            className={`flex items-center gap-2 rounded-[var(--radius-ctl)] border px-3 py-1.5 ${on.has(d) ? "border-primary bg-primary-soft" : "border-rule"}`}
          >
            <label className="flex flex-1 items-center gap-2">
              <input
                type="checkbox"
                name={`day-${d}`}
                defaultChecked={on.has(d)}
                className="size-5 accent-[var(--primary)]"
                onChange={(e) => {
                  const n = new Set(on);
                  if (e.target.checked) n.add(d);
                  else n.delete(d);
                  setOn(n);
                }}
              />
              {WEEKDAYS[d]}
            </label>
            <input
              type="time"
              name={`time-${d}`}
              dir="ltr"
              defaultValue={byDay.get(d) ?? defaultTime}
              disabled={!on.has(d)}
              className="field num w-28 py-1 disabled:opacity-40"
              aria-label={`وقت ${WEEKDAYS[d]}`}
            />
          </div>
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-faint">يُطبّق التغيير من اليوم فصاعدًا، ولا يغيّر الجلسات السابقة.</p>
    </fieldset>
  );
}

interface Props {
  council: {
    id: string;
    name: string;
    description: string | null;
    timezone: string;
    defaultStartTime: string;
    lateThresholdMin: number;
    autoCloseHours: number;
    memorizationEnabled: boolean;
    preparationEnabled: boolean;
    ibadat: Ibadah[];
    absenceAlertStreak: number;
    leaderboardMinSessions: number;
    leaderboardBelowMinMode: "hide" | "vs_total";
    status: "active" | "archived";
  };
  schedule: { weekday: number; startTime: string }[];
  isSuper: boolean;
  moderators: string[];
  staff: { id: string; name: string; username: string }[];
}

function Toggle({
  name,
  label,
  hint,
  defaultChecked,
}: {
  name: string;
  label: string;
  hint?: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-ctl)] border border-rule p-3 has-[:checked]:border-primary has-[:checked]:bg-primary-soft">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-1 size-5 accent-[var(--primary)]"
      />
      <span>
        <span className="block font-semibold">{label}</span>
        {hint ? <span className="block text-sm text-ink-soft">{hint}</span> : null}
      </span>
    </label>
  );
}

export function SettingsForm({ council: c, schedule, isSuper, moderators, staff }: Props) {
  const router = useRouter();
  const [state, action] = useActionState(updateSettingsAction.bind(null, c.id), null);
  const [mods, setMods] = useState(new Set(moderators));
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
      <form action={action} className="space-y-6">
        <section className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <h2 className="font-display text-lg sm:col-span-2">المجلس</h2>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="name">
              الاسم
            </label>
            <input id="name" name="name" defaultValue={c.name} required className="field" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="description">
              الوصف
            </label>
            <textarea
              id="description"
              name="description"
              defaultValue={c.description ?? ""}
              rows={2}
              className="field"
            />
          </div>
          <div>
            <label className="label" htmlFor="timezone">
              المنطقة الزمنية
            </label>
            <select id="timezone" name="timezone" defaultValue={c.timezone} className="field" dir="ltr">
              {[...new Set([c.timezone, ...TIMEZONES])].map((tz) => (
                <option key={tz}>{tz}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="defaultStartTime">
              وقت البدء الافتراضي
            </label>
            <input
              id="defaultStartTime"
              name="defaultStartTime"
              type="time"
              dir="ltr"
              defaultValue={c.defaultStartTime}
              className="field num"
            />
          </div>
          <div className="sm:col-span-2">
            <ScheduleFields schedule={schedule} defaultTime={c.defaultStartTime} />
          </div>
        </section>

        <section className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <h2 className="font-display text-lg sm:col-span-2">مسار المجلس</h2>
          <Toggle
            name="memorizationEnabled"
            label="متابعة الحفظ"
            hint="عند التعطيل تختفي خانات الحفظ من التسجيل والتقارير"
            defaultChecked={c.memorizationEnabled}
          />
          <Toggle name="preparationEnabled" label="متابعة التحضير" defaultChecked={c.preparationEnabled} />
          <fieldset className="sm:col-span-2">
            <legend className="mb-1 flex items-center gap-1 font-semibold">
              العبادات المحتسبة <Info k="settings.ibadat" />
            </legend>
            <p className="mb-2 text-sm text-ink-soft">
              يسجّلها كل عضو بنفسه من حسابه. ما تختاره هنا يدخل في إحصائيات المجلس والنتيجة العامة.
            </p>
            <div className="flex flex-wrap gap-2">
              {IBADAT.map((k) => (
                <label
                  key={k}
                  className="chip cursor-pointer has-[:checked]:border-ink has-[:checked]:bg-ink has-[:checked]:text-paper"
                >
                  <input
                    type="checkbox"
                    name="ibadat"
                    value={k}
                    defaultChecked={c.ibadat.includes(k)}
                    className="size-4 accent-[var(--primary)]"
                  />
                  {IBADAH[k].label}
                </label>
              ))}
            </div>
          </fieldset>
        </section>

        <section className="card grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
          <h2 className="font-display text-lg sm:col-span-2">القواعد</h2>
          <Num
            name="lateThresholdMin"
            label="حد التأخر المسموح (دقائق)"
            value={c.lateThresholdMin}
            min={0}
            max={120}
          />
          <Num
            name="autoCloseHours"
            label="الإغلاق التلقائي بعد (ساعات)"
            value={c.autoCloseHours}
            min={1}
            max={24}
          />
          <Num
            name="absenceAlertStreak"
            label="تنبيه بعد غيابات متتالية"
            value={c.absenceAlertStreak}
            min={1}
            max={20}
          />
          <Num
            name="leaderboardMinSessions"
            label="الحد الأدنى للجلسات في لوحة الشرف"
            value={c.leaderboardMinSessions}
            min={0}
            max={100}
          />
          <div className="sm:col-span-2">
            <label className="label" htmlFor="leaderboardBelowMinMode">
              الأعضاء دون الحد الأدنى
            </label>
            <select
              id="leaderboardBelowMinMode"
              name="leaderboardBelowMinMode"
              defaultValue={c.leaderboardBelowMinMode}
              className="field"
            >
              <option value="hide">لا يظهرون في لوحة الشرف</option>
              <option value="vs_total">تُحسب نسبتهم إلى إجمالي الجلسات المنجزة</option>
            </select>
          </div>
        </section>

        <div className="sticky bottom-20 z-10 flex items-center gap-3 md:bottom-4">
          <Submit className="btn btn-primary shadow-lg">حفظ الإعدادات</Submit>
          <FormError state={state} />
          {state?.ok ? <span className="text-sm text-primary">تم الحفظ</span> : null}
        </div>
      </form>

      <aside className="space-y-4">
        {isSuper ? (
          <section className="card p-4">
            <h2 className="mb-2 font-display text-lg">المسؤولون</h2>
            <ul className="space-y-1">
              {staff.map((s) => (
                <li key={s.id}>
                  <label className="flex items-center gap-2 py-1">
                    <input
                      type="checkbox"
                      className="size-5 accent-[var(--primary)]"
                      checked={mods.has(s.id)}
                      onChange={(e) => {
                        const n = new Set(mods);
                        if (e.target.checked) n.add(s.id);
                        else n.delete(s.id);
                        setMods(n);
                      }}
                    />
                    <span className="flex-1">{s.name}</span>
                    <span className="ltr text-xs text-ink-faint">{s.username}</span>
                  </label>
                </li>
              ))}
              {staff.length === 0 ? (
                <li className="text-sm text-ink-soft">لا يوجد مسؤولون — أضفهم من «الإدارة».</li>
              ) : null}
            </ul>
            <button
              type="button"
              disabled={pending}
              className="btn btn-ghost mt-2 w-full"
              onClick={() =>
                start(async () => {
                  const r = await setModeratorsAction(c.id, [...mods]);
                  setMsg(r.ok ? "حُفظ الإسناد" : r.error);
                })
              }
            >
              حفظ الإسناد
            </button>
          </section>
        ) : null}
        {isSuper ? (
          <section className="card space-y-2 p-4">
            <h2 className="font-display text-lg">الأرشفة والحذف</h2>
            <button
              type="button"
              disabled={pending}
              className="btn btn-ghost w-full"
              onClick={() =>
                start(async () => {
                  const r = await archiveCouncilAction(c.id, c.status !== "archived");
                  if (r.ok) router.refresh();
                  else setMsg(r.error);
                })
              }
            >
              {c.status === "archived" ? "إعادة من الأرشيف" : "أرشفة المجلس"}
            </button>
            <button
              type="button"
              disabled={pending}
              className="btn btn-danger w-full"
              onClick={() => {
                if (confirm(`نقل «${c.name}» إلى سلة المحذوفات؟ يمكن استعادته خلال 30 يومًا.`))
                  start(async () => {
                    const r = await trashCouncilAction(c.id);
                    if (!r.ok) setMsg(r.error);
                  });
              }}
            >
              حذف المجلس
            </button>
          </section>
        ) : null}
        {msg ? <p className="text-sm text-ink-soft">{msg}</p> : null}
      </aside>
    </div>
  );
}

function Num({
  name,
  label,
  value,
  min,
  max,
}: {
  name: string;
  label: string;
  value: number;
  min: number;
  max: number;
}) {
  return (
    <div>
      <label className="label" htmlFor={name}>
        {label}
      </label>
      <input
        id={name}
        name={name}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        defaultValue={value}
        className="field num"
        dir="ltr"
      />
    </div>
  );
}
