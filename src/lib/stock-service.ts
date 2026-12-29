import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, isNull, like, notInArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { hauls, leads, poLines, procurementItems, procurementProjects, products, purchaseOrders, receiptLines, receipts, stockMoves, studios, suppliers, tasks, trips } from "@/db/schema";
import { make, managersOf, pick, rulesOf } from "./automation-service";
import { DOES } from "./automations";
import { ASK_AHEAD } from "./buy-plan";
import { UNFINISHED } from "./demo-account";
import { addDays, moneyShort, orderBy, plural, qtyText, roundQty, today } from "./procurement";
import { isId, itemsProgress } from "./procurement-data";
import { fail, itemProgress, linkItems, lockProject, need, record, type Actor, type Tx } from "./procurement-service";
import { orderQuantity } from "./procurement";
import { faultsOf, isLow, levelFor, orderFor, shareOut, toCount, type Shelf } from "./stock";
import { notify, onHand } from "./studio-service";
import { sameUnit, unitOf } from "./units";
import { waNumber } from "./uae";

/**
 * The studio's own store. It is looked at before anything is bought, it says when something runs low,
 * and it has a few shelves counted every week so that the numbers stay true. Nothing here spends money.
 */
type Db = Tx | typeof db;

export async function shelves(tx: Db, studioId: string): Promise<(Shelf & { supplier: string | null; phone: string | null })[]> {
  const from = new Date(Date.now() - 90 * 86_400_000);
  const [rows, sums] = await Promise.all([
    tx.select({ p: { id: products.id, code: products.code, name: products.name, brand: products.brand, unit: products.unit, costFils: products.costFils, supplierId: products.supplierId, reorderAt: products.reorderAt, countedAt: products.countedAt, askedOn: products.askedOn, updatedAt: products.updatedAt, days: products.supplierDays }, supplier: suppliers.name, phone: suppliers.phone, lead: suppliers.leadTimeDays }).from(products).leftJoin(suppliers, eq(suppliers.id, products.supplierId)).where(and(eq(products.studioId, studioId), products.active, eq(products.labour, false), isNotNull(products.reorderAt))).orderBy(asc(products.name), asc(products.id)),
    tx.select({ id: stockMoves.productId, n: sql<string>`sum(${stockMoves.quantity})`, used: sql<string>`coalesce(-sum(${stockMoves.quantity}) filter (where ${stockMoves.leadId} is not null and ${gt(stockMoves.createdAt, from)}), 0)`, since: sql<string>`min(${stockMoves.createdAt})` }).from(stockMoves).where(eq(stockMoves.studioId, studioId)).groupBy(stockMoves.productId),
  ]);
  const by = new Map(sums.map((s) => [s.id, s]));
  return rows.map(({ p, supplier, phone, lead }) => {
    const s = by.get(p.id);
    return { ...p, reorderAt: p.reorderAt!, onHand: roundQty(Number(s?.n ?? 0)), used: Math.max(0, roundQty(Number(s?.used ?? 0))), leadDays: p.days ?? lead ?? 14, since: s ? new Date(s.since) : p.updatedAt, supplier, phone: waNumber(phone) ? phone : null };
  });
}

/** Things on jobs that are still to buy and that the catalogue knows. */
async function needsOf(tx: Db, studioId: string) {
  const rows = await tx.select({ i: procurementItems, job: leads.title, p: { id: products.id, name: products.name, unit: products.unit } }).from(procurementItems).innerJoin(products, eq(products.id, procurementItems.productId)).innerJoin(leads, eq(leads.id, procurementItems.leadId)).innerJoin(procurementProjects, eq(procurementProjects.leadId, leads.id)).where(and(eq(procurementItems.studioId, studioId), eq(leads.stage, "won"), eq(products.labour, false), isNotNull(products.reorderAt)));
  const state = await itemsProgress(rows.map((r) => r.i));
  const now = today();
  return rows.flatMap((r, n) => {
    const s = state[n];
    // Suppliers were asked already: a person decides whether to stop that.
    return s.toOrder > 0 && sameUnit(r.p.unit, r.i.unit) ? [{ ...r, id: r.i.id, productId: r.p.id, quantity: s.toOrder, on: r.i.requiredOn, asked: s.stage === "quoting", soon: s.stage === "to_buy" && !!r.i.requiredOn && orderBy(r.i.requiredOn, r.i.leadTimeDays ?? 0)! <= addDays(now, ASK_AHEAD * 2) }] : [];
  });
}
export async function fromStore(tx: Db, studioId: string) {
  const needs = await needsOf(tx, studioId), have = await onHand(tx, [...new Set(needs.map((n) => n.productId))]);
  return shareOut(needs, have).map((x) => ({ ...x, ...needs.find((n) => n.id === x.id)!, have: have.get(x.productId)! }));
}

/** Things on jobs that the store has all of, so they are never suggested for buying. */
export const onShelf = async (studioId: string): Promise<ReadonlySet<string>> => new Set((await fromStore(db, studioId)).filter((x) => x.all).map((x) => x.id));

/** Keeps something on the shelf for a job. It no longer counts as in stock, and isn't bought any more. */
async function take(tx: Tx, actor: Actor, itemId: string, quantity: number) {
  const [ref] = await tx.select({ leadId: procurementItems.leadId }).from(procurementItems).where(and(eq(procurementItems.id, itemId), eq(procurementItems.studioId, actor.studioId)));
  if (!ref) fail("Item not found");
  await lockProject(tx, actor.studioId, ref.leadId);
  const [i] = await tx.select().from(procurementItems).where(eq(procurementItems.id, itemId));
  const [p] = i.productId ? await tx.select().from(products).where(eq(products.id, i.productId)).for("update") : [];
  if (!p || p.labour || !sameUnit(p.unit, i.unit)) fail("This isn't something from your store");
  const left = roundQty(orderQuantity(i) - (await itemProgress(tx, [itemId])).get(itemId)!.ordered), have = (await onHand(tx, [p.id])).get(p.id)!;
  if (quantity <= 0 || quantity > left) fail("The job doesn't need that much any more. Reload the page.");
  if (quantity > have) fail("There isn't enough on the shelf any more. Reload the page.");
  await tx.insert(stockMoves).values({ studioId: actor.studioId, productId: p.id, quantity: -quantity, leadId: i.leadId, itemId, costFils: p.costFils, userId: actor.auto ? null : actor.userId, note: actor.auto ? "Kept for the job by Fitwise" : null });
  await record(tx, actor, { leadId: i.leadId }, `Took ${qtyText(quantity, p.unit)} ${p.name} from stock`);
  return { leadId: i.leadId, name: p.name, text: `${qtyText(quantity, p.unit)} ${p.name}` };
}
export async function takeForJob(actor: Actor, itemId: string, quantity: number) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => { const t = await take(tx, actor, itemId, quantity); await sendTask(tx, actor.studioId, t.leadId, [t.text]); });
}
/** It goes back on the shelf, and is on the list of things to buy again. */
export async function putBack(actor: Actor, itemId: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const [i] = await tx.select().from(procurementItems).where(and(eq(procurementItems.id, itemId), eq(procurementItems.studioId, actor.studioId)));
    if (!i) fail("Item not found");
    await lockProject(tx, actor.studioId, i.leadId);
    const rows = await tx.select({ id: stockMoves.productId, name: products.name, unit: products.unit, cost: sql<number>`max(${stockMoves.costFils})::float8`, n: sql<string>`-sum(${stockMoves.quantity})` }).from(stockMoves).innerJoin(products, eq(products.id, stockMoves.productId)).where(eq(stockMoves.itemId, itemId)).groupBy(stockMoves.productId, products.name, products.unit);
    const back = rows.filter((r) => Number(r.n) > 0);
    if (!back.length) fail("Nothing from your store is kept for this");
    for (const r of back) {
      await tx.insert(stockMoves).values({ studioId: actor.studioId, productId: r.id, quantity: roundQty(Number(r.n)), leadId: i.leadId, itemId, costFils: r.cost, userId: actor.userId, note: null });
      await record(tx, actor, { leadId: i.leadId }, `Returned ${qtyText(roundQty(Number(r.n)), r.unit)} ${r.name} to stock`);
    }
  });
}
async function sendTask(tx: Tx, studioId: string, leadId: string, things: string[]) {
  const [job] = await tx.select({ title: leads.title }).from(leads).where(eq(leads.id, leadId)), key = `stock:send:${leadId}:${today()}`;
  const [had] = await tx.select({ note: tasks.note }).from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.autoKey, key), isNull(tasks.doneAt)));
  await make(tx, studioId, { key, to: await pick(tx, studioId, DOES.buy), title: `Send from the store to ${job.title}`.slice(0, 200), note: [had?.note, ...things].filter(Boolean).join("; ").slice(0, 1000), due: addDays(today(), 1), leadId, again: true });
}

/** Everything the store does by itself. It can run as often as it likes. */
export async function runStore(studioId: string) {
  const rules = await rulesOf(db, studioId), D = today();
  await db.transaction((tx) => linkItems(tx, studioId));
  if (rules.stock_first.on) {
    const actor = { studioId, userId: "", name: "Fitwise", role: "owner", auto: true } as Actor;
    for (const [, group] of Map.groupBy((await fromStore(db, studioId)).filter((x) => x.auto && !x.asked), (x) => x.i.leadId)) await db.transaction(async (tx) => {
      const got: string[] = [];
      for (const x of group) got.push((await take(tx, actor, x.id, x.take)).text);
      await sendTask(tx, studioId, group[0].i.leadId, got);
    }).catch((e) => console.error("Taking from the store failed:", e instanceof Error ? e.message : e));
  }
  if (!rules.stock_watch.on) return;
  await db.transaction(async (tx) => {
    const all = await shelves(tx, studioId), low = all.filter((p) => isLow(p) && !p.askedOn), buyer = all.length ? await pick(tx, studioId, DOES.buy) : null;
    // One task a week, not one for each tin of paint.
    const week = addDays(D, -new Date(`${D}T00:00:00Z`).getUTCDay());
    if (low.length) await make(tx, studioId, { key: `stock:low:${week}`, to: buyer, title: `${plural(low.length, "thing")} in the store ${low.length === 1 ? "runs" : "run"} low`, note: "The messages to the suppliers are ready under Procurement, Store.", due: addDays(D, 1), leadId: null });
    else await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "stock:low:%")));
    const count = toCount(all, new Date());
    if (count.length) await make(tx, studioId, { key: `stock:count:${week}`, to: buyer, title: `Count ${plural(count.length, "shelf", "shelves")} in the store`, note: "The list is under Procurement, Store. It takes a few minutes and keeps the numbers true.", due: addDays(D, 3), leadId: null });
    else await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "stock:count:%")));
    // Last week's list is replaced by this week's.
    await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), sql`${tasks.autoKey} ~ '^stock:(low|count):'`, notInArray(tasks.autoKey, [`stock:low:${week}`, `stock:count:${week}`])));
  });
}
export async function storeAll() {
  for (const { id } of await db.select({ id: studios.id }).from(studios).where(gt(studios.createdAt, UNFINISHED))) await runStore(id).catch((e) => console.error("Looking after the store failed for a studio:", e instanceof Error ? e.message : e));
}

/** Everything the store page shows. */
export async function storeDesk(studioId: string) {
  const [all, offers, [studio]] = await Promise.all([shelves(db, studioId), fromStore(db, studioId), db.select({ name: studios.name }).from(studios).where(eq(studios.id, studioId))]);
  const { faults, keep, ready } = faultsOf(all), low = all.filter(isLow);
  const groups = [...Map.groupBy(low, (p) => p.supplierId ?? "").values()].map((g) => {
    const items = g.map((p) => ({ id: p.id, name: p.name, unit: p.unit, onHand: p.onHand, reorderAt: p.reorderAt, order: orderFor(p), costFils: p.costFils, askedOn: p.askedOn })), fresh = items.filter((i) => !i.askedOn);
    return { supplierId: g[0].supplierId, supplier: g[0].supplier, phone: g[0].phone, items, worthFils: items.reduce((s, i) => s + Math.round(i.order * i.costFils), 0), asked: !fresh.length, message: `Hello, this is ${studio.name}. Please send us your price and the earliest delivery day for: ${(fresh.length ? fresh : items).map((i) => `${qtyText(i.order, i.unit)} ${i.name}`).join("; ")}.` };
  }).sort((a, b) => Number(a.asked) - Number(b.asked) || b.worthFils - a.worthFils);
  const name = new Map(all.map((p) => [p.id, p]));
  return {
    kinds: all.length, worthFils: all.reduce((s, p) => s + Math.round(p.onHand * p.costFils), 0), low: low.length, groups, offers, ready,
    count: toCount(all, new Date()).map((p) => ({ id: p.id, code: p.code, name: p.name, unit: p.unit, countedAt: p.countedAt })),
    faults: all.flatMap((p) => { const f = faults.get(p.id), k = keep.get(p.id); return f ? [{ id: p.id, name: p.name, code: p.code, unit: p.unit, faults: f, keep: k ? { id: k, code: name.get(k)!.code } : null }] : []; }),
    fixable: all.filter((p) => unitOf(p.unit) !== p.unit || (p.reorderAt === 0 && levelFor(p) > 0) || !p.supplierId).length,
  };
}

/** What was counted. Shelves left blank stay on the list. A big difference is told to a manager. */
export async function saveCount(actor: Actor, counted: { id: string; quantity: number }[]) {
  need(actor, "manage_catalogue");
  if (!counted.length) fail("Write down at least one count");
  return db.transaction(async (tx) => {
    const rows = await tx.select().from(products).where(and(eq(products.studioId, actor.studioId), inArray(products.id, counted.map((c) => c.id)), eq(products.labour, false))).orderBy(asc(products.id)).for("update");
    const have = await onHand(tx, rows.map((r) => r.id));
    let off = 0, fils = 0; const worst: string[] = [];
    for (const p of rows) {
      const q = roundQty(counted.find((c) => c.id === p.id)!.quantity), change = roundQty(q - have.get(p.id)!);
      await tx.update(products).set({ countedAt: new Date() }).where(eq(products.id, p.id));
      if (!change) continue;
      off++; fils += Math.abs(Math.round(change * p.costFils)); worst.push(`${p.name}: ${qtyText(have.get(p.id)!, p.unit)} → ${qtyText(q, p.unit)}`);
      await tx.insert(stockMoves).values({ studioId: actor.studioId, productId: p.id, quantity: change, userId: actor.userId, note: `Counted ${qtyText(q, p.unit)}` });
    }
    if (fils >= 50_000) await notify(tx, actor.studioId, await managersOf(tx, actor.studioId), actor.userId, { title: `The store count is off by ${moneyShort(fils)}`, detail: worst.join("; ").slice(0, 300), href: "/procurement/stock" });
    return { counted: rows.length, off };
  });
}

/** Units the usual way, reorder levels from what was really used, and the supplier where there is only one it can be. */
export async function tidy(actor: Actor) {
  need(actor, "manage_catalogue");
  return db.transaction(async (tx) => {
    const all = await shelves(tx, actor.studioId), sources = await tx.select({ id: suppliers.id, trades: suppliers.trades }).from(suppliers).where(and(eq(suppliers.studioId, actor.studioId), eq(suppliers.status, "active")));
    const trade = new Map((await tx.select({ id: products.id, trade: products.trade }).from(products).where(and(eq(products.studioId, actor.studioId), isNotNull(products.reorderAt)))).map((p) => [p.id, p.trade]));
    let n = 0;
    for (const p of all) {
      const from = p.supplierId ? [] : sources.filter((s) => s.trades.includes(trade.get(p.id)!)), level = p.reorderAt === 0 ? levelFor(p) : 0;
      const set = { ...(unitOf(p.unit) !== p.unit ? { unit: unitOf(p.unit) } : {}), ...(level ? { reorderAt: level } : {}), ...(from.length === 1 ? { supplierId: from[0].id } : {}) };
      if (Object.keys(set).length) { await tx.update(products).set(set).where(eq(products.id, p.id)); n++; }
    }
    return n;
  });
}
/** Two names for one thing: the stock and what jobs need move to the one that stays, and the other is retired. */
export async function joinTwins(actor: Actor, keepId: string, dropId: string) {
  need(actor, "manage_catalogue");
  await db.transaction(async (tx) => {
    const both = await tx.select().from(products).where(and(eq(products.studioId, actor.studioId), inArray(products.id, [keepId, dropId]), products.active)).orderBy(asc(products.id)).for("update");
    const a = both.find((p) => p.id === keepId), b = both.find((p) => p.id === dropId);
    if (!a || !b || a === b || !sameUnit(a.unit, b.unit)) fail("These can't be joined. Reload the page.");
    const n = (await onHand(tx, [b.id])).get(b.id)!;
    if (n) await tx.insert(stockMoves).values([{ studioId: actor.studioId, productId: b.id, quantity: -n, userId: actor.userId, note: `Joined with ${a.code}` }, { studioId: actor.studioId, productId: a.id, quantity: n, userId: actor.userId, note: `Joined with ${b.code}` }]);
    await tx.update(procurementItems).set({ productId: a.id }).where(eq(procurementItems.productId, b.id));
    await tx.update(products).set({ active: false, standard: null }).where(eq(products.id, b.id));
  });
}
export async function askedFor(actor: Actor, ids: string[]) {
  need(actor, "manage_procurement");
  await db.update(products).set({ askedOn: today() }).where(and(eq(products.studioId, actor.studioId), inArray(products.id, ids)));
}

// Goods of a job that wait in the store ---------------------------------------------------------------------------

/** What of a line is still in the store. */
export const stillHeld = sql<number>`(${receiptLines.accepted} - ${receiptLines.sent})`.mapWith(Number);
const loadsOf = (studioId: string, receiptId: string) => and(eq(hauls.studioId, studioId), like(hauls.key, `store:${receiptId}%`), isNull(hauls.droppedAt));

/** What came for a job and hasn't gone to site yet, the longest waiting first. */
export async function heldGoods(studioId: string) {
  const rows = await db.select({ id: receipts.id, number: receipts.number, on: receipts.receivedOn, poId: receipts.poId, po: purchaseOrders.number, leadId: purchaseOrders.leadId, job: leads.title, tripOn: trips.day, planOn: hauls.readyOn, pickedAt: hauls.pickedAt, lineId: poLines.id, name: poLines.name, unit: poLines.unit, n: stillHeld, of: receiptLines.accepted })
    .from(receipts).innerJoin(purchaseOrders, eq(purchaseOrders.id, receipts.poId)).leftJoin(hauls, and(eq(hauls.studioId, receipts.studioId), like(hauls.key, sql`'store:' || ${receipts.id} || '%'`), isNull(hauls.droppedAt))).leftJoin(trips, eq(trips.id, hauls.tripId)).innerJoin(leads, eq(leads.id, purchaseOrders.leadId)).innerJoin(receiptLines, eq(receiptLines.receiptId, receipts.id)).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId))
    .where(and(eq(receipts.studioId, studioId), receipts.inStore, isNull(receipts.sentOn), gt(stillHeld, 0))).orderBy(asc(receipts.receivedOn), asc(receipts.createdAt), asc(poLines.name)).limit(500);
  const out = new Map<string, Omit<(typeof rows)[number], "lineId" | "name" | "unit" | "n" | "of"> & { lines: { id: string; name: string; unit: string; n: number; of: number }[] }>();
  for (const { lineId, name, unit, n, of, ...r } of rows) (out.get(r.id) ?? out.set(r.id, { ...r, lines: [] }).get(r.id)!).lines.push({ id: lineId, name, unit, n, of });
  return [...out.values()];
}
/** It left the store for its job: all of it, or only so much of some lines. True when nothing is left behind. */
export async function sendHeld(actor: Actor, receiptId: string, part: Record<string, number> = {}): Promise<boolean> {
  need(actor, "receive_goods");
  const gone = () => fail("This isn't in the store any more. Reload the page.");
  if (!isId(receiptId)) gone();
  const some = Object.entries(part).filter(([, n]) => n > 0);
  return db.transaction(async (tx) => {
    // The load first, as the driver's page does it, so the two never wait for each other.
    const load = loadsOf(actor.studioId, receiptId);
    const going = await tx.select({ pickedAt: hauls.pickedAt }).from(hauls).where(load).for("update");
    const [r] = await tx.select().from(receipts).where(and(eq(receipts.id, receiptId), eq(receipts.studioId, actor.studioId), receipts.inStore, isNull(receipts.sentOn))).for("update");
    if (!r) gone();
    const rows = await tx.select({ id: receiptLines.poLineId, n: stillHeld, sent: receiptLines.sent, name: poLines.name, unit: poLines.unit }).from(receiptLines).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId)).where(and(eq(receiptLines.receiptId, r.id), gt(stillHeld, 0))).orderBy(asc(poLines.position));
    if (!rows.length) gone();
    const out = some.length ? some.map(([id, n]) => ({ n: roundQty(n), row: rows.find((x) => x.id === id) ?? gone()! })) : rows.map((row) => ({ n: row.n, row }));
    for (const { n, row } of out) if (n > row.n) fail(`${row.name}: only ${qtyText(row.n, row.unit)} in the store`);
    const all = rows.every((x) => out.some((o) => o.row.id === x.id && o.n === x.n));
    if (!all && going.some((h) => h.pickedAt)) fail("A truck has all of it now. It is written down when it arrives.");
    for (const { n, row } of out) await tx.update(receiptLines).set({ sent: roundQty(row.sent + n) }).where(and(eq(receiptLines.receiptId, r.id), eq(receiptLines.poLineId, row.id)));
    if (all) {
      await tx.update(receipts).set({ sentOn: today() }).where(eq(receipts.id, r.id));
      // Its place on a truck is free again, or that load is there now.
      await tx.delete(hauls).where(and(load, isNull(hauls.pickedAt)));
      await tx.update(hauls).set({ droppedAt: new Date() }).where(load);
    }
    const [po] = await tx.select({ leadId: purchaseOrders.leadId, number: purchaseOrders.number }).from(purchaseOrders).where(eq(purchaseOrders.id, r.poId));
    await record(tx, actor, { leadId: po.leadId, poId: r.poId }, all ? `${r.number}: went from the store to site, ${po.number}` : `${r.number}: a part went from the store to site, ${po.number}: ${out.map((o) => `${qtyText(o.n, o.row.unit)} ${o.row.name}`).join(", ")}`);
    return all;
  });
}
