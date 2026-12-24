import "server-only";
import { and, asc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { leads, memberships, studioSettings, users } from "@/db/schema";
import type { StudioContext } from "./auth";
import { SELLING_ROLES, leadVisibility } from "./leads";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** WHERE clause limiting leads to what this user may see in this studio. */
export function visibleLeads(ctx: Pick<StudioContext, "studio" | "role" | "user">): SQL {
  const inStudio = eq(leads.studioId, ctx.studio.id);
  switch (leadVisibility(ctx.role)) {
    case "all":
      return inStudio;
    case "own":
      return and(inStudio, or(eq(leads.ownerId, ctx.user.id), eq(leads.createdById, ctx.user.id)))!;
    case "partner":
      return and(inStudio, eq(leads.partnerUserId, ctx.user.id))!;
  }
}

export async function getLeadForUser(ctx: StudioContext, leadId: string) {
  const [lead] = await db
    .select()
    .from(leads)
    .where(and(eq(leads.id, leadId), visibleLeads(ctx)));
  return lead ?? null;
}

export async function getStudioSettings(studioId: string, tx: Tx | typeof db = db) {
  const [row] = await tx.select().from(studioSettings).where(eq(studioSettings.studioId, studioId));
  if (row) return row;
  const [created] = await tx
    .insert(studioSettings)
    .values({ studioId })
    .onConflictDoNothing()
    .returning();
  return created ?? (await tx.select().from(studioSettings).where(eq(studioSettings.studioId, studioId)))[0];
}

/** Members who can own leads, for assignment menus. */
export async function sellingMembers(studioId: string) {
  return db
    .select({ id: users.id, name: users.name, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.studioId, studioId), inArray(memberships.role, SELLING_ROLES)))
    .orderBy(asc(users.name));
}

/**
 * Round-robin: the next salesperson in name order. Falls back to sales
 * managers, then owners, when the studio has no salespeople yet.
 */
export async function pickAssignee(tx: Tx, studioId: string): Promise<string | null> {
  const members = await tx
    .select({ id: users.id, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.studioId, studioId), inArray(memberships.role, SELLING_ROLES)))
    .orderBy(asc(users.name), asc(users.id));
  for (const role of SELLING_ROLES) {
    const pool = members.filter((m) => m.role === role);
    if (pool.length === 0) continue;
    await getStudioSettings(studioId, tx);
    // One statement, so two leads arriving together never go to the same person.
    const [{ next }] = await tx
      .update(studioSettings)
      .set({ roundRobinCursor: sql`${studioSettings.roundRobinCursor} + 1` })
      .where(eq(studioSettings.studioId, studioId))
      .returning({ next: studioSettings.roundRobinCursor });
    return pool[(next - 1) % pool.length].id;
  }
  return null;
}
