import "server-only";
import { and, asc, count, desc, eq, gt, gte, isNotNull, isNull, ne, notInArray, or, sql, type SQL } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { designFiles, materials, paperAsks, products, quotationLines, supplierQuestions, suppliers } from "@/db/schema";
import { DESIGN_KIND_LABEL, MAX_DESIGN_BYTES } from "./approvals";
import { isDemo } from "./demo-account";
import { cleanFileName, sniffType } from "./files";
import { pourFor } from "./feed-service";
import { SALES_DESK } from "./leads";
import { memberships, users } from "@/db/schema";
import { PAPERS, SURE_DAYS, bestFirst, missingPapers, papersFor, priceNow, wordOn, type Offer, type Paper, type Word } from "./papers";
import { plural, addDays, dayText, isDay, isId, lineTotal, money, today } from "./procurement";
import { listSuppliers } from "./procurement-data";
import { fail, need, newToken, record, type Actor, type Tx } from "./procurement-service";
import { EDITABLE } from "./quotes";
import { can } from "./roles";
import { roomFor } from "./storage";
import { linesOf, lockQuote, membersWith, notify, onHand, touch } from "./studio-service";
import type { ListWant } from "./supply";
import { opened } from "./supplier-link";

/**
 * Keeps the library true: suppliers confirm their lists in turn, keep a price for a client's quotation and bring the
 * papers, and every quotation is checked against what they said last.
 */

const newest = (d: Date | string) => today(new Date(d)).replaceAll("-", "");
const MOST_A_DAY = 5;

/** What each supplier with a page of their own should be asked about their list. One thing each. */
export async function listWants(studioId: string, days: number | null): Promise<ListWant[]> {
  const open = and(eq(suppliers.studioId, studioId), eq(suppliers.status, "active"), isNotNull(suppliers.token));
  const [asks, papers, old] = await Promise.all([
    db.select({ supplierId: suppliers.id, since: sql<string>`min(${supplierQuestions.createdAt})` }).from(supplierQuestions).innerJoin(suppliers, eq(suppliers.id, supplierQuestions.supplierId)).where(and(open, isNull(supplierQuestions.answeredAt))).groupBy(suppliers.id),
    db.select({ supplierId: suppliers.id, since: sql<string>`min(${paperAsks.createdAt})` }).from(paperAsks).innerJoin(products, eq(products.id, paperAsks.productId)).innerJoin(suppliers, eq(suppliers.id, products.supplierId)).where(open).groupBy(suppliers.id),
    days == null ? [] : db.select({ supplierId: suppliers.id, at: suppliers.answeredAt }).from(suppliers).where(and(open, or(isNull(suppliers.answeredAt), sql`${suppliers.answeredAt} < now() - make_interval(days => ${days}::int)`), or(sql`exists (select 1 from ${products} p where p.supplier_id = ${sql.raw('"suppliers"."id"')} and p.active)`, sql`exists (select 1 from ${materials} m where m.supplier_id = ${sql.raw('"suppliers"."id"')} and m.active)`))).orderBy(sql`${suppliers.answeredAt} asc nulls first`, asc(suppliers.id)).limit(MOST_A_DAY),
  ]);
  const out = new Map<string, ListWant>();
  for (const x of old) out.set(x.supplierId, { supplierId: x.supplierId, kind: "list", since: x.at ? newest(x.at) : "0" });
  for (const x of papers) out.set(x.supplierId, { supplierId: x.supplierId, kind: "papers", since: newest(x.since) });
  for (const x of asks) out.set(x.supplierId, { supplierId: x.supplierId, kind: "ask", since: newest(x.since) });
  return [...out.values()];
}
/** The names behind "ask" and "papers", for the words of the message. */
export async function wantedNames(studioId: string) {
  const [a, b, c] = await Promise.all([
    db.select({ s: supplierQuestions.supplierId, name: products.name }).from(supplierQuestions).innerJoin(products, eq(products.id, supplierQuestions.productId)).where(and(eq(supplierQuestions.studioId, studioId), isNull(supplierQuestions.answeredAt))).orderBy(asc(supplierQuestions.createdAt)),
    db.select({ s: supplierQuestions.supplierId, name: materials.name }).from(supplierQuestions).innerJoin(materials, eq(materials.id, supplierQuestions.materialId)).where(and(eq(supplierQuestions.studioId, studioId), isNull(supplierQuestions.answeredAt))).orderBy(asc(supplierQuestions.createdAt)),
    db.select({ s: products.supplierId, name: products.name }).from(paperAsks).innerJoin(products, eq(products.id, paperAsks.productId)).where(eq(paperAsks.studioId, studioId)).orderBy(asc(paperAsks.createdAt)),
  ]);
  const out = new Map<string, string[]>();
  const put = (key: string, name: string) => { const l = out.get(key) ?? out.set(key, []).get(key)!; if (!l.includes(name)) l.push(name); };
  for (const x of [...a, ...b]) put(`ask:${x.s}`, x.name);
  for (const x of c) put(`papers:${x.s}`, x.name);
  return out;
}

// On the supplier's page ----------------------------------------------------------------------------------------

/** "All of it is still right": one tap for the whole list. How many are on their shelf is only kept where they say it again. */
export async function stillRight(token: string) {
  const { supplier } = await opened(token);
  return db.transaction(async (tx) => {
    const now = new Date();
    const p = await tx.update(products).set({ confirmedAt: now, supplierStatus: sql`coalesce(${products.supplierStatus}, 'available')`, supplierQty: null })
      .where(and(eq(products.supplierId, supplier.id), products.active, or(isNull(products.supplierStatus), ne(products.supplierStatus, "unavailable")))).returning({ code: products.code });
    const m = await tx.update(materials).set({ confirmedAt: now, supplierQty: null }).where(and(eq(materials.supplierId, supplier.id), materials.active, ne(materials.status, "unavailable"))).returning({ code: materials.code });
    await tx.update(suppliers).set({ answeredAt: now }).where(eq(suppliers.id, supplier.id));
    const codes = [...new Set([...p, ...m].map((x) => x.code))];
    if (codes.length) await pourFor(tx, supplier.id, codes);
    return codes.length;
  });
}

const MOST_OFFERS = 20;
/** Something they want to sell now. It shows to whoever buys and prices, never as the client's price. */
export async function putForward(token: string, productId: string, offer: { fils: number; until: string } | null) {
  const { supplier } = await opened(token), D = today();
  await db.transaction(async (tx) => {
    await tx.select({ id: suppliers.id }).from(suppliers).where(eq(suppliers.id, supplier.id)).for("update");
    const [p] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.supplierId, supplier.id), products.active));
    if (!p) fail("That product is no longer on your list");
    if (!offer) return void (await tx.update(products).set({ offerFils: null, offerUntil: null }).where(eq(products.id, p.id)));
    if (!isDay(offer.until) || offer.until < D || offer.until > addDays(D, 180)) fail("Choose a last day within six months");
    if (offer.fils >= p.costFils) fail(`An offer has to be below your usual price of ${money(p.costFils)}`);
    if (offer.fils < p.costFils * 0.2) fail("Check the price. It is less than a fifth of the usual one.");
    const [{ n }] = await tx.select({ n: count() }).from(products).where(and(eq(products.supplierId, supplier.id), gte(products.offerUntil, D), ne(products.id, p.id)));
    if (n >= MOST_OFFERS) fail(`Up to ${MOST_OFFERS} offers can run at the same time`);
    await tx.update(products).set({ offerFils: offer.fils, offerUntil: offer.until, confirmedAt: new Date(), supplierStatus: p.supplierStatus === "order" ? "order" : "available" }).where(eq(products.id, p.id));
    await tx.update(suppliers).set({ answeredAt: new Date() }).where(eq(suppliers.id, supplier.id));
    const people = await membersWith(tx, supplier.studioId, ["buyer", "estimator"]);
    await notify(tx, supplier.studioId, people.map((x) => x.id), null, { title: `${supplier.name} has an offer: ${p.name}`.slice(0, 200), detail: `${money(offer.fils)} until ${dayText(offer.until)}, ${Math.round((1 - offer.fils / p.costFils) * 100)}% below their usual price`, href: `/catalogue/${p.id}` });
  });
}

/** The papers they were asked for, and what they sent already. */
export async function papersFrom(supplierId: string) {
  const [asked, sent] = await Promise.all([
    db.select({ productId: products.id, name: products.name, code: products.code, kind: paperAsks.kind }).from(paperAsks).innerJoin(products, eq(products.id, paperAsks.productId)).where(eq(products.supplierId, supplierId)).orderBy(asc(products.name), asc(paperAsks.kind)).limit(100),
    db.select({ productId: designFiles.productId, kind: designFiles.kind, name: designFiles.name, expiresOn: designFiles.expiresOn }).from(designFiles).where(and(eq(designFiles.supplierId, supplierId), isNotNull(designFiles.productId))).orderBy(desc(designFiles.createdAt)).limit(200),
  ]);
  return { asked, sent };
}
export async function sendPaper(token: string, productId: string, kind: Paper, file: { name: string; data: Buffer }, expiresOn: string | null) {
  const { supplier } = await opened(token);
  if (!PAPERS.includes(kind)) fail("Choose what it is");
  const type = sniffType(file.data);
  if (!type) fail("Send the paper as a PDF or a photo");
  if (file.data.length > Math.min(10 * 1024 * 1024, MAX_DESIGN_BYTES)) fail("Files can be up to 10 MB");
  if (expiresOn && expiresOn < today()) fail("This paper has run out already. Send the new one.");
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.supplierId, supplier.id), or(products.active, products.pending))).for("update");
    if (!p) fail("That product is no longer on your list");
    // The demo is open to anyone, so nobody's files are kept there.
    const people = await tx.select({ email: users.email }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.studioId, supplier.studioId));
    if (people.some((u) => isDemo(u.email))) fail("Files are switched off in the shared demo.");
    const name = cleanFileName(file.name) || DESIGN_KIND_LABEL[kind];
    const [{ n, last }] = await tx.select({ n: count(), last: sql<number>`coalesce(max(${designFiles.revision}) filter (where lower(${designFiles.name}) = lower(${name})), 0)::int` }).from(designFiles).where(eq(designFiles.productId, p.id));
    if (n >= 40) fail("This product has 40 files already");
    await roomFor(tx, supplier.studioId, file.data.length);
    await tx.insert(designFiles).values({ studioId: supplier.studioId, productId: p.id, kind, name, revision: last + 1, contentType: type, size: file.data.length, data: file.data, supplierId: supplier.id, expiresOn });
    const [ask] = await tx.delete(paperAsks).where(and(eq(paperAsks.productId, p.id), eq(paperAsks.kind, kind))).returning();
    await tx.update(suppliers).set({ answeredAt: new Date() }).where(eq(suppliers.id, supplier.id));
    if (ask?.askedById) await notify(tx, supplier.studioId, [ask.askedById], null, { title: `${supplier.name} sent the ${DESIGN_KIND_LABEL[kind].toLowerCase().replace("(mtc)", "(MTC)")}`, detail: p.name, href: `/catalogue/${p.id}#papers` });
  });
}

// Papers, for the studio -----------------------------------------------------------------------------------------

type Papered = { id: string; need: Paper[]; missing: Paper[]; asked: Paper[] };
/** Which papers these products need, and which are missing or already asked for. */
export async function papersOf(studioId: string, ids: string[]): Promise<Map<string, Papered>> {
  const list = [...new Set(ids)].filter(isId);
  if (!list.length) return new Map();
  const D = today();
  const [ps, files, asks] = await Promise.all([
    db.select().from(products).where(and(eq(products.studioId, studioId), inArray(products.id, list))),
    db.select({ productId: designFiles.productId, kind: designFiles.kind, expiresOn: designFiles.expiresOn }).from(designFiles).where(and(eq(designFiles.studioId, studioId), inArray(designFiles.productId, list))),
    db.select().from(paperAsks).where(and(eq(paperAsks.studioId, studioId), inArray(paperAsks.productId, list))),
  ]);
  return new Map(ps.map((p) => {
    const need = papersFor(p);
    return [p.id, { id: p.id, need, missing: missingPapers(need, files.filter((f) => f.productId === p.id), D), asked: asks.filter((a) => a.productId === p.id).map((a) => a.kind as Paper) }];
  }));
}
/** Asks the suppliers for every missing paper of these products. */
export async function askPapers(actor: Actor, ids: string[]) {
  if (!can(actor.role, "manage_catalogue") && actor.role !== "designer") need(actor, "manage_catalogue");
  const papers = await papersOf(actor.studioId, ids);
  return db.transaction(async (tx) => {
    const ps = papers.size ? await tx.select({ id: products.id, supplierId: products.supplierId, token: suppliers.token }).from(products).innerJoin(suppliers, eq(suppliers.id, products.supplierId)).where(and(eq(products.studioId, actor.studioId), inArray(products.id, [...papers.keys()]), eq(suppliers.status, "active"))) : [];
    const rows = ps.flatMap((p) => papers.get(p.id)!.missing.map((kind) => ({ studioId: actor.studioId, productId: p.id, kind, askedById: actor.userId })));
    if (!rows.length) fail("Nothing to ask: no supplier is set, or all papers are here");
    await tx.insert(paperAsks).values(rows).onConflictDoNothing();
    await openPages(tx, actor, ps.filter((p) => !p.token).map((p) => p.supplierId!));
    // Without a page the question waits until procurement opens one.
    const reached = ps.filter((p) => (p.token || can(actor.role, "manage_procurement")) && papers.get(p.id)!.missing.length), waits = ps.filter((p) => !reached.includes(p) && papers.get(p.id)!.missing.length);
    return { papers: reached.reduce((n, p) => n + papers.get(p.id)!.missing.length, 0), suppliers: new Set(reached.map((p) => p.supplierId)).size, without: new Set(waits.map((p) => p.supplierId)).size };
  });
}
/** Whoever buys may open a supplier's page, so the question has somewhere to go. */
async function openPages(tx: Tx, actor: Actor, ids: string[]) {
  if (!ids.length || !can(actor.role, "manage_procurement")) return;
  for (const id of new Set(ids)) await tx.update(suppliers).set({ token: newToken() }).where(and(eq(suppliers.id, id), eq(suppliers.studioId, actor.studioId), isNull(suppliers.token)));
  await record(tx, actor, {}, `Opened product pages for ${plural(new Set(ids).size, "supplier")}`);
}

// Offers from more than one supplier -------------------------------------------------------------------------------

const near = (col: typeof products.widthMm | typeof products.depthMm | typeof products.heightMm, v: number | null): SQL | undefined => (v ? sql`${col} between ${Math.floor(v * 0.85)} and ${Math.ceil(v * 1.15)}` : undefined);
const alike = (p: typeof products.$inferSelect) => and(eq(products.studioId, p.studioId), products.active, eq(products.labour, false), eq(products.unit, p.unit), p.category ? eq(products.category, p.category) : isNull(products.category), p.shape ? eq(products.shape, p.shape) : undefined, near(products.widthMm, p.widthMm), near(products.depthMm, p.depthMm), near(products.heightMm, p.heightMm), sql`split_part(${products.name}, ',', 1) = ${p.name.split(",")[0]}`);
/** The same kind of thing from every supplier who has it, best to buy first. For whoever sees costs. */
export async function offersFor(studioId: string, productId: string): Promise<(Offer & { usualFils: number; offerUntil: string | null })[]> {
  if (!isId(productId)) return [];
  const [p] = await db.select().from(products).where(and(eq(products.id, productId), eq(products.studioId, studioId)));
  if (!p || p.labour) return [];
  const D = today();
  const rows = await db.select({ p: products, supplier: suppliers.name }).from(products).innerJoin(suppliers, eq(suppliers.id, products.supplierId)).where(and(eq(suppliers.status, "active"), or(eq(products.id, p.id), alike(p)))).orderBy(sql`${products.id} = ${p.id} desc`, asc(products.costFils)).limit(60);
  if (!rows.length) return [];
  const [scored, stock] = await Promise.all([listSuppliers(studioId), onHand(db, rows.map((r) => r.p.id))]);
  const all = rows.map(({ p: x, supplier }) => ({
    id: x.id, name: x.name, supplier, fils: priceNow(x, D) ?? x.costFils, usualFils: x.supplierPriceFils ?? x.costFils, offerUntil: x.offerFils && x.offerUntil && x.offerUntil >= D ? x.offerUntil : null,
    word: wordOn({ onShelf: 0, needed: 1, status: x.supplierStatus, quantity: x.supplierQty, at: x.confirmedAt }), held: !!x.priceUntil && x.priceUntil >= D, days: x.supplierDays, score: scored.find((s) => s.id === x.supplierId)?.rating.points ?? null, own: stock.get(x.id) ?? 0,
  }));
  return bestFirst(all).slice(0, 8) as typeof all;
}

/** Things to buy that fit some words, the best price that can be had now first. */
export async function toBuy(studioId: string, q: string) {
  const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean).slice(0, 6), D = today();
  const rows = await db.select({ p: products, supplier: suppliers.name }).from(products).leftJoin(suppliers, eq(suppliers.id, products.supplierId))
    .where(and(eq(products.studioId, studioId), products.active, eq(products.labour, false), ...words.map((w) => sql`${products.search} like ${`%${w.replace(/[\\%_]/g, "\\$&")}%`}`))).orderBy(sql`${products.confirmedAt} desc nulls last`, asc(products.costFils)).limit(60);
  const all = rows.map(({ p, supplier }) => ({ id: p.id, name: p.name, spec: p.spec, unit: p.unit, trade: p.trade, fils: priceNow(p, D) ?? p.costFils, days: p.supplierDays, word: wordOn({ onShelf: 0, needed: 1, status: p.supplierStatus, quantity: p.supplierQty, at: p.confirmedAt }), supplier, held: false, score: null }));
  return bestFirst(all.map((x) => ({ ...x, supplier: x.supplier ?? "" }))).slice(0, 8).map((x) => all.find((y) => y.id === x.id)!).map(({ id, name, spec, unit, trade, fils, days, word, supplier }) => ({ id, name, spec, unit, trade, fils, days, word, supplier }));
}

// A quotation, before the client sees it ------------------------------------------------------------------------------

export type LineCheck = { id: string; productId: string; name: string; word: Word; days: number | null; /** The price isn't kept for as long as the quotation is valid. */ open: boolean; asked: boolean; /** Their price now is above what was counted with. Only for people who see costs. */ dearerFils: number; swap: Swap | null };
export type Swap = { id: string; name: string; priceFils: number; savesFils: number; word: Word };
type Quote = { id: string; studioId: string; validUntil: string | null; discountPct: number };
type Line = typeof quotationLines.$inferSelect;
/** What could go wrong with this quotation: old lists, open prices, things nobody has, and the budget. */
export async function quoteCheck(q: Quote, lines: Pick<Line, "id" | "productId" | "name" | "quantity" | "unit" | "costFils" | "priceFils" | "labour" | "optional">[], net: number, budgetFils: number | null, costs: boolean) {
  const goods = lines.filter((l) => l.productId && !l.labour), D = today(), until = q.validUntil && q.validUntil >= D ? q.validUntil : addDays(D, 30);
  const over = budgetFils && net > budgetFils ? net - budgetFils : 0;
  if (!goods.length) return { lines: [] as LineCheck[], over, reach: 0, until, unknown: 0 };
  const ids = [...new Set(goods.map((l) => l.productId!))];
  const [ps, stock, asked] = await Promise.all([
    db.select().from(products).where(and(eq(products.studioId, q.studioId), inArray(products.id, ids))),
    onHand(db, ids),
    db.select({ id: supplierQuestions.productId }).from(supplierQuestions).where(and(inArray(supplierQuestions.productId, ids), isNull(supplierQuestions.answeredAt), eq(supplierQuestions.href, `/quotes/${q.id}`))),
  ]);
  const byId = new Map(ps.map((p) => [p.id, p])), needed = new Map<string, number>();
  for (const l of goods) needed.set(l.productId!, (needed.get(l.productId!) ?? 0) + l.quantity);
  const words = new Map(ps.map((p) => [p.id, wordOn({ onShelf: Math.max(0, stock.get(p.id) ?? 0), needed: needed.get(p.id)!, status: p.supplierStatus, quantity: p.supplierQty, at: p.confirmedAt })]));
  const worth = (l: Line | (typeof goods)[number]) => lineTotal(l.quantity, l.priceFils);
  // Something else is looked for where nothing can be had, and for the biggest amounts when it is too dear.
  const wants = goods.filter((l) => byId.has(l.productId!) && (words.get(l.productId!) === "gone" || (over > 0 && !l.optional))).sort((a, b) => Number(words.get(b.productId!) === "gone") - Number(words.get(a.productId!) === "gone") || worth(b) - worth(a)).slice(0, 12);
  const found = new Map<string, Swap>();
  await Promise.all(wants.map(async (l) => {
    const p = byId.get(l.productId!)!, gone = words.get(p.id) === "gone";
    const rows = await db.select().from(products).where(and(alike({ ...p, name: p.name }), products.showcase, notInArray(products.id, ids), or(isNull(products.supplierStatus), ne(products.supplierStatus, "unavailable")), gone ? sql`${products.priceFils} <= ${Math.round(l.priceFils * 1.1)}` : sql`${products.priceFils} <= ${Math.round(l.priceFils * 0.95)}`)).orderBy(sql`(${products.confirmedAt} > now() - make_interval(days => ${SURE_DAYS}::int)) desc nulls last`, gone ? desc(products.priceFils) : asc(products.priceFils)).limit(1);
    const x = rows[0];
    if (x) found.set(l.id, { id: x.id, name: x.name, priceFils: x.priceFils, savesFils: Math.round(((worth(l) - lineTotal(l.quantity, x.priceFils)) * (100 - q.discountPct)) / 100), word: wordOn({ onShelf: 0, needed: l.quantity, status: x.supplierStatus, quantity: x.supplierQty, at: x.confirmedAt }) });
  }));
  // Only as many cheaper choices as the budget needs, the biggest savings first.
  let left = over;
  const keep = new Set<string>();
  for (const [id, s] of [...found].sort((a, b) => b[1].savesFils - a[1].savesFils)) if (words.get(goods.find((l) => l.id === id)!.productId!) === "gone" || left > 0) { keep.add(id); left -= s.savesFils; }
  const out = goods.flatMap((l): LineCheck[] => {
    const p = byId.get(l.productId!);
    if (!p) return [];
    const word = words.get(p.id)!, now = priceNow(p, D);
    return [{ id: l.id, productId: p.id, name: l.name, word, days: p.supplierDays, open: word !== "shelf" && !!p.supplierId && !(p.priceUntil && p.priceUntil >= until), asked: asked.some((a) => a.id === p.id), dearerFils: costs && now && now > l.costFils ? now - l.costFils : 0, swap: keep.has(l.id) ? (found.get(l.id) ?? null) : null }];
  });
  return { lines: out, over, reach: over ? Math.max(0, over - left) : 0, until, unknown: goods.length - out.length };
}
export type QuoteCheck = Awaited<ReturnType<typeof quoteCheck>>;

/** Asks every supplier behind a quotation whether they have it and keep the price while the client thinks. They aren't told that anybody chose it. */
export async function askAboutQuote(actor: Actor, id: string) {
  if (!SALES_DESK.includes(actor.role)) need(actor, "price_quotes");
  return db.transaction(async (tx) => {
    const { quote } = await lockQuote(tx, actor, id);
    if (!["requested", "pricing", "review", "ready", "sent"].includes(quote.status)) fail("This quotation isn't open any more");
    const lines = (await linesOf(tx, id)).filter((l) => l.productId && !l.labour), D = today();
    const until = quote.validUntil && quote.validUntil >= D ? quote.validUntil : addDays(D, 30);
    const needed = new Map<string, number>();
    for (const l of lines) needed.set(l.productId!, (needed.get(l.productId!) ?? 0) + l.quantity);
    const ps = needed.size ? await tx.select({ p: products, token: suppliers.token, status: suppliers.status }).from(products).leftJoin(suppliers, eq(suppliers.id, products.supplierId)).where(and(eq(products.studioId, actor.studioId), inArray(products.id, [...needed.keys()]))) : [];
    const stock = await onHand(tx, ps.map((x) => x.p.id));
    const todo = ps.filter(({ p }) => { const w = wordOn({ onShelf: Math.max(0, stock.get(p.id) ?? 0), needed: needed.get(p.id)!, status: p.supplierStatus, quantity: p.supplierQty, at: p.confirmedAt }); return w !== "shelf" && w !== "gone" && (w === "ask" || !(p.priceUntil && p.priceUntil >= until)); });
    if (!todo.length) fail("Every supplier has answered already");
    const buys = can(actor.role, "manage_procurement");
    const able = todo.filter((x) => x.p.supplierId && x.status === "active" && (x.token || buys));
    await openPages(tx, actor, able.filter((x) => !x.token).map((x) => x.p.supplierId!));
    const href = `/quotes/${id}`;
    if (able.length) {
      await tx.delete(supplierQuestions).where(and(eq(supplierQuestions.studioId, actor.studioId), isNull(supplierQuestions.answeredAt), eq(supplierQuestions.href, href)));
      await tx.insert(supplierQuestions).values(able.map(({ p }) => ({ studioId: actor.studioId, supplierId: p.supplierId!, productId: p.id, materialId: null, quantity: needed.get(p.id)!, holdUntil: until, askedById: actor.userId, href })));
    }
    return { asked: able.length, suppliers: new Set(able.map((x) => x.p.supplierId)).size, without: todo.length - able.length };
  });
}

/** Puts another product in the place of one on a quotation that is still being priced. */
export async function swapLine(actor: Actor, quoteId: string, lineId: string, productId: string) {
  need(actor, "price_quotes");
  await db.transaction(async (tx) => {
    const { quote } = await lockQuote(tx, actor, quoteId);
    if (!EDITABLE.includes(quote.status)) fail("Start a new version to change this quotation");
    const [line] = await tx.select().from(quotationLines).where(and(eq(quotationLines.id, lineId), eq(quotationLines.quotationId, quoteId)));
    const [p] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.studioId, actor.studioId), products.active));
    if (!line || !p || p.unit !== line.unit) fail("This changed meanwhile. Reload the page.");
    await tx.update(quotationLines).set({ productId: p.id, name: p.name, spec: p.spec, trade: p.trade, costFils: p.costFils, priceFils: p.priceFils }).where(eq(quotationLines.id, lineId));
    await touch(tx, quoteId, {});
  });
}

// The whole library ---------------------------------------------------------------------------------------------------

/** How true the library is, supplier by supplier. */
export async function libraryHealth(studioId: string) {
  const D = today(), since = new Date(Date.now() - 30 * 86_400_000), open = and(eq(products.studioId, studioId), products.active, eq(products.labour, false));
  const [rows, [all], offers, asks] = await Promise.all([
    db.select({ id: suppliers.id, name: suppliers.name, token: suppliers.token, answeredAt: suppliers.answeredAt, phone: suppliers.phone,
      n: count(products.id), fresh: sql<number>`count(*) filter (where ${products.confirmedAt} >= ${since.toISOString()}::timestamptz)::int`, gone: sql<number>`count(*) filter (where ${products.supplierStatus} = 'unavailable')::int`, held: sql<number>`count(*) filter (where ${products.priceUntil} >= ${D}::date)::int`, offers: sql<number>`count(*) filter (where ${products.offerUntil} >= ${D}::date)::int`,
    }).from(suppliers).innerJoin(products, eq(products.supplierId, suppliers.id)).where(and(open, eq(suppliers.status, "active"))).groupBy(suppliers.id).orderBy(sql`count(*) filter (where ${products.confirmedAt} >= ${since.toISOString()}::timestamptz)::float / count(*)`, desc(count(products.id)), asc(suppliers.name)),
    db.select({ n: count(), without: sql<number>`count(*) filter (where ${products.supplierId} is null)::int`, fresh: sql<number>`count(*) filter (where ${products.supplierId} is not null and ${products.confirmedAt} >= ${since.toISOString()}::timestamptz)::int`, gone: sql<number>`count(*) filter (where ${products.supplierStatus} = 'unavailable')::int` }).from(products).where(open),
    db.select({ id: products.id, name: products.name, unit: products.unit, usual: products.costFils, fils: products.offerFils, until: products.offerUntil, supplier: suppliers.name, image: products.imageUrl, shape: products.shape, w: products.widthMm, d: products.depthMm, h: products.heightMm }).from(products).innerJoin(suppliers, eq(suppliers.id, products.supplierId)).where(and(open, gte(products.offerUntil, D), gt(products.offerFils, 0), sql`${products.supplierStatus} is distinct from 'unavailable'`)).orderBy(asc(products.offerUntil)).limit(24),
    db.select({ supplierId: products.supplierId, n: count() }).from(paperAsks).innerJoin(products, eq(products.id, paperAsks.productId)).where(eq(paperAsks.studioId, studioId)).groupBy(products.supplierId),
  ]);
  return { suppliers: rows.map((r) => ({ ...r, papers: asks.find((a) => a.supplierId === r.id)?.n ?? 0 })), all, offers, papers: asks.reduce((n, a) => n + a.n, 0) };
}
