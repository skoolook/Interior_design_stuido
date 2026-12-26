import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { listings, marketOrders, memberships, products, shops, studios, suppliers, users, type Shop } from "@/db/schema";
import { beforeVat, mayMove, orderSum, quantityProblem, readBasket, wholeOnly, writeBasket, type OrderStatus } from "@/lib/marketplace";
import * as market from "@/lib/marketplace-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

const tag = `market-${Date.now()}`;
const made = { users: [] as string[], shops: [] as string[], studios: [] as string[] };
const user = async (n: string) => {
  const [u] = await db.insert(users).values({ email: `${tag}-${n}@example.test`, name: n, passwordHash: "x" }).returning();
  made.users.push(u.id);
  return u.id;
};
const details: market.ShopInput = { name: tag, about: null, brandColor: "#111111", contactName: "Layla", phone: "+971500000001", email: "shop@example.test", licenceNo: "L-1", licenceExpiry: addDays(today(), 200), trn: "100000000000003", areas: ["Dubai", "Sharjah"], payBy: ["delivery"], bankDetails: null, deliveryFils: 5_000, freeFromFils: 200_000, minOrderFils: 10_000, returnsNote: null };
const item = (code: string, x: Partial<market.ListingInput> = {}): market.ListingInput => ({ code, name: `Chair ${code} ${tag}`, brand: null, category: "Dining chairs", spec: null, description: null, unit: "pcs", priceFils: 10_500, widthMm: 450, depthMm: 500, heightMm: 850, stock: 10, leadDays: 2, minQty: 1, hidden: false, ...x });
const side = { sample: false };
const op = { userId: "", sample: false };
const buyer: market.Buyer = { name: "Huda", phone: `+97150${tag.slice(-6)}`, email: null, trn: null, area: "Dubai", address: "Villa 1", note: null };
const order = (items: { id: string; quantity: number }[], expectedFils: number, x: Partial<Parameters<typeof market.placeOrder>[1]> = {}) => market.placeOrder(side, { items, buyer, payBy: {}, basketId: randomUUID(), expectedFils, buyerId: null, studioId: null, ...x });
const stockOf = async (id: string) => (await db.select({ s: listings.stock }).from(listings).where(eq(listings.id, id)))[0].s;
const only = async (token: string) => (await market.ordersByToken(token))[0];

let a: Shop, b: Shop, chair: string, lamp: string;
before(async () => {
  const [u1, u2, admin] = await Promise.all([user("a"), user("b"), user("admin")]);
  op.userId = admin;
  a = await market.openShop(u1, details);
  b = await market.openShop(u2, { ...details, trn: null, deliveryFils: 0, freeFromFils: null, minOrderFils: 0, payBy: ["delivery", "transfer"], bankDetails: "IBAN" });
  made.shops.push(a.id, b.id);
  chair = await market.saveListing(a, null, item("C1"));
  lamp = await market.saveListing(b, null, item("L1", { name: `Lamp ${tag}`, category: "Lighting", stock: null, priceFils: 20_000 }));
});
after(async () => {
  await db.delete(shops).where(inArray(shops.id, made.shops));
  if (made.studios.length) await db.delete(studios).where(inArray(studios.id, made.studios));
  await db.delete(users).where(inArray(users.id, made.users));
  await db.$client.end();
});

it("adds up an order with VAT inside the prices and commission before VAT", () => {
  const shop = { trn: "1", deliveryFils: 5_000, freeFromFils: 200_000, minOrderFils: 30_000, commissionBp: 1_000 };
  assert.deepEqual(orderSum([{ priceFils: 10_500, quantity: 2 }], shop), { itemsFils: 21_000, deliveryFils: 5_000, totalFils: 26_000, vatFils: 1_238, commissionFils: 2_000, shortFils: 9_000 });
  assert.equal(orderSum([{ priceFils: 200_000, quantity: 1 }], shop).deliveryFils, 0);
  const none = orderSum([{ priceFils: 10_000, quantity: 1.5 }], { ...shop, trn: null });
  assert.deepEqual([none.vatFils, none.commissionFils], [0, 1_500]);
  assert.equal(beforeVat(10_500, "1"), 10_000);
});
it("reads any basket cookie safely", () => {
  const id = randomUUID();
  assert.deepEqual(readBasket(writeBasket([{ id, quantity: 2.5 }])), [{ id, quantity: 2.5 }]);
  for (const bad of [undefined, "", "{}", "nonsense", "[1,2]", `[["${id}",-1]]`, `[["${id}","x"]]`, "[[null,1]]"]) assert.deepEqual(readBasket(bad), []);
  assert.equal(readBasket(JSON.stringify(Array.from({ length: 90 }, () => [randomUUID(), 1]))).length, 40);
  assert.equal(readBasket(JSON.stringify([[id, 1], [id, 5]])).length, 1);
});
it("checks quantities and who may move an order", () => {
  const l = { name: "Tile", unit: "sqm", stock: 20, minQty: 2 };
  assert.equal(quantityProblem(l, 2.5), null);
  assert.match(quantityProblem(l, 1)!, /smallest/);
  assert.match(quantityProblem(l, 21)!, /Only 20/);
  assert.match(quantityProblem({ ...l, unit: "pcs" }, 2.5)!, /whole/);
  assert.match(quantityProblem({ ...l, stock: 1 }, 2)!, /sold out/);
  assert.ok(wholeOnly("PCS") && !wholeOnly("m"));
  assert.ok(mayMove("shop", "placed", "accepted") && mayMove("market", "delivered", "returned") && mayMove("buyer", "placed", "cancelled"));
  for (const to of ["accepted", "delivered", "returned"] as OrderStatus[]) assert.ok(!mayMove("buyer", "placed", to));
  assert.ok(!mayMove("shop", "delivered", "returned") && !mayMove("buyer", "accepted", "cancelled"));
});

it("keeps a new shop out of sight until it is approved", async () => {
  assert.equal(await market.listingPage(side, chair), null);
  await assert.rejects(order([{ id: chair, quantity: 1 }], 15_500), /no longer sold/);
  await assert.rejects(market.decideShop({ ...op, sample: true }, a.id, { status: "live", note: null, commissionBp: 1_000 }), /not found/, "the demo's desk can't reach real shops");
  for (const s of [a, b]) await market.decideShop(op, s.id, { status: "live", note: null, commissionBp: 1_000 });
  assert.equal((await market.listingPage(side, chair))!.p.name, `Chair C1 ${tag}`);
  assert.equal(await market.listingPage({ sample: true }, chair), null, "real products never show among samples");
  const page = JSON.stringify(await market.listingPage(side, chair));
  assert.ok(!/commission|owner|shop@example/i.test(page), "shoppers don't see the shop's private details");
  assert.equal((await market.browse(side, { q: tag, category: "Lighting" })).total, 1);
  assert.equal((await market.browse(side, { q: tag, inStock: true })).total, 1, "made to order is not in stock");
  assert.equal((await market.browse(side, { q: tag, area: "Oman" })).total, 0);
  await assert.rejects(market.openShop(a.ownerId!, details), /already/);
  await assert.rejects(market.decideShop(op, a.id, { status: "paused", note: null, commissionBp: 1_000 }), /Say why/);
});

it("makes one order for each shop, once, and takes the goods off the shelf", async () => {
  const items = [{ id: chair, quantity: 2 }, { id: lamp, quantity: 1 }];
  const view = await market.basketView(side, items);
  assert.deepEqual([view.parts.length, view.totalFils], [2, 21_000 + 5_000 + 20_000]);
  await assert.rejects(order(items, 1), /price has changed/);
  await assert.rejects(order(items, view.totalFils, { buyer: { ...buyer, area: "Oman" } }), /deliver to Oman/);
  await assert.rejects(order(items, view.totalFils, { payBy: { [a.id]: "transfer" } }), /how to pay/);
  await assert.rejects(market.placeOrder({ sample: true }, { items, buyer, payBy: {}, basketId: randomUUID(), expectedFils: view.totalFils, buyerId: null, studioId: null }), /no longer sold/);
  assert.equal(await stockOf(chair), 10, "a refused order takes nothing");
  const basketId = randomUUID();
  const tokens = await Promise.all([1, 2, 3].map(() => order(items, view.totalFils, { basketId })));
  assert.equal(new Set(tokens).size, 1, "pressing three times is one order");
  assert.equal(await stockOf(chair), 8);
  const orders = await market.ordersByToken(tokens[0]);
  assert.equal(orders.length, 2);
  assert.ok(!/commission/i.test(JSON.stringify(orders)), "buyers don't see the commission");
  const mine = orders.find((o) => o.shopId === a.id)!;
  await assert.rejects(market.moveOrder({ by: "shop", shopId: b.id }, mine.id, "accepted", { promisedOn: today() }), /not found/);
  await assert.rejects(market.moveOrder({ by: "buyer", token: "x".repeat(30) }, mine.id, "cancelled"), /not found/);
  await market.moveOrder({ by: "buyer", token: tokens[0] }, mine.id, "cancelled");
  await market.moveOrder({ by: "buyer", token: tokens[0] }, mine.id, "cancelled");
  assert.equal(await stockOf(chair), 10, "a cancelled order gives the goods back once");
});

it("never sells the last one twice", async () => {
  const id = await market.saveListing(a, null, item("LAST", { stock: 1, priceFils: 20_000 }));
  const got = await Promise.allSettled(Array.from({ length: 5 }, () => order([{ id, quantity: 1 }], 25_000)));
  assert.equal(got.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(await stockOf(id), 0);
});

it("follows an order to the door, the review and the commission", async () => {
  const token = await order([{ id: chair, quantity: 4 }], 47_000);
  const { id } = await only(token);
  const shop = { by: "shop" as const, shopId: a.id };
  await assert.rejects(market.writeReview(token, id, 5, null), /delivered/);
  await assert.rejects(market.moveOrder(shop, id, "accepted"), /day/);
  await market.moveOrder(shop, id, "accepted", { promisedOn: addDays(today(), 2) });
  await assert.rejects(market.moveOrder({ by: "buyer", token }, id, "cancelled"), /moved on/);
  await assert.rejects(market.moveOrder(shop, id, "cancelled"), /Say why/);
  await market.writeMessage({ by: "buyer", token }, id, "Please call first");
  await market.moveOrder(shop, id, "on_the_way");
  assert.equal((await market.statement(a.id)).dueFils, 0, "nothing is owed before delivery");
  await market.moveOrder(shop, id, "delivered");
  await market.setPaid(a.id, id, true);
  assert.equal((await market.statement(a.id)).dueFils, 4_000);
  await market.writeReview(token, id, 4, "Good");
  await market.writeReview(token, id, 5, "Very good");
  assert.deepEqual((await market.shopFront(side, a.slug))!.stars, 5);
  await market.recordPayment(op, a.id, 1_500, null);
  assert.equal((await market.desk(op)).shops.find((s) => s.shop.id === a.id)!.dueFils, 2_500);
  await assert.rejects(market.moveOrder(shop, id, "returned", { reason: "x" }), /moved on/, "a shop can't cancel its own commission");
  await market.moveOrder({ by: "market", sample: false }, id, "returned", { reason: "Broken" });
  assert.equal((await market.statement(a.id)).dueFils, -1_500);
  const done = await only(token);
  assert.deepEqual([done.status, done.events.filter((e) => e.message).length, !!done.paidAt], ["returned", 1, true]);
});

it("reads a price list with stock, and updates on the next one", async () => {
  await market.importListings(a, "Name,Code,Price,Stock,Category\nStool,S1,105,7,Dining chairs\nBench,S2,210,,Dining chairs\nFree thing,S3,0,1,x", 4);
  const rows = async () => new Map((await market.shopListings(a.id, { q: "", page: 1 })).rows.map((r) => [r.code, r]));
  let r = await rows();
  assert.deepEqual([r.get("S1")!.stock, r.get("S2")!.stock, r.get("S1")!.priceFils, r.has("S3")], [7, null, 10_500, false]);
  await market.importListings(a, "Name,Code,Price\nStool,S1,120", 4);
  r = await rows();
  assert.deepEqual([r.get("S1")!.stock, r.get("S1")!.priceFils], [7, 12_000], "a list without stock leaves the stock alone");
});

it("puts a product in a studio's catalogue and keeps its stock and cost true", async () => {
  const [s] = await db.insert(studios).values({ name: tag }).returning();
  made.studios.push(s.id);
  const uid = await user("studio");
  await db.insert(memberships).values({ userId: uid, studioId: s.id, role: "owner" });
  const actor: Actor = { studioId: s.id, userId: uid, name: "O", role: "owner" };
  await assert.rejects(market.takeToCatalogue({ ...actor, role: "salesperson" }, side, chair, 40), /role/);
  const { id } = await market.takeToCatalogue(actor, side, chair, 40);
  assert.deepEqual(await market.takeToCatalogue(actor, side, chair, 40), { id, fresh: false });
  const p = async () => (await db.select().from(products).where(eq(products.id, id)))[0];
  let now = await p();
  assert.deepEqual([now.costFils, now.priceFils, now.supplierStatus, now.supplierQty], [10_000, 14_000, "available", await stockOf(chair)]);
  assert.equal((await db.select().from(suppliers).where(eq(suppliers.id, now.supplierId!)))[0].name, a.name);
  await market.setStock(a, chair, 0);
  assert.equal((await p()).supplierStatus, "unavailable");
  await market.saveListing(a, chair, item("C1", { stock: null, leadDays: 9, priceFils: 21_000 }));
  now = await p();
  assert.deepEqual([now.supplierStatus, now.supplierDays, now.costFils, now.priceFils], ["order", 9, 20_000, 14_000], "the selling price stays the studio's own");
  await market.decideListing(op, chair, "Wrong photo");
  assert.equal((await p()).supplierStatus, "unavailable");
  assert.equal(await market.listingPage(side, chair), null);
  await market.saveListing(a, chair, item("C1"));
  assert.equal(await market.listingPage(side, chair), null, "a shop can't unblock itself");
});

it("checks a shop again when its name or licence changes", async () => {
  const fresh = (await market.shopOf(b.ownerId!))!;
  assert.equal(await market.saveShop(fresh, { ...details, trn: null, about: "Lights" }), false);
  assert.equal(await market.saveShop(fresh, { ...details, trn: null, licenceNo: "L-2" }), true);
  assert.equal(await market.shopFront(side, b.slug), null);
  await assert.rejects(market.saveShop(fresh, { ...details, licenceExpiry: "2020-01-01" }), /run out/);
});

it("keeps the demo's shops apart and nobody's details in them", async () => {
  const [s] = await db.insert(shops).values({ ...details, name: "Sample", slug: `${tag}-demo`, ownerId: await user("demo"), sample: true, status: "live" }).returning();
  made.shops.push(s.id);
  const [l] = await db.insert(listings).values({ shopId: s.id, code: "X", name: `Sofa ${tag}`, category: "Sofas", unit: "pcs", priceFils: 300_000, stock: 5 }).returning();
  const added = await market.saveListing(s, null, item("NEW"));
  assert.equal(await market.listingPage({ sample: true }, added), null, "strangers don't see what the demo adds");
  assert.ok(await market.listingPage({ sample: true, demo: true }, added));
  await market.saveListing(s, l.id, item("X", { name: "Rude words", stock: 5, priceFils: 300_000, category: "Rude" }));
  assert.match((await market.listingPage({ sample: true }, l.id))!.p.name, /^Sofa/);
  await assert.rejects(market.saveShop(s, details), /demo/);
  const token = await market.placeOrder({ sample: true }, { items: [{ id: l.id, quantity: 1 }], buyer, payBy: {}, basketId: randomUUID(), expectedFils: 300_000, buyerId: null, studioId: null });
  const [o] = await db.select().from(marketOrders).where(eq(marketOrders.token, token));
  assert.deepEqual([o.buyerName, o.buyerPhone, o.address], ["Sample buyer", "+971 50 000 0000", "Sample address"]);
  const who = { by: "shop" as const, shopId: s.id };
  await market.moveOrder(who, o.id, "accepted", { promisedOn: today() });
  await market.moveOrder(who, o.id, "delivered");
  await market.writeReview(token, o.id, 1, "Spam");
  assert.equal((await market.reviewsOf(s.id)).length, 0);
});
