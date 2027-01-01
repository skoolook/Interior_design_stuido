import "server-only";
import { and, asc, desc, eq, max, ne, or, sql, type SQL } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { clients, leads, memberships, quotations, studioSettings, users, type Lead } from "@/db/schema";
import { awayOn, present } from "./cover";
import type { StudioContext } from "./auth";
import { SELLING_ROLES, leadVisibility, winChance } from "./leads";
import { waNumber } from "./uae";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** `isTheirs`, for a query. */
export const ownLeads = (who: { userId: string; covers?: readonly string[] }) => or(inArray(leads.ownerId, [who.userId, ...(who.covers ?? [])]), eq(leads.createdById, who.userId));

/** WHERE clause limiting leads to what this user may see in this studio. */
export function visibleLeads(ctx: Pick<StudioContext, "studio" | "role" | "user" | "covers">): SQL {
  const inStudio = eq(leads.studioId, ctx.studio.id);
  switch (leadVisibility(ctx.role)) {
    case "all":
      return inStudio;
    case "own":
      return and(inStudio, ownLeads({ userId: ctx.user.id, covers: ctx.covers }))!;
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
  // Someone who is away can't call a new client in ten minutes.
  const members = present(await tx
    .select({ id: users.id, role: memberships.role })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.studioId, studioId), inArray(memberships.role, SELLING_ROLES)))
    .orderBy(asc(users.name), asc(users.id)), await awayOn(tx, studioId));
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

/** The chance of winning each of these leads. */
export async function chances(rows: Pick<Lead, "id" | "stage" | "score" | "updatedAt" | "visitAt" | "channel" | "source">[]) {
  const ids = rows.map((r) => r.id);
  const seen = ids.length ? await db.select({ id: quotations.leadId, at: max(quotations.viewedAt) }).from(quotations).where(and(inArray(quotations.leadId, ids), eq(quotations.status, "sent"))).groupBy(quotations.leadId) : [];
  const opened = new Map(seen.map((s) => [s.id, s.at]));
  return new Map(rows.map((r) => [r.id, winChance({ stage: r.stage, score: r.score, touchedAt: r.updatedAt, visitAt: r.visitAt, quoteOpenedAt: opened.get(r.id), warm: r.source === "partner" || r.channel === "referral" || r.channel === "repeat_client" })]));
}

/** Other leads from the same person, by phone or email, newest first. */
export async function sameClient(tx: Tx | typeof db, studioId: string, c: { phone: string | null; email: string | null }, except?: string) {
  const digits = waNumber(c.phone).slice(-9);
  const same = [digits.length >= 7 ? sql`right(regexp_replace(${clients.phone}, '\\D', '', 'g'), 9) = ${digits}` : null, c.email ? sql`lower(${clients.email}) = ${c.email.toLowerCase()}` : null].filter((x) => x != null);
  if (!same.length) return [];
  return tx.select({ id: leads.id, title: leads.title, stage: leads.stage, ownerId: leads.ownerId }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(eq(leads.studioId, studioId), except ? ne(leads.id, except) : undefined, or(...same))).orderBy(desc(leads.createdAt)).limit(5);
}
