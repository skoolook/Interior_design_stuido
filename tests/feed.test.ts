import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { listingPrices, listings, memberships, notifications, products, shops, studios, suppliers, users, type Shop } from "@/db/schema";
import { boughtNotListed, feedPreview, feedsOf, joinFeed, leaveFeed, learnBought, lowestOf, priceStory, staleOf, stillRight } from "@/lib/feed-service";
import { confirmStock, propose } from "@/lib/supplier-link";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

const tag = `feed-${Date.now()}`, token = `${tag}-token-long-enough-0123456789`;
let studioId = "", supplierId = "", shop: Shop, buyer: Actor, ids: string[] = [], chair = "";
before(async () => {
  studioId = (await db.insert(studios).values({ name: tag }).returning())[0].id;
  const people = await db.insert(users).values(["buyer", "seller"].map((n) => ({ name: n, email: `${n}@${tag}.test`, passwordHash: "x" }))).returning();
  ids = people.map((p) => p.id);
  await db.insert(memberships).values({ studioId, userId: ids[0], role: "buyer" });
  buyer = { studioId, userId: ids[0], name: "buyer", role: "buyer" };
  supplierId = (await db.insert(suppliers).values({ studioId, name: "Chair Co", token }).returning())[0].id;
  shop = (await db.insert(shops).values({ ownerId: ids[1], slug: tag, name: "Chair shop", contactName: "S", phone: "1", email: "s@x.test", licenceNo: "1", licenceExpiry: addDays(today(), 90), trn: null, areas: ["Dubai"], payBy: ["cash"], status: "live" } as unknown as typeof shops.$inferInsert).returning())[0];
  const rows = await db.insert(products).values([
    { studioId, supplierId, code: "C1", name: `Chair ${tag}`, unit: "pcs", costFils: 10_000, supplierPriceFils: 10_000, priceFils: 20_000, category: "Chairs" },
    { studioId, supplierId, code: "C2", name: "Guess", unit: "pcs", costFils: 99_000, priceFils: 99_000 },
  ]).returning();
  chair = rows[0].id;
});
after(async () => { await db.delete(shops).where(eq(shops.id, shop.id)); await db.delete(studios).where(eq(studios.id, studioId)); for (const i of ids) await db.delete(users).where(eq(users.id, i)); await db.$client.end(); });
const inShop = () => db.select().from(listings).where(eq(listings.shopId, shop.id));

it("fills a shop from the supplier's own prices, never from what the studio wrote", async () => {
  assert.deepEqual((({ ready, unpriced }) => ({ ready, unpriced }))((await feedPreview(token))!), { ready: 1, unpriced: 1 });
  assert.equal(await feedPreview("wrong-token-wrong-token-wrong"), null);
  assert.equal(await joinFeed(shop, token, 20, 4), 1);
  const [l, ...rest] = await inShop();
  assert.deepEqual([l.priceFils, l.code, l.leadDays, rest.length], [12_000, "C1", 4, 0]);
  assert.equal((await feedsOf(shop.id))[0].supplier, "Chair Co");
  await assert.rejects(joinFeed({ ...shop, id: ids[0] }, token, 0, 1), /Another shop/);
});
it("follows the supplier in the same moment: shop, studio's cost, buyer and price history", async () => {
  await db.update(listings).set({ description: "Their own words" }).where(eq(listings.shopId, shop.id));
  await confirmStock(token, { productId: chair }, { status: "available", quantity: 7, days: null, priceFils: 11_000 });
  const [l] = await inShop(), [p] = await db.select().from(products).where(eq(products.id, chair));
  assert.deepEqual([l.priceFils, l.stock, l.description, p.costFils], [13_200, 7, "Their own words", 11_000]);
  assert.ok((await db.select().from(notifications).where(eq(notifications.studioId, studioId))).some((n) => /10% dearer/.test(n.title)));
  assert.deepEqual((await priceStory(l.id)).rows.map((r) => r.fils), [12_000, 13_200]);
  assert.equal((await priceStory(l.id)).lowest, 12_000);
  await confirmStock(token, { productId: chair }, { status: "unavailable", quantity: null, days: null });
  assert.equal((await inShop())[0].stock, 0);
  assert.equal((await db.select().from(listingPrices).where(eq(listingPrices.listingId, l.id))).length, 2, "only a new price is a new line");
});
it("takes a list sent again as new prices, for their own goods", async () => {
  const row = { name: "Chair", unit: "pcs", code: "C1", brand: null, spec: null, description: null, category: "Chairs", trade: "furniture" as const, labour: false, costFils: 9_000, priceFils: 9_000, widthMm: null, depthMm: null, heightMm: null, stock: { status: "available" as const, quantity: 3, days: null } };
  const r = await propose(token, { products: [row] } as unknown as Parameters<typeof propose>[1]);
  assert.deepEqual([r.added, r.updated], [0, 1]);
  assert.deepEqual((await inShop()).map((l) => [l.priceFils, l.stock]), [[10_800, 3]]);
});
it("puts a new product in their shop at once, and out of the studio's catalogue until it says yes", async () => {
  const row = { name: "New stool", unit: "pcs", code: "S9", brand: null, spec: null, description: null, category: "Chairs", trade: "furniture" as const, labour: false, costFils: 5_000, priceFils: 5_000, widthMm: null, depthMm: null, heightMm: null };
  assert.equal((await propose(token, { products: [row] } as unknown as Parameters<typeof propose>[1])).added, 1);
  assert.equal((await inShop()).find((l) => l.code === "S9")?.priceFils, 6_000);
  const [p] = await db.select().from(products).where(and(eq(products.supplierId, supplierId), eq(products.code, "S9")));
  assert.deepEqual([p.active, p.pending], [false, true]);
  await db.delete(listings).where(and(eq(listings.shopId, shop.id), eq(listings.code, "S9")));
  await db.delete(products).where(eq(products.id, p.id));
});
it("notices old prices, and leaves when told to", async () => {
  await db.update(listings).set({ updatedAt: new Date(Date.now() - 20 * 86_400_000) }).where(eq(listings.shopId, shop.id));
  assert.equal(await staleOf(shop.id), 1);
  assert.equal(await stillRight(shop), 1);
  assert.equal(await staleOf(shop.id), 0);
  assert.equal((await lowestOf({ name: `chair ${tag}`, unit: "pcs" }, false)).fils, 10_800);
  await leaveFeed(shop, supplierId);
  await confirmStock(token, { productId: chair }, { status: "available", quantity: 50, days: null });
  assert.equal((await inShop())[0].stock, 3);
  assert.deepEqual(await boughtNotListed(studioId), []);
  assert.equal(await learnBought(buyer, 40), 0);
});
