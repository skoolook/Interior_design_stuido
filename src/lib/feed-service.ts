import "server-only";
import { and, asc, count, desc, eq, gte, isNull, lt, min, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { listingPrices, listings, materials, memberships, poLines, products, purchaseOrders, procurementItems, shopFeeds, shops, studios, suppliers, type Shop } from "@/db/schema";
import { codeFrom } from "./catalogue";
import { isCustom } from "./made-to-order";
import { dayText, money, today } from "./procurement";
import { byToken } from "./supplier-link";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { membersWith, notify } from "./studio-service";
import { chunk, follow } from "./marketplace-service";

/**
 * How the marketplace fills itself. A supplier who already sells to a studio opens a shop and brings
 * the products from their page at the studio, at a public price they set. After that their own answers
 * ("in stock", "new price") reach the shop in the same moment. What a studio negotiated is never shown:
 * the public price is what the supplier typed, or their own list price with their own addition.
 */

const NOBODY = "00000000-0000-0000-0000-000000000000";
// What still waits for the studio's yes is the supplier's to sell all the same.
const theirs = { p: or(products.active, products.pending), m: or(materials.active, materials.pending) };
type Goods = { code: string; name: string; brand: string | null; category: string; spec: string | null; unit: string; costFils: number; w: number | null; d: number | null; h: number | null; shape: string | null; stock: number | null; days: number | null; gone: boolean };
async function goodsOf(tx: Tx | typeof db, supplierId: string, codes?: string[]): Promise<Goods[]> {
  const [ps, ms] = await Promise.all([
    tx.select().from(products).where(and(eq(products.supplierId, supplierId), theirs.p, eq(products.labour, false), isNull(products.listingId), codes ? inArray(products.code, codes) : undefined)).limit(10_000),
    tx.select().from(materials).where(and(eq(materials.supplierId, supplierId), theirs.m, codes ? inArray(materials.code, codes) : undefined)).limit(10_000),
  ]);
  const rows: Goods[] = [
    ...ps.map((p) => ({ code: p.code, name: p.name, brand: p.brand, category: p.category ?? "Other", spec: p.spec, unit: p.unit, costFils: p.supplierPriceFils ?? 0, w: p.widthMm, d: p.depthMm, h: p.heightMm, shape: p.shape, stock: p.supplierStatus === "available" ? p.supplierQty : null, days: p.supplierDays, gone: p.supplierStatus === "unavailable" })),
    ...ms.map((m) => ({ code: m.code, name: m.name, brand: m.vendor, category: "Fabrics and finishes", spec: null, unit: m.sheetL ? "sheet" : "sqm", costFils: m.supplierPriceFils ?? 0, w: m.sheetW, d: null, h: m.sheetL, shape: null, stock: m.confirmedAt && m.status === "available" ? m.supplierQty : null, days: m.leadDays, gone: !!m.confirmedAt && m.status === "unavailable" })),
  ];
  // A finish that is also a product is the same goods.
  return [...new Map(rows.map((r) => [r.code, r])).values()];
}

/** What the supplier would bring: only things they have priced themselves. */
export async function feedPreview(token: string) {
  const row = await byToken(token);
  if (!row) return null;
  const id = row.supplier.id;
  const [[p], [m], [f]] = await Promise.all([
    db.select({ all: count(), ready: count(products.supplierPriceFils) }).from(products).where(and(eq(products.supplierId, id), theirs.p, eq(products.labour, false), isNull(products.listingId))),
    db.select({ all: count(), ready: count(materials.supplierPriceFils) }).from(materials).where(and(eq(materials.supplierId, id), theirs.m)),
    db.select().from(shopFeeds).where(eq(shopFeeds.supplierId, id)),
  ]);
  const ready = p.ready + m.ready;
  return { studio: row.studio.name, supplier: row.supplier.name, ready, unpriced: p.all + m.all - ready, feed: f ?? null };
}
export async function joinFeed(shop: Shop, token: string, upliftPct: number, leadDays: number) {
  if (shop.sample) fail("The demo shop keeps its sample products");
  const row = (await byToken(token)) ?? fail("That page is closed. Ask the studio for a new link.");
  // The studio knows this link too, but these goods aren't theirs to sell.
  const [insider] = await db.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, row.studio.id), eq(memberships.userId, shop.ownerId ?? NOBODY)));
  if (insider) fail("Only the supplier can do this, from their own account");
  if (!(upliftPct >= 0 && upliftPct <= 500)) fail("Your addition must be between 0 and 500%");
  return db.transaction(async (tx) => {
    const [taken] = await tx.select({ shopId: shopFeeds.shopId }).from(shopFeeds).where(eq(shopFeeds.supplierId, row.supplier.id));
    if (taken && taken.shopId !== shop.id) fail("Another shop brings these products already");
    const [feed] = await tx.insert(shopFeeds).values({ shopId: shop.id, supplierId: row.supplier.id, upliftPct, leadDays }).onConflictDoUpdate({ target: shopFeeds.supplierId, set: { upliftPct, leadDays } }).returning();
    return pour(tx, feed);
  });
}
export async function leaveFeed(shop: Shop, supplierId: string) {
  await db.delete(shopFeeds).where(and(eq(shopFeeds.shopId, shop.id), eq(shopFeeds.supplierId, supplierId)));
}
export const feedsOf = (shopId: string) =>
  db.select({ supplierId: shopFeeds.supplierId, upliftPct: shopFeeds.upliftPct, leadDays: shopFeeds.leadDays, at: shopFeeds.pouredAt, supplier: suppliers.name, studio: studios.name }).from(shopFeeds)
    .innerJoin(suppliers, eq(suppliers.id, shopFeeds.supplierId)).innerJoin(studios, eq(studios.id, suppliers.studioId)).where(eq(shopFeeds.shopId, shopId)).orderBy(asc(studios.name));

const publicPrice = (fils: number, pct: number, vat: boolean) => Math.round((fils * (100 + pct) * (vat ? 1.05 : 1)) / 100);
/** New products come in, known ones get the price and the stock. What the shop wrote about them stays. */
async function pour(tx: Tx, feed: typeof shopFeeds.$inferSelect, codes?: string[]) {
  const [[shop], goods] = await Promise.all([tx.select().from(shops).where(eq(shops.id, feed.shopId)), goodsOf(tx, feed.supplierId, codes)]);
  const ready = goods.filter((g) => g.costFils > 0), ids: string[] = [];
  for (const part of chunk(ready, 500))
    ids.push(...(await tx.insert(listings).values(part.map((g) => ({
      shopId: shop.id, code: g.code, name: g.name, brand: g.brand, category: g.category, spec: g.spec, unit: g.unit, priceFils: publicPrice(g.costFils, feed.upliftPct, !!shop.trn), widthMm: g.w, depthMm: g.d, heightMm: g.h, shape: g.shape,
      stock: g.gone ? 0 : g.stock, leadDays: g.days ?? feed.leadDays,
    }))).onConflictDoUpdate({ target: [listings.shopId, listings.code], set: { priceFils: sql`excluded.price_fils`, stock: sql`excluded.stock`, leadDays: sql`excluded.lead_days`, updatedAt: new Date() } }).returning({ id: listings.id })).map((r) => r.id));
  if (ids.length) await follow(tx, ids);
  await tx.update(shopFeeds).set({ pouredAt: new Date() }).where(eq(shopFeeds.id, feed.id));
  return ids.length;
}
/** Called whenever a supplier says something about their goods, in the same transaction. */
export async function pourFor(tx: Tx, supplierId: string, codes: string[]) {
  const [feed] = await tx.select().from(shopFeeds).where(eq(shopFeeds.supplierId, supplierId));
  if (feed && codes.length) await pour(tx, feed, codes);
}

/** The supplier's price now. The studio's cost follows at once, and its buyers hear of a real change. */
export async function newPrice(tx: Tx, supplier: { id: string; studioId: string; name: string }, code: string, fils: number) {
  const now = new Date(), set = { supplierPriceFils: fils, costFils: fils, updatedAt: now };
  const p = await tx.select({ id: products.id, name: products.name, was: products.costFils, kept: products.supplierPriceFils, until: products.priceUntil }).from(products).where(and(eq(products.studioId, supplier.studioId), eq(products.supplierId, supplier.id), eq(products.code, code)));
  const m = await tx.select({ id: materials.id, name: materials.name, was: materials.costFils }).from(materials).where(and(eq(materials.studioId, supplier.studioId), eq(materials.supplierId, supplier.id), eq(materials.code, code)));
  // They gave their word on it, and a quotation to a client stands on that.
  const held = p.find((x) => x.until && x.until >= today() && x.kept != null && fils > x.kept);
  if (held) fail(`You agreed to keep ${money(held.kept!)} for ${held.name} until ${dayText(held.until)}. You can lower it, not raise it.`);
  // A slipped comma would reach every quotation and the shop at once.
  const before = p[0] ?? m[0];
  if (before?.was && (fils < before.was * 0.4 || fils > before.was * 2.5)) fail(`Check the price of ${before.name}: it was ${money(before.was)}, and now it says ${money(fils)}`);
  if (p.length) await tx.update(products).set(set).where(inArray(products.id, p.map((x) => x.id)));
  if (m.length) await tx.update(materials).set(set).where(inArray(materials.id, m.map((x) => x.id)));
  const old = p[0] ?? m[0];
  if (!old?.was || old.was === fils) return;
  const pct = Math.round(((fils - old.was) / old.was) * 100);
  if (Math.abs(pct) < 1) return;
  const people = await membersWith(tx, supplier.studioId, ["buyer", "estimator"]);
  await notify(tx, supplier.studioId, people.map((x) => x.id), null, { title: `${supplier.name}: ${old.name} is ${Math.abs(pct)}% ${pct > 0 ? "dearer" : "cheaper"}`, detail: pct > 0 ? "Check the quotations that aren't sent yet." : "Good time to order.", href: p[0] ? `/catalogue/${p[0].id}` : `/procurement/suppliers/${supplier.id}` });
}

// The catalogue learns from what was bought -------------------------------------------

type Bought = { name: string; unit: string; spec: string | null; rateFils: number; supplierId: string; trade: string | null; number: string; times: number };
const same = (name: string, unit: string) => `${name.toLowerCase().replace(/[^\p{L}\d]+/gu, " ").trim()}|${unit}`;
/** Things that were ordered from suppliers and that the catalogue doesn't know yet, newest price each. */
export async function boughtNotListed(studioId: string): Promise<Bought[]> {
  const [lines, known] = await Promise.all([
    db.select({ name: poLines.name, unit: poLines.unit, spec: poLines.spec, rateFils: poLines.rateFils, supplierId: purchaseOrders.supplierId, trade: sql<string | null>`(select ${procurementItems.trade}::text from ${procurementItems} where ${procurementItems.id} = ${poLines.itemId})`, number: purchaseOrders.number })
      .from(poLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
      .where(and(eq(purchaseOrders.studioId, studioId), inArray(purchaseOrders.status, ["sent", "acknowledged", "closed"]))).orderBy(desc(purchaseOrders.createdAt)).limit(20_000),
    db.select({ name: products.name, unit: products.unit }).from(products).where(eq(products.studioId, studioId)),
  ]);
  const have = new Set(known.map((k) => same(k.name, k.unit))), out = new Map<string, Bought>();
  for (const l of lines) {
    const key = same(l.name, l.unit);
    if (have.has(key) || !(l.rateFils > 0) || isCustom(l)) continue;
    const old = out.get(key);
    if (old) old.times++; else out.set(key, { ...l, times: 1 });
  }
  return [...out.values()];
}
export async function learnBought(actor: Actor, markupPct: number) {
  need(actor, "manage_catalogue");
  const rows = await boughtNotListed(actor.studioId);
  if (!rows.length) return 0;
  let n = 0;
  await db.transaction(async (tx) => {
    for (const part of chunk(rows, 500))
      n += (await tx.insert(products).values(part.map((r) => ({
        studioId: actor.studioId, code: codeFrom(r.name, r.unit), name: r.name, spec: r.spec, category: null, trade: r.trade ?? "other", unit: r.unit, costFils: r.rateFils, priceFils: Math.ceil((r.rateFils * (100 + markupPct)) / 100), supplierId: r.supplierId, showcase: false,
      })) as (typeof products.$inferInsert)[]).onConflictDoNothing().returning({ id: products.id })).length;
  });
  return n;
}

// Prices that can be trusted ----------------------------------------------------------

export const STALE_DAYS = 14;
/** The lowest and the last price of the past 90 days. */
export async function priceStory(listingId: string) {
  const since = new Date(Date.now() - 90 * 86_400_000);
  const rows = await db.select({ fils: listingPrices.fils, at: listingPrices.at }).from(listingPrices).where(and(eq(listingPrices.listingId, listingId), gte(listingPrices.at, since))).orderBy(asc(listingPrices.at)).limit(400);
  return { rows, lowest: rows.length > 1 ? Math.min(...rows.map((r) => r.fils)) : null, first: rows[0]?.fils ?? null };
}
/** The same thing in other shops: the lowest price of it, seen by whoever compares. */
export async function lowestOf(l: { name: string; unit: string }, sample: boolean) {
  const [r] = await db.select({ fils: min(listings.priceFils), n: count() }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(and(eq(shops.status, "live"), eq(shops.sample, sample), eq(listings.status, "live"), eq(sql`lower(${listings.name})`, l.name.toLowerCase()), eq(listings.unit, l.unit)));
  return { fils: r.fils, n: r.n };
}
const oldPrices = (shopId: string) => and(eq(listings.shopId, shopId), eq(listings.status, "live"), lt(listings.updatedAt, new Date(Date.now() - STALE_DAYS * 86_400_000)));
export async function staleOf(shopId: string) {
  const [r] = await db.select({ n: count() }).from(listings).where(oldPrices(shopId));
  return r.n;
}
export async function stillRight(shop: Shop) {
  return (await db.update(listings).set({ updatedAt: new Date() }).where(oldPrices(shop.id)).returning({ id: listings.id })).length;
}
