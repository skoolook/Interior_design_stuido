import "server-only";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { deptRules, memberships, tasks, type Role } from "@/db/schema";
import { DEPTS, type DeptKey } from "./depts";
import type { Tx } from "./procurement-service";

/** The one with the fewest open tasks. */
export async function leastBusy(tx: Tx, studioId: string, ids: string[]): Promise<string | null> {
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
  if (people.some((p) => p.id === rule.coverId)) return rule.coverId;
  const team = people.filter((p) => p.role !== "owner");
  return leastBusy(tx, studioId, (team.length ? team : people).map((p) => p.id));
}
