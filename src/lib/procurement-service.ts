import "server-only";
import { askOwner, forOwner, voices } from "./authority";
import { marWarning, saidOf, sameCode } from "./papers";
import { asksFor, orderNotes, tellTeams } from "./order-check-service";
import { otherOffers } from "./spec-check";
import { nameKey, sameUnit, unitOf } from "./units";
import { randomBytes } from "node:crypto";
import { and, asc, count, eq, gt, isNotNull, isNull, ne, or, sql, desc } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { first, type Sent } from "./once";
import {
  docCounters,
  itemChanges,
  leads,
  memberships,
  poFiles,
  poLines,
  procurementEvents,
  procurementItems,
  procurementProjects,
  products,
  stockMoves,
  buildHours,
  builds,
  purchaseOrders,
  receiptLines,
  receipts,
  rfqAsks,
  rfqItems,
  rfqQuoteLines,
  rfqQuotes,
  rfqs,
  studioSettings,
  supplierInvoices,
  submittals,
  suppliers,
  type FileKind,
  type PoProgress,
  type PurchaseOrder,
  type Role,
  type Supplier,
  jobQuestions,
} from "@/db/schema";
import {
  COMMITTED,
  DEFAULT_VAT_PCT,
  LIVE,
  SPLIT_WINDOW_DAYS,
  PROGRESS_LABEL,
  addDays,
  approvalReasons,
  awardFlags,
  dayText,
  lineTotal,
  checkInvoice,
  dueFrom,
  matchInvoice,
  money,
  moneyShort,
  orderQuantity,
  orderTotals,
  qtyText,
  roundQty,
  today,
  type AwardQuote,
  type ImportedItem,
} from "./procurement";
import { auditBill } from "./audit";
import { FILE_KIND_LABEL, MAX_FILE_BYTES, SITE_FILE_KINDS, sniffType } from "./files";
import { hoursFils, jobShare } from "./workshop";
import { can, type Permission } from "./roles";
import { roomFor } from "./storage";

/**
 * Every write in the procurement module. Server actions and tests call these.
 * Each function checks the caller's role and that every id belongs to their
 * studio, and runs in one transaction with its audit entry.
 */

export type Actor = { studioId: string; userId: string; name: string; role: Role; /** Fitwise itself, with the rights of whoever switched it on. The history must not name that person. */ auto?: boolean; /** Colleagues whose leads they look after today. */ covers?: readonly string[] };
export const byWhom = (a: Actor) => (a.auto ? null : a.userId);
export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A problem the user can fix. The message is shown to them as is. */
export class ProcurementError extends Error {}

export function fail(message: string): never {
  throw new ProcurementError(message);
}

export function need(actor: Actor, permission: Permission) {
  if (!can(actor.role, permission)) fail("Your role can't do that");
}

export const newToken = () => randomBytes(24).toString("base64url");

type EventRef = { leadId?: string; rfqId?: string; poId?: string };
export async function record(tx: Tx, actor: Pick<Actor, "studioId" | "name" | "auto"> & { userId?: string }, ref: EventRef, body: string) {
  await tx
    .insert(procurementEvents)
    .values({ studioId: actor.studioId, userId: actor.auto ? null : (actor.userId ?? null), actor: actor.name, body, ...ref });
}

export async function nextNumber(tx: Tx, studioId: string, kind: "rfq" | "po" | "grn" | "qt" | "inv" | "cn" | "trip" | "gp") {
  const [row] = await tx
    .insert(docCounters)
    .values({ studioId, kind, last: 1 })
    .onConflictDoUpdate({ target: [docCounters.studioId, docCounters.kind], set: { last: sql`${docCounters.last} + 1` } })
    .returning({ last: docCounters.last });
  return `${kind.toUpperCase()}-${String(row.last).padStart(4, "0")}`;
}

/** Locks the project row, which serialises ordering and budget checks on a job. */
export async function lockProject(tx: Tx, studioId: string, leadId: string) {
  const [project] = await tx
    .select()
    .from(procurementProjects)
    .where(and(eq(procurementProjects.leadId, leadId), eq(procurementProjects.studioId, studioId)))
    .for("update");
  return project ?? fail("Project not found");
}

/**
 * Loads and locks an order. The project is locked first, everywhere, so two
 * people working on the same job can't deadlock.
 */
export async function lockPo(tx: Tx, studioId: string, poId: string) {
  const where = and(eq(purchaseOrders.id, poId), eq(purchaseOrders.studioId, studioId));
  const [ref] = await tx.select({ leadId: purchaseOrders.leadId }).from(purchaseOrders).where(where);
  if (!ref) fail("Order not found");
  const project = await lockProject(tx, studioId, ref.leadId);
  const [po] = await tx.select().from(purchaseOrders).where(where).for("update");
  return { po, project };
}

async function usableSupplier(tx: Tx, studioId: string, supplierId: string): Promise<Supplier> {
  const [s] = await tx
    .select()
    .from(suppliers)
    .where(and(eq(suppliers.id, supplierId), eq(suppliers.studioId, studioId)));
  if (!s) fail("Supplier not found");
  if (s.status !== "active") fail(`${s.name} is ${s.status === "blocked" ? "blocked" : "on hold"} and can't be used`);
  return s;
}

/** Accepted quantity per order line. */
export async function acceptedByLine(tx: Tx | typeof db, poIds: string[]) {
  if (poIds.length === 0) return new Map<string, number>();
  const rows = await tx
    .select({ lineId: receiptLines.poLineId, accepted: sql<string>`sum(${receiptLines.accepted})` })
    .from(receiptLines)
    .innerJoin(poLines, eq(poLines.id, receiptLines.poLineId))
    .where(inArray(poLines.poId, poIds))
    .groupBy(receiptLines.poLineId);
  return new Map(rows.map((r) => [r.lineId, Number(r.accepted)]));
}

/**
 * Quantity ordered, placed with suppliers and delivered, per schedule item.
 * Drafts count as ordered so the same item can't be put on two orders; a closed order counts only what
 * arrived, which frees the balance to be bought elsewhere.
 */
export async function itemProgress(tx: Tx | typeof db, itemIds: string[]) {
  const out = new Map(itemIds.map((id) => [id, { ordered: 0, committed: 0, placed: 0, delivered: 0, stock: 0, made: 0 }]));
  if (itemIds.length === 0) return out;
  const lines = await tx
    .select({
      id: poLines.id,
      itemId: poLines.itemId,
      quantity: poLines.quantity,
      status: purchaseOrders.status,
      poId: purchaseOrders.id,
    })
    .from(poLines)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
    .where(and(inArray(poLines.itemId, itemIds), ne(purchaseOrders.status, "cancelled")));
  const accepted = await acceptedByLine(tx, [...new Set(lines.map((l) => l.poId))]);
  for (const l of lines) {
    const p = out.get(l.itemId)!;
    const got = accepted.get(l.id) ?? 0;
    const counted = l.status === "closed" ? got : l.quantity;
    p.ordered = roundQty(p.ordered + counted);
    if (COMMITTED.includes(l.status)) p.committed = roundQty(p.committed + counted);
    if (l.status === "closed" || LIVE.includes(l.status)) p.placed = roundQty(p.placed + counted);
    p.delivered = roundQty(p.delivered + got);
  }
  // From the studio's own store: nothing left to buy or to wait for.
  const taken = await tx.select({ itemId: stockMoves.itemId, n: sql<string>`-sum(${stockMoves.quantity})` }).from(stockMoves).where(inArray(stockMoves.itemId, itemIds)).groupBy(stockMoves.itemId);
  for (const s of taken) {
    const p = out.get(s.itemId!)!, n = Math.max(0, roundQty(Number(s.n)));
    p.stock = n;
    for (const k of ["ordered", "committed", "placed", "delivered"] as const) p[k] = roundQty(p[k] + n);
  }
  // Made in the studio's own workshop: nothing to buy either. It is there once it is on site.
  const own = await tx.select({ itemId: builds.itemId, n: sql<string>`sum(${builds.quantity})`, out: sql<string>`coalesce(sum(${builds.quantity}) filter (where ${builds.stage} = 'out'), 0)` }).from(builds).where(and(inArray(builds.itemId, itemIds), ne(builds.stage, "stopped"))).groupBy(builds.itemId);
  for (const b of own) {
    const p = out.get(b.itemId)!, n = roundQty(Number(b.n));
    p.made = n;
    for (const k of ["ordered", "committed", "placed"] as const) p[k] = roundQty(p[k] + n);
    p.delivered = roundQty(p.delivered + Number(b.out));
  }
  return out;
}

/** What each job's own pieces add to its spending, besides what they took from the store. */
async function workshopByJob(tx: Tx | typeof db, leadIds: string[]) {
  const out = new Map<string, number>();
  const rows = await tx.select({ id: builds.id, leadId: builds.leadId, stage: builds.stage, plannedMinutes: builds.plannedMinutes, rateFils: builds.rateFils, plannedMaterialsFils: builds.plannedMaterialsFils }).from(builds).where(inArray(builds.leadId, leadIds));
  if (!rows.length) return out;
  const ids = rows.map((r) => r.id);
  const hours = Map.groupBy(await tx.select({ id: buildHours.buildId, minutes: buildHours.minutes, rateFils: buildHours.rateFils }).from(buildHours).where(inArray(buildHours.buildId, ids)), (h) => h.id);
  const taken = new Map((await tx.select({ id: stockMoves.buildId, n: sql<string>`-sum(${stockMoves.quantity} * coalesce(${stockMoves.costFils}, 0))` }).from(stockMoves).where(inArray(stockMoves.buildId, ids)).groupBy(stockMoves.buildId)).map((t) => [t.id!, Math.round(Number(t.n))]));
  for (const r of rows) out.set(r.leadId, (out.get(r.leadId) ?? 0) + jobShare({ ...r, labourFils: (hours.get(r.id) ?? []).reduce((s, h) => s + hoursFils(h.minutes, h.rateFils), 0), takenFils: taken.get(r.id) ?? 0 }));
  return out;
}

/** Net committed spend on a job. A closed order counts for what arrived or was billed, whichever is more. */
export const committedNet = async (tx: Tx | typeof db, leadId: string, exceptPoId?: string) => (await committedByJob(tx, [leadId], exceptPoId)).get(leadId)!;
/** The same for many jobs in one go. */
export async function committedByJob(tx: Tx | typeof db, leadIds: string[], exceptPoId?: string) {
  const out = new Map<string, number>(leadIds.map((id) => [id, 0]));
  if (!leadIds.length) return out;
  const pos = (await tx
    .select({ id: purchaseOrders.id, leadId: purchaseOrders.leadId, status: purchaseOrders.status, netFils: purchaseOrders.netFils, subtotalFils: purchaseOrders.subtotalFils })
    .from(purchaseOrders)
    .where(and(inArray(purchaseOrders.leadId, leadIds), inArray(purchaseOrders.status, COMMITTED)))).filter((p) => p.id !== exceptPoId);
  const closed = pos.filter((p) => p.status === "closed").map((p) => p.id);
  const received = await acceptedValue(tx, closed);
  const bills = closed.length ? await tx.select({ poId: supplierInvoices.poId, netFils: supplierInvoices.netFils }).from(supplierInvoices).where(and(inArray(supplierInvoices.poId, closed), inArray(supplierInvoices.status, ["approved", "paid"]))) : [];
  const billed = new Map<string, number>();
  for (const b of bills) billed.set(b.poId, (billed.get(b.poId) ?? 0) + b.netFils);
  // What came from the store was paid for once, and this job used it.
  const own = await tx.select({ id: stockMoves.leadId, n: sql<string | null>`-sum(${stockMoves.quantity} * ${stockMoves.costFils})` }).from(stockMoves).where(inArray(stockMoves.leadId, leadIds)).groupBy(stockMoves.leadId);
  for (const o of own) out.set(o.id!, Math.max(0, Math.round(Number(o.n ?? 0))));
  for (const [id, fils] of await workshopByJob(tx, leadIds)) out.set(id, out.get(id)! + fils);
  for (const p of pos) {
    const arrived = p.status !== "closed" ? p.netFils : p.subtotalFils ? Math.round((p.netFils * received.get(p.id)!) / p.subtotalFils) : 0;
    out.set(p.leadId, out.get(p.leadId)! + Math.max(arrived, p.status === "closed" ? (billed.get(p.id) ?? 0) : 0));
  }
  return out;
}

/** Value of goods accepted per order, at order rates. */
export async function acceptedValue(tx: Tx | typeof db, poIds: string[]) {
  const out = new Map<string, number>(poIds.map((id) => [id, 0]));
  if (poIds.length === 0) return out;
  const accepted = await acceptedByLine(tx, poIds);
  const lines = await tx.select().from(poLines).where(inArray(poLines.poId, poIds));
  for (const l of lines) out.set(l.poId, out.get(l.poId)! + lineTotal(accepted.get(l.id) ?? 0, l.rateFils));
  return out;
}

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

export type SupplierInput = Omit<typeof suppliers.$inferInsert, "id" | "studioId" | "createdAt">;

export async function saveSupplier(actor: Actor, id: string | null, input: SupplierInput) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const [clash] = await tx
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(and(eq(suppliers.studioId, actor.studioId), sql`lower(${suppliers.name}) = lower(${input.name})`));
    if (clash && clash.id !== id) fail("You already have a supplier with this name");
    if (!id) {
      const [s] = await tx
        .insert(suppliers)
        .values({ ...input, studioId: actor.studioId })
        .returning({ id: suppliers.id });
      await record(tx, actor, {}, `Added supplier ${input.name}`);
      return s.id;
    }
    const where = and(eq(suppliers.id, id), eq(suppliers.studioId, actor.studioId));
    const [before] = await tx.select().from(suppliers).where(where).for("update");
    if (!before) fail("Supplier not found");
    // Releasing a blocked supplier is a spending control, so it needs an approver.
    if (before.status === "blocked" && input.status !== "blocked") need(actor, "approve_spend");
    await tx.update(suppliers).set(input).where(where);
    const status = before.status !== input.status ? ` (status: ${before.status} → ${input.status})` : "";
    await record(tx, actor, {}, `Updated supplier ${input.name}${status}`);
    return id;
  });
}

// ---------------------------------------------------------------------------
// Project set-up and material schedule
// ---------------------------------------------------------------------------

export type ProjectInput = Omit<typeof procurementProjects.$inferInsert, "leadId" | "studioId" | "createdAt">;

export async function saveProject(actor: Actor, leadId: string, input: ProjectInput) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const [lead] = await tx
      .select({ stage: leads.stage })
      .from(leads)
      .where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId)));
    if (!lead) fail("Project not found");
    const [existing] = await tx
      .select()
      .from(procurementProjects)
      .where(eq(procurementProjects.leadId, leadId))
      .for("update");
    if (!existing) {
      if (lead.stage !== "won") fail("Mark the lead as won before you start buying for it");
      await tx.insert(procurementProjects).values({ leadId, studioId: actor.studioId, ...input });
      await record(tx, actor, { leadId }, `Started procurement with a budget of ${money(input.budgetFils ?? 0)}`);
      return;
    }
    // The budget is what triggers approval, so only an approver may move it.
    if (input.otherCostsFils != null && existing.otherCostsFils !== input.otherCostsFils && !can(actor.role, "approve_spend"))
      fail("Only an owner or sales manager can change the other costs");
    if (existing.budgetFils !== input.budgetFils && !can(actor.role, "approve_spend"))
      fail("Only an owner or sales manager can change the procurement budget");
    await tx.update(procurementProjects).set(input).where(eq(procurementProjects.leadId, leadId));
    const change =
      existing.budgetFils !== input.budgetFils
        ? `Changed the budget from ${money(existing.budgetFils)} to ${money(input.budgetFils ?? 0)}`
        : "Updated project details";
    await record(tx, actor, { leadId }, change);
  });
}

export type ItemInput = ImportedItem & { wastagePct: number; /** Taken from the library. */ productId?: string | null };

/** Finds the catalogue product each thing on the schedule is. Only when exactly one has that name and unit. */
export async function linkItems(tx: Tx, studioId: string, leadId?: string) {
  const open = await tx.select({ id: procurementItems.id, name: procurementItems.name, unit: procurementItems.unit }).from(procurementItems).where(and(eq(procurementItems.studioId, studioId), isNull(procurementItems.productId), leadId ? eq(procurementItems.leadId, leadId) : undefined));
  if (!open.length) return 0;
  const words = [...new Set(open.flatMap((i) => [i.name.trim().toLowerCase(), nameKey(i.name)]))];
  const key = sql`regexp_replace(regexp_replace(lower(${products.name}), '([0-9])\\s*[x×*]\\s*(?=[0-9])', '\\1x', 'g'), '[^[:alnum:].]+', ' ', 'g')`;
  const found = await tx.select({ id: products.id, name: products.name, unit: products.unit, stocked: sql<boolean>`${products.reorderAt} is not null` }).from(products).where(and(eq(products.studioId, studioId), products.active, eq(products.labour, false), or(inArray(sql`lower(${products.name})`, words), inArray(sql`trim(${key})`, words))));
  let n = 0;
  for (const i of open) {
    const fit = found.filter((p) => nameKey(p.name) === nameKey(i.name) && sameUnit(p.unit, i.unit)), kept = fit.filter((p) => p.stocked), one = fit.length === 1 ? fit[0] : kept.length === 1 ? kept[0] : null;
    if (one) { await tx.update(procurementItems).set({ productId: one.id }).where(eq(procurementItems.id, i.id)); n++; }
  }
  return n;
}

export async function addItems(actor: Actor, leadId: string, items: ItemInput[]) {
  need(actor, "manage_procurement");
  if (items.length === 0) fail("Add at least one item");
  await db.transaction(async (tx) => {
    await lockProject(tx, actor.studioId, leadId);
    const picked = items.flatMap((i) => i.productId ?? []);
    const ours = new Set(picked.length ? (await tx.select({ id: products.id }).from(products).where(and(eq(products.studioId, actor.studioId), inArray(products.id, picked)))).map((p) => p.id) : []);
    await tx
      .insert(procurementItems)
      .values(items.map((i) => ({ ...i, productId: i.productId && ours.has(i.productId) ? i.productId : null, unit: unitOf(i.unit), leadId, studioId: actor.studioId, createdById: actor.userId })));
    await linkItems(tx, actor.studioId, leadId);
    await record(
      tx,
      actor,
      { leadId },
      items.length === 1 ? `Added ${items[0].name} to the schedule` : `Added ${items.length} items to the schedule`,
    );
  });
}

export async function itemForChange(tx: Tx, actor: Actor, itemId: string) {
  const [ref] = await tx
    .select({ leadId: procurementItems.leadId })
    .from(procurementItems)
    .where(and(eq(procurementItems.id, itemId), eq(procurementItems.studioId, actor.studioId)));
  if (!ref) fail("Item not found");
  await lockProject(tx, actor.studioId, ref.leadId);
  const [item] = await tx.select().from(procurementItems).where(eq(procurementItems.id, itemId));
  return item ?? fail("Item not found");
}

/** How far buying has come for an item: only on the list, suppliers were asked, or it is on an order. */
export async function stageOf(tx: Tx | typeof db, itemId: string): Promise<"planned" | "asked" | "ordered"> {
  const [po] = await tx.select({ id: poLines.id }).from(poLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId)).where(and(eq(poLines.itemId, itemId), ne(purchaseOrders.status, "cancelled"))).limit(1);
  if (po) return "ordered";
  const [own] = await tx.select({ id: builds.id }).from(builds).where(and(eq(builds.itemId, itemId), ne(builds.stage, "stopped"))).limit(1);
  if (own) return "ordered";
  const [asked] = await tx.select({ id: rfqItems.id }).from(rfqItems).innerJoin(rfqs, eq(rfqs.id, rfqItems.rfqId)).where(and(eq(rfqItems.itemId, itemId), ne(rfqs.status, "cancelled"))).limit(1);
  return asked ? "asked" : "planned";
}
/** Keeps what was changed. Once suppliers know the item, everyone who works with it is told. */
export async function keepChange(tx: Tx, actor: Actor, item: { id: string; leadId: string; name: string }, was: string, now: string, why: string | null) {
  if (was === now) return;
  const stage = await stageOf(tx, item.id);
  await tx.insert(itemChanges).values({ studioId: actor.studioId, leadId: item.leadId, itemId: item.id, stage, was: was.slice(0, 1000), now: now.slice(0, 1000), why, userId: actor.userId || null, byName: actor.name });
  if (stage !== "planned") await tellTeams(tx, actor, item, stage, was, now, why);
}
export const itemLine = (i: { name: string; spec: string | null; unit: string; quantity: number; wastagePct: number }) => `${itemWords(i)}, ${qtyText(orderQuantity(i), i.unit)}`;

export async function updateItem(actor: Actor, itemId: string, input: ItemInput, /** Why it changes. Null: the form asked and nobody wrote it. */ why?: string | null) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const item = await itemForChange(tx, actor, itemId);
    const { ordered } = (await itemProgress(tx, [itemId])).get(itemId)!;
    input = { ...input, unit: sameUnit(input.unit, item.unit) ? item.unit : unitOf(input.unit) };
    if (ordered > 0 && input.unit !== item.unit) fail("The unit can't change once the item is on an order");
    if (orderQuantity(input) < ordered)
      fail(`${qtyText(ordered, item.unit)} is already on order, from your store or being made, so the quantity can't go below that`);
    const before = itemLine(item), after = itemLine(input);
    if (before !== after && why === null && (await stageOf(tx, itemId)) !== "planned") fail("Say why it changes. Suppliers know this item already, and everyone who works with it is told.");
    await tx.update(procurementItems).set({ ...input, ...(input.name !== item.name || input.unit !== item.unit ? { productId: null } : {}) }).where(eq(procurementItems.id, itemId));
    if (input.name !== item.name || input.unit !== item.unit) await linkItems(tx, actor.studioId, item.leadId);
    const change =
      item.quantity !== input.quantity || item.wastagePct !== input.wastagePct
        ? `: quantity ${qtyText(orderQuantity(item), item.unit)} → ${qtyText(orderQuantity(input), input.unit)}`
        : "";
    await record(tx, actor, { leadId: item.leadId }, `Updated ${input.name}${change}`);
    await keepChange(tx, actor, { ...item, name: input.name }, before, after, why ?? null);
    return item.leadId;
  });
}

export async function deleteItem(actor: Actor, itemId: string) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const item = await itemForChange(tx, actor, itemId);
    const [onRfq] = await tx.select({ id: rfqItems.id }).from(rfqItems).where(eq(rfqItems.itemId, itemId)).limit(1);
    const [onPo] = await tx.select({ id: poLines.id }).from(poLines).where(eq(poLines.itemId, itemId)).limit(1);
    if ((await itemProgress(tx, [itemId])).get(itemId)!.stock > 0) fail("Put back what came from your store first");
    const [own] = await tx.select({ id: builds.id }).from(builds).where(eq(builds.itemId, itemId)).limit(1);
    if (own) fail("This is on the workshop's list, so it has to stay on the schedule");
    if (onRfq || onPo) fail("This item is on a quote request or order, so it has to stay on the schedule");
    await tx.delete(procurementItems).where(eq(procurementItems.id, itemId));
    await record(tx, actor, { leadId: item.leadId }, `Removed ${item.name} from the schedule`);
    return item.leadId;
  });
}

/** Items on one job with the quantity still to order. */
async function itemsToBuy(tx: Tx, leadId: string, itemIds: string[]) {
  const ids = [...new Set(itemIds)];
  if (ids.length === 0) fail("Select at least one item");
  const items = await tx
    .select()
    .from(procurementItems)
    .where(and(inArray(procurementItems.id, ids), eq(procurementItems.leadId, leadId)))
    .orderBy(asc(procurementItems.createdAt), asc(procurementItems.name));
  if (items.length !== ids.length) fail("Some of these items are no longer on the schedule");
  const progress = await itemProgress(tx, ids);
  return items.map((item) => ({ item, left: roundQty(orderQuantity(item) - progress.get(item.id)!.ordered) }));
}

// ---------------------------------------------------------------------------
// Quote requests
// ---------------------------------------------------------------------------

export async function createRfq(
  actor: Actor,
  leadId: string,
  input: { title: string; dueOn: string; notes: string | null; itemIds: string[]; supplierIds: string[]; /** Refuse items that suppliers are being asked about already. */ once?: boolean },
) {
  need(actor, "manage_procurement");
  if (input.supplierIds.length === 0) fail("Choose at least one supplier");
  if (input.dueOn < today()) fail("The quote deadline has already passed");
  return db.transaction(async (tx) => {
    await lockProject(tx, actor.studioId, leadId);
    if (input.once) {
      const [asked] = await tx.select({ number: rfqs.number }).from(rfqItems).innerJoin(rfqs, eq(rfqs.id, rfqItems.rfqId)).where(and(eq(rfqs.leadId, leadId), eq(rfqs.status, "open"), inArray(rfqItems.itemId, input.itemIds))).limit(1);
      if (asked) fail(`${asked.number} asks for this already`);
    }
    const items = await itemsToBuy(tx, leadId, input.itemIds);
    const done = items.find((i) => i.left <= 0);
    if (done) fail(`${done.item.name} is already fully ordered`);
    const supplierIds = [...new Set(input.supplierIds)];
    const chosen: Supplier[] = [];
    for (const id of supplierIds) chosen.push(await usableSupplier(tx, actor.studioId, id));
    // What nobody wrote down, each supplier writes with their price. That is their word on it.
    const asks = await asksFor(tx, actor.studioId, items.map((i) => i.item));
    const number = await nextNumber(tx, actor.studioId, "rfq");
    const [rfq] = await tx
      .insert(rfqs)
      .values({
        studioId: actor.studioId,
        leadId,
        number,
        title: input.title,
        dueOn: input.dueOn,
        notes: input.notes,
        createdById: actor.userId,
      })
      .returning({ id: rfqs.id });
    await tx.insert(rfqItems).values(
      items.map(({ item, left }) => ({
        rfqId: rfq.id,
        itemId: item.id,
        name: item.name,
        spec: item.spec,
        unit: item.unit,
        quantity: left,
        asks: asks.get(item.id) ?? [],
      })),
    );
    await tx.insert(rfqQuotes).values(supplierIds.map((supplierId) => ({ rfqId: rfq.id, supplierId, token: newToken() })));
    await record(
      tx,
      actor,
      { leadId, rfqId: rfq.id },
      `Raised ${number} for ${items.length} item${items.length === 1 ? "" : "s"} to ${chosen.map((s) => s.name).join(", ")}`,
    );
    return rfq.id;
  });
}

export async function lockRfq(tx: Tx, studioId: string, rfqId: string) {
  const where = and(eq(rfqs.id, rfqId), eq(rfqs.studioId, studioId));
  const [ref] = await tx.select({ leadId: rfqs.leadId }).from(rfqs).where(where);
  if (!ref) fail("Quote request not found");
  const project = await lockProject(tx, studioId, ref.leadId);
  const [rfq] = await tx.select().from(rfqs).where(where).for("update");
  return { rfq, project };
}

export async function inviteToRfq(actor: Actor, rfqId: string, supplierId: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { rfq } = await lockRfq(tx, actor.studioId, rfqId);
    if (rfq.status !== "open") fail("This quote request is closed");
    const supplier = await usableSupplier(tx, actor.studioId, supplierId);
    const added = await tx
      .insert(rfqQuotes)
      .values({ rfqId, supplierId, token: newToken() })
      .onConflictDoNothing()
      .returning({ id: rfqQuotes.id });
    if (added.length === 0) fail(`${supplier.name} is already on this request`);
    await record(tx, actor, { leadId: rfq.leadId, rfqId }, `Added ${supplier.name} to ${rfq.number}`);
  });
}

export async function cancelRfq(actor: Actor, rfqId: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { rfq } = await lockRfq(tx, actor.studioId, rfqId);
    if (rfq.status !== "open") fail("This quote request is already closed");
    await tx.update(rfqs).set({ status: "cancelled" }).where(eq(rfqs.id, rfqId));
    await record(tx, actor, { leadId: rfq.leadId, rfqId }, `Cancelled ${rfq.number}`);
  });
}

export type QuoteInput = {
  /** rfqItemId → rate in fils */
  rates: Record<string, number>;
  lineNotes: Record<string, string>;
  deliveryFils: number;
  leadTimeDays: number | null;
  validUntil: string | null;
  paymentTerms: string | null;
  note: string | null;
};

async function writeQuote(tx: Tx, quoteId: string, rfqId: string, input: QuoteInput) {
  const items = await tx.select({ id: rfqItems.id }).from(rfqItems).where(eq(rfqItems.rfqId, rfqId));
  const lines = items
    .filter((i) => input.rates[i.id] > 0)
    .map((i) => ({ quoteId, rfqItemId: i.id, rateFils: input.rates[i.id], note: input.lineNotes[i.id] || null }));
  if (lines.length === 0) fail("Enter a rate for at least one item");
  await tx.delete(rfqQuoteLines).where(eq(rfqQuoteLines.quoteId, quoteId));
  await tx.insert(rfqQuoteLines).values(lines);
  // A new quote is also the answer to a price that was being talked about.
  for (const a of await tx.select().from(rfqAsks).where(and(eq(rfqAsks.quoteId, quoteId), isNull(rfqAsks.answeredAt))))
    await tx.update(rfqAsks).set({ answeredAt: new Date(), answerFils: lines.find((l) => l.rfqItemId === a.rfqItemId)?.rateFils ?? a.rateFils }).where(eq(rfqAsks.id, a.id));
  await tx
    .update(rfqQuotes)
    .set({
      status: "quoted",
      submittedAt: new Date(),
      deliveryFils: input.deliveryFils,
      leadTimeDays: input.leadTimeDays,
      validUntil: input.validUntil,
      paymentTerms: input.paymentTerms,
      note: input.note,
    })
    .where(eq(rfqQuotes.id, quoteId));
}

/** The studio types in a quote that arrived by phone, email or WhatsApp. */
export async function enterQuote(actor: Actor, quoteId: string, input: QuoteInput) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const [ref] = await tx
      .select({ rfqId: rfqQuotes.rfqId, supplier: suppliers.name })
      .from(rfqQuotes)
      .innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId))
      .where(and(eq(rfqQuotes.id, quoteId), eq(suppliers.studioId, actor.studioId)));
    if (!ref) fail("Quote not found");
    const { rfq } = await lockRfq(tx, actor.studioId, ref.rfqId);
    if (rfq.status !== "open") fail("This quote request is closed");
    await writeQuote(tx, quoteId, rfq.id, input);
    await record(tx, actor, { leadId: rfq.leadId, rfqId: rfq.id }, `Entered ${ref.supplier}'s quote on ${rfq.number}`);
    return rfq.id;
  });
}

/** The supplier answers through their private link: a quote, or null to decline. */
export async function submitQuoteByToken(token: string, input: QuoteInput | null) {
  await db.transaction(async (tx) => {
    const [ref] = await tx
      .select({ quoteId: rfqQuotes.id, rfqId: rfqQuotes.rfqId, name: suppliers.name, studioId: suppliers.studioId })
      .from(rfqQuotes)
      .innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId))
      .where(eq(rfqQuotes.token, token));
    if (!ref) fail("This link is not valid");
    const { rfq } = await lockRfq(tx, ref.studioId, ref.rfqId);
    if (rfq.status !== "open" || rfq.dueOn < today()) fail("This quote request has closed");
    if (input) await writeQuote(tx, ref.quoteId, rfq.id, input);
    else {
      await tx.delete(rfqQuoteLines).where(eq(rfqQuoteLines.quoteId, ref.quoteId));
      await tx
        .update(rfqQuotes)
        .set({ status: "declined", submittedAt: new Date() })
        .where(eq(rfqQuotes.id, ref.quoteId));
    }
    await record(
      tx,
      { studioId: ref.studioId, name: ref.name },
      { leadId: rfq.leadId, rfqId: rfq.id },
      input ? `Submitted a quote for ${rfq.number}` : `Declined to quote for ${rfq.number}`,
    );
  });
}

/** Turns the chosen quote lines into one draft order per supplier. */
export async function awardRfq(actor: Actor, rfqId: string, picks: Record<string, string>, reason: string | null) {
  need(actor, "manage_procurement");
  if (Object.keys(picks).length === 0) fail("Choose a supplier for at least one item");
  return db.transaction(async (tx) => {
    const { rfq, project } = await lockRfq(tx, actor.studioId, rfqId);
    if (rfq.status !== "open") fail("This quote request is already closed");
    const items = await tx.select().from(rfqItems).where(eq(rfqItems.rfqId, rfqId));
    const quotes = await tx
      .select()
      .from(rfqQuotes)
      .where(and(eq(rfqQuotes.rfqId, rfqId), eq(rfqQuotes.status, "quoted")));
    const lines = quotes.length
      ? await tx.select().from(rfqQuoteLines).where(inArray(rfqQuoteLines.quoteId, quotes.map((q) => q.id)))
      : [];
    const compared: AwardQuote[] = quotes.map((q) => ({
      id: q.id,
      validUntil: q.validUntil,
      rates: Object.fromEntries(lines.filter((l) => l.quoteId === q.id).map((l) => [l.rfqItemId, l.rateFils])),
      other: otherOffers(items, lines.filter((l) => l.quoteId === q.id)),
    }));
    for (const [itemId, quoteId] of Object.entries(picks)) {
      if (!items.some((i) => i.id === itemId)) fail("Some of these items are no longer on the request");
      if (!compared.find((q) => q.id === quoteId)?.rates[itemId]) fail("A chosen supplier didn't price that item");
    }
    const [settings] = await tx.select().from(studioSettings).where(eq(studioSettings.studioId, actor.studioId));
    const flags = awardFlags(picks, compared, settings?.minQuotes ?? 3, today());
    if (flags.length && !reason) fail(`Add a reason for this award: ${flags.join("; ")}`);

    const left = new Map(
      (await itemsToBuy(tx, rfq.leadId, items.filter((i) => picks[i.id]).map((i) => i.itemId))).map((i) => [i.item.id, i.left]),
    );
    const poIds: string[] = [];
    for (const quote of quotes) {
      const won = items.filter((i) => picks[i.id] === quote.id);
      if (won.length === 0) continue;
      const supplier = await usableSupplier(tx, actor.studioId, quote.supplierId);
      const rates = compared.find((q) => q.id === quote.id)!.rates;
      const over = won.find((i) => i.quantity > left.get(i.itemId)!);
      if (over) fail(`${over.name} has been ordered or reduced since this request went out, so raise a new request for it`);
      poIds.push(
        await insertPo(tx, actor, {
          leadId: rfq.leadId,
          supplier,
          rfqId,
          lines: won.map((i) => ({ ...i, rateFils: rates[i.id], confirmed: lines.find((l) => l.quoteId === quote.id && l.rfqItemId === i.id)?.note?.trim() || null })),
          deliveryFils: quote.deliveryFils,
          paymentTerms: quote.paymentTerms ?? supplier.paymentTerms,
          leadTimeDays: quote.leadTimeDays ?? supplier.leadTimeDays,
          deliveryAddress: project.siteAddress,
          notes: null,
          from: rfq.number,
        }),
      );
    }
    await tx.update(rfqs).set({ status: "awarded", awardReason: reason }).where(eq(rfqs.id, rfqId));
    await record(
      tx,
      actor,
      { leadId: rfq.leadId, rfqId },
      `Awarded ${rfq.number}${flags.length ? ` although ${flags.join("; ")}. Reason: ${reason}` : ""}`,
    );
    return poIds;
  });
}

// ---------------------------------------------------------------------------
// Purchase orders
// ---------------------------------------------------------------------------

type NewPo = {
  leadId: string;
  supplier: Supplier;
  rfqId: string | null;
  lines: { itemId: string; name: string; spec: string | null; unit: string; quantity: number; rateFils: number; confirmed?: string | null }[];
  deliveryFils: number;
  paymentTerms: string | null;
  leadTimeDays: number | null;
  deliveryAddress: string | null;
  notes: string | null;
  from: string | null;
};

async function insertPo(tx: Tx, actor: Actor, p: NewPo) {
  const number = await nextNumber(tx, actor.studioId, "po");
  const vatPct = p.supplier.trn ? DEFAULT_VAT_PCT : 0;
  const totals = orderTotals({ lines: p.lines, discountFils: 0, deliveryFils: p.deliveryFils, vatPct });
  const [po] = await tx
    .insert(purchaseOrders)
    .values({
      studioId: actor.studioId,
      leadId: p.leadId,
      supplierId: p.supplier.id,
      rfqId: p.rfqId,
      number,
      token: newToken(),
      vatPct,
      ...totals,
      deliveryFils: p.deliveryFils,
      advancePct: p.supplier.advancePct,
      paymentTerms: p.paymentTerms,
      deliveryAddress: p.deliveryAddress,
      notes: p.notes,
      expectedOn: p.leadTimeDays != null ? addDays(today(), p.leadTimeDays) : null,
      createdById: actor.userId,
    })
    .returning({ id: purchaseOrders.id });
  await tx.insert(poLines).values(
    p.lines.map((l, position) => ({
      poId: po.id,
      itemId: l.itemId,
      position,
      name: l.name,
      spec: l.spec,
      unit: l.unit,
      quantity: l.quantity,
      rateFils: l.rateFils,
      confirmed: l.confirmed ?? null,
    })),
  );
  await record(
    tx,
    actor,
    { leadId: p.leadId, poId: po.id, ...(p.rfqId ? { rfqId: p.rfqId } : {}) },
    `Created ${number} for ${p.supplier.name}${p.from ? ` from ${p.from}` : " without a quote request"}`,
  );
  return po.id;
}

/** A draft order straight to one supplier, starting from the budget rates. */
export async function createDirectPo(actor: Actor, leadId: string, supplierId: string, itemIds: string[], /** Prices the supplier gave, by item. */ rates?: Record<string, number>) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const project = await lockProject(tx, actor.studioId, leadId);
    const supplier = await usableSupplier(tx, actor.studioId, supplierId);
    const items = await itemsToBuy(tx, leadId, itemIds);
    const done = items.find((i) => i.left <= 0);
    if (done) fail(`${done.item.name} is already fully ordered`);
    return insertPo(tx, actor, {
      leadId,
      supplier,
      rfqId: null,
      lines: items.map(({ item, left }) => ({
        itemId: item.id,
        name: item.name,
        spec: item.spec,
        unit: item.unit,
        quantity: left,
        rateFils: rates?.[item.id] ?? item.budgetRateFils ?? 0,
      })),
      deliveryFils: 0,
      paymentTerms: supplier.paymentTerms,
      leadTimeDays: supplier.leadTimeDays,
      deliveryAddress: project.siteAddress,
      notes: null,
      from: rates ? "their live price" : null,
    });
  });
}

export type PoDraftInput = {
  /** poLineId → values. A line left out is removed from the order. */
  lines: Record<string, { quantity: number; rateFils: number }>;
  discountFils: number;
  deliveryFils: number;
  advancePct: number;
  expectedOn: string | null;
  paymentTerms: string | null;
  deliveryAddress: string | null;
  notes: string | null;
  /** Why this supplier, when nobody else was asked. */
  singleReason?: string | null;
};

export async function updateDraftPo(actor: Actor, poId: string, input: PoDraftInput) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    if (po.status !== "draft") fail("Only a draft order can be edited");
    const lines = await tx.select().from(poLines).where(eq(poLines.poId, poId));
    const kept = lines.filter((l) => input.lines[l.id]);
    if (kept.length === 0) fail("An order needs at least one line. Cancel it instead.");
    const left = new Map((await itemsToBuy(tx, po.leadId, kept.map((l) => l.itemId))).map((i) => [i.item.id, i.left]));
    for (const l of kept) {
      const next = input.lines[l.id];
      const max = roundQty(left.get(l.itemId)! + l.quantity);
      if (next.quantity > max) fail(`The schedule only needs ${qtyText(max, l.unit)} of ${l.name}. Raise it there first.`);
    }
    const totals = orderTotals({
      lines: kept.map((l) => input.lines[l.id]),
      discountFils: input.discountFils,
      deliveryFils: input.deliveryFils,
      vatPct: po.vatPct,
    });
    if (input.discountFils > totals.subtotalFils) fail("The discount is more than the goods are worth");
    const removed = lines.filter((l) => !input.lines[l.id]).map((l) => l.id);
    if (removed.length) await tx.delete(poLines).where(inArray(poLines.id, removed));
    for (const l of kept) await tx.update(poLines).set(input.lines[l.id]).where(eq(poLines.id, l.id));
    const { lines: _lines, ...header } = input;
    void _lines;
    await tx.update(purchaseOrders).set({ ...header, ...totals }).where(eq(purchaseOrders.id, poId));
    await record(tx, actor, { leadId: po.leadId, poId }, `Edited ${po.number}, now ${money(totals.netFils)} before VAT`);
  });
}

/** Submits a draft. It is approved on the spot unless a spending rule applies. */
export async function submitPo(actor: Actor, poId: string) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const { po, project } = await lockPo(tx, actor.studioId, poId);
    if (po.status !== "draft") fail("This order was already submitted");
    const supplier = await usableSupplier(tx, actor.studioId, po.supplierId);
    const lines = await tx.select().from(poLines).where(eq(poLines.poId, poId));
    // One piece to look at first often costs nothing, and is still written down as an order.
    const samples = new Set((await tx.select({ id: procurementItems.id }).from(procurementItems).where(and(inArray(procurementItems.id, lines.map((l) => l.itemId)), isNotNull(procurementItems.mockupOf)))).map((i) => i.id));
    const unpriced = lines.find((l) => l.rateFils <= 0 && !samples.has(l.itemId));
    if (unpriced) fail(`Enter a rate for ${unpriced.name}`);
    if (!po.expectedOn) fail("Set the delivery date you need");
    // The last word of the client on each material counts: a yes to the second choice settles a no to the first.
    const asked = await tx.selectDistinctOn([jobQuestions.itemId], { title: jobQuestions.title, status: jobQuestions.status }).from(jobQuestions).where(and(inArray(jobQuestions.itemId, lines.map((l) => l.itemId)), ne(jobQuestions.status, "withdrawn"),
      // A no to something that was delivered by mistake leaves the first yes standing.
      sql`(${jobQuestions.status} = 'approved' or not exists (select 1 from ${receiptLines} where ${receiptLines.questionId} = ${jobQuestions.id}))`)).orderBy(jobQuestions.itemId, desc(jobQuestions.no));
    const held = asked.find((q) => q.status !== "approved");
    if (held) fail(held.status === "sent" ? `The client hasn't approved "${held.title}" yet` : `The client said no to "${held.title}"`);
    const [settings] = await tx.select().from(studioSettings).where(eq(studioSettings.studioId, actor.studioId));
    const recent = await tx
      .select({ netFils: purchaseOrders.netFils, alone: sql<boolean>`${purchaseOrders.approvedById} is null`, big: purchaseOrders.ownerSays })
      .from(purchaseOrders)
      .where(
        and(
          eq(purchaseOrders.leadId, po.leadId),
          eq(purchaseOrders.supplierId, po.supplierId),
          ne(purchaseOrders.id, poId),
          inArray(purchaseOrders.status, COMMITTED),
          gt(purchaseOrders.approvedAt, new Date(Date.now() - SPLIT_WINDOW_DAYS * 86_400_000)),
        ),
      );
    const reasons = approvalReasons({
      recentAutoFils: recent.filter((r) => r.alone).reduce((s, r) => s + r.netFils, 0),
      netFils: po.netFils,
      limitFils: (settings?.poApprovalLimitAed ?? 10_000) * 100,
      budgetFils: project.budgetFils,
      committedFils: await committedNet(tx, po.leadId, poId),
      licenceExpiry: supplier.licenceExpiry,
      todayDay: today(),
    });
    const yes = await approvedOf(tx, lines.map((l) => l.itemId));
    for (const l of lines) {
      const as = yes.get(l.itemId)?.approvedAs;
      if (as && as.toLowerCase() !== itemWords(l).toLowerCase()) reasons.push(`${l.name} was changed after the client approved it. They said yes to: ${as.slice(0, 200)}`);
    }
    const asks = await tx.select().from(submittals).where(inArray(submittals.itemId, lines.map((l) => l.itemId)));
    const said = asks.length ? new Map((await tx.select().from(procurementItems).where(inArray(procurementItems.id, asks.map((s) => s.itemId!)))).map((i) => [i.id, saidOf(i)])) : new Map<string, string>();
    reasons.push(...asks.flatMap((s) => marWarning(s, said.get(s.itemId!)) ?? []));
    reasons.push(...(await orderNotes(tx, po, lines)));
    // Several orders in a row to one supplier count as one, or a large purchase could pass in pieces.
    // Those still waiting for a yes count too: a manager could say yes to each of them on its own.
    const waiting = await tx.select({ netFils: purchaseOrders.netFils }).from(purchaseOrders).where(and(eq(purchaseOrders.leadId, po.leadId), eq(purchaseOrders.supplierId, po.supplierId), ne(purchaseOrders.id, poId), eq(purchaseOrders.status, "pending_approval"), eq(purchaseOrders.ownerSays, false)));
    const before = [...recent.filter((r) => !r.big), ...waiting].reduce((s, r) => s + r.netFils, 0), alone = forOwner(settings?.ownerOrderAed, po.netFils), ownerSays = alone || (before > 0 && forOwner(settings?.ownerOrderAed, before + po.netFils));
    if (ownerSays) reasons.push(alone ? `Above ${moneyShort(settings!.ownerOrderAed! * 100)}, so the owner has to say yes` : `With other orders to this supplier in the last ${SPLIT_WINDOW_DAYS} days, it comes to ${money(before + po.netFils)}, so the owner has to say yes`);
    const auto = reasons.length === 0;
    await tx
      .update(purchaseOrders)
      .set({
        status: auto ? "approved" : "pending_approval",
        approvalReasons: reasons,
        ownerSays,
        checkedById: null,
        checkedAt: null,
        submittedById: actor.userId,
        submittedAt: new Date(),
        approvedAt: auto ? new Date() : null,
        approvedById: null,
      })
      .where(eq(purchaseOrders.id, poId));
    await record(
      tx,
      actor,
      { leadId: po.leadId, poId },
      auto ? `Submitted ${po.number}; approved within limits` : `Sent ${po.number} for approval: ${reasons.join("; ")}`,
    );
    if (ownerSays) await askOwner(tx, actor.studioId, await voices(tx, actor.studioId, settings), actor.userId, { title: `Approve ${po.number}`, detail: `${supplier.name} · ${moneyShort(po.netFils)} before VAT`, href: `/procurement/orders/${poId}` });
    return auto;
  });
}

/**
 * Nobody approves their own request when someone else could. A studio with a
 * single approver, such as a freelancer, isn't blocked by this.
 */
async function assertNotOwnRequest(tx: Tx, actor: Actor, requesterId: string | null, what: string) {
  if (requesterId !== actor.userId) return;
  const approvers = await tx
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.studioId, actor.studioId), ne(memberships.userId, actor.userId)));
  if (approvers.some((a) => can(a.role, "approve_spend"))) fail(`You ${what}, so another manager has to approve it`);
}

/** "checked" means that a manager said yes and the owner still has to. */
export async function decidePo(actor: Actor, poId: string, approve: boolean, note: string | null): Promise<"approved" | "checked" | "back"> {
  need(actor, "approve_spend");
  return db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    if (po.status !== "pending_approval") fail("This order isn't waiting for approval");
    if (approve) await assertNotOwnRequest(tx, actor, po.submittedById, "submitted this order");
    if (!approve && !note) fail("Say what needs to change");
    if (approve && po.ownerSays) {
      // An owner can't approve their own order. With nobody else to speak for them, a manager's yes is the second one.
      const say = await voices(tx, actor.studioId), others = say.filter((v) => v !== po.submittedById);
      if (!say.includes(actor.userId) && others.length) {
        if (po.checkedById) fail("A manager has said yes already. It waits for the owner.");
        await tx.update(purchaseOrders).set({ checkedById: actor.userId, checkedAt: new Date() }).where(eq(purchaseOrders.id, poId));
        await record(tx, actor, { leadId: po.leadId, poId }, `Checked ${po.number}; the owner has to approve it${note ? `: ${note}` : ""}`);
        await askOwner(tx, actor.studioId, others, actor.userId, { title: `Approve ${po.number}`, detail: `${actor.name} has checked it. ${moneyShort(po.netFils)} before VAT`, href: `/procurement/orders/${poId}` });
        return "checked";
      }
    }
    await tx
      .update(purchaseOrders)
      .set(
        approve
          ? { status: "approved", approvedById: actor.userId, approvedAt: new Date() }
          : { status: "draft", approvalReasons: [], submittedById: null, submittedAt: null, ownerSays: false, checkedById: null, checkedAt: null },
      )
      .where(eq(purchaseOrders.id, poId));
    await record(
      tx,
      actor,
      { leadId: po.leadId, poId },
      `${approve ? "Approved" : "Sent back"} ${po.number}${note ? `: ${note}` : ""}`,
    );
    return approve ? "approved" : "back";
  });
}

export async function markPoSent(actor: Actor, poId: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    if (po.status !== "approved") fail("Only an approved order can be sent");
    await usableSupplier(tx, actor.studioId, po.supplierId);
    await tx.update(purchaseOrders).set({ status: "sent", sentAt: new Date() }).where(eq(purchaseOrders.id, poId));
    await record(tx, actor, { leadId: po.leadId, poId }, `Sent ${po.number} to the supplier`);
  });
}

export async function cancelPo(actor: Actor, poId: string, reason: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    if (po.status === "cancelled" || po.status === "closed") fail("This order is already closed");
    // Undoing a commitment to a supplier takes the same authority as making it.
    if (LIVE.includes(po.status)) need(actor, "approve_spend");
    const [received] = await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.poId, poId)).limit(1);
    if (received) fail("Goods have been received on this order. Close it instead of cancelling.");
    const [billed] = await tx
      .select({ id: supplierInvoices.id })
      .from(supplierInvoices)
      .where(and(eq(supplierInvoices.poId, poId), ne(supplierInvoices.status, "rejected")))
      .limit(1);
    if (billed) fail("There are invoices on this order. Reject them first, or close the order if one is already paid.");
    await tx.update(purchaseOrders).set({ status: "cancelled", closeReason: reason }).where(eq(purchaseOrders.id, poId));
    await record(tx, actor, { leadId: po.leadId, poId }, `Cancelled ${po.number}: ${reason}`);
  });
}

/** Ends an order. Anything not delivered goes back on the schedule to buy. */
export async function closePo(actor: Actor, poId: string, reason: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    if (!LIVE.includes(po.status)) fail("Only an order that is with the supplier can be closed");
    const [received] = await tx.select({ id: receipts.id }).from(receipts).where(eq(receipts.poId, poId)).limit(1);
    if (!received && (await billedNet(tx, poId)) === 0)
      fail("Nothing has been received or billed on this order. Cancel it instead.");
    await tx.update(purchaseOrders).set({ status: "closed", closeReason: reason }).where(eq(purchaseOrders.id, poId));
    await record(tx, actor, { leadId: po.leadId, poId }, `Closed ${po.number}: ${reason}`);
  });
}

export type ProgressInput = { progress: PoProgress; promisedOn: string | null; note: string | null };

async function applyProgress(tx: Tx, po: PurchaseOrder, by: Parameters<typeof record>[1], input: ProgressInput) {
  if (!LIVE.includes(po.status)) fail("This order isn't open for updates");
  await tx
    .update(purchaseOrders)
    .set({ progress: input.progress, promisedOn: input.promisedOn ?? po.promisedOn })
    .where(eq(purchaseOrders.id, po.id));
  const parts = [PROGRESS_LABEL[input.progress]];
  if (input.promisedOn && input.promisedOn !== po.promisedOn) parts.push(`delivery promised for ${dayText(input.promisedOn)}`);
  if (input.note) parts.push(input.note);
  await record(tx, by, { leadId: po.leadId, poId: po.id }, `${po.number} update: ${parts.join("; ")}`);
}

export async function updateProgress(actor: Actor, poId: string, input: ProgressInput) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    await applyProgress(tx, po, actor, input);
  });
}

export async function lockPoByToken(tx: Tx, token: string) {
  const [ref] = await tx
    .select({ id: purchaseOrders.id, studioId: purchaseOrders.studioId, supplier: suppliers.name })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .where(eq(purchaseOrders.token, token));
  if (!ref) fail("This link is not valid");
  const { po } = await lockPo(tx, ref.studioId, ref.id);
  return { po, by: { studioId: ref.studioId, name: ref.supplier } };
}

export async function acknowledgeByToken(token: string, input: { name: string; promisedOn: string }) {
  await db.transaction(async (tx) => {
    const { po, by } = await lockPoByToken(tx, token);
    if (po.status !== "sent") fail("This order can't be confirmed now");
    if (input.promisedOn < today()) fail("The delivery date has already passed");
    await tx
      .update(purchaseOrders)
      .set({
        status: "acknowledged",
        acknowledgedAt: new Date(),
        acknowledgedBy: input.name,
        promisedOn: input.promisedOn,
        query: null,
        queryAt: null,
      })
      .where(eq(purchaseOrders.id, po.id));
    await record(
      tx,
      by,
      { leadId: po.leadId, poId: po.id },
      `${input.name} confirmed ${po.number}, delivery promised for ${dayText(input.promisedOn)}`,
    );
  });
}

export async function progressByToken(token: string, input: ProgressInput) {
  await db.transaction(async (tx) => {
    const { po, by } = await lockPoByToken(tx, token);
    if (po.status !== "acknowledged") fail("Confirm the order first");
    if (input.promisedOn && input.promisedOn < today()) fail("The delivery date has already passed");
    await applyProgress(tx, po, by, input);
  });
}

/** The client's last yes for each item: what has to arrive. */
export async function approvedOf(tx: Tx | typeof db, itemIds: string[]) {
  if (!itemIds.length) return new Map<string, typeof jobQuestions.$inferSelect>();
  const rows = await tx.selectDistinctOn([jobQuestions.itemId]).from(jobQuestions).where(and(inArray(jobQuestions.itemId, itemIds), eq(jobQuestions.kind, "material"), eq(jobQuestions.status, "approved"))).orderBy(jobQuestions.itemId, desc(jobQuestions.no));
  return new Map(rows.map((q) => [q.itemId!, q]));
}
/** An item in words, to see later whether it still is what the client said yes to. */
export const itemWords = (i: { name: string; spec: string | null }) => [i.name, i.spec].filter(Boolean).join(". ").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------------------
// Goods received
// ---------------------------------------------------------------------------

export type ReceiptInput = {
  receivedOn: string;
  deliveryNoteNo: string | null;
  note: string | null;
  lines: Record<string, { accepted: number; rejected: number; rejectReason: string | null; /** It is not what the client approved: this came. All of it is set aside. */ instead?: string | null; /** The code read off the box. */ code?: string | null }>;
  photos?: Buffer[];
  /** It came to the studio's own store, not to site. */
  inStore?: boolean;
};

/** The supplier's own codes of what is on an order. Only where the product in the library is theirs: another's code says nothing. */
export async function codesOn(tx: Tx | typeof db, poId: string) {
  const rows = await tx.select({ id: poLines.id, code: products.code }).from(poLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId)).innerJoin(procurementItems, eq(procurementItems.id, poLines.itemId)).innerJoin(products, and(eq(products.id, procurementItems.productId), eq(products.supplierId, purchaseOrders.supplierId))).where(eq(poLines.poId, poId));
  return new Map(rows.map((r) => [r.id, r.code]));
}
export const NOT_APPROVED = "Not what was approved";
export type SetAside = { receiptId: string; leadId: string; number: string; lines: { id: string; name: string; instead: string }[] };
export async function recordReceipt(actor: Actor, poId: string, input: ReceiptInput, sent?: Sent | null, /** Runs in the same step, when something else was delivered. */ onSetAside?: (tx: Tx, what: SetAside) => Promise<void>) {
  need(actor, "receive_goods");
  if (input.receivedOn > today()) fail("The delivery date can't be in the future");
  return db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    if (!(await first(tx, actor, sent))) return;
    if (!LIVE.includes(po.status)) fail("Goods can only be received on an order that is with the supplier");
    const lines = await tx.select().from(poLines).where(eq(poLines.poId, poId));
    const accepted = await acceptedByLine(tx, [poId]);
    const rows = lines
      .map((l) => {
        const got = input.lines[l.id];
        // Whatever was typed as accepted: nothing the client hasn't seen counts as delivered.
        return got?.instead ? { line: l, accepted: 0, rejected: roundQty(got.accepted + got.rejected), rejectReason: NOT_APPROVED, instead: got.instead } : { line: l, instead: null, ...got };
      })
      .filter((r) => (r.accepted ?? 0) > 0 || (r.rejected ?? 0) > 0);
    if (rows.length === 0) fail("Enter the quantity received for at least one line");
    for (const r of rows) {
      const left = roundQty(r.line.quantity - (accepted.get(r.line.id) ?? 0));
      if (r.accepted > left) fail(`Only ${qtyText(left, r.line.unit)} of ${r.line.name} is still due. Reject the extra.`);
      if (r.rejected > 0 && !r.rejectReason) fail(`Say why ${r.line.name} was rejected`);
    }
    // A box with another code on it is another product, however much it looks the same.
    const codes = await codesOn(tx, poId);
    for (const r of rows) {
      const want = codes.get(r.line.id);
      if (r.code && want && r.accepted > 0 && !sameCode(want, r.code)) fail(`${r.line.name}: the box says ${r.code}, but ${want} was ordered. Enter it under Rejected as a wrong item.`);
    }
    const aside = rows.filter((r) => r.instead);
    const known = await approvedOf(tx, aside.map((r) => r.line.itemId));
    const unknown = aside.find((r) => !known.has(r.line.itemId));
    if (unknown) fail(`The client hasn't approved a choice for ${unknown.line.name}. Reject it instead.`);
    const number = await nextNumber(tx, actor.studioId, "grn");
    const [receipt] = await tx
      .insert(receipts)
      .values({
        studioId: actor.studioId,
        poId,
        number,
        receivedOn: input.receivedOn,
        deliveryNoteNo: input.deliveryNoteNo,
        note: input.note,
        receivedById: actor.userId,
        // Also when nothing was kept: what was rejected is fetched from there.
        inStore: !!input.inStore,
      })
      .returning({ id: receipts.id });
    await tx.insert(receiptLines).values(
      rows.map((r) => ({
        receiptId: receipt.id,
        poLineId: r.line.id,
        accepted: r.accepted,
        rejected: r.rejected,
        rejectReason: r.rejected > 0 ? r.rejectReason : null,
        instead: r.instead,
        code: r.code ?? null,
      })),
    );
    for (const [n, data] of (input.photos ?? []).entries()) await putFile(tx, actor, po, { kind: "photo", name: `${number}, photo ${n + 1}`, data, receiptId: receipt.id });
    if (aside.length) await onSetAside?.(tx, { receiptId: receipt.id, leadId: po.leadId, number, lines: aside.map((r) => ({ id: r.line.id, name: r.line.name, instead: r.instead! })) });
    const complete = lines.every((l) => {
      const now = rows.find((r) => r.line.id === l.id)?.accepted ?? 0;
      return roundQty((accepted.get(l.id) ?? 0) + now) >= l.quantity;
    });
    const rejected = rows.filter((r) => r.rejected > 0);
    await record(
      tx,
      actor,
      { leadId: po.leadId, poId },
      `${number}: received ${complete ? "everything outstanding" : "a part delivery"} on ${po.number}${input.inStore ? ", into the store" : ""}` +
        (rejected.length
          ? `. Rejected ${rejected.map((r) => `${qtyText(r.rejected, r.line.unit)} ${r.line.name} (${r.rejectReason}${r.instead ? `, ${r.instead} came` : ""})`).join(", ")}`
          : ""),
    );
    return number;
  });
}

// ---------------------------------------------------------------------------
// Supplier invoices
// ---------------------------------------------------------------------------

export type InvoiceInput = {
  invoiceNo: string;
  invoicedOn: string;
  dueOn: string | null;
  netFils: number;
  vatFils: number;
};

type By = { studioId: string; userId?: string; name: string };

export async function addInvoice(actor: Actor, poId: string, input: InvoiceInput) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    await enterBill(tx, actor, po, input);
  });
}

/** Writes a bill down, and approves it when it passes every check and the studio allows that. Returns whether it did. */
async function enterBill(tx: Tx, by: By, po: PurchaseOrder, input: InvoiceInput) {
  if (input.invoicedOn > today()) fail("The invoice date can't be in the future");
  if (!LIVE.includes(po.status) && po.status !== "closed") fail("Invoices can only be added once the order is with the supplier");
  const [clash] = await tx
    .select({ po: purchaseOrders.number })
    .from(supplierInvoices)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, supplierInvoices.poId))
    .where(
      and(
        eq(supplierInvoices.supplierId, po.supplierId),
        sql`lower(${supplierInvoices.invoiceNo}) = lower(${input.invoiceNo})`,
        ne(supplierInvoices.status, "rejected"),
      ),
    );
  if (clash) fail(`Invoice ${input.invoiceNo} from this supplier was already entered on ${clash.po}`);
  const [added] = await tx
    .insert(supplierInvoices)
    .values({ ...input, poId: po.id, studioId: by.studioId, supplierId: po.supplierId, createdById: by.userId ?? null })
    .returning({ id: supplierInvoices.id });
  await record(tx, by, { leadId: po.leadId, poId: po.id }, `${by.userId ? "Entered" : "Sent"} invoice ${input.invoiceNo} for ${money(input.netFils + input.vatFils)} on ${po.number}`);
  return passBill(tx, by.studioId, po, added.id);
}

/** The automatic approval. Only up to the studio's own limit, and only when nothing at all is odd about the bill. */
async function passBill(tx: Tx, studioId: string, po: PurchaseOrder, invoiceId: string) {
  const [settings] = await tx.select().from(studioSettings).where(eq(studioSettings.studioId, studioId));
  const [bill] = await tx.select().from(supplierInvoices).where(eq(supplierInvoices.id, invoiceId)).for("update");
  if (bill?.status !== "pending" || bill.netFils + bill.vatFils > (settings?.autoApproveBillsAed ?? 0) * 100) return false;
  const audited = (await auditBills(tx, studioId, po.supplierId)).find((b) => b.id === invoiceId)!;
  // A missing scan is only a note: it can't be attached before the bill exists.
  if (audited.findings.some((f) => f.level !== "low")) return false;
  await tx.update(supplierInvoices).set({ status: "approved", decisionReason: "Approved automatically: it passed every check" }).where(eq(supplierInvoices.id, invoiceId));
  await record(tx, { studioId, name: "Automatic check" }, { leadId: po.leadId, poId: po.id }, `Approved invoice ${bill.invoiceNo}: it matches the order, the goods and the VAT`);
  return true;
}

/** Bills that waited for the goods are looked at again: what matches now is approved under the same limit. */
export async function recheckBills(studioId: string) {
  const [settings] = await db.select({ limit: studioSettings.autoApproveBillsAed }).from(studioSettings).where(eq(studioSettings.studioId, studioId));
  if (!settings?.limit) return 0;
  const ready = (await auditBills(db, studioId)).filter((b) => b.status === "pending" && b.netFils + b.vatFils <= settings.limit * 100 && !b.findings.some((f) => f.level !== "low"));
  let n = 0;
  for (const b of ready)
    if (await db.transaction(async (tx) => passBill(tx, studioId, (await lockPo(tx, studioId, b.poId)).po, b.id))) n++;
  return n;
}

export const MAX_SENT_BILLS = 20;

/** A bill the supplier sends on their own link, with its file. What is plainly wrong goes straight back to them. */
export async function billByToken(token: string, input: Omit<InvoiceInput, "dueOn">, file: { name: string; data: Buffer }) {
  return db.transaction(async (tx) => {
    const { po, by } = await lockPoByToken(tx, token);
    if (!po.sentAt) fail("This link is not valid");
    const have = await tx.select().from(supplierInvoices).where(and(eq(supplierInvoices.poId, po.id), ne(supplierInvoices.status, "rejected")));
    if (have.length >= MAX_SENT_BILLS) fail("This order has too many bills. Please call the studio.");
    if (input.invoicedOn < today(po.createdAt)) fail("The bill is dated before the order. Please check the date.");
    // Counted with the bills that still wait, so the same goods can't be billed twice in a row.
    const wrong = checkInvoice({ po, acceptedFils: po.subtotalFils, alreadyBilledFils: have.reduce((n, b) => n + b.netFils, 0), netFils: input.netFils, vatFils: input.vatFils });
    if (wrong.length) fail(`${wrong.map((w) => w.text).join(". ")}. Please check your bill, or ask the studio to change the order.`);
    await putFile(tx, by, po, { kind: "invoice", ...file });
    const passed = await enterBill(tx, by, po, { ...input, dueOn: dueFrom(po.paymentTerms, input.invoicedOn) });
    return { passed, studioId: po.studioId, poId: po.id, number: po.number, supplier: by.name };
  });
}

async function lockInvoice(tx: Tx, actor: Actor, invoiceId: string) {
  const where = and(eq(supplierInvoices.id, invoiceId), eq(supplierInvoices.studioId, actor.studioId));
  const [ref] = await tx.select({ poId: supplierInvoices.poId }).from(supplierInvoices).where(where);
  if (!ref) fail("Invoice not found");
  const { po } = await lockPo(tx, actor.studioId, ref.poId);
  const [invoice] = await tx.select().from(supplierInvoices).where(where).for("update");
  return { invoice, po };
}

/** Every live bill with what the automatic audit makes of it. */
export async function auditBills(tx: Tx | typeof db, studioId: string, supplierId?: string) {
  const rows = await tx
    .select({
      bill: supplierInvoices,
      po: purchaseOrders,
      supplier: { name: suppliers.name, trn: suppliers.trn, email: suppliers.email, licenceExpiry: suppliers.licenceExpiry },
      job: leads.title,
    })
    .from(supplierInvoices)
    .innerJoin(purchaseOrders, eq(purchaseOrders.id, supplierInvoices.poId))
    .innerJoin(suppliers, eq(suppliers.id, supplierInvoices.supplierId))
    .innerJoin(leads, eq(leads.id, purchaseOrders.leadId))
    .where(
      and(
        eq(supplierInvoices.studioId, studioId),
        ne(supplierInvoices.status, "rejected"),
        supplierId ? eq(supplierInvoices.supplierId, supplierId) : undefined,
      ),
    )
    .orderBy(asc(supplierInvoices.createdAt), asc(supplierInvoices.id));
  const poIds = [...new Set(rows.map((r) => r.po.id))];
  if (poIds.length === 0) return [];
  const accepted = await acceptedValue(tx, poIds);
  const scans = await tx
    .selectDistinct({ poId: poFiles.poId })
    .from(poFiles)
    .where(and(inArray(poFiles.poId, poIds), eq(poFiles.kind, "invoice")));
  const withScan = new Set(scans.map((s) => s.poId));
  const bySupplier = Map.groupBy(rows, (r) => r.bill.supplierId);
  const now = today();
  return rows.map(({ bill, po, supplier, job }) => {
    const all = auditBill({
      bill,
      po: { ...po, approvedOn: po.approvedAt ? today(po.approvedAt) : null },
      supplier,
      acceptedFils: accepted.get(po.id) ?? 0,
      hasScan: withScan.has(po.id),
      others: bySupplier.get(bill.supplierId)!.map((r) => r.bill).filter((b) => b.id !== bill.id),
      today: now,
    });
    return {
      ...bill,
      poNumber: po.number,
      supplier: supplier.name,
      supplierTrn: supplier.trn,
      supplierEmail: supplier.email,
      job,
      findings: all.filter((f) => !bill.auditCleared.includes(f.text)),
      cleared: all.filter((f) => bill.auditCleared.includes(f.text)),
    };
  });
}

/** Signs off the findings on a bill. Only what is on record now is cleared. */
export async function clearFindings(actor: Actor, invoiceId: string, note: string) {
  need(actor, "approve_spend");
  await db.transaction(async (tx) => {
    const { invoice, po } = await lockInvoice(tx, actor, invoiceId);
    const audited = (await auditBills(tx, actor.studioId, po.supplierId)).find((b) => b.id === invoiceId);
    if (!audited || audited.findings.length === 0) fail("There is nothing left to review on this bill");
    // Same rule as approval: whoever entered a bill doesn't also sign off the questions about it.
    await assertNotOwnRequest(tx, actor, invoice.createdById, "entered this invoice");
    await tx
      .update(supplierInvoices)
      .set({
        auditCleared: [...audited.cleared, ...audited.findings].map((f) => f.text),
        auditNote: note,
        auditedById: actor.userId,
        auditedAt: new Date(),
      })
      .where(eq(supplierInvoices.id, invoiceId));
    await record(
      tx,
      actor,
      { leadId: po.leadId, poId: po.id },
      `Reviewed invoice ${invoice.invoiceNo}: ${audited.findings.map((f) => f.text).join("; ")}. Note: ${note}`,
    );
  });
}

/** Net already approved or paid on an order. */
export async function billedNet(tx: Tx | typeof db, poId: string) {
  const rows = await tx
    .select({ netFils: supplierInvoices.netFils })
    .from(supplierInvoices)
    .where(and(eq(supplierInvoices.poId, poId), inArray(supplierInvoices.status, ["approved", "paid"])));
  return rows.reduce((s, r) => s + r.netFils, 0);
}

export async function decideInvoice(actor: Actor, invoiceId: string, approve: boolean, reason: string | null) {
  need(actor, "approve_spend");
  return db.transaction(async (tx) => {
    const { invoice, po } = await lockInvoice(tx, actor, invoiceId);
    if (invoice.status === "paid") fail("This invoice is already paid");
    if (approve && invoice.status !== "pending") fail("This invoice isn't waiting for approval");
    if (!approve && invoice.status === "rejected") fail("This invoice is already rejected");
    let issues: string[] = [];
    if (approve) {
      await assertNotOwnRequest(tx, actor, invoice.createdById, "entered this invoice");
      issues = matchInvoice({
        po,
        acceptedFils: (await acceptedValue(tx, [po.id])).get(po.id)!,
        alreadyBilledFils: await billedNet(tx, po.id),
        netFils: invoice.netFils,
        vatFils: invoice.vatFils,
      });
      if (issues.length && !reason) fail(`This invoice doesn't match: ${issues.join("; ")}. Add a reason to approve it anyway.`);
      if (issues.length) {
        // Paying more than was ordered is a new decision, so the limit for orders counts here too.
        const [levels] = await tx.select().from(studioSettings).where(eq(studioSettings.studioId, actor.studioId));
        if (forOwner(levels?.ownerOrderAed, invoice.netFils) && !(await voices(tx, actor.studioId, levels)).includes(actor.userId)) fail(`This invoice doesn't match and is above ${moneyShort(levels.ownerOrderAed! * 100)}, so the owner has to approve it`);
      }
    } else if (!reason) fail("Say why the invoice is rejected");
    await tx
      .update(supplierInvoices)
      .set({ status: approve ? "approved" : "rejected", decidedById: actor.userId, decisionReason: reason })
      .where(eq(supplierInvoices.id, invoiceId));
    const why = issues.length ? ` despite: ${issues.join("; ")}` : "";
    await record(
      tx,
      actor,
      { leadId: po.leadId, poId: po.id },
      `${approve ? "Approved" : "Rejected"} invoice ${invoice.invoiceNo}${why}${reason ? `. Reason: ${reason}` : ""}`,
    );
    return po.id;
  });
}

export async function payIn(tx: Tx, actor: Actor, invoiceId: string, input: { paidOn: string; paymentRef: string }) {
  need(actor, "manage_money");
  if (input.paidOn > today()) fail("The payment date can't be in the future");
  const { invoice, po } = await lockInvoice(tx, actor, invoiceId);
  if (invoice.status !== "approved") fail("Only an approved invoice can be marked as paid");
  await tx.update(supplierInvoices).set({ status: "paid", ...input }).where(eq(supplierInvoices.id, invoiceId));
  await record(
    tx,
    actor,
    { leadId: po.leadId, poId: po.id },
    `Paid invoice ${invoice.invoiceNo}, ${money(invoice.netFils + invoice.vatFils)}, ref ${input.paymentRef}`,
  );
  return po.id;
}
export const payInvoice = (actor: Actor, invoiceId: string, input: { paidOn: string; paymentRef: string }) => db.transaction((tx) => payIn(tx, actor, invoiceId, input));

// ---------------------------------------------------------------------------
// Files on an order
// ---------------------------------------------------------------------------

export const MAX_FILES_PER_ORDER = 40;

export async function addFile(actor: Actor, poId: string, input: { kind: FileKind; name: string; data: Buffer }) {
  // Site staff add delivery notes and photos; anything with prices on it is for buyers.
  need(actor, SITE_FILE_KINDS.includes(input.kind) && !can(actor.role, "manage_procurement") ? "receive_goods" : "manage_procurement");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    await putFile(tx, actor, po, input);
  });
}

async function putFile(tx: Tx, by: By, po: PurchaseOrder, input: { kind: FileKind; name: string; data: Buffer; receiptId?: string }) {
  if (input.data.length === 0) fail("Choose a file");
  if (input.data.length > MAX_FILE_BYTES) fail("Files can be up to 5 MB");
  // Trust the content, not the name or the browser: this decides how it is served later.
  const contentType = sniffType(input.data);
  if (!contentType) fail("Upload a PDF, JPG, PNG or WebP file");
  const [{ n }] = await tx.select({ n: count() }).from(poFiles).where(eq(poFiles.poId, po.id));
  if (n >= MAX_FILES_PER_ORDER) fail(`An order can hold ${MAX_FILES_PER_ORDER} files. Remove one first.`);
  await roomFor(tx, by.studioId, input.data.length);
  await tx.insert(poFiles).values({ studioId: by.studioId, poId: po.id, kind: input.kind, name: input.name, contentType, size: input.data.length, data: input.data, receiptId: input.receiptId ?? null, uploadedById: by.userId ?? null });
  await record(tx, by, { leadId: po.leadId, poId: po.id }, `Added ${FILE_KIND_LABEL[input.kind].toLowerCase()} "${input.name}" to ${po.number}`);
}

export async function deleteFile(actor: Actor, fileId: string) {
  await db.transaction(async (tx) => {
    const where = and(eq(poFiles.id, fileId), eq(poFiles.studioId, actor.studioId));
    const [ref] = await tx
      .select({ poId: poFiles.poId, name: poFiles.name, uploadedById: poFiles.uploadedById })
      .from(poFiles)
      .where(where);
    if (!ref) fail("File not found");
    // These are evidence for payment, so only the uploader or an approver may remove one.
    if (ref.uploadedById !== actor.userId) need(actor, "approve_spend");
    const { po } = await lockPo(tx, actor.studioId, ref.poId);
    await tx.delete(poFiles).where(where);
    await record(tx, actor, { leadId: po.leadId, poId: po.id }, `Removed file "${ref.name}" from ${po.number}`);
  });
}

/** True while a job has orders that are waiting for approval or not finished. */
export async function hasOpenOrders(leadId: string) {
  const [open] = await db
    .select({ id: purchaseOrders.id })
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.leadId, leadId),
        inArray(purchaseOrders.status, ["pending_approval", "approved", "sent", "acknowledged"]),
      ),
    )
    .limit(1);
  return !!open;
}
