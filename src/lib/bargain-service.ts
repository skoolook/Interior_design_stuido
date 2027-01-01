import "server-only";
import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { listings, poLines, purchaseOrders, rfqAsks, rfqItems, rfqQuoteLines, rfqQuotes, rfqs, shops, suppliers } from "@/db/schema";
import { asksFor, bestAward, type Bid, type BidItem } from "./bargain";
import { beforeVat } from "./marketplace";
import { differsText, otherOffers } from "./spec-check";
import { creditDays, termsGoal } from "./supply";
import { COMMITTED, lineTotal, money, plural, today } from "./procurement";
import { itemKey } from "./profit";
import { getRfq, getRfqs, listSuppliers, priceBook } from "./procurement-data";
import { fail, lockRfq, need, record, type Actor } from "./procurement-service";
import { notify } from "./studio-service";

/** Asking suppliers for a better price, line by line, and choosing between their quotes. */
const ROUNDS = 3;

type Full = NonNullable<Awaited<ReturnType<typeof getRfq>>>;
/** A quote request with what was paid before, what to ask for and who to choose. */
export async function analyse(studioId: string, id: string, known?: { full?: Full; book?: Awaited<ReturnType<typeof priceBook>>; scored?: Awaited<ReturnType<typeof listSuppliers>>; asked?: Awaited<ReturnType<typeof asksOf>>; market?: Awaited<ReturnType<typeof marketPrices>> }) {
  const full = known?.full ?? (await getRfq(studioId, id));
  if (!full) return null;
  const [book, scored, asked] = await Promise.all([known?.book ?? priceBook(studioId), known?.scored ?? listSuppliers(studioId), known?.asked ?? asksOf(id)]);
  const market = known?.market ?? (await marketPrices(full.items)), before = byItem(book), rated = byId(scored);
  const paid = (b: { rateFils: number; supplier: string; at: Date | null }) => ({ rateFils: b.rateFils, supplier: b.supplier, on: today(b.at ?? new Date()) });
  const items: BidItem[] = full.items.map((i) => {
    const was = before.get(itemKey(i.name, i.unit));
    return { id: i.id, name: i.name, unit: i.unit, quantity: i.quantity, budgetRateFils: i.budgetRateFils, requiredOn: i.requiredOn, market: market.get(itemKey(i.name, i.unit)) ?? null, last: was ? paid(was.last) : null, best: was ? paid(was.best) : null };
  });
  const bids: Bid[] = full.quotes.filter((q) => q.status === "quoted").map((q) => ({
    id: q.id, supplier: q.supplier.name, score: rated.get(q.supplierId)?.rating.trust ?? null, validUntil: q.validUntil, deliveryFils: q.deliveryFils, leadTimeDays: q.leadTimeDays,
    rates: Object.fromEntries(q.lines.map((l) => [l.rfqItemId, l.rateFils])),
  }));
  const D = today();
  const other = Object.fromEntries(full.quotes.map((q) => [q.id, otherOffers(full.items, q.lines)]));
  // Something else isn't cheaper, it is something else. It only counts when nobody offers what was asked for.
  // Someone the studio said never to buy from is only advised when nobody else priced it.
  const never = new Set(full.quotes.filter((q) => rated.get(q.supplierId)?.prefer === false).map((q) => q.id));
  const alike = bids.map((b) => ({ ...b, rates: Object.fromEntries(Object.entries(b.rates).filter(([id]) => !(never.has(b.id) && bids.some((x) => x.rates[id] && !never.has(x.id)))).filter(([id]) => !other[b.id]?.[id] || !bids.some((x) => x.rates[id] && !other[x.id]?.[id]))) }));
  const waiting = asked.filter((a) => !a.answeredAt);
  // Not offered again: a line still open, asked about often enough, or where they gave what was asked. Coming back for more after a yes is bad manners.
  const { asks, couldSaveFils } = asksFor(items, alike, D, (quoteId, itemId) => { const mine = asked.filter((x) => x.quoteId === quoteId && x.rfqItemId === itemId); return mine.length >= ROUNDS || mine.some((x) => !x.answeredAt || (x.answerFils != null && x.answerFils <= x.targetFils)); });
  // Time to pay is worth money too. Asked for once, and only when there is a reason to give.
  const terms = full.quotes.filter((q) => q.status === "quoted" && !q.termsAskedAt).flatMap((q) => {
    const known = rated.get(q.supplierId);
    const goal = termsGoal({ supplier: q.supplier.name, terms: q.paymentTerms ?? q.supplier.paymentTerms, netFils: q.lines.reduce((s, l) => s + lineTotal(items.find((i) => i.id === l.rfqItemId)?.quantity ?? 0, l.rateFils), 0) }, creditDays(known?.paymentTerms), full.quotes.filter((o) => o.id !== q.id && o.status === "quoted").map((o) => ({ supplier: o.supplier.name, terms: o.paymentTerms })));
    return goal ? [{ quoteId: q.id, supplier: q.supplier.name, ...goal }] : [];
  });
  const won = asked.reduce((s, a) => s + (a.answerFils != null ? lineTotal(items.find((i) => i.id === a.rfqItemId)?.quantity ?? 0, a.rateFils) - lineTotal(items.find((i) => i.id === a.rfqItemId)?.quantity ?? 0, a.answerFils) : 0), 0);
  const advice = bestAward(items, alike, D);
  const left = bids.flatMap((b) => items.filter((i) => b.rates[i.id] && !alike.find((x) => x.id === b.id)!.rates[i.id]).map((i) => `${b.supplier} offers something else for ${i.name}: ${differsText(other[b.id][i.id])}`));
  if (advice && left.length) advice.reason = `${advice.reason}. ${left.slice(0, 2).join(". ")}`;
  return { full, items, bids, other, asked, waiting, asks, terms, couldSaveFils, advice, loweredFils: won };
}
type Analysis = NonNullable<Awaited<ReturnType<typeof analyse>>>;
/** The same for many requests at once, with a handful of questions to the database however many there are. */
export async function analyseAll(studioId: string, ids: string[], known: { book: Awaited<ReturnType<typeof priceBook>>; scored: Awaited<ReturnType<typeof listSuppliers>> }) {
  const [full, asks] = await Promise.all([getRfqs(studioId, ids), asksOfAll(ids)]);
  const market = await marketPrices([...full.values()].flatMap((f) => f.items)), mine = Map.groupBy(asks, (a) => a.rfqId), out = new Map<string, Analysis>();
  for (const [id, f] of full) { const a = await analyse(studioId, id, { ...known, full: f, asked: mine.get(id) ?? [], market }); if (a) out.set(id, a); }
  return out;
}
/** Looked up for every line of every quote, so the list is sorted into drawers once. */
const once = <T extends object, R>(make: (list: T) => R) => { const kept = new WeakMap<T, R>(); return (list: T) => { let r = kept.get(list); if (!r) kept.set(list, (r = make(list))); return r; }; };
const byItem = once((book: Awaited<ReturnType<typeof priceBook>>) => new Map(book.toReversed().map((b) => [itemKey(b.name, b.unit), b])));
const byId = once((list: Awaited<ReturnType<typeof listSuppliers>>) => new Map(list.map((s) => [s.id, s])));
/** The lowest price shops ask for the same thing on the marketplace today. */
async function marketPrices(items: { name: string; unit: string }[]) {
  if (!items.length) return new Map<string, number>();
  const rows = await db.select({ name: listings.name, unit: listings.unit, trn: shops.trn, fils: listings.priceFils }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(and(eq(listings.status, "live"), eq(shops.status, "live"), eq(shops.sample, false), inArray(sql`lower(${listings.name})`, [...new Set(items.map((i) => i.name.trim().toLowerCase()))])));
  const out = new Map<string, number>();
  for (const r of rows) { const key = itemKey(r.name, r.unit), fils = beforeVat(r.fils, r.trn); if (fils < (out.get(key) ?? Infinity)) out.set(key, fils); }
  return out;
}
export const asksOf = (rfqId: string) => asksOfAll([rfqId]);
const asksOfAll = async (rfqIds: string[]) => !rfqIds.length ? [] :
  db.select({ id: rfqAsks.id, rfqId: rfqQuotes.rfqId, quoteId: rfqAsks.quoteId, rfqItemId: rfqAsks.rfqItemId, round: rfqAsks.round, rateFils: rfqAsks.rateFils, targetFils: rfqAsks.targetFils, answerFils: rfqAsks.answerFils, answeredAt: rfqAsks.answeredAt, createdAt: rfqAsks.createdAt })
    .from(rfqAsks).innerJoin(rfqQuotes, eq(rfqQuotes.id, rfqAsks.quoteId)).where(inArray(rfqQuotes.rfqId, rfqIds)).orderBy(desc(rfqAsks.createdAt));

export async function askSuppliers(actor: Actor, rfqId: string, wanted: { quoteId: string; itemId: string; targetFils: number }[], terms: { quoteId: string; days: number }[] = []) {
  need(actor, "manage_procurement");
  if (!wanted.length && !terms.length) fail("Choose at least one price to ask about");
  await db.transaction(async (tx) => {
    const { rfq } = await lockRfq(tx, actor.studioId, rfqId);
    if (rfq.status !== "open") fail("This quote request is closed");
    if (rfq.dueOn < today()) fail("The deadline has passed, so suppliers can't answer. Raise a new request.");
    const lines = await tx.select({ quoteId: rfqQuoteLines.quoteId, itemId: rfqQuoteLines.rfqItemId, rateFils: rfqQuoteLines.rateFils, name: rfqItems.name }).from(rfqQuoteLines).innerJoin(rfqQuotes, eq(rfqQuotes.id, rfqQuoteLines.quoteId)).innerJoin(rfqItems, eq(rfqItems.id, rfqQuoteLines.rfqItemId)).where(and(eq(rfqQuotes.rfqId, rfqId), eq(rfqQuotes.status, "quoted")));
    for (const x of terms) {
      if (!Number.isInteger(x.days) || x.days < 1 || x.days > 180) fail("Choose 1 to 180 days");
      const [q] = await tx.update(rfqQuotes).set({ termsDays: x.days, termsAskedAt: new Date(), termsYes: null }).where(and(eq(rfqQuotes.id, x.quoteId), eq(rfqQuotes.rfqId, rfqId), eq(rfqQuotes.status, "quoted"))).returning({ id: rfqQuotes.id });
      if (!q) fail("One of these prices has changed. Reload the page.");
    }
    if (terms.length) await record(tx, actor, { leadId: rfq.leadId, rfqId }, `Asked ${plural(terms.length, "supplier")} for more time to pay on ${rfq.number}`);
    if (!wanted.length) return;
    const before = await tx.select().from(rfqAsks).where(inArray(rfqAsks.quoteId, [...new Set(wanted.map((w) => w.quoteId))]));
    const rows = wanted.map((w) => {
      const line = lines.find((l) => l.quoteId === w.quoteId && l.itemId === w.itemId) ?? fail("One of these prices has changed. Reload the page.");
      if (!(w.targetFils > 0) || w.targetFils >= line.rateFils) fail(`Ask for less than ${money(line.rateFils)} for ${line.name}`);
      const mine = before.filter((b) => b.quoteId === w.quoteId && b.rfqItemId === w.itemId);
      if (mine.some((b) => !b.answeredAt)) fail(`You are still waiting for an answer about ${line.name}`);
      if (mine.length >= ROUNDS) fail(`You asked about ${line.name} ${ROUNDS} times already`);
      return { quoteId: w.quoteId, rfqItemId: w.itemId, round: mine.length + 1, rateFils: line.rateFils, targetFils: w.targetFils, askedById: actor.userId };
    });
    await tx.insert(rfqAsks).values(rows);
    const who = new Set(rows.map((r) => r.quoteId)).size;
    await record(tx, actor, { leadId: rfq.leadId, rfqId }, `Asked ${plural(who, "supplier")} for a better price on ${plural(rows.length, "line")} of ${rfq.number}`);
  });
}

/** What the supplier sees on their link: the lines, their own price and the one asked for. Never why, and never anyone else's. */
export const openAsks = (quoteId: string) =>
  db.select({ itemId: rfqAsks.rfqItemId, name: rfqItems.name, unit: rfqItems.unit, quantity: rfqItems.quantity, rateFils: rfqQuoteLines.rateFils, targetFils: rfqAsks.targetFils })
    .from(rfqAsks).innerJoin(rfqItems, eq(rfqItems.id, rfqAsks.rfqItemId)).innerJoin(rfqQuoteLines, and(eq(rfqQuoteLines.quoteId, rfqAsks.quoteId), eq(rfqQuoteLines.rfqItemId, rfqAsks.rfqItemId)))
    .where(and(eq(rfqAsks.quoteId, quoteId), isNull(rfqAsks.answeredAt))).orderBy(rfqItems.name);

/** The supplier's answer. A price can only come down here; for anything else they change their quote. */
export async function answerAsks(token: string, input: { all: true } | { rates: Record<string, number> }) {
  await db.transaction(async (tx) => {
    const [ref] = await tx.select({ quoteId: rfqQuotes.id, rfqId: rfqQuotes.rfqId, name: suppliers.name, studioId: suppliers.studioId }).from(rfqQuotes).innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId)).where(eq(rfqQuotes.token, token));
    if (!ref) fail("This link is not valid");
    const { rfq } = await lockRfq(tx, ref.studioId, ref.rfqId);
    if (rfq.status !== "open" || rfq.dueOn < today()) fail("This quote request has closed");
    const open = await tx.select({ ask: rfqAsks, rateFils: rfqQuoteLines.rateFils, name: rfqItems.name }).from(rfqAsks).innerJoin(rfqQuoteLines, and(eq(rfqQuoteLines.quoteId, rfqAsks.quoteId), eq(rfqQuoteLines.rfqItemId, rfqAsks.rfqItemId))).innerJoin(rfqItems, eq(rfqItems.id, rfqAsks.rfqItemId)).where(and(eq(rfqAsks.quoteId, ref.quoteId), isNull(rfqAsks.answeredAt)));
    if (!open.length) fail("This has been answered already");
    let lower = 0;
    for (const o of open) {
      const now = "all" in input ? Math.min(o.rateFils, o.ask.targetFils) : (input.rates[o.ask.rfqItemId] || o.rateFils);
      if (now > o.rateFils) fail(`Your new price for ${o.name} is higher than ${money(o.rateFils)}. Change your quote below instead.`);
      if (now < o.rateFils) lower++;
      await tx.update(rfqQuoteLines).set({ rateFils: now }).where(and(eq(rfqQuoteLines.quoteId, ref.quoteId), eq(rfqQuoteLines.rfqItemId, o.ask.rfqItemId)));
      await tx.update(rfqAsks).set({ answerFils: now, answeredAt: new Date() }).where(eq(rfqAsks.id, o.ask.id));
    }
    await tx.update(rfqQuotes).set({ submittedAt: new Date() }).where(eq(rfqQuotes.id, ref.quoteId));
    await record(tx, { studioId: ref.studioId, name: ref.name }, { leadId: rfq.leadId, rfqId: rfq.id }, lower ? `Lowered ${plural(lower, "price")} on ${rfq.number}` : `Kept their prices on ${rfq.number}`);
    await notify(tx, ref.studioId, [...new Set([rfq.createdById, ...open.map((o) => o.ask.askedById)])], null, { title: lower ? `${ref.name} lowered ${plural(lower, "price")}` : `${ref.name} keeps their prices`, detail: rfq.number, href: `/procurement/rfqs/${rfq.id}` });
  });
}

/** Yes to more time to pay goes into their quote, and from there into the order. */
export async function answerTerms(token: string, yes: boolean) {
  await db.transaction(async (tx) => {
    const [ref] = await tx.select({ q: rfqQuotes, name: suppliers.name, studioId: suppliers.studioId }).from(rfqQuotes).innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId)).where(eq(rfqQuotes.token, token));
    if (!ref) fail("This link is not valid");
    const { rfq } = await lockRfq(tx, ref.studioId, ref.q.rfqId);
    if (rfq.status !== "open" || rfq.dueOn < today()) fail("This quote request has closed");
    if (!ref.q.termsAskedAt || ref.q.termsYes != null) fail("This has been answered already");
    await tx.update(rfqQuotes).set({ termsYes: yes, ...(yes ? { paymentTerms: `${ref.q.termsDays} days from delivery` } : {}) }).where(eq(rfqQuotes.id, ref.q.id));
    const said = yes ? `Gives ${ref.q.termsDays} days to pay on ${rfq.number}` : `Keeps their payment terms on ${rfq.number}`;
    await record(tx, { studioId: ref.studioId, name: ref.name }, { leadId: rfq.leadId, rfqId: rfq.id }, said);
    await notify(tx, ref.studioId, [rfq.createdById], null, { title: `${ref.name} ${yes ? `gives ${ref.q.termsDays} days to pay` : "keeps their payment terms"}`, detail: rfq.number, href: `/procurement/rfqs/${rfq.id}` });
  });
}

/** How a supplier's prices compare, and what asking has brought. */
export async function priceRecord(studioId: string) {
  const [lines, asks] = await Promise.all([
    db.select({ supplierId: rfqQuotes.supplierId, itemId: rfqQuoteLines.rfqItemId, rateFils: rfqQuoteLines.rateFils }).from(rfqQuoteLines).innerJoin(rfqQuotes, eq(rfqQuotes.id, rfqQuoteLines.quoteId)).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).where(and(eq(rfqs.studioId, studioId), sql`${rfqs.status} <> 'cancelled'`)),
    db.select({ supplierId: rfqQuotes.supplierId, rateFils: rfqAsks.rateFils, answerFils: rfqAsks.answerFils, quantity: rfqItems.quantity }).from(rfqAsks).innerJoin(rfqQuotes, eq(rfqQuotes.id, rfqAsks.quoteId)).innerJoin(rfqItems, eq(rfqItems.id, rfqAsks.rfqItemId)).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).where(eq(rfqs.studioId, studioId)),
  ]);
  const items = Map.groupBy(lines, (l) => l.itemId);
  const out = new Map<string, { compared: number; lowest: number; above: number | null; asked: number; lowered: number; cutPct: number | null; savedFils: number }>();
  for (const id of new Set([...lines, ...asks].map((x) => x.supplierId))) {
    // One quote on its own says nothing about whether it is dear.
    const fair = lines.filter((l) => l.supplierId === id && items.get(l.itemId)!.length > 1).map((l) => { const low = Math.min(...items.get(l.itemId)!.map((x) => x.rateFils)); return (l.rateFils / low - 1) * 100; });
    const mine = asks.filter((a) => a.supplierId === id && a.answerFils != null);
    const down = mine.filter((a) => a.answerFils! < a.rateFils);
    const mean = (n: number[]) => (n.length ? Math.round((n.reduce((s, x) => s + x, 0) / n.length) * 10) / 10 : null);
    out.set(id, { compared: fair.length, lowest: fair.filter((x) => x === 0).length, above: mean(fair), asked: mine.length, lowered: down.length, cutPct: mean(down.map((a) => (1 - a.answerFils! / a.rateFils) * 100)), savedFils: down.reduce((s, a) => s + lineTotal(a.quantity, a.rateFils) - lineTotal(a.quantity, a.answerFils!), 0) });
  }
  return out;
}

/** What careful buying brought on orders already placed: against the first quote, and against what was paid the time before. */
export async function buyingWins(studioId: string, now = today()) {
  const [bought, asks] = await Promise.all([
    db.select({ name: poLines.name, unit: poLines.unit, quantity: poLines.quantity, rateFils: poLines.rateFils, itemId: poLines.itemId, rfqId: purchaseOrders.rfqId, supplierId: purchaseOrders.supplierId, at: purchaseOrders.approvedAt }).from(poLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId)).where(and(eq(purchaseOrders.studioId, studioId), inArray(purchaseOrders.status, COMMITTED))).orderBy(asc(purchaseOrders.approvedAt)),
    db.select({ rfqId: rfqQuotes.rfqId, supplierId: rfqQuotes.supplierId, itemId: rfqItems.itemId, rateFils: rfqAsks.rateFils }).from(rfqAsks).innerJoin(rfqQuotes, eq(rfqQuotes.id, rfqAsks.quoteId)).innerJoin(rfqItems, eq(rfqItems.id, rfqAsks.rfqItemId)).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).where(and(eq(rfqs.studioId, studioId), eq(rfqAsks.round, 1))),
  ]);
  const months = Array.from({ length: 6 }, (_, n) => { const d = new Date(`${now.slice(0, 7)}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 5 + n); return { month: d.toISOString().slice(0, 7), fils: 0 }; });
  const paid = new Map<string, number>();
  let askedFils = 0, lastFils = 0;
  for (const b of bought) {
    const first = asks.find((a) => a.rfqId === b.rfqId && a.supplierId === b.supplierId && a.itemId === b.itemId);
    const saved = first ? lineTotal(b.quantity, first.rateFils) - lineTotal(b.quantity, b.rateFils) : 0;
    askedFils += saved;
    const m = b.at && months.find((x) => x.month === today(b.at!).slice(0, 7));
    if (m) m.fils += saved;
    const key = itemKey(b.name, b.unit), before = paid.get(key);
    if (before != null) lastFils += lineTotal(b.quantity, before) - lineTotal(b.quantity, b.rateFils);
    paid.set(key, b.rateFils);
  }
  return { askedFils, lastFils, months };
}
