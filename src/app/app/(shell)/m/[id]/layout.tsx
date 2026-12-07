import { localDateIn } from "@/domain/time";
import { requireStaff } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { getCouncil } from "@/server/services/councils";
import { DayPickerButton } from "@/ui/day-picker";
import { Info } from "@/ui/info";
import { CouncilTabs } from "./tabs";

export default async function CouncilLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const actor = await requireStaff("council.view", id);
  const council = await getCouncil(await getDb(), actor, id);
  return (
    <div className="mx-auto max-w-6xl px-4 py-5 md:px-8 md:py-7">
      <header className="mb-4 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <p className="eyebrow">
            {council.status === "archived" ? "مجلس مؤرشف" : council.isPublic ? "مجلس معلن" : "مجلس خاص"}
          </p>
          <h1 className="font-display text-2xl leading-tight md:text-3xl">{council.name}</h1>
          {council.description ? (
            <p className="truncate text-sm text-ink-soft">{council.description}</p>
          ) : null}
        </div>
        {council.status === "active" ? (
          <DayPickerButton
            council={{
              id,
              name: council.name,
              today: localDateIn(new Date(), council.timezone),
              defaultTime: council.defaultStartTime.slice(0, 5),
            }}
            className="btn btn-primary shrink-0 px-4"
          />
        ) : null}
        {council.status === "active" ? <Info k="record.day" className="-ms-2" /> : null}
      </header>
      <CouncilTabs id={id} />
      <div className="mt-5">{children}</div>
    </div>
  );
}
