import "server-only";
import { and, asc, desc, eq, gt, gte, isNull, lt, lte, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { inArray } from "@/db/among";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  activities,
  clients,
  leads,
  memberships,
  milestones,
  notifications,
  procurementEvents,
  procurementProjects,
  products,
  quotationLines,
  quotations,
  stockMoves,
  suppliers,
  tasks,
  users,
  type Trade,
} from "@/db/schema";
import type { StudioContext } from "./auth";
import { jobHealth } from "./execution";
import { today } from "./procurement";
import { SCENE_DATA } from "./library";
import { ownLeads, visibleLeads } from "./lead-data";
import { isId } from "./procurement-data";
import { SURE_DAYS, wordOn, type Word } from "./papers";
import { linePicture, quoteTotals } from "./quotes";
import { can } from "./roles";
import { onHand } from "./studio-service";

const estimators = alias(users, "estimators");
const owners = alias(users, "owners");

const myLeads = (ctx: StudioContext) => ownLeads({ userId: ctx.user.id, covers: ctx.covers });

/** A draft nobody has checked yet. Sales must not quote its numbers to a client, so they don't see them. */
const isRaw = (ctx: StudioContext, q: { status: string; draft: unknown }) => q.status === "requested" && !!q.draft && !can(ctx.role, "price_quotes") && !can(ctx.role, "approve_spend");

/** Only what totals are made of: a studio's quotations have tens of thousands of lines. */
export const sumLines = async (quoteIds: string[]) =>
  quoteIds.length ? db.select({ quotationId: quotationLines.quotationId, quantity: quotationLines.quantity, costFils: quotationLines.costFils, priceFils: quotationLines.priceFils, optional: quotationLines.optional, labour: quotationLines.labour, chosen: quotationLines.chosen }).from(quotationLines).where(inArray(quotationLines.quotationId, quoteIds)) : [];

/** Quotations this person may see, newest first, with totals. */
export async function listQuotes(ctx: StudioContext, filter: { leadId?: string; /** Closed ones too, however old. */ all?: boolean } = {}) {
  if (ctx.role === "partner" || ctx.role === "surveyor") return [];
  const rows = await db
    .select({ q: quotations, title: leads.title, client: clients.name, leadOwnerId: leads.ownerId, estimator: estimators.name, owner: owners.name })
    .from(quotations)
    .innerJoin(leads, eq(leads.id, quotations.leadId))
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .leftJoin(estimators, eq(estimators.id, quotations.estimatorId))
    .leftJoin(owners, eq(owners.id, leads.ownerId))
    .where(
      and(
        eq(quotations.studioId, ctx.studio.id),
        filter.leadId ? eq(quotations.leadId, filter.leadId) : ne(quotations.status, "superseded"),
        can(ctx.role, "view_all_quotes") ? undefined : myLeads(ctx),
      ),
    )
    // What is still open comes first, so that a long history never pushes work out of sight.
    .orderBy(sql`${quotations.status} in ('requested', 'pricing', 'review', 'ready', 'sent') desc`, desc(quotations.updatedAt))
    .limit(filter.all ? 50_000 : 1_000);
  const ids = rows.map((r) => r.q.id);
  const lines = await sumLines(ids);
  const of = Map.groupBy(lines, (l) => l.quotationId);
  return rows.map(({ q, ...r }) => ({ ...q, ...r, ...(isRaw(ctx, q) ? { draft: null, totals: quoteTotals(q, []) } : { totals: quoteTotals(q, of.get(q.id) ?? []) }) }));
}
export type QuoteRow = Awaited<ReturnType<typeof listQuotes>>[number];

/** The lines of a quotation, each with what is needed to picture it. */
export async function linesWithPictures(quotationId: string) {
  const rows = await db
    .select({ line: quotationLines, imageUrl: products.imageUrl, shape: products.shape, widthMm: products.widthMm, depthMm: products.depthMm, heightMm: products.heightMm })
    .from(quotationLines)
    .leftJoin(products, eq(products.id, quotationLines.productId))
    .where(eq(quotationLines.quotationId, quotationId))
    .orderBy(asc(quotationLines.position));
  return rows.map(({ line, ...p }) => ({ ...line, picture: linePicture(line, p) }));
}

export async function getQuote(ctx: StudioContext, id: string) {
  if (!isId(id) || ctx.role === "partner" || ctx.role === "surveyor") return null;
  const [row] = await db
    .select({ quote: quotations, lead: leads, client: clients, estimator: estimators.name, owner: owners.name })
    .from(quotations)
    .innerJoin(leads, eq(leads.id, quotations.leadId))
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .leftJoin(estimators, eq(estimators.id, quotations.estimatorId))
    .leftJoin(owners, eq(owners.id, leads.ownerId))
    .where(and(eq(quotations.id, id), eq(quotations.studioId, ctx.studio.id), can(ctx.role, "view_all_quotes") ? undefined : myLeads(ctx)));
  if (!row) return null;
  const [lines, versions] = await Promise.all([
    linesWithPictures(id),
    db
      .select({ id: quotations.id, version: quotations.version, status: quotations.status })
      .from(quotations)
      .where(and(eq(quotations.studioId, ctx.studio.id), eq(quotations.number, row.quote.number)))
      .orderBy(desc(quotations.version)),
  ]);
  if (isRaw(ctx, row.quote)) return { ...row, quote: { ...row.quote, draft: null, riskPct: 0 }, lines: [], versions, totals: quoteTotals(row.quote, []) };
  return { ...row, lines, versions, totals: quoteTotals(row.quote, lines) };
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export const PAGE = 48;
const SEARCH_DEPTH = 3_000;

/** The word on one piece, as `wordOn` says it, so the database can look for it. */
const shelfNow = sql`(${products.reorderAt} is not null and (select coalesce(sum(m.quantity), 0) from stock_moves m where m.product_id = products.id) >= 1)`;
const freshNow = sql`(${products.confirmedAt} >= now() - make_interval(days => ${SURE_DAYS}::int))`;
const wordIs: Record<Word, SQL> = {
  shelf: shelfNow,
  sure: sql`(${products.supplierStatus} = 'available' and ${freshNow} and coalesce(${products.supplierQty}, 1) >= 1)`,
  order: sql`(${products.supplierStatus} = 'order' and ${freshNow} and not ${shelfNow})`,
  gone: sql`(${products.supplierStatus} = 'unavailable' and not ${shelfNow})`,
  ask: sql`(${products.supplierStatus} is distinct from 'unavailable' and (${products.supplierStatus} is null or ${freshNow} is not true or (${products.supplierStatus} = 'available' and ${products.supplierQty} < 1)) and not ${shelfNow})`,
};
/** What a person can look for: what can be had now, on order, only after asking, or not at all. */
export const HAVE = { now: ["shelf", "sure"], order: ["order"], ask: ["ask"], gone: ["gone"] } as const satisfies Record<string, readonly Word[]>;
export type Have = keyof typeof HAVE;

export async function findProducts(studioId: string, f: { q?: string; trade?: Trade; category?: string; stocked?: boolean; minFils?: number; maxFils?: number; have?: Have; /** The cheapest first, or the dearest. */ byPrice?: boolean | "down"; page?: number; limit?: number }) {
  const limit = f.limit ?? PAGE;
  const page = Math.max(1, f.page ?? 1);
  const words = (f.q ?? "").toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const where = and(
    eq(products.studioId, studioId),
    products.active,
    f.trade ? eq(products.trade, f.trade) : undefined,
    f.category ? eq(products.category, f.category) : undefined,
    f.stocked ? sql`${products.reorderAt} is not null` : undefined,
    f.minFils ? gte(products.priceFils, f.minFils) : undefined,
    f.maxFils ? lte(products.priceFils, f.maxFils) : undefined,
    f.have ? and(eq(products.labour, false), or(...HAVE[f.have].map((w) => wordIs[w]))) : undefined,
    ...words.map((w): SQL => sql`${products.search} like ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`),
  );
  // Sorting every match of a common word takes seconds in a list of millions, so
  // a search looks at the first few thousand. More words narrow it down. As an
  // array the inner search runs once; with IN the database may repeat it per row.
  const some = db.select({ id: products.id }).from(products).where(where).limit(SEARCH_DEPTH);
  const [rows, counted] = await Promise.all([
    db.select().from(products).where(words.length ? sql`${products.id} = any(array(${some}))` : where).orderBy(...(f.byPrice ? [f.byPrice === "down" ? desc(products.priceFils) : asc(products.priceFils)] : []), asc(products.name), asc(products.id)).limit(limit + 1).offset((page - 1) * limit),
    // Counting stops early: nobody needs to know it is 1,234,567 rather than "over 10,000".
    f.limit ? null : db.select({ n: sql<string>`count(*)` }).from(db.select({ one: sql`1` }).from(products).where(where).limit(10_001).as("c")),
  ]);
  const shown = rows.slice(0, limit);
  const stock = await onHand(db, shown.filter((p) => p.reorderAt != null).map((p) => p.id));
  return {
    rows: shown.map((p) => {
      const left = p.reorderAt == null ? null : stock.get(p.id)!;
      return { ...p, onHand: left, word: p.labour ? null : wordOn({ onShelf: Math.max(0, left ?? 0), needed: 1, status: p.supplierStatus, quantity: p.supplierQty, at: p.confirmedAt }) };
    }),
    more: rows.length > limit,
    total: counted ? Number(counted[0].n) : 0,
  };
}

export async function getProduct(studioId: string, id: string) {
  if (!isId(id)) return null;
  const [p] = await db
    .select({ product: products, supplier: suppliers.name })
    .from(products)
    .leftJoin(suppliers, eq(suppliers.id, products.supplierId))
    .where(and(eq(products.id, id), eq(products.studioId, studioId)));
  if (!p) return null;
  const [stock, moves] = await Promise.all([
    onHand(db, [id]),
    db
      .select({ id: stockMoves.id, quantity: stockMoves.quantity, note: stockMoves.note, at: stockMoves.createdAt, by: users.name, job: leads.title })
      .from(stockMoves)
      .leftJoin(users, eq(users.id, stockMoves.userId))
      .leftJoin(leads, eq(leads.id, stockMoves.leadId))
      .where(eq(stockMoves.productId, id))
      .orderBy(desc(stockMoves.createdAt))
      .limit(50),
  ]);
  return { ...p, onHand: stock.get(id)!, moves };
}

/** Stocked products at or below their reorder level, and what all stock cost. */
export async function stockSummary(studioId: string) {
  const rows = await db.select().from(products).where(and(eq(products.studioId, studioId), products.active, sql`${products.reorderAt} is not null`));
  const stock = await onHand(db, rows.map((r) => r.id));
  const all = rows.map((r) => ({ ...r, onHand: stock.get(r.id)! }));
  return {
    count: all.length,
    valueFils: all.reduce((s, p) => s + Math.round(p.onHand * p.costFils), 0),
    low: all.filter((p) => p.reorderAt! > 0 && p.onHand <= p.reorderAt!),
  };
}

export const wonJobs = (studioId: string) =>
  db.select({ id: leads.id, title: leads.title }).from(leads).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"))).orderBy(asc(leads.title));

// ---------------------------------------------------------------------------
// Tasks, jobs, people
// ---------------------------------------------------------------------------

/** Open tasks, and those finished in the last week. Managers see everyone's. */
export async function listTasks(ctx: StudioContext, filter: { mine?: boolean; leadId?: string; /** Without what was finished this week. */ open?: boolean } = {}) {
  const makers = alias(users, "makers");
  const mine = or(eq(tasks.assigneeId, ctx.user.id), eq(tasks.createdById, ctx.user.id));
  return db
    .select({
      id: tasks.id, title: tasks.title, note: tasks.note, kind: tasks.kind, dueOn: tasks.dueOn, doneAt: tasks.doneAt, leadId: tasks.leadId, quotationId: tasks.quotationId, remindAt: tasks.remindAt, chased: tasks.chased,
      autoKey: tasks.autoKey, assigneeId: tasks.assigneeId, assignee: users.name, createdById: tasks.createdById, maker: makers.name, job: leads.title, stage: leads.stage, phone: clients.phone,
    })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .leftJoin(makers, eq(makers.id, tasks.createdById))
    .leftJoin(leads, eq(leads.id, tasks.leadId))
    .leftJoin(clients, eq(clients.id, leads.clientId))
    .where(
      and(
        eq(tasks.studioId, ctx.studio.id),
        filter.leadId ? eq(tasks.leadId, filter.leadId) : undefined,
        filter.open ? isNull(tasks.doneAt) : or(isNull(tasks.doneAt), gt(tasks.doneAt, new Date(Date.now() - 7 * 86_400_000))),
        filter.mine ? eq(tasks.assigneeId, ctx.user.id) : can(ctx.role, "manage_team") || filter.leadId ? undefined : mine,
      ),
    )
    // Finished ones come last, so they never push open work out.
    .orderBy(sql`${tasks.doneAt} is not null`, sql`${tasks.dueOn} asc nulls last`, asc(tasks.createdAt))
    .limit(20_000);
}
export type TaskRow = Awaited<ReturnType<typeof listTasks>>[number];

export async function team(studioId: string) {
  return db
    .select({
      id: users.id, name: users.name, role: memberships.role,
      /** The last day someone is away, when they are today. */
      awayTill: sql<string | null>`(select max(o.to_on)::text from time_off o where o.studio_id = ${memberships.studioId} and o.user_id = ${memberships.userId} and o.status = 'approved' and ${today()} between o.from_on and o.to_on)`,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.studioId, studioId), ne(memberships.role, "partner")))
    .orderBy(asc(users.name));
}

/** Won jobs with their programme. Salespeople see the jobs they won. */
export async function listJobs(ctx: StudioContext, leadId?: string) {
  if (ctx.role === "partner" || (leadId && !isId(leadId))) return [];
  const rows = await db
    .select({
      id: leads.id, title: leads.title, client: clients.name, phone: clients.phone, community: leads.community, owner: owners.name,
      wonValueAed: leads.wonValueAed, closedAt: leads.closedAt, handoverDate: procurementProjects.handoverDate, started: procurementProjects.leadId,
      jobToken: leads.jobToken, handedOverAt: leads.handedOverAt, handedOverBy: leads.handedOverBy,
    })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .leftJoin(owners, eq(owners.id, leads.ownerId))
    .leftJoin(procurementProjects, eq(procurementProjects.leadId, leads.id))
    .where(
      and(
        eq(leads.studioId, ctx.studio.id),
        eq(leads.stage, "won"),
        leadId ? eq(leads.id, leadId) : undefined,
        can(ctx.role, "view_procurement") || can(ctx.role, "view_all_leads") ? undefined : myLeads(ctx),
      ),
    )
    .orderBy(desc(leads.closedAt));
  const ids = rows.map((r) => r.id);
  const steps = ids.length ? await db.select().from(milestones).where(inArray(milestones.leadId, ids)).orderBy(asc(milestones.startOn), asc(milestones.dueOn)) : [];
  const of = Map.groupBy(steps, (s) => s.leadId);
  const now = today();
  return rows.map((r) => ({ ...r, steps: of.get(r.id) ?? [], health: jobHealth(of.get(r.id) ?? [], now) })).map((j) => ({ ...j, /** Handed over, or every step is finished. */ over: !!j.handedOverAt || j.health?.state === "done" }));
}
export type JobRow = Awaited<ReturnType<typeof listJobs>>[number];

/** The latest things that happened anywhere in the studio. */
export async function feed(studioId: string, limit = 14) {
  const [sales, buying] = await Promise.all([
    db
      .select({ id: activities.id, at: activities.createdAt, who: users.name, body: activities.body, job: leads.title, leadId: leads.id })
      .from(activities)
      .innerJoin(leads, eq(leads.id, activities.leadId))
      .leftJoin(users, eq(users.id, activities.userId))
      .where(and(eq(activities.studioId, studioId), eq(activities.partnerVisible, false)))
      .orderBy(desc(activities.createdAt))
      .limit(limit),
    db
      .select({ id: procurementEvents.id, at: procurementEvents.createdAt, who: procurementEvents.actor, body: procurementEvents.body, job: leads.title, leadId: leads.id })
      .from(procurementEvents)
      .leftJoin(leads, eq(leads.id, procurementEvents.leadId))
      .where(eq(procurementEvents.studioId, studioId))
      .orderBy(desc(procurementEvents.createdAt))
      .limit(limit),
  ]);
  return [...sales, ...buying].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}

/** What each person has on their plate, for the owner. */
export async function workload(studioId: string, since: Date) {
  const now = today();
  const count = (n: SQL) => sql<string>`count(*) filter (where ${n})`;
  const [people, taskRows, leadRows, quoteRows, a, b] = await Promise.all([
    team(studioId),
    db.select({ id: tasks.assigneeId, open: count(isNull(tasks.doneAt)), late: count(and(isNull(tasks.doneAt), lt(tasks.dueOn, now))!) }).from(tasks).where(eq(tasks.studioId, studioId)).groupBy(tasks.assigneeId),
    db.select({ id: leads.ownerId, open: count(sql`${leads.stage} not in ('won', 'lost')`) }).from(leads).where(eq(leads.studioId, studioId)).groupBy(leads.ownerId),
    db.select({ id: quotations.estimatorId, open: count(inArray(quotations.status, ["requested", "pricing"])) }).from(quotations).where(eq(quotations.studioId, studioId)).groupBy(quotations.estimatorId),
    db.select({ id: activities.userId, n: sql<string>`count(*)` }).from(activities).where(and(eq(activities.studioId, studioId), gte(activities.createdAt, since))).groupBy(activities.userId),
    db.select({ id: procurementEvents.userId, n: sql<string>`count(*)` }).from(procurementEvents).where(and(eq(procurementEvents.studioId, studioId), gte(procurementEvents.createdAt, since))).groupBy(procurementEvents.userId),
  ]);
  const get = <T extends { id: string | null }>(rows: T[], id: string) => rows.find((r) => r.id === id);
  return people.map((p) => ({
    ...p,
    tasks: Number(get(taskRows, p.id)?.open ?? 0),
    late: Number(get(taskRows, p.id)?.late ?? 0),
    leads: Number(get(leadRows, p.id)?.open ?? 0),
    quotes: Number(get(quoteRows, p.id)?.open ?? 0),
    done: Number(get(a, p.id)?.n ?? 0) + Number(get(b, p.id)?.n ?? 0),
  }));
}

/** What the page polls: a stamp that changes when anything does, and this person's notifications. */
export async function pulse(ctx: StudioContext) {
  const s = ctx.studio.id;
  const [rows, [stamp]] = await Promise.all([
    db
      .select({ id: notifications.id, title: notifications.title, detail: notifications.detail, href: notifications.href, read: sql<boolean>`${notifications.readAt} is not null`, at: notifications.createdAt })
      .from(notifications)
      .where(and(eq(notifications.studioId, s), eq(notifications.userId, ctx.user.id)))
      .orderBy(desc(notifications.createdAt))
      .limit(12),
    db.execute<{ stamp: string }>(sql`select concat_ws('|',
      (select max(updated_at) from quotations where studio_id = ${s}),
      (select max(updated_at) from materials where studio_id = ${s}),
      (select max(answered_at) from suppliers where studio_id = ${s}),
      (select concat(count(*), max(coalesce(chosen_at, viewed_at))) from rooms where studio_id = ${s}),
      (select max(updated_at) from leads where studio_id = ${s}),
      (select max(updated_at) from milestones where studio_id = ${s}),
      (select concat(count(*), max(done_at)) from tasks where studio_id = ${s}),
      (select max(created_at) from procurement_events where studio_id = ${s})) as stamp`),
  ]);
  return { stamp: stamp.stamp, items: rows, unread: rows.filter((r) => !r.read).length };
}
export type Pulse = { stamp: string; unread: number; items: { id: string; title: string; detail: string | null; href: string; read: boolean; at: string }[] };

/** Leads a room or quotation can be made for: open ones the person may see. */
export async function designLeads(ctx: StudioContext) {
  return db
    .select({ id: leads.id, title: leads.title, client: clients.name })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .where(and(visibleLeads(ctx), notInArray(leads.stage, ["lost"])))
    .orderBy(desc(leads.updatedAt))
    .limit(5_000);
}
const SCENE_CODES = [...new Set(Object.values(SCENE_DATA).flatMap((s) => s.items.map(([code]) => code)))];
export const sceneProducts = (studioId: string) => db.select().from(products).where(and(eq(products.studioId, studioId), inArray(products.code, SCENE_CODES)));
