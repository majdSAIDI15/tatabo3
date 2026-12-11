import "server-only";
import { and, asc, eq, gte, inArray, isNull, lte, min } from "drizzle-orm";
import { type Ibadah, type IbadahEntry, isIbadah } from "@/domain/ibadat";
import { addDays, compareDates, type LocalDate, localDateIn } from "@/domain/time";
import type { Db, Executor } from "../db/client";
import { councils, ibadatEntries, memberships } from "../db/schema";
import type { MemberActor } from "../permissions";
import { UserError } from "./common";

const DEFAULT_TZ = "Africa/Tunis";

/** How far back a member can fill in their calendar. */
export const IBADAT_BACKFILL_DAYS = 366;

/** "Today" for a member: in the timezone of one of their councils, or the default one. */
export async function memberToday(db: Executor, personId: string): Promise<LocalDate> {
  const [row] = await db
    .select({ tz: councils.timezone })
    .from(memberships)
    .innerJoin(councils, eq(councils.id, memberships.councilId))
    .where(
      and(eq(memberships.personId, personId), isNull(memberships.deletedAt), isNull(memberships.archivedOn)),
    )
    .limit(1);
  return localDateIn(new Date(), row?.tz ?? DEFAULT_TZ);
}

/**
 * Ticks or unticks one practice on one day, for the signed-in member only. Not written to the audit log: these
 * are the member's personal notes, many a day, and nobody else can change them.
 */
export async function setIbadah(db: Db, me: MemberActor, localDate: LocalDate, kind: Ibadah, done: boolean) {
  if (!isIbadah(kind)) throw new UserError("عبادة غير معروفة");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) throw new UserError("تاريخ غير صالح");
  const today = await memberToday(db, me.id);
  if (compareDates(localDate, today) > 0) throw new UserError("لا يمكن التسجيل ليوم لم يأتِ بعد");
  if (compareDates(localDate, addDays(today, -IBADAT_BACKFILL_DAYS)) < 0)
    throw new UserError("هذا اليوم بعيد جدًا");
  if (done) await db.insert(ibadatEntries).values({ personId: me.id, localDate, kind }).onConflictDoNothing();
  else
    await db
      .delete(ibadatEntries)
      .where(
        and(
          eq(ibadatEntries.personId, me.id),
          eq(ibadatEntries.localDate, localDate),
          eq(ibadatEntries.kind, kind),
        ),
      );
}

/** One person's ticks between two dates (both included). */
export async function ibadatOf(
  db: Executor,
  personId: string,
  from: LocalDate,
  to: LocalDate,
): Promise<IbadahEntry[]> {
  return db
    .select({ localDate: ibadatEntries.localDate, kind: ibadatEntries.kind })
    .from(ibadatEntries)
    .where(
      and(
        eq(ibadatEntries.personId, personId),
        gte(ibadatEntries.localDate, from),
        lte(ibadatEntries.localDate, to),
      ),
    )
    .orderBy(asc(ibadatEntries.localDate));
}

export interface PeopleIbadat {
  entries: Map<string, IbadahEntry[]>;
  /** Each person's first tick ever: the days before it are not counted against them. */
  since: Map<string, LocalDate>;
}

/** The ticks of several people (a council's members), limited to the practices that council counts. */
export async function loadIbadat(
  db: Executor,
  personIds: string[],
  kinds: readonly Ibadah[],
  from?: LocalDate,
): Promise<PeopleIbadat> {
  const out: PeopleIbadat = { entries: new Map(), since: new Map() };
  const ids = [...new Set(personIds)];
  if (ids.length === 0 || kinds.length === 0) return out;
  const firsts = await db
    .select({ personId: ibadatEntries.personId, first: min(ibadatEntries.localDate) })
    .from(ibadatEntries)
    .where(inArray(ibadatEntries.personId, ids))
    .groupBy(ibadatEntries.personId);
  for (const f of firsts) if (f.first) out.since.set(f.personId, f.first);
  if (out.since.size === 0) return out;
  const conds = [
    inArray(ibadatEntries.personId, [...out.since.keys()]),
    inArray(ibadatEntries.kind, [...kinds]),
  ];
  if (from) conds.push(gte(ibadatEntries.localDate, from));
  const rows = await db
    .select({
      personId: ibadatEntries.personId,
      localDate: ibadatEntries.localDate,
      kind: ibadatEntries.kind,
    })
    .from(ibadatEntries)
    .where(and(...conds));
  for (const r of rows) {
    const list = out.entries.get(r.personId) ?? [];
    list.push({ localDate: r.localDate, kind: r.kind });
    out.entries.set(r.personId, list);
  }
  return out;
}
