import "server-only";
import { cache } from "react";
import { and, asc, gt, gte, desc, eq, isNull, ne, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import {
  activities,
  clients,
  leads,
  poFiles,
  poLines,
  procurementEvents,
  procurementItems,
  procurementProjects,
  products,
  purchaseOrders,
  receiptLines,
  receipts,
  rfqItems,
  rfqQuoteLines,
  rfqQuotes,
  rfqs,
  supplierInvoices,
  suppliers,
  users,
  type FileKind,
  type ProcurementItem,
} from "@/db/schema";
import type { StudioContext } from "./auth";
import { makeOf } from "./made-to-order";
import { ratingsFor } from "./vendor-rating-service";
import { priceNow } from "./papers";
import { sameUnit } from "./units";
import { spentByJob } from "./expense-service";
import {
  COMMITTED,
  LIVE,
  addDays,
  daysBetween,
  isId,
  itemStage,
  lineTotal,
  matchInvoice,
  orderBy,
  orderQuantity,
  orderUrgency,
  roundQty,
  scorecard,
  today,
} from "./procurement";
import { acceptedByLine, acceptedValue, codesOn, committedNet, itemProgress, type Actor } from "./procurement-service";
import { requestsFor } from "./buy-plan";
import { forecastJob, itemKey, priceAlerts } from "./profit";
import { can, type Permission } from "./roles";

export { isId };

export function actorOf(ctx: StudioContext): Actor {
  return { studioId: ctx.studio.id, userId: ctx.user.id, name: ctx.user.name, role: ctx.role, covers: ctx.covers };
}

/** For procurement pages: the context plus quick permission answers. */
export async function procurementContext(permission: Permission = "view_procurement") {
  // Loaded here so that the rest of this file also works outside a page, in tests and scripts.
  const ctx = await (await import("./auth")).requirePermission(permission);
  return {
    ctx,
    studioId: ctx.studio.id,
    costs: can(ctx.role, "view_costs"),
    manage: can(ctx.role, "manage_procurement"),
    approve: can(ctx.role, "approve_spend"),
    receive: can(ctx.role, "receive_goods"),
  };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

const orderColumns = {
  id: purchaseOrders.id,
  number: purchaseOrders.number,
  status: purchaseOrders.status,
  progress: purchaseOrders.progress,
  leadId: purchaseOrders.leadId,
  job: leads.title,
  supplierId: purchaseOrders.supplierId,
  supplier: suppliers.name,
  netFils: purchaseOrders.netFils,
  submittedAt: purchaseOrders.submittedAt,
  ownerSays: purchaseOrders.ownerSays,
  checkedById: purchaseOrders.checkedById,
  approvedAt: purchaseOrders.approvedAt,
  sentAt: purchaseOrders.sentAt,
  expectedOn: purchaseOrders.expectedOn,
  promisedOn: purchaseOrders.promisedOn,
  createdAt: purchaseOrders.createdAt,
};

/** Orders with how much has arrived and whether they're late. */
type OrderFilter = { leadId?: string; supplierId?: string };
const ordersOnce = cache((studioId: string) => readOrders(studioId, {}));
/** Asked for by many parts of the same page, so the whole list is read once for each page. */
export const listOrders = async (studioId: string, filter: OrderFilter = {}) => (filter.leadId || filter.supplierId ? readOrders(studioId, filter) : [...(await ordersOnce(studioId))]);
async function readOrders(studioId: string, filter: OrderFilter) {
  const rows = await db
    .select(orderColumns)
    .from(purchaseOrders)
    .innerJoin(leads, eq(leads.id, purchaseOrders.leadId))
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .where(
      and(
        eq(purchaseOrders.studioId, studioId),
        filter.leadId ? eq(purchaseOrders.leadId, filter.leadId) : undefined,
        filter.supplierId ? eq(purchaseOrders.supplierId, filter.supplierId) : undefined,
      ),
    )
    .orderBy(desc(purchaseOrders.createdAt), desc(purchaseOrders.number));
  const ids = rows.map((r) => r.id);
  const lines = ids.length
    ? await db
        .select({ id: poLines.id, poId: poLines.poId, quantity: poLines.quantity })
        .from(poLines)
        .where(inArray(poLines.poId, ids))
    : [];
  const accepted = await acceptedByLine(db, ids);
  const state = new Map(ids.map((id) => [id, { any: false, all: true }]));
  for (const l of lines) {
    const s = state.get(l.poId)!;
    const got = accepted.get(l.id) ?? 0;
    if (got > 0) s.any = true;
    if (got < l.quantity) s.all = false;
  }
  const now = today();
  return rows.map((r) => {
    const s = state.get(r.id)!;
    const delivery = s.any ? (s.all ? ("full" as const) : ("part" as const)) : ("none" as const);
    const due = r.promisedOn ?? r.expectedOn;
    const open = LIVE.includes(r.status) && delivery !== "full";
    return {
      ...r,
      delivery,
      due,
      open,
      daysLate: open && due && due < now ? daysBetween(due, now) : 0,
      /** The supplier has promised a later date than the studio ordered for. */
      slipDays: open && r.promisedOn && r.expectedOn ? Math.max(0, daysBetween(r.expectedOn, r.promisedOn)) : 0,
    };
  });
}
export type OrderRow = Awaited<ReturnType<typeof listOrders>>[number];

export async function getOrder(studioId: string, id: string) {
  if (!isId(id)) return null;
  const [row] = await db
    .select({ po: purchaseOrders, supplier: suppliers, job: leads.title, rfqNumber: rfqs.number })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(leads, eq(leads.id, purchaseOrders.leadId))
    .leftJoin(rfqs, eq(rfqs.id, purchaseOrders.rfqId))
    .where(and(eq(purchaseOrders.id, id), eq(purchaseOrders.studioId, studioId)));
  if (!row) return null;
  const [codes, lines, accepted, grns, invoices, events, value] = await Promise.all([
    codesOn(db, id),
    db.select().from(poLines).where(eq(poLines.poId, id)).orderBy(asc(poLines.position)),
    acceptedByLine(db, [id]),
    db.select().from(receipts).where(eq(receipts.poId, id)).orderBy(desc(receipts.createdAt)),
    db.select().from(supplierInvoices).where(eq(supplierInvoices.poId, id)).orderBy(asc(supplierInvoices.createdAt)),
    db.select().from(procurementEvents).where(eq(procurementEvents.poId, id)).orderBy(desc(procurementEvents.createdAt)),
    acceptedValue(db, [id]),
  ]);
  const grnLines = grns.length
    ? await db.select().from(receiptLines).where(inArray(receiptLines.receiptId, grns.map((g) => g.id)))
    : [];
  const billed = invoices.filter((i) => i.status === "approved" || i.status === "paid").reduce((s, i) => s + i.netFils, 0);
  return {
    ...row,
    lines: lines.map((l) => {
      const got = accepted.get(l.id) ?? 0;
      return { ...l, code: codes.get(l.id) ?? null, accepted: got, due: roundQty(l.quantity - got) };
    }),
    receipts: grns.map((g) => ({ ...g, lines: grnLines.filter((l) => l.receiptId === g.id) })),
    invoices: invoices.map((i) => ({
      ...i,
      issues:
        i.status === "pending"
          ? matchInvoice({ po: row.po, acceptedFils: value.get(id)!, alreadyBilledFils: billed, netFils: i.netFils, vatFils: i.vatFils })
          : [],
    })),
    events,
    acceptedFils: value.get(id)!,
    billedFils: billed,
  };
}

// ---------------------------------------------------------------------------
// Files. The bytes are only read by getFile.
// ---------------------------------------------------------------------------

export async function listFiles(poId: string, kinds: FileKind[]) {
  return db
    .select({
      id: poFiles.id,
      kind: poFiles.kind,
      name: poFiles.name,
      size: poFiles.size,
      createdAt: poFiles.createdAt,
      uploadedById: poFiles.uploadedById,
      uploadedBy: users.name,
    })
    .from(poFiles)
    .leftJoin(users, eq(users.id, poFiles.uploadedById))
    .where(and(eq(poFiles.poId, poId), inArray(poFiles.kind, kinds)))
    .orderBy(desc(poFiles.createdAt));
}

export async function getFile(studioId: string, id: string, kinds: FileKind[]) {
  if (!isId(id)) return null;
  const [file] = await db
    .select()
    .from(poFiles)
    .where(and(eq(poFiles.id, id), eq(poFiles.studioId, studioId), inArray(poFiles.kind, kinds)));
  return file ?? null;
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

export async function itemsProgress(items: ProcurementItem[]) {
  const ids = items.map((i) => i.id);
  const [progress, quoting] = await Promise.all([
    itemProgress(db, ids),
    ids.length
      ? db
          .select({ itemId: rfqItems.itemId })
          .from(rfqItems)
          .innerJoin(rfqs, eq(rfqs.id, rfqItems.rfqId))
          .where(and(inArray(rfqItems.itemId, ids), eq(rfqs.status, "open")))
      : [],
  ]);
  const inOpenRfq = new Set(quoting.map((q) => q.itemId));
  const now = today();
  return items.map((i) => {
    const { ordered, committed, placed, delivered, stock } = progress.get(i.id)!;
    const needed = orderQuantity(i);
    const toOrder = Math.max(0, roundQty(needed - ordered));
    // Still urgent while an order sits in draft or waits for approval.
    const unplaced = Math.max(0, roundQty(needed - placed));
    const orderByDay = orderBy(i.requiredOn, i.leadTimeDays);
    return {
      ...i,
      needed,
      ordered,
      committed,
      placed,
      delivered,
      stock,
      toOrder,
      unplaced,
      orderByDay,
      stage: itemStage({ needed, ordered, placed, delivered, inOpenRfq: inOpenRfq.has(i.id) }),
      urgency: unplaced > 0 ? orderUrgency(orderByDay, now) : ("ok" as const),
    };
  });
}
export type ScheduleRow = Awaited<ReturnType<typeof itemsProgress>>[number];

export async function getProject(studioId: string, leadId: string) {
  if (!isId(leadId)) return null;
  const [row] = await db
    .select({
      leadId: leads.id,
      title: leads.title,
      stage: leads.stage,
      wonValueAed: leads.wonValueAed,
      building: leads.building,
      community: leads.community,
      client: clients.name,
      setup: procurementProjects,
    })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .leftJoin(procurementProjects, eq(procurementProjects.leadId, leads.id))
    .where(and(eq(leads.id, leadId), eq(leads.studioId, studioId)));
  // Only won jobs, or jobs that already have purchasing on them.
  if (!row || (row.stage !== "won" && !row.setup)) return null;
  return row;
}

export async function getSchedule(leadId: string) {
  return itemsProgress(
    await db
      .select()
      .from(procurementItems)
      .where(eq(procurementItems.leadId, leadId))
      .orderBy(asc(procurementItems.trade), asc(procurementItems.room), asc(procurementItems.name)),
  );
}

/** What every running job still needs, for the whole studio. */
export async function runningSchedule(studioId: string) {
  const rows = await db.select({ item: procurementItems, job: leads.title }).from(procurementItems).innerJoin(leads, eq(leads.id, procurementItems.leadId)).where(and(eq(procurementItems.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt))).orderBy(asc(leads.title), asc(procurementItems.trade), asc(procurementItems.name));
  const jobs = new Map(rows.map((r) => [r.item.id, r.job]));
  return (await itemsProgress(rows.map((r) => r.item))).map((r) => ({ ...r, job: jobs.get(r.id)! }));
}

export async function getItem(studioId: string, id: string) {
  if (!isId(id)) return null;
  const rows = await db
    .select()
    .from(procurementItems)
    .where(and(eq(procurementItems.id, id), eq(procurementItems.studioId, studioId)));
  return (await itemsProgress(rows))[0] ?? null;
}

/** Budget, committed, delivered and paid, all before VAT except paid. */
export async function getSpend(leadId: string) {
  const pos = await db
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(and(eq(purchaseOrders.leadId, leadId), inArray(purchaseOrders.status, COMMITTED)));
  const ids = pos.map((p) => p.id);
  const [committed, value, paid] = await Promise.all([
    committedNet(db, leadId),
    acceptedValue(db, ids),
    ids.length
      ? db
          .select({ net: supplierInvoices.netFils })
          .from(supplierInvoices)
          .where(and(inArray(supplierInvoices.poId, ids), eq(supplierInvoices.status, "paid")))
      : [],
  ]);
  return {
    committed,
    delivered: [...value.values()].reduce((s, v) => s + v, 0),
    paid: paid.reduce((s, r) => s + r.net, 0),
  };
}

/** When this person logged a call, moved a lead or did something in buying, since a day in Dubai. */
export async function workLog(studioId: string, userId: string, since: string) {
  const from = new Date(`${since}T00:00:00+04:00`);
  const [sales, buying] = await Promise.all([
    db
      .select({ at: activities.createdAt })
      .from(activities)
      .where(and(eq(activities.studioId, studioId), eq(activities.userId, userId), gte(activities.createdAt, from))),
    db
      .select({ at: procurementEvents.createdAt })
      .from(procurementEvents)
      .where(and(eq(procurementEvents.studioId, studioId), eq(procurementEvents.userId, userId), gte(procurementEvents.createdAt, from))),
  ]);
  return [...sales, ...buying].map((r) => r.at);
}

export async function getEvents(leadId: string, limit = 15) {
  return db
    .select()
    .from(procurementEvents)
    .where(eq(procurementEvents.leadId, leadId))
    .orderBy(desc(procurementEvents.createdAt))
    .limit(limit);
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export async function listProjects(studioId: string) {
  return db
    .select({
      leadId: leads.id,
      title: leads.title,
      client: clients.name,
      closedAt: leads.closedAt,
      wonValueAed: leads.wonValueAed,
      otherCostsFils: procurementProjects.otherCostsFils,
      budgetFils: procurementProjects.budgetFils,
      handoverDate: procurementProjects.handoverDate,
      started: sql<boolean>`${procurementProjects.leadId} is not null`,
    })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .leftJoin(procurementProjects, eq(procurementProjects.leadId, leads.id))
    .where(and(eq(leads.studioId, studioId), sql`(${leads.stage} = 'won' or ${procurementProjects.leadId} is not null)`))
    .orderBy(sql`${procurementProjects.handoverDate} asc nulls last`, desc(leads.closedAt));
}

export async function getOverview(studioId: string) {
  const [spent, projects, orders, rawItems, invoices, openRfqs] = await Promise.all([
    spentByJob(studioId),
    listProjects(studioId),
    listOrders(studioId),
    db.select().from(procurementItems).where(eq(procurementItems.studioId, studioId)),
    listInvoices(studioId),
    listRfqs(studioId, { open: true }),
  ]);
  const items = await itemsProgress(rawItems);
  const started = projects.filter((p) => p.started);
  const spend = await Promise.all(started.map((p) => committedNet(db, p.leadId)));
  const committed = new Map(started.map((p, i) => [p.leadId, spend[i]]));
  return { projects, orders, items, invoices, openRfqs, committed, spent };
}

/**
 * Ready-made things with a price and stock their supplier confirmed in the past two weeks. Nobody has to be asked:
 * they can be ordered now, when the price is within the budget.
 */
export async function readyToOrder(studioId: string, shelf: ReadonlySet<string>) {
  const since = new Date(Date.now() - 14 * 86_400_000), D = today();
  const rows = await db.select({ item: procurementItems, title: leads.title, p: products, s: { id: suppliers.id, name: suppliers.name, days: suppliers.leadTimeDays } }).from(procurementItems)
    .innerJoin(leads, eq(leads.id, procurementItems.leadId)).innerJoin(procurementProjects, eq(procurementProjects.leadId, leads.id)).innerJoin(products, eq(products.id, procurementItems.productId)).innerJoin(suppliers, eq(suppliers.id, products.supplierId))
    .where(and(eq(procurementItems.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt), eq(suppliers.status, "active"), or(isNull(suppliers.licenceExpiry), gte(suppliers.licenceExpiry, D)), inArray(products.supplierStatus, ["available", "order"]), gte(products.confirmedAt, since), gt(products.supplierPriceFils, 0)));
  if (!rows.length) return [];
  const left = new Map((await itemsProgress(rows.map((r) => r.item))).map((i) => [i.id, i]));
  const good = rows.flatMap(({ item, title, p, s }) => {
    const i = left.get(item.id)!, fils = priceNow(p, D)!;
    if (shelf.has(item.id) || i.stage !== "to_buy" || !(i.toOrder > 0) || makeOf(item) !== "ready" || !item.requiredOn || !sameUnit(item.unit, p.unit)) return [];
    if (item.budgetRateFils == null || fils > item.budgetRateFils || (p.supplierStatus === "available" && p.supplierQty != null && p.supplierQty < i.toOrder)) return [];
    const by = orderBy(item.requiredOn, p.supplierStatus === "order" ? (p.supplierDays ?? s.days ?? 0) : (s.days ?? 3))!;
    return by > addDays(D, 14) ? [] : [{ leadId: item.leadId, job: title, supplier: s, id: item.id, name: item.name, quantity: i.toOrder, fils, by, on: p.confirmedAt! }];
  });
  return [...Map.groupBy(good, (g) => `${g.leadId}|${g.supplier.id}`).values()].map((g) => ({ leadId: g[0].leadId, job: g[0].job, supplier: g[0].supplier, items: g, by: g.map((x) => x.by).sort()[0], totalFils: g.reduce((n, x) => n + lineTotal(x.quantity, x.fils), 0), on: new Date(Math.min(...g.map((x) => x.on.getTime()))) }));
}

/** Price requests that should go out now, one for each trade of each started job. `shelf`: what the store has already (`onShelf`), which nobody has to buy. */
export async function toRequest(studioId: string, shelf: ReadonlySet<string>, scored?: Awaited<ReturnType<typeof listSuppliers>>) {
  const rows = await db.select({ item: procurementItems, title: leads.title }).from(procurementItems).innerJoin(leads, eq(leads.id, procurementItems.leadId)).innerJoin(procurementProjects, eq(procurementProjects.leadId, leads.id)).where(and(eq(procurementItems.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt)));
  if (!rows.length) return [];
  const [every, all, direct] = await Promise.all([itemsProgress(rows.map((r) => r.item)), scored ?? listSuppliers(studioId), readyToOrder(studioId, shelf)]);
  // What can be ordered at a confirmed price needs no request.
  const has = new Set(direct.flatMap((d) => d.items.map((i) => i.id))), items = every.filter((i) => !has.has(i.id) && !shelf.has(i.id));
  return requestsFor(items, all.map((s) => ({ ...s, tier: s.rating.tier })), today()).map((r) => ({ ...r, job: rows.find((x) => x.item.leadId === r.leadId)!.title }));
}

// ---------------------------------------------------------------------------
// Quote requests
// ---------------------------------------------------------------------------

export async function listRfqs(studioId: string, filter: { leadId?: string; open?: boolean } = {}) {
  return db
    .select({
      id: rfqs.id,
      number: rfqs.number,
      title: rfqs.title,
      status: rfqs.status,
      dueOn: rfqs.dueOn,
      leadId: rfqs.leadId,
      job: leads.title,
      invited: sql<number>`count(${rfqQuotes.id})::int`,
      quoted: sql<number>`(count(*) filter (where ${rfqQuotes.status} = 'quoted'))::int`,
      lastAnswer: sql<string | null>`max(${rfqQuotes.submittedAt})`,
      answered: sql<number>`(count(*) filter (where ${rfqQuotes.status} <> 'invited'))::int`,
    })
    .from(rfqs)
    .innerJoin(leads, eq(leads.id, rfqs.leadId))
    .leftJoin(rfqQuotes, eq(rfqQuotes.rfqId, rfqs.id))
    .where(
      and(
        eq(rfqs.studioId, studioId),
        filter.leadId ? eq(rfqs.leadId, filter.leadId) : undefined,
        filter.open ? eq(rfqs.status, "open") : undefined,
      ),
    )
    .groupBy(rfqs.id, leads.title)
    .orderBy(desc(rfqs.createdAt));
}

export async function getRfq(studioId: string, id: string) {
  return isId(id) ? ((await getRfqs(studioId, [id])).get(id) ?? null) : null;
}
/** Several quote requests with everything in them, in one go. One by one, a hundred open requests is a slow first page. */
export async function getRfqs(studioId: string, ids: string[]) {
  const heads = ids.length ? await db.select({ rfq: rfqs, job: leads.title }).from(rfqs).innerJoin(leads, eq(leads.id, rfqs.leadId)).where(and(inArray(rfqs.id, ids), eq(rfqs.studioId, studioId))) : [];
  if (!heads.length) return new Map<string, never>() as Map<string, FullRfq>;
  const mine = heads.map((h) => h.rfq.id);
  const [items, quotes, lines, orders] = await Promise.all([
    db
      .select({ line: rfqItems, budgetRateFils: procurementItems.budgetRateFils, requiredOn: procurementItems.requiredOn })
      .from(rfqItems)
      .innerJoin(procurementItems, eq(procurementItems.id, rfqItems.itemId))
      .where(inArray(rfqItems.rfqId, mine))
      .orderBy(asc(rfqItems.name)),
    db
      .select({ quote: rfqQuotes, supplier: suppliers })
      .from(rfqQuotes)
      .innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId))
      .where(inArray(rfqQuotes.rfqId, mine))
      .orderBy(asc(suppliers.name)),
    db
      .select({ line: rfqQuoteLines })
      .from(rfqQuoteLines)
      .innerJoin(rfqQuotes, eq(rfqQuotes.id, rfqQuoteLines.quoteId))
      .where(inArray(rfqQuotes.rfqId, mine)),
    db
      .select({ id: purchaseOrders.id, number: purchaseOrders.number, status: purchaseOrders.status, rfqId: purchaseOrders.rfqId })
      .from(purchaseOrders)
      .where(inArray(purchaseOrders.rfqId, mine))
      .orderBy(asc(purchaseOrders.number)),
  ]);
  const itemsOf = Map.groupBy(items, (i) => i.line.rfqId), quotesOf = Map.groupBy(quotes, (q) => q.quote.rfqId), linesOf = Map.groupBy(lines, (l) => l.line.quoteId), ordersOf = Map.groupBy(orders, (o) => o.rfqId);
  return new Map(heads.map((row) => [row.rfq.id, {
    ...row,
    items: (itemsOf.get(row.rfq.id) ?? []).map((i) => ({ ...i.line, budgetRateFils: i.budgetRateFils, requiredOn: i.requiredOn })),
    quotes: (quotesOf.get(row.rfq.id) ?? []).map((q) => ({ ...q.quote, supplier: q.supplier, lines: (linesOf.get(q.quote.id) ?? []).map((l) => l.line) })),
    orders: (ordersOf.get(row.rfq.id) ?? []).map(({ id, number, status }) => ({ id, number, status })),
  }]));
}
type FullRfq = {
  rfq: typeof rfqs.$inferSelect; job: string; items: (typeof rfqItems.$inferSelect & Pick<ProcurementItem, "budgetRateFils" | "requiredOn">)[];
  quotes: (typeof rfqQuotes.$inferSelect & { supplier: typeof suppliers.$inferSelect; lines: (typeof rfqQuoteLines.$inferSelect)[] })[];
  orders: Pick<typeof purchaseOrders.$inferSelect, "id" | "number" | "status">[];
};

export async function getQuote(studioId: string, id: string) {
  if (!isId(id)) return null;
  const [ref] = await db
    .select({ rfqId: rfqQuotes.rfqId })
    .from(rfqQuotes)
    .innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId))
    .where(and(eq(rfqQuotes.id, id), eq(rfqs.studioId, studioId)));
  const full = ref && (await getRfq(studioId, ref.rfqId));
  const quote = full?.quotes.find((q) => q.id === id);
  return full && quote ? { ...full, quote } : null;
}

// ---------------------------------------------------------------------------
// Suppliers, invoices, prices
// ---------------------------------------------------------------------------

const suppliersOnce = cache(readSuppliers);
/** Asked for by many parts of the same page, so it is read once for each page. */
export const listSuppliers = async (studioId: string) => [...(await suppliersOnce(studioId))];
async function readSuppliers(studioId: string) {
  const [rows, orders, quotes, rejects] = await Promise.all([
    db.select().from(suppliers).where(eq(suppliers.studioId, studioId)).orderBy(asc(suppliers.name)),
    listOrders(studioId),
    db
      .select({ supplierId: rfqQuotes.supplierId, status: rfqQuotes.status, dueOn: rfqs.dueOn, rfqStatus: rfqs.status })
      .from(rfqQuotes)
      .innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId))
      .where(eq(rfqs.studioId, studioId)),
    db
      .select({
        poId: receipts.poId,
        accepted: sql<string>`sum(${receiptLines.accepted})`,
        rejected: sql<string>`sum(${receiptLines.rejected})`,
        last: sql<string>`(max(${receipts.receivedOn}) filter (where ${receiptLines.accepted} > 0))::text`,
      })
      .from(receiptLines)
      .innerJoin(receipts, eq(receipts.id, receiptLines.receiptId))
      .where(eq(receipts.studioId, studioId))
      .groupBy(receipts.poId),
  ]);
  const now = today(), ratings = await ratingsFor(studioId, rows, orders);
  const ordersBy = Map.groupBy(orders, (o) => o.supplierId), quotesBy = Map.groupBy(quotes, (q) => q.supplierId), came = new Map(rejects.map((r) => [r.poId, r]));
  return rows.map((s) => {
    const mine = (ordersBy.get(s.id) ?? []).filter((o) => [...LIVE, "closed"].includes(o.status));
    const got = (poId: string) => came.get(poId);
    // An order counts once it has fully arrived, was closed short, or its date has passed.
    const due = mine.filter((o) => o.expectedOn && (o.delivery === "full" || o.status === "closed" || o.expectedOn < now));
    const asked = (quotesBy.get(s.id) ?? []).filter(
      (q) => q.rfqStatus !== "cancelled" && (q.status !== "invited" || q.dueOn < now || q.rfqStatus !== "open"),
    );
    const rating = ratings.get(s.id)!;
    return {
      ...s,
      rating,
      orders: mine.length,
      spendFils: mine.reduce((t, o) => t + o.netFils, 0),
      // One score everywhere: the weighed one.
      score: { ...scorecard({
        dueOrders: due.length,
        onTimeOrders: due.filter((o) => o.delivery === "full" && got(o.id)!.last <= o.expectedOn!).length,
        acceptedQty: mine.reduce((t, o) => t + Number(got(o.id)?.accepted ?? 0), 0),
        rejectedQty: mine.reduce((t, o) => t + Number(got(o.id)?.rejected ?? 0), 0),
        rfqsClosed: asked.length,
        rfqsAnswered: asked.filter((q) => q.status !== "invited").length,
      }), overall: rating.points },
      licenceExpired: !!s.licenceExpiry && s.licenceExpiry < now,
    };
  });
}

export async function getSupplier(studioId: string, id: string) {
  if (!isId(id)) return null;
  return (await listSuppliers(studioId)).find((s) => s.id === id) ?? null;
}

/** Suppliers that can be used on a new request or order. */
export async function activeSuppliers(studioId: string) {
  return db
    .select({ id: suppliers.id, name: suppliers.name, trades: suppliers.trades })
    .from(suppliers)
    .where(and(eq(suppliers.studioId, studioId), eq(suppliers.status, "active")))
    .orderBy(asc(suppliers.name));
}

export async function listInvoices(studioId: string) {
  return db
    .select({
      id: supplierInvoices.id,
      invoiceNo: supplierInvoices.invoiceNo,
      status: supplierInvoices.status,
      createdAt: supplierInvoices.createdAt,
      invoicedOn: supplierInvoices.invoicedOn,
      dueOn: supplierInvoices.dueOn,
      netFils: supplierInvoices.netFils,
      vatFils: supplierInvoices.vatFils,
      poId: supplierInvoices.poId,
      poNumber: purchaseOrders.number,
      supplier: suppliers.name,
      job: leads.title,
    })
    .from(supplierInvoices)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, supplierInvoices.poId))
    .innerJoin(suppliers, eq(suppliers.id, supplierInvoices.supplierId))
    .innerJoin(leads, eq(leads.id, purchaseOrders.leadId))
    .where(and(eq(supplierInvoices.studioId, studioId), ne(supplierInvoices.status, "rejected")))
    .orderBy(sql`${supplierInvoices.dueOn} asc nulls last`, asc(supplierInvoices.createdAt));
}

/** What the studio has actually paid per item, newest first. */
export async function priceBook(studioId: string) {
  const rows = await db
    .select({
      name: poLines.name,
      unit: poLines.unit,
      rateFils: poLines.rateFils,
      supplier: suppliers.name,
      at: purchaseOrders.approvedAt,
      trade: procurementItems.trade,
    })
    .from(poLines)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(procurementItems, eq(procurementItems.id, poLines.itemId))
    .where(and(eq(purchaseOrders.studioId, studioId), inArray(purchaseOrders.status, COMMITTED)))
    .orderBy(desc(purchaseOrders.approvedAt));
  const book = new Map<string, { name: string; unit: string; trade: (typeof rows)[number]["trade"]; buys: typeof rows }>();
  for (const r of rows) {
    const key = `${r.name.trim().toLowerCase()}|${r.unit.toLowerCase()}`;
    const entry = book.get(key);
    if (entry) entry.buys.push(r);
    else book.set(key, { name: r.name, unit: r.unit, trade: r.trade, buys: [r] });
  }
  return [...book.values()]
    .map((e) => {
      const best = e.buys.reduce((a, b) => (b.rateFils < a.rateFils ? b : a));
      return { ...e, last: e.buys[0], previous: e.buys[1] ?? null, best };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Order lines not approved yet that cost more than the studio has paid before. */
export async function getPriceAlerts(studioId: string, poId?: string) {
  const line = {
    poId: purchaseOrders.id,
    number: purchaseOrders.number,
    name: poLines.name,
    unit: poLines.unit,
    quantity: poLines.quantity,
    rateFils: poLines.rateFils,
    supplier: suppliers.name,
  };
  const read = (committed: boolean) =>
    db
      .select(line)
      .from(poLines)
      .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
      .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
      .where(
        and(
          eq(purchaseOrders.studioId, studioId),
          committed
            ? // Rates older than a year say little about today's market.
              and(inArray(purchaseOrders.status, COMMITTED), sql`${purchaseOrders.approvedAt} > now() - interval '1 year'`)
            : inArray(purchaseOrders.status, ["draft", "pending_approval"]),
          !committed && poId ? eq(purchaseOrders.id, poId) : undefined,
        ),
      );
  const open = await read(false);
  if (open.length === 0) return [];
  const history = (await read(true)).map((h) => ({ ...h, key: itemKey(h.name, h.unit) }));
  return priceAlerts(open, history);
}

/** Per job: how much lower (or higher) ordered rates are than the budget rates. */
export async function buyingSavings(studioId: string) {
  const rows = await db
    .select({
      leadId: purchaseOrders.leadId,
      saved: sql<string>`sum(round(${poLines.quantity} * (${procurementItems.budgetRateFils} - ${poLines.rateFils})))`,
    })
    .from(poLines)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
    .innerJoin(procurementItems, eq(procurementItems.id, poLines.itemId))
    .where(
      and(
        eq(purchaseOrders.studioId, studioId),
        inArray(purchaseOrders.status, ["approved", "sent", "acknowledged"]),
        sql`${procurementItems.budgetRateFils} is not null`,
      ),
    )
    .groupBy(purchaseOrders.leadId);
  return new Map(rows.map((r) => [r.leadId, Number(r.saved)]));
}

/** Where the margin of every started job is heading, worst first. */
export function forecastJobs({ projects, items, committed, spent }: Awaited<ReturnType<typeof getOverview>>, minMarginPct: number) {
  const itemsOf = Map.groupBy(items, (i) => i.leadId);
  return projects
    .filter((p) => p.started)
    .map((p) => ({
      ...p,
      contractFils: (p.wonValueAed ?? 0) * 100,
      ...forecastJob({
        contractFils: (p.wonValueAed ?? 0) * 100,
        budgetFils: p.budgetFils ?? 0,
        committedFils: committed.get(p.leadId) ?? 0,
        otherCostsFils: p.otherCostsFils ?? 0,
        spent: spent.get(p.leadId),
        minMarginPct,
        items: (itemsOf.get(p.leadId) ?? []).map((i) => ({ left: Math.max(0, roundQty(i.needed - i.committed)), budgetRateFils: i.budgetRateFils })),
      }),
    }))
    .sort((a, b) => (a.marginPct ?? 999) - (b.marginPct ?? 999));
}
