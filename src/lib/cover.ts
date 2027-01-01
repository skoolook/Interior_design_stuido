import "server-only";
import { and, eq, gte, isNull, lte, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { deptRules, memberships, tasks, timeOff, type Role } from "@/db/schema";
import { DEPTS, type DeptKey } from "./depts";
import { today } from "./procurement";
import type { Tx } from "./procurement-service";

/** Who is away on a day, with whoever stands in for them. */
export async function awayOn(tx: Pick<Tx, "select">, studioId: string, day = today()): Promise<Map<string, string | null>> {
  const rows = await tx.select({ id: timeOff.userId, cover: timeOff.coverId }).from(timeOff).where(and(eq(timeOff.studioId, studioId), eq(timeOff.status, "approved"), lte(timeOff.fromOn, day), gte(timeOff.toOn, day)));
  return new Map(rows.map((r) => [r.id, r.cover]));
}
/** Whose work someone looks after today. */
export async function coversFor(studioId: string, userId: string) {
  return [...(await awayOn(db, studioId))].filter(([, cover]) => cover === userId).map(([id]) => id);
}
/** Those who are there. When everyone is away, all of them: work never ends up with nobody. */
export function present<T extends { id: string }>(people: T[], away: Map<string, unknown>): T[] {
  const here = people.filter((p) => !away.has(p.id));
  return here.length ? here : people;
}
/** Work due while someone is away goes to their stand-in, if that person is there and still in the team. */
export async function standIn(tx: Tx, studioId: string, userId: string, day: string): Promise<string> {
  const away = await awayOn(tx, studioId, day);
  const cover = away.get(userId);
  if (!cover || away.has(cover)) return userId;
  const [m] = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), eq(memberships.userId, cover)));
  return m ? cover : userId;
}

/** The one with the fewest open tasks, of those who are there today. */
export async function leastBusy(tx: Tx, studioId: string, all: string[]): Promise<string | null> {
  if (all.length < 2) return all[0] ?? null;
  const ids = present(all.map((id) => ({ id })), await awayOn(tx, studioId)).map((p) => p.id);
  if (ids.length < 2) return ids[0] ?? null;
  const busy = await tx.select({ id: tasks.assigneeId, n: sql<string>`count(*)` }).from(tasks).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), inArray(tasks.assigneeId, ids))).groupBy(tasks.assigneeId);
  const load = new Map(busy.map((b) => [b.id, Number(b.n)]));
  return [...ids].sort((a, b) => (load.get(a) ?? 0) - (load.get(b) ?? 0) || a.localeCompare(b))[0];
}

/** Who does the work of a closed department now. Undefined when it is open. */
export async function coverOf(tx: Tx, studioId: string, dept: DeptKey | null): Promise<string | null | undefined> {
  const cover: Role[] = dept ? DEPTS[dept].cover : [];
  if (!dept || !cover.length) return undefined;
  const [rule] = await tx.select().from(deptRules).where(and(eq(deptRules.studioId, studioId), eq(deptRules.dept, dept), eq(deptRules.closed, true)));
  if (!rule) return undefined;
  const people = await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, cover)));
  // Someone who left, or whose role changed, can't stand in any more.
  const away = await awayOn(tx, studioId);
  if (people.some((p) => p.id === rule.coverId && !away.has(p.id))) return rule.coverId;
  const here = present(people, away), team = here.filter((p) => p.role !== "owner");
  return leastBusy(tx, studioId, (team.length ? team : here).map((p) => p.id));
}
