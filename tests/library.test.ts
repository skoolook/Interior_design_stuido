import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clients, designFiles, leads, memberships, notifications, paperAsks, products, quotationLines, quotations, stockMoves, studioSettings, studios, supplierMessages, supplierQuestions, suppliers, users } from "@/db/schema";
import * as lib from "@/lib/library-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { browseProducts, standards } from "@/lib/room-service";
import { HAVE, findProducts } from "@/lib/studio-data";
import * as link from "@/lib/supplier-link";
import { followUp } from "@/lib/supply-service";

const tag = `library-${Date.now()}`, D = today();
const made = { studios: [] as string[], users: [] as string[] };
type Role = "owner" | "salesperson" | "estimator" | "buyer" | "surveyor";
async function studio() {
  const [s] = await db.insert(studios).values({ name: tag }).returning();
  made.studios.push(s.id);
  await db.insert(studioSettings).values({ studioId: s.id });
  const actor = async (role: Role): Promise<Actor> => {
    const [u] = await db.insert(users).values({ email: `${tag}-${s.id}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    made.users.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
    return { studioId: s.id, userId: u.id, name: role, role };
  };
  return { id: s.id, owner: await actor("owner"), sales: await actor("salesperson"), estimator: await actor("estimator"), buyer: await actor("buyer"), surveyor: await actor("surveyor") };
}
let a: Awaited<ReturnType<typeof studio>>, b: typeof a;
before(async () => { [a, b] = await Promise.all([studio(), studio()]); });
after(async () => {
  await db.delete(studios).where(inArray(studios.id, made.studios));
  await db.delete(users).where(inArray(users.id, made.users));
  await db.$client.end();
});
const supplier = async (s: typeof a, name: string, page = true) => {
  const [row] = await db.insert(suppliers).values({ studioId: s.id, name, phone: "+971501234567", trades: ["furniture"] }).returning();
  if (page) await link.setSupplierLink(s.owner, row.id, true);
  return (await db.select().from(suppliers).where(eq(suppliers.id, row.id)))[0];
};
const product = async (s: typeof a, x: Partial<typeof products.$inferInsert> & { code: string }) =>
  (await db.insert(products).values({ studioId: s.id, name: `Task chair, ${x.code}`, unit: "pcs", trade: "furniture", costFils: 50_000, priceFils: 80_000, category: "Task chairs", shape: "chair", widthMm: 600, depthMm: 600, heightMm: 1000, showcase: true, ...x }).returning())[0];
const quote = async (s: typeof a, lines: { p: typeof products.$inferSelect; quantity: number }[], budget: number | null, status: "requested" | "sent" = "requested") => {
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Client", phone: "+971500000001" }).returning();
  const [l] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Office", projectType: "office", scope: "full_fit_out", channel: "website", ownerId: s.sales.userId, budgetMaxAed: budget } as typeof leads.$inferInsert).returning();
  const [q] = await db.insert(quotations).values({ studioId: s.id, leadId: l.id, number: `QT-${Math.random().toString().slice(2, 9)}`, status, validUntil: addDays(D, 20), token: `${tag}-${crypto.randomUUID()}` } as typeof quotations.$inferInsert).returning();
  const rows = await db.insert(quotationLines).values(lines.map(({ p, quantity }, position) => ({ quotationId: q.id, position, name: p.name, unit: p.unit, trade: p.trade, quantity, costFils: p.costFils, priceFils: p.priceFils, productId: p.id }))).returning();
  return { q, rows: rows.sort((x, y) => x.position - y.position) };
};
const again = async (id: string) => (await db.select().from(products).where(eq(products.id, id)))[0];

it("confirms a whole list with one tap, without making up numbers", async () => {
  const s = await supplier(a, "List House");
  const [counted, gone, order, never] = [
    await product(a, { code: "L1", supplierId: s.id, supplierStatus: "available", supplierQty: 5, confirmedAt: new Date(0) }), await product(a, { code: "L2", supplierId: s.id, supplierStatus: "unavailable", confirmedAt: new Date(0) }),
    await product(a, { code: "L3", supplierId: s.id, supplierStatus: "order", supplierDays: 20, confirmedAt: new Date(0) }), await product(a, { code: "L4", supplierId: s.id }),
  ];
  assert.equal(await lib.stillRight(s.token!), 3);
  const [c, g, o, n] = await Promise.all([counted, gone, order, never].map((p) => again(p.id)));
  assert.deepEqual([c.supplierStatus, c.supplierQty, c.confirmedAt! > new Date(1)], ["available", null, true], "an old count isn't kept");
  assert.deepEqual([g.supplierStatus, g.confirmedAt!.getTime()], ["unavailable", 0]);
  assert.deepEqual([o.supplierStatus, o.supplierDays, n.supplierStatus, n.supplierPriceFils], ["order", 20, "available", null], "our estimate isn't their price");
  await assert.rejects(lib.stillRight("x".repeat(30)), /closed/);
  const shown = (await browseProducts(a.id, { q: "task chair" })).rows;
  assert.ok(!shown.some((p) => p.id === gone.id), "nobody is shown what can't be had");
  assert.deepEqual([shown.find((p) => p.id === counted.id)!.inStock, shown.find((p) => p.id === order.id)!.inStock, shown.find((p) => p.id === order.id)!.days], [true, false, 20]);
  assert.ok(!(await browseProducts(a.id, { stocked: true })).rows.some((p) => p.id === order.id));
  assert.ok(!(await standards(a.id, ["Task chairs"]))[0].picks.some((x) => x.p.id === gone.id));
  assert.ok(!JSON.stringify(shown).includes("List House"));
  await db.delete(products).where(eq(products.supplierId, s.id));
});

it("finds products by price and by whether they can be had, as the word on them says", async () => {
  const s = await supplier(b, "Word House"), now = new Date(), old = new Date(now.getTime() - 20 * 86_400_000);
  const make = (code: string, x: Partial<typeof products.$inferInsert>) => product(b, { code, name: `Wordy ${code}`, supplierId: s.id, ...x });
  await Promise.all([
    make("W1", { supplierStatus: "available", confirmedAt: now, priceFils: 30_000 }), make("W2", { supplierStatus: "available", supplierQty: 0, confirmedAt: now }), make("W3", { supplierStatus: "available", supplierQty: 4, confirmedAt: now, priceFils: 90_000 }),
    make("W4", { supplierStatus: "available", confirmedAt: old }), make("W5", { supplierStatus: "order", supplierDays: 9, confirmedAt: now }), make("W6", { supplierStatus: "unavailable", confirmedAt: now }), make("W7", {}), make("W8", { labour: true }),
  ]);
  const shelf = await make("W9", { supplierStatus: "unavailable", confirmedAt: now, reorderAt: 1 });
  await db.insert(stockMoves).values({ studioId: b.id, productId: shelf.id, quantity: 3, note: "Counted" });
  const all = (await findProducts(b.id, { q: "wordy" })).rows;
  assert.equal(all.length, 9);
  for (const have of Object.keys(HAVE) as (keyof typeof HAVE)[]) {
    const found = (await findProducts(b.id, { q: "wordy", have })).rows.map((r) => r.code);
    assert.deepEqual(found, all.filter((r) => r.word && (HAVE[have] as readonly string[]).includes(r.word)).map((r) => r.code), have);
  }
  assert.deepEqual((await findProducts(b.id, { q: "wordy", have: "now" })).rows.map((r) => r.code), ["W1", "W3", "W9"]);
  assert.deepEqual((await findProducts(b.id, { q: "wordy", have: "now", byPrice: true, minFils: 40_000 })).rows.map((r) => r.code), ["W9", "W3"]);
  assert.deepEqual((await findProducts(b.id, { q: "wordy", maxFils: 40_000 })).rows.map((r) => r.code), ["W1"]);
});

it("checks a quotation, asks the suppliers and holds their price", async () => {
  const [one, two, closed] = [await supplier(a, "One"), await supplier(a, "Two"), await supplier(a, "Closed", false)];
  const old = await product(a, { code: "Q1", supplierId: one.id, supplierPriceFils: 50_000 });
  const gone = await product(a, { code: "Q2", supplierId: two.id, supplierStatus: "unavailable", confirmedAt: new Date() });
  const cheap = await product(a, { code: "Q3", supplierId: two.id, supplierStatus: "available", confirmedAt: new Date(), costFils: 30_000, priceFils: 45_000 });
  const shut = await product(a, { code: "Q4", supplierId: closed.id, name: "Bench, long", category: "Benches", shape: "bench" });
  await product(b, { code: "Q5", priceFils: 10 });
  const { q, rows } = await quote(a, [{ p: old, quantity: 10 }, { p: gone, quantity: 2 }, { p: shut, quantity: 1 }], 9_000);
  const lines = () => db.select().from(quotationLines).where(eq(quotationLines.quotationId, q.id));
  const net = 13 * 80_000;
  const c = await lib.quoteCheck(q, await lines(), net, 900_000, true);
  assert.deepEqual([c.over, c.lines.length], [140_000, 3]);
  const by = (id: string) => c.lines.find((l) => l.productId === id)!;
  assert.deepEqual([by(old.id).word, by(old.id).open, by(gone.id).word, by(gone.id).swap?.id], ["ask", true, "gone", cheap.id]);
  assert.ok(c.lines.every((l) => !l.swap || l.swap.id === cheap.id), "never another studio's product");
  assert.ok(!(await lib.quoteCheck(q, await lines(), net, null, false)).lines.some((l) => l.dearerFils), "no costs for sales");

  await assert.rejects(lib.askAboutQuote(a.surveyor, q.id));
  await assert.rejects(lib.askAboutQuote(b.owner, q.id), /not found/);
  assert.deepEqual(await lib.askAboutQuote(a.sales, q.id), { asked: 1, suppliers: 1, without: 1 }, "sales can't open a supplier's page");
  const page = await link.supplierPage(one.id, { q: "", type: "product", page: 1 });
  assert.deepEqual([page.questions.length, page.questions[0].hold, page.questions[0].quantity], [1, addDays(D, 20), 10]);
  await lib.askAboutQuote(a.sales, q.id);
  assert.equal((await db.select().from(supplierQuestions).where(eq(supplierQuestions.productId, old.id))).length, 1, "asked once");
  assert.ok((await lib.quoteCheck(q, await lines(), net, null, false)).lines.find((l) => l.productId === old.id)!.asked);

  await link.confirmStock(one.token!, { productId: old.id }, { status: "available", quantity: null, days: null, priceFils: 52_000, holds: true });
  const held = await again(old.id);
  assert.deepEqual([held.priceUntil, held.supplierPriceFils], [addDays(D, 20), 52_000]);
  const after = (await lib.quoteCheck(q, await lines(), net, null, true)).lines.find((l) => l.productId === old.id)!;
  assert.deepEqual([after.word, after.open, after.asked, after.dearerFils], ["sure", false, false, 2_000]);
  await assert.rejects(link.confirmStock(one.token!, { productId: old.id }, { status: "available", quantity: null, days: null, priceFils: 60_000 }), /agreed to keep/);
  await link.confirmStock(one.token!, { productId: old.id }, { status: "available", quantity: null, days: null, priceFils: 51_000 });
  assert.equal((await again(old.id)).supplierPriceFils, 51_000, "lower is always welcome");
  const list = { unit: "pcs", trade: "furniture" as const, labour: false, brand: null, spec: null, description: null, category: "Task chairs", widthMm: null, depthMm: null, heightMm: null, imageUrl: null, reorderAt: null, shape: null, showcase: false };
  const sent = await link.propose(one.token!, { products: [{ ...list, code: "Q1", name: old.name, costFils: 70_000, priceFils: 70_000 }] });
  assert.equal((sent as { held?: number }).held, 1);
  assert.equal((await again(old.id)).supplierPriceFils, 51_000, "a new list doesn't break the promise");

  await assert.rejects(lib.swapLine(a.sales, q.id, rows[1].id, cheap.id), /role/);
  await assert.rejects(lib.swapLine(a.estimator, q.id, rows[1].id, (await db.select().from(products).where(eq(products.studioId, b.id)))[0].id), /changed meanwhile/);
  await lib.swapLine(a.estimator, q.id, rows[1].id, cheap.id);
  const line = (await lines()).find((l) => l.id === rows[1].id)!;
  assert.deepEqual([line.productId, line.priceFils, line.costFils, line.quantity], [cheap.id, 45_000, 30_000, 2]);
  await db.update(quotations).set({ status: "sent" }).where(eq(quotations.id, q.id));
  await assert.rejects(lib.swapLine(a.estimator, q.id, rows[1].id, old.id), /new version/, "what the client has stays as it is");
});

it("lets a supplier put offers forward", async () => {
  const s = await supplier(a, "Offer House"), other = await supplier(a, "Rival House");
  const p = await product(a, { code: "O1", supplierId: s.id, name: "Stool, high", category: "Stools" });
  const rival = await product(a, { code: "O2", supplierId: other.id, name: "Stool, high", category: "Stools", costFils: 45_000, supplierStatus: "available", confirmedAt: new Date() });
  await assert.rejects(lib.putForward(other.token!, p.id, { fils: 40_000, until: D }), /no longer on your list/);
  await assert.rejects(lib.putForward(s.token!, p.id, { fils: 50_000, until: D }), /below your usual price/);
  await assert.rejects(lib.putForward(s.token!, p.id, { fils: 40_000, until: addDays(D, -1) }), /last day/);
  assert.equal((await lib.offersFor(a.id, p.id))[0].id, rival.id);
  await lib.putForward(s.token!, p.id, { fils: 40_000, until: addDays(D, 5) });
  const [best] = await lib.offersFor(a.id, p.id);
  assert.deepEqual([best.id, best.fils, best.offerUntil, best.word], [p.id, 40_000, addDays(D, 5), "sure"]);
  assert.equal((await again(p.id)).priceFils, 80_000, "the client's price doesn't move");
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, a.buyer.userId))).some((n) => /has an offer/.test(n.title)));
  assert.ok(!(await db.select().from(notifications).where(eq(notifications.userId, a.sales.userId))).some((n) => /has an offer/.test(n.title)));
  assert.equal((await lib.libraryHealth(a.id)).offers.length, 1);
  assert.deepEqual(await lib.offersFor(b.id, p.id), []);
  await lib.putForward(s.token!, p.id, null);
  assert.equal((await again(p.id)).offerFils, null);
  await lib.putForward(s.token!, p.id, { fils: 40_000, until: addDays(D, 5) });
  await link.confirmStock(s.token!, { productId: p.id }, { status: "unavailable", quantity: null, days: null });
  assert.equal((await again(p.id)).offerUntil, null, "what can't be had isn't on offer");
  assert.equal((await lib.libraryHealth(a.id)).offers.length, 0);
});

it("asks for missing papers and files them with the product", async () => {
  const s = await supplier(a, "Paper House"), other = await supplier(a, "Other Paper House");
  const p = await product(a, { code: "P1", supplierId: s.id, name: "Steel door, FD60", trade: "joinery", category: "Doors" });
  await assert.rejects(lib.askPapers(a.sales, [p.id]), /role/);
  await assert.rejects(lib.askPapers(b.buyer, [p.id]), /Nothing to ask/);
  await db.update(suppliers).set({ token: null }).where(eq(suppliers.id, s.id));
  assert.deepEqual(await lib.askPapers({ ...a.buyer, role: "designer" }, [p.id]), { papers: 0, suppliers: 0, without: 1 }, "nobody is told that it was asked while there is no page");
  await db.update(suppliers).set({ token: s.token }).where(eq(suppliers.id, s.id));
  assert.equal((await lib.askPapers(a.buyer, [p.id])).papers, 3);
  assert.deepEqual((await lib.papersFrom(s.id)).asked.map((x) => x.kind).sort(), ["data_sheet", "fire_certificate", "mill_certificate"]);
  const pdf = Buffer.from("%PDF-1.4\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF", "latin1");
  await assert.rejects(lib.sendPaper(other.token!, p.id, "mill_certificate", { name: "mtc.pdf", data: pdf }, null), /no longer on your list/);
  await assert.rejects(lib.sendPaper(s.token!, p.id, "mill_certificate", { name: "mtc.pdf", data: Buffer.from("hello there") }, null), /PDF or a photo/);
  await assert.rejects(lib.sendPaper(s.token!, p.id, "fire_certificate", { name: "fire.pdf", data: pdf }, addDays(D, -1)), /run out/);
  await lib.sendPaper(s.token!, p.id, "fire_certificate", { name: "fire.pdf", data: pdf }, addDays(D, 30));
  const x = (await lib.papersOf(a.id, [p.id])).get(p.id)!;
  assert.deepEqual([x.missing, x.asked.sort()], [["data_sheet", "mill_certificate"], ["data_sheet", "mill_certificate"]]);
  assert.equal((await db.select().from(designFiles).where(eq(designFiles.productId, p.id)))[0].supplierId, s.id);
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, a.buyer.userId))).some((n) => /sent the fire/.test(n.title)));
  assert.equal((await db.select().from(paperAsks).where(eq(paperAsks.productId, p.id))).length, 2);
});

it("writes to suppliers about one thing at a time", async () => {
  await followUp(a.id);
  const rows = await db.select({ kind: supplierMessages.kind, name: suppliers.name, po: supplierMessages.poId }).from(supplierMessages).innerJoin(suppliers, eq(suppliers.id, supplierMessages.supplierId)).where(eq(supplierMessages.studioId, a.id));
  assert.ok(rows.some((r) => r.kind === "papers" && r.name === "Paper House"), JSON.stringify(rows));
  assert.equal(new Set(rows.map((r) => r.name)).size, rows.length, "one message each");
  const n = rows.length;
  await followUp(a.id);
  assert.equal((await db.select().from(supplierMessages).where(eq(supplierMessages.studioId, a.id))).length, n, "not twice on a day");
  assert.equal((await db.select().from(supplierMessages).where(and(eq(supplierMessages.studioId, b.id)))).length, 0);
});
