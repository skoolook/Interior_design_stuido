import "server-only";
import { and, asc, count, desc, eq, isNull, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { materials, memberships, photos, products, rooms, studios, supplierQuestions, suppliers, users } from "@/db/schema";
import { isDemo } from "./demo-account";
import { sniffType } from "./files";
import type { Said } from "./levels";
import type { Availability, MaterialInput } from "./materials";
import { isId, today } from "./procurement";
import { fail, need, newToken, record, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { roomFor } from "./storage";
import { membersWith, notify, type ProductInput } from "./studio-service";
import { newPrice, pourFor } from "./feed-service";
import { warnRooms } from "./room-service";
import { SALES_DESK } from "./leads";

/**
 * The line between the studio and its suppliers. A supplier has no login: the
 * private address of their page is the key, and opens nothing but their own
 * products. They never see selling prices, clients, rooms or other suppliers.
 *
 * What a supplier says is written on the product or finish itself, so the 3D
 * room, the catalogue and the stock check all read the same answer.
 */

const MAX_PENDING = 2_000;
const NO_ID = "00000000-0000-0000-0000-000000000000";
export type ItemKey = { productId: string } | { materialId: string };

// The studio's side ---------------------------------------------------------------

/** Opens the page, or closes it. Opening it again makes a new address. */
export async function setSupplierLink(actor: Actor, id: string, on: boolean) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const [s] = await tx.update(suppliers).set({ token: on ? newToken() : null }).where(and(eq(suppliers.id, id), eq(suppliers.studioId, actor.studioId))).returning({ name: suppliers.name, status: suppliers.status });
    if (!s) fail("Supplier not found");
    if (on && s.status === "blocked") fail("This supplier is blocked");
    await record(tx, actor, {}, `${on ? "Opened" : "Closed"} the product page of ${s.name}`);
  });
}

/** A page for everyone the studio buys from, so that stock and prices come from them and not from old lists. */
export async function openAllPages(actor: Actor) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const rows = await tx.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.studioId, actor.studioId), eq(suppliers.status, "active"), isNull(suppliers.token)));
    for (const s of rows) await tx.update(suppliers).set({ token: newToken() }).where(eq(suppliers.id, s.id));
    if (rows.length) await record(tx, actor, {}, `Opened product pages for ${rows.length} suppliers`);
    return rows.length;
  });
}

/** Gives a supplier every product of a category, or every finish of a vendor, that has no supplier yet. */
export async function supplies(actor: Actor, supplierId: string, what: { category?: string | null; vendor?: string | null }) {
  need(actor, "manage_catalogue");
  return db.transaction(async (tx) => {
    const [s] = await tx.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.id, supplierId), eq(suppliers.studioId, actor.studioId)));
    if (!s) fail("Supplier not found");
    let n = 0;
    if (what.category) n += (await tx.update(products).set({ supplierId }).where(and(eq(products.studioId, actor.studioId), eq(products.category, what.category), isNull(products.supplierId))).returning({ id: products.id })).length;
    if (what.vendor) {
      const got = await tx.update(materials).set({ supplierId }).where(and(eq(materials.studioId, actor.studioId), eq(materials.vendor, what.vendor), isNull(materials.supplierId))).returning({ code: materials.code });
      n += got.length;
      // The same finish is also a product with its own stock and price.
      if (got.length) await tx.update(products).set({ supplierId }).where(and(eq(products.studioId, actor.studioId), isNull(products.supplierId), inArray(products.code, got.map((m) => m.code))));
    }
    return n;
  });
}

/** Everything the supplier page shows about their side. */
export async function supplierSide(studioId: string, supplierId: string) {
  const mineP = and(eq(products.studioId, studioId), eq(products.supplierId, supplierId));
  const mineM = and(eq(materials.studioId, studioId), eq(materials.supplierId, supplierId));
  const [[p], [m], newP, newM, cats, vendors, [open]] = await Promise.all([
    db.select({ n: count(), said: sql<number>`count(${products.confirmedAt})::int` }).from(products).where(and(mineP, products.active)),
    db.select({ n: count(), said: sql<number>`count(${materials.confirmedAt})::int` }).from(materials).where(and(mineM, materials.active)),
    db.select().from(products).where(and(mineP, products.pending)).orderBy(asc(products.name)).limit(200),
    db.select().from(materials).where(and(mineM, materials.pending)).orderBy(asc(materials.name)).limit(200),
    db.select({ name: products.category, n: count() }).from(products).where(and(eq(products.studioId, studioId), products.active, isNull(products.supplierId), eq(products.labour, false))).groupBy(products.category).orderBy(asc(products.category)),
    db.select({ name: materials.vendor, n: count() }).from(materials).where(and(eq(materials.studioId, studioId), materials.active, isNull(materials.supplierId))).groupBy(materials.vendor).orderBy(asc(materials.vendor)),
    db.select({ n: count() }).from(supplierQuestions).where(and(eq(supplierQuestions.supplierId, supplierId), isNull(supplierQuestions.answeredAt))),
  ]);
  const fresh = [
    ...newP.map((x) => ({ id: x.id, type: "product" as const, name: x.name, code: x.code, detail: [x.category, x.spec].filter(Boolean).join(", "), unit: x.unit, costFils: x.costFils, image: x.imageUrl, colour: null as string | null })),
    ...newM.map((x) => ({ id: x.id, type: "finish" as const, name: x.name, code: x.code, detail: x.kind as string, unit: x.sheetL ? "sheet" : "sqm", costFils: x.costFils, image: x.photo, colour: x.colour as string | null })),
  ];
  return { items: p.n + m.n, confirmed: p.said + m.said, fresh, categories: cats.flatMap((c) => (c.name ? [{ name: c.name, n: c.n }] : [])), vendors, open: open.n };
}

/** Takes what a supplier added into the catalogue, or turns it down. */
export async function review(actor: Actor, supplierId: string, ids: string[], accept: boolean, markupPct: number) {
  need(actor, "manage_catalogue");
  if (!ids.length) fail("Tick at least one");
  return db.transaction(async (tx) => {
    const p = and(eq(products.studioId, actor.studioId), eq(products.supplierId, supplierId), products.pending, inArray(products.id, ids));
    const m = and(eq(materials.studioId, actor.studioId), eq(materials.supplierId, supplierId), materials.pending, inArray(materials.id, ids));
    const now = { updatedAt: new Date() };
    const done = accept
      ? [
          await tx.update(products).set({ ...now, pending: false, active: true, showcase: true, priceFils: sql`ceil(${products.costFils} * ${100 + markupPct}::bigint / 100.0)` }).where(p).returning({ id: products.id }),
          await tx.update(materials).set({ ...now, pending: false, active: true }).where(m).returning({ id: materials.id }),
        ]
      : [await tx.delete(products).where(p).returning({ id: products.id }), await tx.delete(materials).where(m).returning({ id: materials.id })];
    if (accept) await pourFor(tx, supplierId, [...(await tx.select({ code: products.code }).from(products).where(inArray(products.id, done[0].map((x) => x.id).concat(NO_ID)))), ...(await tx.select({ code: materials.code }).from(materials).where(inArray(materials.id, done[1].map((x) => x.id).concat(NO_ID))))].map((x) => x.code));
    return done.flat().length;
  });
}

/** Asks the suppliers of these products and finishes whether they have them. */
export async function askSuppliers(actor: Actor, roomId: string, wants: { id: string; quantity: number }[]) {
  if (!SALES_DESK.includes(actor.role) && !can(actor.role, "price_quotes") && actor.role !== "designer" && actor.role !== "project_manager") fail("Your role can't do that");
  const need = new Map(wants.filter((w) => isId(w.id)).map((w) => [w.id, Math.max(0.01, Math.min(1e6, w.quantity || 1))]));
  const ids = [...need.keys()].slice(0, 200);
  if (!ids.length) return { asked: 0, suppliers: 0, without: 0 };
  return db.transaction(async (tx) => {
    const [room] = await tx.select({ id: rooms.id }).from(rooms).where(and(eq(rooms.id, roomId), eq(rooms.studioId, actor.studioId)));
    if (!room) fail("Room not found");
    const ready = and(eq(suppliers.status, "active"), sql`${suppliers.token} is not null`);
    const [p, m] = await Promise.all([
      tx.select({ id: products.id, supplierId: suppliers.id }).from(products).innerJoin(suppliers, eq(suppliers.id, products.supplierId)).where(and(eq(products.studioId, actor.studioId), inArray(products.id, ids), ready)),
      tx.select({ id: materials.id, supplierId: suppliers.id }).from(materials).innerJoin(suppliers, eq(suppliers.id, materials.supplierId)).where(and(eq(materials.studioId, actor.studioId), inArray(materials.id, ids), ready)),
    ]);
    const rows = [...p.map((x) => ({ supplierId: x.supplierId, productId: x.id, materialId: null })), ...m.map((x) => ({ supplierId: x.supplierId, productId: null, materialId: x.id }))].map((x) => ({
      ...x, studioId: actor.studioId, askedById: actor.userId, quantity: need.get((x.productId ?? x.materialId)!)!, href: `/experience/rooms/${roomId}`,
    }));
    if (rows.length) {
      // Asking again replaces the same person's open question about it.
      await tx.delete(supplierQuestions).where(and(eq(supplierQuestions.askedById, actor.userId), isNull(supplierQuestions.answeredAt), eq(supplierQuestions.href, rows[0].href), or(inArray(supplierQuestions.productId, ids), inArray(supplierQuestions.materialId, ids))));
      await tx.insert(supplierQuestions).values(rows);
    }
    return { asked: rows.length, suppliers: new Set(rows.map((r) => r.supplierId)).size, without: ids.length - rows.length };
  });
}

/** The last word of the suppliers on these products and finishes. */
export async function saidOf(studioId: string, ids: string[]): Promise<Record<string, Said>> {
  const list = [...new Set(ids)].filter(isId).slice(0, 400);
  if (!list.length) return {};
  const [p, m, open] = await Promise.all([
    db.select({ id: products.id, supplier: suppliers.name, status: products.supplierStatus, quantity: products.supplierQty, days: products.supplierDays, at: products.confirmedAt }).from(products).innerJoin(suppliers, eq(suppliers.id, products.supplierId)).where(and(eq(products.studioId, studioId), inArray(products.id, list))),
    db.select({ id: materials.id, supplier: suppliers.name, status: materials.status, quantity: materials.supplierQty, days: materials.leadDays, at: materials.confirmedAt }).from(materials).innerJoin(suppliers, eq(suppliers.id, materials.supplierId)).where(and(eq(materials.studioId, studioId), inArray(materials.id, list))),
    db.select({ productId: supplierQuestions.productId, materialId: supplierQuestions.materialId, at: supplierQuestions.createdAt }).from(supplierQuestions).where(and(eq(supplierQuestions.studioId, studioId), isNull(supplierQuestions.answeredAt), or(inArray(supplierQuestions.productId, list), inArray(supplierQuestions.materialId, list)))).orderBy(asc(supplierQuestions.createdAt)),
  ]);
  const asked = new Map(open.map((q) => [(q.productId ?? q.materialId)!, q.at.toISOString()]));
  return Object.fromEntries([...p, ...m].map(({ id, at, ...x }) => [id, { ...x, status: at ? x.status : null, at: at?.toISOString() ?? null, asked: asked.get(id) ?? null }]));
}

// The supplier's side ---------------------------------------------------------------

export async function byToken(token: string) {
  if (!/^[\w-]{20,100}$/.test(token)) return null;
  const [row] = await db
    .select({ supplier: suppliers, studio: { id: studios.id, name: studios.name, brandColor: studios.brandColor, logoUrl: studios.logoUrl } })
    .from(suppliers)
    .innerJoin(studios, eq(studios.id, suppliers.studioId))
    .where(eq(suppliers.token, token));
  return row && row.supplier.status !== "blocked" ? row : null;
}
export const opened = async (token: string) => (await byToken(token)) ?? fail("This page is closed. Ask the studio for a new link.");
export const markSeen = (supplierId: string) => db.update(suppliers).set({ seenAt: new Date() }).where(eq(suppliers.id, supplierId));

export const SUPPLIER_PAGE = 30;
export type Listed = { id: string; type: "product" | "finish"; name: string; code: string; unit: string; costFils: number; colour: string | null; image: string | null; /** Only what they gave themselves. */ offerFils?: number | null; offerUntil?: string | null; priceUntil?: string | null; status: Availability | null; quantity: number | null; days: number | null; at: Date | null; pending: boolean };
const listed = {
  product: (p: typeof products.$inferSelect): Listed => ({ id: p.id, type: "product", name: p.name, code: p.code, unit: p.unit, costFils: p.costFils, colour: null, image: p.imageUrl, status: p.supplierStatus, quantity: p.supplierQty, days: p.supplierDays, at: p.confirmedAt, pending: p.pending, offerFils: p.offerFils, offerUntil: p.offerUntil, priceUntil: p.priceUntil }),
  finish: (m: typeof materials.$inferSelect): Listed => ({ id: m.id, type: "finish", name: m.name, code: m.code, unit: "sqm", costFils: m.costFils, colour: m.colour, image: m.photo, status: m.confirmedAt ? m.status : null, quantity: m.supplierQty, days: m.leadDays, at: m.confirmedAt, pending: m.pending }),
};
/** What the supplier sees: their questions, and one page of their own list. */
export async function supplierPage(supplierId: string, f: { q: string; type: "product" | "finish"; page: number }) {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5).map((w) => `%${w.replace(/[\\%_]/g, "\\$&")}%`);
  const offset = (Math.max(1, Math.min(2_000, f.page)) - 1) * SUPPLIER_PAGE;
  const [questions, rows, [p], [m]] = await Promise.all([
    db
      .select({ productId: supplierQuestions.productId, materialId: supplierQuestions.materialId, quantity: sql<number>`sum(${supplierQuestions.quantity})::float8`, since: sql<string>`min(${supplierQuestions.createdAt})`, hold: sql<string | null>`max(${supplierQuestions.holdUntil})` })
      .from(supplierQuestions)
      .where(and(eq(supplierQuestions.supplierId, supplierId), isNull(supplierQuestions.answeredAt)))
      .groupBy(supplierQuestions.productId, supplierQuestions.materialId)
      .orderBy(asc(sql`min(${supplierQuestions.createdAt})`))
      .limit(100),
    f.type === "product"
      ? db.select().from(products).where(and(eq(products.supplierId, supplierId), or(products.active, products.pending), ...words.map((w) => sql`${products.search} like ${w}`))).orderBy(desc(products.pending), asc(products.name)).limit(SUPPLIER_PAGE + 1).offset(offset).then((r) => r.map(listed.product))
      : db.select().from(materials).where(and(eq(materials.supplierId, supplierId), or(materials.active, materials.pending), ...words.map((w) => sql`lower(${materials.name} || ' ' || ${materials.code}) like ${w}`))).orderBy(desc(materials.pending), asc(materials.name)).limit(SUPPLIER_PAGE + 1).offset(offset).then((r) => r.map(listed.finish)),
    db.select({ n: count() }).from(products).where(and(eq(products.supplierId, supplierId), or(products.active, products.pending))),
    db.select({ n: count() }).from(materials).where(and(eq(materials.supplierId, supplierId), or(materials.active, materials.pending))),
  ]);
  const [askedP, askedM] = await Promise.all([
    questions.some((q) => q.productId) ? db.select().from(products).where(inArray(products.id, questions.flatMap((q) => q.productId ?? []))) : [],
    questions.some((q) => q.materialId) ? db.select().from(materials).where(inArray(materials.id, questions.flatMap((q) => q.materialId ?? []))) : [],
  ]);
  const item = new Map([...askedP.map(listed.product), ...askedM.map(listed.finish)].map((x) => [x.id, x]));
  return {
    questions: questions.flatMap((q) => { const x = item.get((q.productId ?? q.materialId)!); return x ? [{ item: x, quantity: q.quantity, since: new Date(q.since), hold: q.hold }] : []; }),
    rows: rows.slice(0, SUPPLIER_PAGE), more: rows.length > SUPPLIER_PAGE, counts: { product: p.n, finish: m.n },
  };
}

export type Answer = { status: Availability; quantity: number | null; days: number | null; /** Their price now, before VAT. */ priceFils?: number | null; /** They promise the price until the day that was asked. */ holds?: boolean };
/** The supplier says what they have. Everyone who asked hears it, and open rooms show it within seconds. */
export async function confirmStock(token: string, key: ItemKey, a: Answer) {
  const { supplier } = await opened(token);
  const quantity = a.status === "available" ? a.quantity : null;
  const days = a.status === "order" ? a.days : null;
  await db.transaction(async (tx) => {
    const now = new Date();
    const mine = { p: eq(products.supplierId, supplier.id), m: eq(materials.supplierId, supplier.id) };
    const [asked] = "productId" in key
      ? await tx.select({ code: products.code, name: products.name }).from(products).where(and(eq(products.id, key.productId), mine.p))
      : await tx.select({ code: materials.code, name: materials.name }).from(materials).where(and(eq(materials.id, key.materialId), mine.m));
    if (!asked) fail("That product is no longer on your list");
    // A finish and the product with the same code are the same goods.
    const p = await tx.update(products).set({ supplierStatus: a.status, supplierQty: quantity, supplierDays: days, confirmedAt: now, ...(a.status === "unavailable" && { offerFils: null, offerUntil: null }) }).where(and(eq(products.studioId, supplier.studioId), mine.p, eq(products.code, asked.code))).returning({ id: products.id });
    const before = await tx.select({ id: materials.id, status: materials.status, name: materials.name }).from(materials).where(and(eq(materials.studioId, supplier.studioId), mine.m, eq(materials.code, asked.code))).for("update");
    if (before.length) await tx.update(materials).set({ status: a.status, supplierQty: quantity, leadDays: days, confirmedAt: now, updatedAt: now }).where(inArray(materials.id, before.map((x) => x.id)));
    if (a.priceFils) await newPrice(tx, supplier, asked.code, a.priceFils);
    if (a.holds && p.length) {
      const [{ until }] = await tx.select({ until: sql<string | null>`max(${supplierQuestions.holdUntil})` }).from(supplierQuestions).where(and(eq(supplierQuestions.supplierId, supplier.id), isNull(supplierQuestions.answeredAt), inArray(supplierQuestions.productId, p.map((x) => x.id))));
      if (until) await tx.update(products).set({ priceUntil: sql`greatest(${products.priceUntil}, ${until}::date)`, supplierPriceFils: sql`coalesce(${products.supplierPriceFils}, ${products.costFils})` }).where(inArray(products.id, p.map((x) => x.id)));
    }
    await pourFor(tx, supplier.id, [asked.code]);
    await tx.update(suppliers).set({ answeredAt: now }).where(eq(suppliers.id, supplier.id));
    const ids = [...p, ...before].map((x) => x.id);
    const waiting = await tx.update(supplierQuestions).set({ answeredAt: now }).where(and(eq(supplierQuestions.supplierId, supplier.id), isNull(supplierQuestions.answeredAt), or(inArray(supplierQuestions.productId, ids), inArray(supplierQuestions.materialId, ids)))).returning({ by: supplierQuestions.askedById, href: supplierQuestions.href });
    const words = a.status === "available" ? (quantity == null ? "In stock" : `${quantity} in stock`) : a.status === "order" ? (days ? `${days} days to order` : "To order") : "Not available";
    for (const q of new Map(waiting.map((w) => [`${w.by}${w.href}`, w])).values()) await notify(tx, supplier.studioId, [q.by], null, { title: `${supplier.name}: ${words.toLowerCase()}`, detail: asked.name, href: q.href });
    for (const x of before) if (a.status === "unavailable" && x.status !== "unavailable") await warnRooms(tx, { studioId: supplier.studioId, userId: null }, x.id, x.name);
  });
}

type NewProduct = ProductInput & { stock?: Answer };
type NewFinish = MaterialInput & { stock?: Answer };
/** New products from the supplier. Nobody can sell them until the studio has looked. */
export async function propose(token: string, list: { products?: NewProduct[]; finishes?: NewFinish[] }, photo?: Buffer | null) {
  const { supplier } = await opened(token);
  const unique = <T extends { code: string }>(x: T[] = []) => [...new Map(x.map((r) => [r.code, r])).values()];
  const [ps, ms] = [unique(list.products), unique(list.finishes)];
  if (!ps.length && !ms.length) fail("There is nothing to add");
  return db.transaction(async (tx) => {
    // One at a time per supplier, so the limit holds.
    await tx.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, supplier.id)).for("update");
    const [[a], [b]] = [await tx.select({ n: count() }).from(products).where(and(eq(products.supplierId, supplier.id), products.pending)), await tx.select({ n: count() }).from(materials).where(and(eq(materials.supplierId, supplier.id), materials.pending))];
    if (a.n + b.n + ps.length + ms.length > MAX_PENDING) fail(`Up to ${MAX_PENDING.toLocaleString("en-US")} products can wait for the studio at a time`);
    const now = new Date();
    const says = (s?: Answer) => (s ? { quantity: s.status === "available" ? s.quantity : null, days: s.status === "order" ? s.days : null, at: now } : { quantity: null, days: null, at: null });
    const shapes = await usualShapes(tx, supplier.studioId, ps.flatMap((x) => x.category ?? []));
    const owner = { studioId: supplier.studioId, supplierId: supplier.id, pending: true, active: false };
    const newP = ps.length
      ? await tx.insert(products).values(ps.map(({ stock, ...x }) => ({ ...x, ...owner, imageUrl: null, reorderAt: null, showcase: false, labour: false, priceFils: x.costFils, supplierPriceFils: x.costFils || null, shape: x.shape ?? shapes.get(x.category ?? "") ?? null, supplierStatus: stock?.status ?? null, supplierQty: says(stock).quantity, supplierDays: says(stock).days, confirmedAt: says(stock).at }))).onConflictDoNothing().returning({ id: products.id })
      : [];
    const newM = ms.length
      ? await tx.insert(materials).values(ms.map(({ stock, ...x }) => ({ ...x, ...owner, photo: null, supplierPriceFils: x.costFils || null, vendor: supplier.name, upliftPct: 0, status: stock?.status ?? x.status, supplierQty: says(stock).quantity, leadDays: stock ? says(stock).days : x.leadDays, confirmedAt: says(stock).at }))).onConflictDoNothing().returning({ id: materials.id })
      : [];
    const added = newP.length + newM.length;
    // The same code again is their new price and stock, for their own goods only.
    const again = [...ps, ...ms].filter((x) => x.costFils > 0);
    const [ownP, ownM] = again.length ? await Promise.all([
      tx.select({ code: products.code, cost: products.supplierPriceFils, until: products.priceUntil }).from(products).where(and(eq(products.studioId, supplier.studioId), eq(products.supplierId, supplier.id), eq(products.pending, false), inArray(products.code, again.map((x) => x.code)))),
      tx.select({ code: materials.code, cost: materials.supplierPriceFils }).from(materials).where(and(eq(materials.studioId, supplier.studioId), eq(materials.supplierId, supplier.id), eq(materials.pending, false), inArray(materials.code, again.map((x) => x.code)))),
    ]) : [[], []];
    const known = new Map([...ownP, ...ownM].map((x) => [x.code, x.cost]));
    const changed = again.filter((x) => known.has(x.code));
    // A price they agreed to keep stays, whatever a new list says.
    const D = today(), kept = new Set(changed.flatMap((x) => (ownP.some((o) => o.code === x.code && o.until && o.until >= D && o.cost != null && x.costFils > o.cost) ? [x.code] : [])));
    const held = kept.size ? { held: kept.size } : {};
    for (const x of changed) if (known.get(x.code) !== x.costFils && !kept.has(x.code)) await newPrice(tx, supplier, x.code, x.costFils);
    for (const x of changed) if (x.stock) {
      const s = { supplierQty: says(x.stock).quantity, confirmedAt: now };
      await tx.update(products).set({ ...s, supplierStatus: x.stock.status, supplierDays: says(x.stock).days }).where(and(eq(products.studioId, supplier.studioId), eq(products.supplierId, supplier.id), eq(products.code, x.code)));
      await tx.update(materials).set({ ...s, status: x.stock.status, leadDays: says(x.stock).days }).where(and(eq(materials.studioId, supplier.studioId), eq(materials.supplierId, supplier.id), eq(materials.code, x.code)));
    }
    if (changed.length) {
      const at = and(eq(products.studioId, supplier.studioId), eq(products.supplierId, supplier.id), inArray(products.code, changed.map((x) => x.code)));
      await tx.update(products).set({ confirmedAt: now }).where(at);
      await pourFor(tx, supplier.id, changed.map((x) => x.code));
      await tx.update(suppliers).set({ answeredAt: now }).where(eq(suppliers.id, supplier.id));
      if (!added) return { added: 0, updated: changed.length, known: ps.length + ms.length - changed.length, ...held };
    }
    if (!added) fail(ps.length + ms.length === 1 ? "This code is already on the studio's list" : "All of these codes are already on the studio's list");
    await pourFor(tx, supplier.id, [...ps, ...ms].map((x) => x.code));
    if (photo && added === 1) await addPhoto(tx, supplier.studioId, newP[0] ? { productId: newP[0].id } : { materialId: newM[0].id }, photo);
    await tx.update(suppliers).set({ answeredAt: now }).where(eq(suppliers.id, supplier.id));
    const people = await membersWith(tx, supplier.studioId, ["owner", "estimator"]);
    await notify(tx, supplier.studioId, people.map((x) => x.id), null, { title: `${supplier.name} added ${added === 1 ? "a product" : `${added.toLocaleString("en-US")} products`}`, detail: "Look at them and set your price", href: `/procurement/suppliers/${supplier.id}#new` });
    return { added, updated: changed.length, known: ps.length + ms.length - added - changed.length, ...held };
  });
}
/** Products of the same kind are drawn alike. */
async function usualShapes(tx: Tx, studioId: string, categories: string[]) {
  if (!categories.length) return new Map<string, string>();
  const rows = await tx.select({ category: products.category, shape: products.shape, n: count() }).from(products).where(and(eq(products.studioId, studioId), products.active, inArray(products.category, [...new Set(categories)]), sql`${products.shape} is not null`)).groupBy(products.category, products.shape).orderBy(asc(count()));
  return new Map(rows.map((r) => [r.category!, r.shape!]));
}
async function addPhoto(tx: Tx, studioId: string, target: ItemKey, data: Buffer) {
  if (data.length > 2_000_000) fail("Photos can be up to 2 MB");
  const contentType = sniffType(data);
  if (!contentType?.startsWith("image/")) fail("Use a JPG, PNG or WebP photo");
  // The demo is open to anyone, so nobody's pictures are kept there.
  const people = await tx.select({ email: users.email }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.studioId, studioId));
  if (people.some((u) => isDemo(u.email))) fail("Photos are switched off in the shared demo. Send it without one.");
  await roomFor(tx, studioId, data.length);
  const [row] = await tx.insert(photos).values({ ...target, studioId, contentType, data }).returning({ id: photos.id });
  if ("productId" in target) await tx.update(products).set({ imageUrl: `/photo/${row.id}` }).where(eq(products.id, target.productId));
  else await tx.update(materials).set({ photo: `/photo/${row.id}` }).where(eq(materials.id, target.materialId));
}
/** Categories a supplier can choose from. */
export const categoryNames = async (studioId: string) =>
  (await db.selectDistinct({ name: products.category }).from(products).where(and(eq(products.studioId, studioId), products.active, eq(products.labour, false))).orderBy(asc(products.category))).flatMap((c) => c.name ?? []);
