import "server-only";
import { and, eq } from "drizzle-orm";
import { memberships, notifications, studioSettings } from "@/db/schema";
import type { db } from "@/db";
import type { Tx } from "./procurement-service";
import { today } from "./procurement";
import type { Role } from "@/db/schema";
import { can } from "./roles";

/**
 * Who may say yes to how much. Most things need one manager. Above an amount the owner chose, the owner has to say
 * it, or the person who stands in while the owner is away.
 */
export type Levels = Pick<typeof studioSettings.$inferSelect, "ownerOrderAed" | "ownerQuoteAed" | "standInId" | "standInUntil">;

/** The owner, or whoever stands in today. */
export const speaksForOwner = (l: Pick<Levels, "standInId" | "standInUntil"> | null | undefined, who: { id: string; role: Role }, day = today()) =>
  who.role === "owner" || (can(who.role, "approve_spend") && !!l?.standInId && l.standInId === who.id && !!l.standInUntil && l.standInUntil >= day);

/** Whether an amount in fils is one for the owner. */
export const forOwner = (limitAed: number | null | undefined, fils: number) => limitAed != null && fils > limitAed * 100;

/** Everyone whose yes counts as the owner's, today. */
export async function voices(tx: Tx | typeof db, studioId: string, levels?: Levels | null): Promise<string[]> {
  const [l, people] = await Promise.all([
    levels === undefined ? tx.select().from(studioSettings).where(eq(studioSettings.studioId, studioId)).then((r) => r[0]) : levels,
    tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.studioId, studioId)),
  ]);
  return people.filter((p) => speaksForOwner(l, p)).map((p) => p.id);
}

/** Tells those whose yes it needs. */
export async function askOwner(tx: Pick<Tx, "insert">, studioId: string, to: string[], byId: string, n: { title: string; detail?: string; href: string }) {
  const ids = to.filter((id) => id !== byId);
  if (ids.length) await tx.insert(notifications).values(ids.map((userId) => ({ studioId, userId, ...n })));
}

/** Only who may approve at all can stand in. */
export async function mayStandIn(tx: Tx | typeof db, studioId: string, userId: string) {
  const [m] = await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, studioId), eq(memberships.userId, userId)));
  return !!m && m.role !== "owner" && can(m.role, "approve_spend");
}
