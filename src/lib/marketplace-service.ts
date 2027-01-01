import "server-only";
import { and, asc, count, desc, eq, gt, gte, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { commissionPayments, listingPhotos, listings, marketEvents, marketOrderLines, marketOrders, marketReviews, memberships, products, shops, suppliers, type Listing, type Shop } from "@/db/schema";
import { codeFrom, readProducts } from "./catalogue";
import { DEPARTMENTS, OWN } from "./departments";
import { sniffType } from "./files";
import { AREAS, beforeVat, givesBack, isOpen, mayMove, orderNo, orderSum, quantityProblem, slugOf, type BasketItem, type ListingStatus, type OrderStatus, type PayBy, type ShopStatus } from "./marketplace";
import { isId, parseDelimited as parse, today } from "./procurement";
import { fail, need, newToken, type Actor, type Tx } from "./procurement-service";
import { guessShape } from "./shapes";
import { roomFor } from "./storage";
import { notify } from "./studio-service";

/**
 * The marketplace. Shops sell to anyone, and each order is between the buyer and
 * one shop: the buyer pays the shop, and the shop owes the marketplace its
 * commission once the order is delivered.
 *
 * `sample` splits everything in two. The demo's made-up shops and the real ones
 * never appear together, so nobody can really order from a shop that isn't real.
 */

const LIMIT_DEMO = "This is switched off in the shared demo.";
/** Products added in the demo. Only people in the demo see them, so strangers can't write on a public page. */
const DEMO_CODE = "DEMO-";
export type Side = { sample: boolean; /** Inside the demo itself. */ demo?: boolean };

/** The real shops as soon as one is open. Until then, the sample ones. */
export async function hasRealShops() {
  const [row] = await db.select({ id: shops.id }).from(shops).where(and(eq(shops.sample, false), eq(shops.status, "live"))).limit(1);
  return !!row;
}

const seen = (side: Side) => and(eq(shops.sample, side.sample), eq(shops.status, "live"), eq(listings.status, "live"), side.sample && !side.demo ? sql`${listings.code} not like ${`${DEMO_CODE}%`}` : undefined);

// Browsing --------------------------------------------------------------------------

export const MARKET_PAGE = 24;
export const SORTS = { popular: "Most ordered", low: "Lowest price", high: "Highest price", new: "Newest" } as const;
export type Find = { q?: string; department?: string; category?: string; shopId?: string; area?: string; inStock?: boolean; maxFils?: number; sort?: keyof typeof SORTS; page?: number };
const card = {
  id: listings.id, name: listings.name, brand: listings.brand, category: listings.category, unit: listings.unit, priceFils: listings.priceFils, stock: listings.stock, minQty: listings.minQty, leadDays: listings.leadDays,
  image: listings.imageUrl, shape: listings.shape, w: listings.widthMm, d: listings.depthMm, h: listings.heightMm, shop: shops.name, slug: shops.slug,
};
export async function browse(side: Side, f: Find) {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => sql`${listings.search} like ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`);
  const known = Object.values(DEPARTMENTS).flat();
  const where = and(
    seen(side), ...words,
    f.category ? eq(listings.category, f.category) : f.department === OWN ? sql`${listings.category} not in ${known}` : f.department ? inArray(listings.category, DEPARTMENTS[f.department] ?? [""]) : undefined,
    f.shopId ? eq(shops.id, f.shopId) : undefined,
    f.area ? sql`${f.area} = any(${shops.areas})` : undefined,
    f.inStock ? gte(listings.stock, listings.minQty) : undefined,
    f.maxFils ? lte(listings.priceFils, f.maxFils) : undefined,
  );
  const order: SQL[] = { popular: [desc(listings.sold), asc(listings.name)], low: [asc(listings.priceFils), asc(listings.name)], high: [desc(listings.priceFils), asc(listings.name)], new: [desc(listings.createdAt), asc(listings.name)] }[f.sort ?? "popular"];
  const page = Math.max(1, Math.min(2_000, Math.floor(f.page || 1)));
  const [rows, [{ n }]] = await Promise.all([
    db.select(card).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(where).orderBy(...order, asc(listings.id)).limit(MARKET_PAGE).offset((page - 1) * MARKET_PAGE),
    db.select({ n: count() }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(where),
  ]);
  return { rows, total: n, page, pages: Math.max(1, Math.ceil(n / MARKET_PAGE)) };
}
export type MarketCard = Awaited<ReturnType<typeof browse>>["rows"][number];

export const categories = (side: Side, shopId?: string) =>
  db.select({ name: listings.category, n: count() }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(and(seen(side), shopId ? eq(shops.id, shopId) : undefined)).groupBy(listings.category).orderBy(asc(listings.category));

const rating = {
  stars: sql<number | null>`(select round(avg(r.stars), 1)::float8 from market_reviews r where r.shop_id = "shops"."id" and not r.hidden)`,
  reviews: sql<number>`(select count(*)::int from market_reviews r where r.shop_id = "shops"."id" and not r.hidden)`,
};
export const liveShops = (side: Side) =>
  db
    .select({ id: shops.id, slug: shops.slug, name: shops.name, about: shops.about, brandColor: shops.brandColor, areas: shops.areas, n: count(listings.id), ...rating })
    .from(shops)
    .innerJoin(listings, eq(listings.shopId, shops.id))
    .where(seen(side))
    .groupBy(shops.id)
    .orderBy(desc(count(listings.id)), asc(shops.name))
    .limit(100);

/** What a shopper may know about a shop: no owner, bank details, licence or commission. */
const front = { id: shops.id, slug: shops.slug, name: shops.name, about: shops.about, brandColor: shops.brandColor, areas: shops.areas, payBy: shops.payBy, deliveryFils: shops.deliveryFils, freeFromFils: shops.freeFromFils, minOrderFils: shops.minOrderFils, returnsNote: shops.returnsNote, trn: shops.trn, licenceNo: shops.licenceNo, ...rating };
export async function shopFront(side: Side, slug: string) {
  const [shop] = await db.select(front).from(shops).where(and(eq(shops.slug, slug), eq(shops.sample, side.sample), eq(shops.status, "live")));
  return shop ?? null;
}
export const reviewsOf = (shopId: string) =>
  db.select({ stars: marketReviews.stars, body: marketReviews.body, reply: marketReviews.reply, at: marketReviews.createdAt }).from(marketReviews).where(and(eq(marketReviews.shopId, shopId), eq(marketReviews.hidden, false))).orderBy(desc(marketReviews.createdAt)).limit(20);
export async function listingPage(side: Side, id: string) {
  if (!isId(id)) return null;
  const [row] = await db.select({ p: { ...card, spec: listings.spec, description: listings.description, sold: listings.sold, updatedAt: listings.updatedAt }, shop: front }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(and(eq(listings.id, id), seen(side)));
  if (!row) return null;
  const photos = await db.select({ id: listingPhotos.id }).from(listingPhotos).where(eq(listingPhotos.listingId, id)).orderBy(asc(listingPhotos.createdAt));
  return { ...row, photos: photos.map((x) => `/market/photo/${x.id}`) };
}
export async function listingPhoto(id: string) {
  if (!isId(id)) return null;
  const [row] = await db.select().from(listingPhotos).where(eq(listingPhotos.id, id));
  return row ?? null;
}

// Basket and checkout ---------------------------------------------------------------

/** The basket as the shops see it now: today's prices, one part for each shop. */
export async function basketView(side: Side, items: BasketItem[]) {
  const rows = items.length ? await db.select({ l: listings, shop: shops }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(and(seen(side), inArray(listings.id, items.map((i) => i.id)))) : [];
  const by = new Map(rows.map((r) => [r.l.id, r]));
  const parts = new Map<string, { shop: Shop; lines: { l: Listing; quantity: number; problem: string | null }[] }>();
  for (const i of items) {
    const r = by.get(i.id);
    if (!r) continue;
    const part = parts.get(r.shop.id) ?? { shop: r.shop, lines: [] };
    part.lines.push({ l: r.l, quantity: i.quantity, problem: quantityProblem(r.l, i.quantity) });
    parts.set(r.shop.id, part);
  }
  const list = [...parts.values()].map((p) => ({ ...p, sum: orderSum(p.lines.map((x) => ({ priceFils: x.l.priceFils, quantity: x.quantity })), p.shop) }));
  return { parts: list, gone: items.length - rows.length, totalFils: list.reduce((s, p) => s + p.sum.totalFils, 0) };
}

export type Buyer = { name: string; phone: string; email: string | null; trn: string | null; area: string; address: string; note: string | null };
/** Practice orders are open to anyone who looks, so no real person's details are kept on them. */
const SAMPLE_BUYER = { name: "Sample buyer", phone: "+971 50 000 0000", email: null, trn: null, address: "Sample address", note: null };

/**
 * Places one order for each shop in the basket, all or none. The goods are taken
 * off the shelf at once, so two people can't buy the last one.
 */
export async function placeOrder(side: Side, o: { items: BasketItem[]; buyer: Buyer; payBy: Record<string, PayBy>; basketId: string; expectedFils: number; buyerId: string | null; studioId: string | null }) {
  if (!isId(o.basketId)) fail("Something went wrong. Reload the page and try again.");
  if (!o.items.length) fail("Your basket is empty");
  if (!(AREAS as readonly string[]).includes(o.buyer.area)) fail("Choose where it goes");
  const buyer = side.sample ? { ...o.buyer, ...SAMPLE_BUYER } : o.buyer;
  return db.transaction(async (tx) => {
    // The same basket sent twice waits here, then finds the first one's orders.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${o.basketId}, 0))`);
    const [again] = await tx.select({ token: marketOrders.token }).from(marketOrders).where(eq(marketOrders.basketId, o.basketId)).limit(1);
    if (again) return again.token;
    const locked = await tx.select().from(listings).where(inArray(listings.id, o.items.map((i) => i.id))).orderBy(asc(listings.id)).for("update");
    const shopRows = locked.length ? await tx.select().from(shops).where(inArray(shops.id, [...new Set(locked.map((l) => l.shopId))])).for("share") : [];
    const shopOf = new Map(shopRows.map((s) => [s.id, s]));
    const listingOf = new Map(locked.map((l) => [l.id, l]));
    const parts = new Map<string, { l: Listing; quantity: number }[]>();
    for (const i of o.items) {
      const l = listingOf.get(i.id);
      const s = l && shopOf.get(l.shopId);
      if (!l || !s || l.status !== "live" || s.status !== "live" || s.sample !== side.sample) fail("Something in your basket is no longer sold. Look at the basket again.");
      const problem = quantityProblem(l, i.quantity);
      if (problem) fail(problem);
      parts.set(s.id, [...(parts.get(s.id) ?? []), { l, quantity: i.quantity }]);
    }
    const hourAgo = new Date(Date.now() - 3_600_000);
    if (!side.sample) {
      const [{ n }] = await tx.select({ n: count() }).from(marketOrders).where(and(eq(marketOrders.buyerPhone, buyer.phone), eq(marketOrders.status, "placed"), gt(marketOrders.createdAt, hourAgo)));
      if (n + parts.size > 12) fail("You have many orders waiting for an answer. Try again in an hour.");
    }
    const token = newToken();
    let total = 0;
    const plan = [...parts].map(([shopId, lines]) => {
      const shop = shopOf.get(shopId)!;
      const sum = orderSum(lines.map((x) => ({ priceFils: x.l.priceFils, quantity: x.quantity })), shop);
      const payBy = o.payBy[shopId] ?? shop.payBy[0];
      if (!shop.areas.includes(buyer.area)) fail(`${shop.name} doesn't deliver to ${buyer.area}`);
      if (sum.shortFils) fail(`${shop.name} takes orders from AED ${(shop.minOrderFils / 100).toLocaleString("en-US")}`);
      if (!shop.payBy.includes(payBy)) fail(`Choose how to pay ${shop.name}`);
      total += sum.totalFils;
      return { shop, lines, sum, payBy };
    });
    if (total !== o.expectedFils) fail("A price has changed since you opened the basket. Check the new total, then order.");
    for (const { shop, lines, sum, payBy } of plan) {
      const [{ n }] = await tx.select({ n: count() }).from(marketOrders).where(and(eq(marketOrders.shopId, shop.id), gt(marketOrders.createdAt, hourAgo)));
      if (n >= 200) fail(`${shop.name} is getting too many orders right now. Try again later.`);
      const [order] = await tx
        .insert(marketOrders)
        .values({ shopId: shop.id, basketId: o.basketId, token, buyerId: o.buyerId, studioId: o.studioId, buyerName: buyer.name, buyerPhone: buyer.phone, buyerEmail: buyer.email, buyerTrn: buyer.trn, area: buyer.area, address: buyer.address, note: buyer.note, payBy, itemsFils: sum.itemsFils, deliveryFils: sum.deliveryFils, totalFils: sum.totalFils, vatFils: sum.vatFils, commissionFils: sum.commissionFils })
        .returning({ id: marketOrders.id, number: marketOrders.number });
      await tx.insert(marketOrderLines).values(lines.map(({ l, quantity }) => ({ orderId: order.id, listingId: l.id, code: l.code, name: l.name, unit: l.unit, quantity, priceFils: l.priceFils, reserved: l.stock != null })));
      for (const { l, quantity } of lines) if (l.stock != null) await tx.update(listings).set({ stock: sql`${listings.stock} - ${quantity}` }).where(eq(listings.id, l.id));
      await tx.insert(marketEvents).values({ orderId: order.id, by: "buyer", body: "Order placed" });
      await tellShop(tx, shop, { title: `New marketplace order ${orderNo(order.number)}`, detail: lines.map((x) => x.l.name).join(", ").slice(0, 200) });
    }
    await follow(tx, locked.map((l) => l.id));
    return token;
  });
}

/** Rings the bell of the shop's owner, if they also run a studio here. */
async function tellShop(tx: Tx, shop: Pick<Shop, "ownerId">, n: { title: string; detail?: string }) {
  if (!shop.ownerId) return;
  const [m] = await tx.select({ studioId: memberships.studioId }).from(memberships).where(eq(memberships.userId, shop.ownerId)).orderBy(asc(memberships.createdAt)).limit(1);
  if (m) await notify(tx, m.studioId, [shop.ownerId], null, { ...n, href: "/sell" });
}

// Orders ----------------------------------------------------------------------------

async function withDetail<T extends { id: string }>(orders: T[]) {
  const ids = orders.map((o) => o.id);
  if (!ids.length) return [];
  const [lines, events, reviews] = await Promise.all([
    db.select().from(marketOrderLines).where(inArray(marketOrderLines.orderId, ids)).orderBy(asc(marketOrderLines.name)),
    db.select().from(marketEvents).where(inArray(marketEvents.orderId, ids)).orderBy(asc(marketEvents.createdAt)),
    db.select().from(marketReviews).where(inArray(marketReviews.orderId, ids)),
  ]);
  return orders.map((o) => ({ ...o, lines: lines.filter((l) => l.orderId === o.id), events: events.filter((e) => e.orderId === o.id), review: reviews.find((r) => r.orderId === o.id) ?? null }));
}
const buyerSees = {
  id: marketOrders.id, number: marketOrders.number, shopId: marketOrders.shopId, area: marketOrders.area, address: marketOrders.address, buyerName: marketOrders.buyerName, buyerTrn: marketOrders.buyerTrn, note: marketOrders.note, payBy: marketOrders.payBy, status: marketOrders.status, statusNote: marketOrders.statusNote,
  promisedOn: marketOrders.promisedOn, itemsFils: marketOrders.itemsFils, deliveryFils: marketOrders.deliveryFils, totalFils: marketOrders.totalFils, vatFils: marketOrders.vatFils, paidAt: marketOrders.paidAt, deliveredAt: marketOrders.deliveredAt, createdAt: marketOrders.createdAt,
  shop: { name: shops.name, slug: shops.slug, phone: shops.phone, email: shops.email, trn: shops.trn, licenceNo: shops.licenceNo, bankDetails: shops.bankDetails, brandColor: shops.brandColor, returnsNote: shops.returnsNote, sample: shops.sample },
};
/** Everything ordered in one basket. The unguessable address is the buyer's key. */
export async function ordersByToken(token: string) {
  if (!/^[\w-]{20,100}$/.test(token)) return [];
  return withDetail(await db.select(buyerSees).from(marketOrders).innerJoin(shops, eq(shops.id, marketOrders.shopId)).where(eq(marketOrders.token, token)).orderBy(asc(marketOrders.number)));
}
export const myOrders = (userId: string) =>
  db.select({ token: marketOrders.token, number: marketOrders.number, shop: shops.name, status: marketOrders.status, totalFils: marketOrders.totalFils, createdAt: marketOrders.createdAt }).from(marketOrders).innerJoin(shops, eq(shops.id, marketOrders.shopId)).where(eq(marketOrders.buyerId, userId)).orderBy(desc(marketOrders.createdAt)).limit(100);

type Who = { by: "buyer"; token: string } | { by: "shop"; shopId: string } | { by: "market"; sample: boolean };
async function lockOrder(tx: Tx, who: Who, id: string) {
  if (!isId(id)) fail("Order not found");
  const [row] = await tx.select({ o: marketOrders, shop: shops }).from(marketOrders).innerJoin(shops, eq(shops.id, marketOrders.shopId))
    .where(and(eq(marketOrders.id, id), who.by === "buyer" ? eq(marketOrders.token, who.token) : who.by === "shop" ? eq(marketOrders.shopId, who.shopId) : eq(shops.sample, who.sample))).for("update", { of: marketOrders });
  return row ?? fail("Order not found");
}
const MOVED: Partial<Record<OrderStatus, string>> = { accepted: "Order accepted", declined: "Order declined", on_the_way: "On the way", delivered: "Delivered", cancelled: "Order cancelled", returned: "Returned. No commission is due." };
export async function moveOrder(who: Who, id: string, to: OrderStatus, x: { reason?: string | null; promisedOn?: string | null } = {}) {
  return db.transaction(async (tx) => {
    const { o, shop } = await lockOrder(tx, who, id);
    if (o.status === to) return;
    if (!mayMove(who.by, o.status, to)) fail("This order has moved on. Reload the page to see where it is.");
    if (to === "accepted" && (!x.promisedOn || x.promisedOn < today())) fail("Choose the day you will deliver");
    if (who.by !== "buyer" && ["declined", "cancelled", "returned"].includes(to) && !x.reason) fail("Say why, so the buyer knows");
    await tx.update(marketOrders).set({ status: to, statusNote: x.reason ?? o.statusNote, promisedOn: to === "accepted" ? x.promisedOn : o.promisedOn, deliveredAt: to === "delivered" ? new Date() : o.deliveredAt }).where(eq(marketOrders.id, id));
    const lines = await tx.select().from(marketOrderLines).where(eq(marketOrderLines.orderId, id));
    const ids = lines.flatMap((l) => l.listingId ?? []);
    if (givesBack(to)) {
      if (ids.length) await tx.select({ id: listings.id }).from(listings).where(inArray(listings.id, ids)).orderBy(asc(listings.id)).for("update");
      for (const l of lines) if (l.reserved && l.listingId) await tx.update(listings).set({ stock: sql`${listings.stock} + ${l.quantity}` }).where(eq(listings.id, l.listingId));
      await tx.update(marketOrderLines).set({ reserved: false }).where(eq(marketOrderLines.orderId, id));
      await follow(tx, ids);
    }
    if (ids.length && (to === "delivered" || to === "returned")) await tx.update(listings).set({ sold: to === "delivered" ? sql`${listings.sold} + 1` : sql`greatest(${listings.sold} - 1, 0)` }).where(inArray(listings.id, ids));
    await tx.insert(marketEvents).values({ orderId: id, by: who.by, body: `${MOVED[to]}${x.reason ? `: ${x.reason}` : ""}` });
    if (who.by !== "shop") await tellShop(tx, shop, { title: `${orderNo(o.number)}: ${MOVED[to]!.toLowerCase()}`, detail: x.reason ?? undefined });
    else if (o.buyerId && o.studioId) await notify(tx, o.studioId, [o.buyerId], null, { title: `${shop.name}: ${MOVED[to]!.toLowerCase()}`, detail: orderNo(o.number), href: `/market/orders/${o.token}` });
  });
}
export async function setPaid(shopId: string, id: string, paid: boolean) {
  await db.transaction(async (tx) => {
    const { o } = await lockOrder(tx, { by: "shop", shopId }, id);
    if (!isOpen(o.status) && o.status !== "delivered") fail("This order was not completed");
    if (!!o.paidAt === paid) return;
    await tx.update(marketOrders).set({ paidAt: paid ? new Date() : null }).where(eq(marketOrders.id, id));
    await tx.insert(marketEvents).values({ orderId: id, by: "shop", body: paid ? "Payment received" : "Payment not received after all" });
  });
}
export async function writeMessage(who: Extract<Who, { by: "buyer" | "shop" }>, id: string, body: string) {
  await db.transaction(async (tx) => {
    const { o, shop } = await lockOrder(tx, who, id);
    const [{ n }] = await tx.select({ n: count() }).from(marketEvents).where(and(eq(marketEvents.orderId, id), eq(marketEvents.message, true)));
    if (n >= 100) fail("This conversation is full. Call each other instead.");
    await tx.insert(marketEvents).values({ orderId: id, by: who.by, message: true, body });
    if (who.by === "buyer") await tellShop(tx, shop, { title: `Message about ${orderNo(o.number)}`, detail: body.slice(0, 200) });
    else if (o.buyerId && o.studioId) await notify(tx, o.studioId, [o.buyerId], null, { title: `Message from ${shop.name}`, detail: body.slice(0, 200), href: `/market/orders/${o.token}` });
  });
}
export async function writeReview(token: string, id: string, stars: number, body: string | null) {
  await db.transaction(async (tx) => {
    const { o, shop } = await lockOrder(tx, { by: "buyer", token }, id);
    if (o.status !== "delivered") fail("You can review an order once it is delivered");
    if (shop.ownerId && o.buyerId === shop.ownerId && !shop.sample) fail("You can't review your own shop");
    // Practice reviews stay on their order: anyone can write one.
    await tx.insert(marketReviews).values({ orderId: id, shopId: shop.id, stars, body, hidden: shop.sample }).onConflictDoUpdate({ target: marketReviews.orderId, set: { stars, body } });
    await tellShop(tx, shop, { title: `${stars} of 5 stars for ${orderNo(o.number)}`, detail: body?.slice(0, 200) });
  });
}
export async function replyToReview(shopId: string, orderId: string, reply: string | null) {
  const done = await db.update(marketReviews).set({ reply }).where(and(eq(marketReviews.orderId, orderId), eq(marketReviews.shopId, shopId))).returning({ id: marketReviews.orderId });
  if (!done.length) fail("Review not found");
}

// The shop's own desk -----------------------------------------------------------------

export const shopOf = async (userId: string) => (await db.select().from(shops).where(eq(shops.ownerId, userId)))[0] ?? null;

export type ShopInput = Pick<Shop, "name" | "about" | "brandColor" | "contactName" | "phone" | "email" | "licenceNo" | "licenceExpiry" | "trn" | "areas" | "payBy" | "bankDetails" | "deliveryFils" | "freeFromFils" | "minOrderFils" | "returnsNote">;
function checkShop(i: ShopInput) {
  if (!i.areas.length || i.areas.some((a) => !(AREAS as readonly string[]).includes(a))) fail("Choose where you deliver");
  if (!i.payBy.length) fail("Choose how buyers can pay you");
  if (i.payBy.includes("transfer") && !i.bankDetails) fail("Add your bank details, so buyers can transfer the money");
  if (i.licenceExpiry < today()) fail("The trade licence has run out");
}
/** Opens a shop. Nobody sees it until the marketplace has checked it. */
export async function openShop(userId: string, i: ShopInput) {
  checkShop(i);
  if (await shopOf(userId)) fail("You already have a shop");
  const base = slugOf(i.name);
  const taken = new Set((await db.select({ slug: shops.slug }).from(shops).where(sql`${shops.slug} like ${`${base}%`}`)).map((s) => s.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  const [s] = await db.insert(shops).values({ ...i, ownerId: userId, slug }).onConflictDoNothing().returning();
  return s ?? fail("That didn't work. Try again.");
}
export async function saveShop(shop: Shop, i: ShopInput) {
  if (shop.sample) fail(LIMIT_DEMO);
  checkShop(i);
  // A new name, licence or VAT number is a new promise to buyers, so it is checked again.
  const again = shop.status === "live" && (shop.name !== i.name || shop.licenceNo !== i.licenceNo || shop.trn !== i.trn);
  await db.transaction(async (tx) => {
    await tx.update(shops).set({ ...i, ...(again && { status: "pending" as const, statusNote: "Your new details are being checked" }) }).where(eq(shops.id, shop.id));
    await follow(tx, null, shop.id);
  });
  return again;
}

export const SHOP_PAGE = 30;
export async function shopListings(shopId: string, f: { q: string; page: number; show?: string }) {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 6).map((w) => sql`${listings.search} like ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`);
  const where = and(eq(listings.shopId, shopId), ...words, f.show === "out" ? sql`${listings.stock} < ${listings.minQty}` : f.show === "hidden" ? ne(listings.status, "live") : undefined);
  const [rows, [{ n }], [all]] = await Promise.all([
    db.select().from(listings).where(where).orderBy(desc(listings.updatedAt), asc(listings.name), asc(listings.id)).limit(SHOP_PAGE).offset((Math.max(1, f.page) - 1) * SHOP_PAGE),
    db.select({ n: count() }).from(listings).where(where),
    db.select({ n: count(), out: sql<number>`(count(*) filter (where ${listings.stock} < ${listings.minQty}))::int`, hidden: sql<number>`(count(*) filter (where ${listings.status} <> 'live'))::int` }).from(listings).where(eq(listings.shopId, shopId)),
  ]);
  return { rows, total: n, pages: Math.max(1, Math.ceil(n / SHOP_PAGE)), counts: all };
}
export async function shopListing(shopId: string, id: string) {
  if (!isId(id)) return null;
  const [l] = await db.select().from(listings).where(and(eq(listings.id, id), eq(listings.shopId, shopId)));
  if (!l) return null;
  return { ...l, photos: await db.select({ id: listingPhotos.id }).from(listingPhotos).where(eq(listingPhotos.listingId, id)).orderBy(asc(listingPhotos.createdAt)) };
}
export type ListingInput = Pick<Listing, "code" | "name" | "brand" | "category" | "spec" | "description" | "unit" | "priceFils" | "widthMm" | "depthMm" | "heightMm" | "stock" | "leadDays" | "minQty"> & { hidden: boolean };
export async function saveListing(shop: Shop, id: string | null, { hidden, ...i }: ListingInput) {
  if (!(i.priceFils > 0)) fail("Enter a price");
  if (!(i.minQty > 0)) fail("The smallest order must be more than 0");
  const code = shop.sample && !id && !i.code.startsWith(DEMO_CODE) ? `${DEMO_CODE}${i.code}` : i.code;
  return db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: listings.id }).from(listings).where(and(eq(listings.shopId, shop.id), eq(listings.code, code), id ? ne(listings.id, id) : undefined));
    if (taken) fail("You already have a product with this code");
    const values = { ...i, code, shape: guessShape(i.name), updatedAt: new Date() };
    if (!id) {
      const [made] = await tx.insert(listings).values({ ...values, shopId: shop.id, status: hidden ? "hidden" : "live" }).returning({ id: listings.id });
      await follow(tx, [made.id]);
      return made.id;
    }
    const [old] = await tx.select().from(listings).where(and(eq(listings.id, id), eq(listings.shopId, shop.id))).for("update");
    if (!old) fail("Product not found");
    // Sample products are on a page anyone can open, so in the demo only their numbers change.
    const text = shop.sample && !old.code.startsWith(DEMO_CODE) ? { code: old.code, name: old.name, brand: old.brand, spec: old.spec, description: old.description, unit: old.unit, category: old.category } : {};
    await tx.update(listings).set({ ...values, ...text, shape: old.shape ?? values.shape, status: old.status === "blocked" ? "blocked" : hidden ? "hidden" : "live" }).where(eq(listings.id, id));
    await follow(tx, [id]);
    return id;
  });
}
export async function setStock(shop: Shop, id: string, stock: number | null) {
  await db.transaction(async (tx) => {
    const done = await tx.update(listings).set({ stock, updatedAt: new Date() }).where(and(eq(listings.id, id), eq(listings.shopId, shop.id))).returning({ id: listings.id });
    if (!done.length) fail("Product not found");
    await follow(tx, [id]);
  });
}
export async function removeListing(shop: Shop, id: string) {
  const [l] = await db.select({ code: listings.code }).from(listings).where(and(eq(listings.id, id), eq(listings.shopId, shop.id)));
  if (!l) fail("Product not found");
  if (shop.sample && !l.code.startsWith(DEMO_CODE)) fail(LIMIT_DEMO);
  await db.transaction(async (tx) => {
    await tx.update(listings).set({ status: "hidden" }).where(eq(listings.id, id));
    await follow(tx, [id]);
    await tx.delete(listings).where(eq(listings.id, id));
  });
}
export async function addListingPhoto(shop: Shop, id: string, data: Buffer) {
  if (shop.sample) fail(LIMIT_DEMO);
  if (data.length > 2_000_000) fail("Photos can be up to 2 MB");
  const contentType = sniffType(data);
  if (!contentType?.startsWith("image/")) fail("Use a JPG, PNG or WebP photo");
  await db.transaction(async (tx) => {
    const [l] = await tx.select().from(listings).where(and(eq(listings.id, id), eq(listings.shopId, shop.id))).for("update");
    if (!l) fail("Product not found");
    const [{ n }] = await tx.select({ n: count() }).from(listingPhotos).where(eq(listingPhotos.listingId, id));
    if (n >= 6) fail("A product can have up to 6 photos");
    await roomFor(tx, null, data.length);
    const [p] = await tx.insert(listingPhotos).values({ listingId: id, contentType, data }).returning({ id: listingPhotos.id });
    if (!l.imageUrl) await tx.update(listings).set({ imageUrl: `/market/photo/${p.id}` }).where(eq(listings.id, id));
  });
}
export async function removeListingPhoto(shop: Shop, id: string, photoId: string) {
  await db.transaction(async (tx) => {
    const [l] = await tx.select({ id: listings.id }).from(listings).where(and(eq(listings.id, id), eq(listings.shopId, shop.id))).for("update");
    if (!l) fail("Product not found");
    await tx.delete(listingPhotos).where(and(eq(listingPhotos.id, photoId), eq(listingPhotos.listingId, id)));
    const [next] = await tx.select({ id: listingPhotos.id }).from(listingPhotos).where(eq(listingPhotos.listingId, id)).orderBy(asc(listingPhotos.createdAt)).limit(1);
    await tx.update(listings).set({ imageUrl: next ? `/market/photo/${next.id}` : null }).where(eq(listings.id, id));
  });
}

export const chunk = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
type NewListing = Omit<typeof listings.$inferInsert, "shopId">;
async function putListings(tx: Tx, shopId: string, rows: NewListing[]) {
  const ids: string[] = [];
  for (const part of chunk([...new Map(rows.map((r) => [r.code, r])).values()], 500))
    ids.push(...(await tx.insert(listings).values(part.map((r) => ({ ...r, shopId }))).onConflictDoUpdate({
      target: [listings.shopId, listings.code],
      // Pictures and what the shop hid stay as they are. Stock is changed only by a list that has it.
      set: { name: sql`excluded.name`, brand: sql`excluded.brand`, category: sql`excluded.category`, spec: sql`excluded.spec`, description: sql`coalesce(excluded.description, ${listings.description})`, unit: sql`excluded.unit`, priceFils: sql`excluded.price_fils`, widthMm: sql`excluded.width_mm`, depthMm: sql`excluded.depth_mm`, heightMm: sql`excluded.height_mm`, stock: sql`coalesce(excluded.stock, ${listings.stock})`, updatedAt: new Date() },
    }).returning({ id: listings.id })).map((r) => r.id));
  return ids;
}
export const LIST_LIMIT = 10_000;
/** A price list as CSV. The same code again updates the product. */
export async function importListings(shop: Shop, text: string, leadDays: number) {
  if (shop.sample) fail(LIMIT_DEMO);
  const { items, errors } = readProducts(text);
  const stocks = readStock(text);
  const good = items.filter((i) => i.priceFils > 0);
  if (!good.length) fail(errors.slice(0, 3).join(". ") || "No row has a price");
  if (good.length > LIST_LIMIT) fail(`Send up to ${LIST_LIMIT.toLocaleString("en-US")} products at a time`);
  const ids = await db.transaction(async (tx) => {
    const done = await putListings(tx, shop.id, good.map((i) => ({ code: i.code, name: i.name, brand: i.brand, category: i.category ?? "Other", spec: i.spec, description: i.description, unit: i.unit, priceFils: i.priceFils, widthMm: i.widthMm, depthMm: i.depthMm, heightMm: i.heightMm, shape: i.shape, stock: stocks.get(i.code) ?? null, leadDays })));
    await follow(tx, done);
    return done;
  });
  return { saved: ids.length, errors: [...errors, ...(items.length > good.length ? [`${items.length - good.length} rows have no price`] : [])] };
}
/** The stock column of a price list, which the studio's own catalogue import doesn't have. */
function readStock(text: string) {
  const out = new Map<string, number>();
  const rows = parse(text);
  const head = rows[0]?.map((h) => h.toLowerCase().replace(/[^a-z]/g, "")) ?? [];
  const at = head.findIndex((h) => ["stock", "quantity", "qty", "onhand", "quantityonhand", "instock", "available"].includes(h));
  const code = head.findIndex((h) => ["code", "sku", "internalreference", "reference", "itemcode"].includes(h));
  const name = head.findIndex((h) => ["name", "product", "productname", "item"].includes(h));
  const unit = head.findIndex((h) => ["unit", "uom", "unitofmeasure"].includes(h));
  if (at < 0) return out;
  for (const r of rows.slice(1)) {
    const n = Number((r[at] ?? "").replace(/,/g, ""));
    const key = (code >= 0 && r[code]?.slice(0, 100)) || codeFrom(r[name] ?? "", (unit >= 0 && r[unit]) || "pcs");
    if (r[at] && n >= 0 && n <= 1e8) out.set(key, Math.round(n * 1000) / 1000);
  }
  return out;
}

/** Puts a studio's own catalogue in its shop, with VAT added when the shop charges it. */
export async function listCatalogue(actor: Actor, shop: Shop, category: string) {
  need(actor, "manage_catalogue");
  if (shop.sample) fail(LIMIT_DEMO);
  if (shop.ownerId !== actor.userId) fail("This isn't your shop");
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ p: products, onHand: sql<number>`coalesce((select sum(m.quantity) from stock_moves m where m.product_id = "products"."id"), 0)::float8` })
      .from(products)
      .where(and(eq(products.studioId, actor.studioId), products.active, eq(products.category, category), isNull(products.listingId), gt(products.priceFils, 0)))
      .limit(LIST_LIMIT);
    if (!rows.length) fail("There is nothing in this category");
    return (await putListings(tx, shop.id, rows.map(({ p, onHand }) => ({ code: p.code, name: p.name, brand: p.brand, category, spec: p.spec, description: p.description, unit: p.unit, priceFils: shop.trn ? Math.round(p.priceFils * 1.05) : p.priceFils, widthMm: p.widthMm, depthMm: p.depthMm, heightMm: p.heightMm, shape: p.shape, imageUrl: p.imageUrl, stock: onHand > 0 ? onHand : null, leadDays: onHand > 0 ? 3 : 14 })))).length;
  });
}
export const ownCategories = async (studioId: string) =>
  (await db.select({ name: products.category, n: count() }).from(products).where(and(eq(products.studioId, studioId), products.active, isNull(products.listingId), gt(products.priceFils, 0))).groupBy(products.category).orderBy(asc(products.category))).flatMap((c) => (c.name ? [{ name: c.name, n: c.n }] : []));

export const ORDER_VIEWS = { open: "To do", done: "Delivered", ended: "Not completed" } as const;
export async function shopOrders(shopId: string, view: keyof typeof ORDER_VIEWS, page: number) {
  const states: OrderStatus[] = { open: ["placed", "accepted", "on_the_way"] as OrderStatus[], done: ["delivered"] as OrderStatus[], ended: ["declined", "cancelled", "returned"] as OrderStatus[] }[view];
  const rows = await db.select().from(marketOrders).where(and(eq(marketOrders.shopId, shopId), inArray(marketOrders.status, states))).orderBy(view === "open" ? asc(marketOrders.createdAt) : desc(marketOrders.createdAt)).limit(21).offset((Math.max(1, page) - 1) * 20);
  return { rows: await withDetail(rows.slice(0, 20)), more: rows.length > 20 };
}

/** Sales by month, and what is still owed to the marketplace. */
export async function statement(shopId: string) {
  const [months, payments, [sum]] = await Promise.all([
    db.select({ month: sql<string>`to_char(${marketOrders.deliveredAt} at time zone 'Asia/Dubai', 'YYYY-MM')`, orders: count(), salesFils: sql<number>`sum(${marketOrders.totalFils})::float8`, commissionFils: sql<number>`sum(${marketOrders.commissionFils})::float8` }).from(marketOrders).where(and(eq(marketOrders.shopId, shopId), eq(marketOrders.status, "delivered"))).groupBy(sql`1`).orderBy(desc(sql`1`)).limit(24),
    db.select({ id: commissionPayments.id, amountFils: commissionPayments.amountFils, note: commissionPayments.note, at: commissionPayments.createdAt }).from(commissionPayments).where(eq(commissionPayments.shopId, shopId)).orderBy(desc(commissionPayments.createdAt)).limit(50),
    db.select({ earned: earnedOf, paid: paidOf, open: sql<number>`(select count(*)::int from market_orders o where o.shop_id = "shops"."id" and o.status = 'placed')`, unpaid: sql<number>`(select coalesce(sum(o.total_fils), 0)::float8 from market_orders o where o.shop_id = "shops"."id" and o.status = 'delivered' and o.paid_at is null)`, ...rating }).from(shops).where(eq(shops.id, shopId)),
  ]);
  return { months, payments, ...sum, dueFils: sum.earned - sum.paid };
}
const earnedOf = sql<number>`(select coalesce(sum(o.commission_fils), 0)::float8 from market_orders o where o.shop_id = "shops"."id" and o.status = 'delivered')`;
const paidOf = sql<number>`(select coalesce(sum(c.amount_fils), 0)::float8 from commission_payments c where c.shop_id = "shops"."id")`;
export const shopReviews = (shopId: string) =>
  db.select({ orderId: marketReviews.orderId, number: marketOrders.number, stars: marketReviews.stars, body: marketReviews.body, reply: marketReviews.reply, at: marketReviews.createdAt }).from(marketReviews).innerJoin(marketOrders, eq(marketOrders.id, marketReviews.orderId)).where(eq(marketReviews.shopId, shopId)).orderBy(desc(marketReviews.createdAt)).limit(50);

// The marketplace's own desk -----------------------------------------------------------

export type Operator = { userId: string; sample: boolean };
export async function desk(op: Operator) {
  const mine = eq(shops.sample, op.sample);
  const month = sql`date_trunc('month', now() at time zone 'Asia/Dubai') at time zone 'Asia/Dubai'`;
  const [rows, [sums], stuck, reviews] = await Promise.all([
    db.select({ shop: shops, listings: sql<number>`(select count(*)::int from listings l where l.shop_id = "shops"."id")`, earned: earnedOf, paid: paidOf, orders: sql<number>`(select count(*)::int from market_orders o where o.shop_id = "shops"."id")`, sales: sql<number>`(select coalesce(sum(o.total_fils), 0)::float8 from market_orders o where o.shop_id = "shops"."id" and o.status = 'delivered')`, ...rating }).from(shops).where(mine).orderBy(sql`${shops.status} <> 'pending'`, asc(shops.name)).limit(500),
    db.select({
      sales: sql<number>`coalesce(sum(${marketOrders.totalFils}) filter (where ${marketOrders.status} = 'delivered' and ${marketOrders.deliveredAt} >= ${month}), 0)::float8`,
      commission: sql<number>`coalesce(sum(${marketOrders.commissionFils}) filter (where ${marketOrders.status} = 'delivered' and ${marketOrders.deliveredAt} >= ${month}), 0)::float8`,
      open: sql<number>`(count(*) filter (where ${marketOrders.status} in ('placed', 'accepted', 'on_the_way')))::int`,
      ordered: sql<number>`(count(*) filter (where ${marketOrders.createdAt} >= ${month}))::int`,
    }).from(marketOrders).innerJoin(shops, eq(shops.id, marketOrders.shopId)).where(mine),
    // Orders nobody answered for a day, and promises that have passed.
    db.select({ id: marketOrders.id, number: marketOrders.number, shop: shops.name, phone: shops.phone, status: marketOrders.status, promisedOn: marketOrders.promisedOn, createdAt: marketOrders.createdAt, totalFils: marketOrders.totalFils }).from(marketOrders).innerJoin(shops, eq(shops.id, marketOrders.shopId)).where(and(mine, or(and(eq(marketOrders.status, "placed"), lte(marketOrders.createdAt, new Date(Date.now() - 86_400_000))), and(inArray(marketOrders.status, ["accepted", "on_the_way"]), sql`${marketOrders.promisedOn} < ${today()}`)))).orderBy(asc(marketOrders.createdAt)).limit(50),
    db.select({ orderId: marketReviews.orderId, shop: shops.name, stars: marketReviews.stars, body: marketReviews.body, hidden: marketReviews.hidden, at: marketReviews.createdAt }).from(marketReviews).innerJoin(shops, eq(shops.id, marketReviews.shopId)).where(mine).orderBy(desc(marketReviews.createdAt)).limit(20),
  ]);
  return { shops: rows.map((r) => ({ ...r, dueFils: r.earned - r.paid })), ...sums, stuck, reviews };
}
export async function operatorShop(op: Operator, id: string, page: number, q: string) {
  if (!isId(id)) return null;
  const [shop] = await db.select().from(shops).where(and(eq(shops.id, id), eq(shops.sample, op.sample)));
  if (!shop) return null;
  const [list, money, orders] = await Promise.all([shopListings(id, { q, page }), statement(id), db.select({ id: marketOrders.id, number: marketOrders.number, status: marketOrders.status, totalFils: marketOrders.totalFils, commissionFils: marketOrders.commissionFils, createdAt: marketOrders.createdAt }).from(marketOrders).where(eq(marketOrders.shopId, id)).orderBy(desc(marketOrders.createdAt)).limit(20)]);
  return { shop, list, money, orders };
}
async function theirShop(tx: Tx, op: Operator, id: string) {
  const [s] = isId(id) ? await tx.select().from(shops).where(and(eq(shops.id, id), eq(shops.sample, op.sample))).for("update") : [];
  return s ?? fail("Shop not found");
}
export async function decideShop(op: Operator, id: string, x: { status: ShopStatus; note: string | null; commissionBp: number }) {
  await db.transaction(async (tx) => {
    const s = await theirShop(tx, op, id);
    if (x.status !== "live" && x.status !== s.status && !x.note) fail("Say why, so the shop knows");
    if (x.status === "live" && s.licenceExpiry < today()) fail("The shop's trade licence has run out. Ask for the new one first.");
    await tx.update(shops).set({ status: x.status, statusNote: x.status === "live" ? null : (x.note ?? s.statusNote), commissionBp: x.commissionBp }).where(eq(shops.id, id));
    await follow(tx, null, id);
    if (x.status !== s.status) await tellShop(tx, s, { title: x.status === "live" ? "Your shop is open" : "Your shop is not open to buyers", detail: x.note ?? undefined });
  });
}
export async function decideListing(op: Operator, id: string, note: string | null) {
  await db.transaction(async (tx) => {
    const [l] = isId(id) ? await tx.select({ id: listings.id }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(and(eq(listings.id, id), eq(shops.sample, op.sample))) : [];
    if (!l) fail("Product not found");
    const status: ListingStatus = note ? "blocked" : "live";
    await tx.update(listings).set({ status, statusNote: note }).where(eq(listings.id, id));
    await follow(tx, [id]);
  });
}
export async function recordPayment(op: Operator, shopId: string, amountFils: number, note: string | null) {
  if (!(amountFils > 0)) fail("Enter the amount you received");
  await db.transaction(async (tx) => {
    await theirShop(tx, op, shopId);
    await tx.insert(commissionPayments).values({ shopId, amountFils, note, byId: op.userId });
  });
}
export async function hideReview(op: Operator, orderId: string, hidden: boolean) {
  await db.transaction(async (tx) => {
    const [r] = isId(orderId) ? await tx.select({ id: marketReviews.orderId }).from(marketReviews).innerJoin(shops, eq(shops.id, marketReviews.shopId)).where(and(eq(marketReviews.orderId, orderId), eq(shops.sample, op.sample))) : [];
    if (!r) fail("Review not found");
    if (op.sample && !hidden) fail(LIMIT_DEMO);
    await tx.update(marketReviews).set({ hidden }).where(eq(marketReviews.orderId, orderId));
  });
}

// Into a studio's catalogue ---------------------------------------------------------------

/**
 * Adds a marketplace product to the studio's catalogue, with the shop as its
 * supplier. From then on quotations and 3D rooms can use it, and its cost and
 * stock follow the shop.
 */
export async function takeToCatalogue(actor: Actor, side: Side, id: string, markupPct: number) {
  need(actor, "manage_catalogue");
  if (side.sample && !side.demo) fail("These are sample products. You can add real ones once shops open.");
  return db.transaction(async (tx) => {
    const [row] = isId(id) ? await tx.select({ l: listings, shop: shops }).from(listings).innerJoin(shops, eq(shops.id, listings.shopId)).where(and(eq(listings.id, id), seen(side))) : [];
    if (!row) fail("This product is no longer sold");
    const { l, shop } = row;
    const [known] = await tx.select({ id: products.id }).from(products).where(and(eq(products.studioId, actor.studioId), eq(products.listingId, id)));
    if (known) return { id: known.id, fresh: false };
    let [s] = await tx.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.studioId, actor.studioId), sql`lower(${suppliers.name}) = ${shop.name.toLowerCase()}`));
    s ??= (await tx.insert(suppliers).values({ studioId: actor.studioId, name: shop.name, trades: ["other"], contactName: shop.contactName, email: shop.email, phone: shop.phone, trn: shop.trn, licenceNo: shop.licenceNo, licenceExpiry: shop.licenceExpiry, leadTimeDays: l.leadDays, notes: "Added from the marketplace" }).returning({ id: suppliers.id }))[0];
    const [like] = await tx.select({ trade: products.trade }).from(products).where(and(eq(products.studioId, actor.studioId), eq(products.category, l.category))).limit(1);
    const [clash] = await tx.select({ id: products.id }).from(products).where(and(eq(products.studioId, actor.studioId), eq(products.code, l.code)));
    const costFils = beforeVat(l.priceFils, shop.trn);
    const [p] = await tx.insert(products).values({
      studioId: actor.studioId, code: clash ? `${l.code}-${l.id.slice(0, 8)}` : l.code, name: l.name, brand: l.brand, spec: l.spec, description: l.description, category: l.category, trade: like?.trade ?? "furniture", unit: l.unit, costFils, priceFils: Math.ceil((costFils * (100 + markupPct)) / 100),
      widthMm: l.widthMm, depthMm: l.depthMm, heightMm: l.heightMm, shape: l.shape, imageUrl: l.imageUrl, supplierId: s.id, listingId: l.id, showcase: true,
    }).returning({ id: products.id });
    await follow(tx, [id]);
    return { id: p.id, fresh: true };
  });
}
export async function inCatalogue(studioId: string, listingId: string) {
  const [p] = await db.select({ id: products.id }).from(products).where(and(eq(products.studioId, studioId), eq(products.listingId, listingId)));
  return p?.id ?? null;
}
/** Tells every studio product taken from these listings (or from this shop) the shop's stock and price. Selling prices stay the studio's own. */
export async function follow(tx: Tx, ids: string[] | null, shopId?: string) {
  if (ids && !ids.length) return;
  if (ids) await tx.execute(sql`insert into listing_prices (listing_id, fils) select l.id, l.price_fils from listings l where l.id in (${sql.join(ids.map((x) => sql`${x}::uuid`), sql`, `)}) and l.price_fils is distinct from (select p.fils from listing_prices p where p.listing_id = l.id order by p.at desc, p.id desc limit 1)`);
  const open = sql`(${listings.status} = 'live' and ${shops.status} = 'live')`;
  await tx
    .update(products)
    .set({
      supplierStatus: sql`case when not ${open} then 'unavailable' when ${listings.stock} is null then 'order' when ${listings.stock} >= ${listings.minQty} then 'available' else 'unavailable' end`,
      supplierQty: sql`case when ${open} and ${listings.stock} >= ${listings.minQty} then ${listings.stock} end`,
      supplierDays: sql`case when ${open} and ${listings.stock} is null then ${listings.leadDays} end`,
      confirmedAt: new Date(),
      costFils: sql`case when ${shops.trn} is null then ${listings.priceFils} else round(${listings.priceFils} * 100 / 105.0) end`,
    })
    .from(listings)
    .innerJoin(shops, eq(shops.id, listings.shopId))
    .where(and(eq(products.listingId, listings.id), shopId ? eq(shops.id, shopId) : inArray(listings.id, ids!)));
}
