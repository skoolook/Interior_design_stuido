import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, memberships, procurementItems, procurementProjects, products, stockMoves, studios, suppliers, tasks, users } from "@/db/schema";
import { addDays, today } from "@/lib/procurement";
import { getSchedule } from "@/lib/procurement-data";
import { addItems, committedNet, deleteItem, type Actor } from "@/lib/procurement-service";
import { faultsOf, levelFor, orderFor, shareOut, toCount, type Shelf } from "@/lib/stock";
import * as store from "@/lib/stock-service";
import { moveStock, onHand } from "@/lib/studio-service";
import { nameKey, sameUnit, unitOf } from "@/lib/units";

const tag = `st${Date.now()}`, D = today();
let boss: Actor, site: Actor, other: string, studioId: string, leadId: string, late: string;
const near = addDays(D, 10);
const product = async (code: string, x: Partial<typeof products.$inferInsert> = {}) => (await db.insert(products).values({ studioId, code: `${code}-${tag}`, name: code, unit: "sqm", costFils: 1000, priceFils: 2000, reorderAt: 0, trade: "flooring", ...x }).returning())[0].id;
const item = (name: string, quantity: number, x = {}) => ({ name, trade: "flooring" as const, quantity, unit: "m2", room: null, spec: null, budgetRateFils: 1200, requiredOn: near, leadTimeDays: null, wastagePct: 0, ...x });
const row = async (lead: string, name: string) => (await getSchedule(lead)).find((r) => r.name === name)!;
const have = async (id: string) => (await onHand(db, [id])).get(id);

before(async () => {
  const [s] = await db.insert(studios).values({ name: tag }).returning(), [o] = await db.insert(studios).values({ name: `${tag}o` }).returning();
  studioId = s.id; other = o.id;
  const add = async (role: Actor["role"]) => { const [u] = await db.insert(users).values({ name: role, email: `${role}-${tag}@example.com`, passwordHash: "x" }).returning(); await db.insert(memberships).values({ userId: u.id, studioId, role }); return { studioId, userId: u.id, name: role, role } as Actor; };
  boss = await add("owner"); site = await add("surveyor");
  const [c] = await db.insert(clients).values({ studioId, name: "C" }).returning();
  const job = async (title: string) => { const [l] = await db.insert(leads).values({ studioId, clientId: c.id, title, projectType: "villa", stage: "won" } as typeof leads.$inferInsert).returning(); await db.insert(procurementProjects).values({ leadId: l.id, studioId }); return l.id; };
  leadId = await job("First"); late = await job("Second");
});
after(async () => { for (const id of [studioId, other]) await db.delete(studios).where(eq(studios.id, id)); await db.$client.end(); });

it("knows units and names however they are written", () => {
  for (const [a, b] of [["m2", "sqm"], ["Sq. M.", "sqm"], ["m²", "sqm"], ["Nos.", "pcs"], ["Each", "pcs"], ["Sq Ft", "sq ft"], ["rmt", "m"], ["bags", "bags"], ["nr", "nr"], ["pallet of 12", "pallet of 12"]]) assert.equal(unitOf(a), b, a);
  assert.ok(sameUnit("bag", "Bags") && sameUnit("nr", "pcs") && sameUnit("lm", "m") && !sameUnit("sqm", "m") && !sameUnit("sqm", "sq ft"));
  assert.equal(nameKey("Porcelain Tile, 60 x 60 cm"), nameKey("porcelain tile 60x60cm"));
  assert.notEqual(nameKey("Tile 60x60"), nameKey("Tile 60x120"));
  assert.notEqual(nameKey("Ply 1.8 mm"), nameKey("Ply 18 mm"));
});
it("works out what to order, what to count, and who gets the stock", () => {
  const s = (id: string, x: Partial<Shelf> = {}): Shelf => ({ id, code: id, name: id, brand: null, unit: "pcs", costFils: 100, supplierId: "s", reorderAt: 5, onHand: 10, used: 0, leadDays: 14, countedAt: new Date(), since: new Date(), askedOn: null, ...x });
  assert.equal(levelFor({ used: 90, leadDays: 14 }), 21);
  assert.equal(orderFor({ reorderAt: 21, onHand: 10, used: 90 }), 41);
  assert.equal(orderFor({ reorderAt: 0, onHand: 0, used: 0 }), 1);
  const f = faultsOf([s("a", { name: "Tile 60 x 60", onHand: 3 }), s("b", { name: "tile 60x60", onHand: 9 }), s("c", { costFils: 0, supplierId: null, reorderAt: 0, unit: "Nos" }), s("d")]);
  assert.deepEqual([f.faults.get("a"), f.keep.get("a"), f.faults.has("b"), f.faults.get("c"), f.ready], [["twin"], "b", false, ["cost", "supplier", "level", "unit"], 50]);
  const old = (n: number) => new Date(Date.now() - n * 86_400_000);
  assert.deepEqual(toCount([s("rich", { costFils: 9999, countedAt: old(40) }), s("w", { countedAt: old(40) }), s("x", { countedAt: null, since: old(100) }), s("y"), s("z")], new Date()).map((p) => p.id), ["rich", "x"]);
  const need = (id: string, quantity: number, on: string | null, soon = true) => ({ id, productId: "p", quantity, on, soon });
  assert.deepEqual(shareOut([need("later", 6, "2027-02-01"), need("first", 6, "2027-01-01"), need("undated", 1, null, false)], new Map([["p", 10]])).map((x) => [x.id, x.take, x.auto]), [["first", 6, true], ["later", 4, false]]);
});
it("uses the store before anything is bought", async () => {
  const oak = await product("Oak floor"), tile = await product("Tile 60 x 60"), two = [await product("Grey paint"), await product("Grey paint", { code: `GP2-${tag}` })];
  await moveStock(boss, oak, { kind: "in", quantity: 30, leadId: null, note: null });
  await moveStock(boss, tile, { kind: "in", quantity: 5, leadId: null, note: null });
  await addItems(boss, late, [item("oak floor", 20, { requiredOn: addDays(near, 5) })]);
  await addItems(boss, leadId, [item("Oak Floor", 20), item("Tile 60x60", 8), item("Grey paint", 2), item("Something else", 1)]);
  const linked = await db.select().from(procurementItems).where(eq(procurementItems.leadId, leadId));
  assert.deepEqual(["Oak Floor", "Tile 60x60", "Grey paint", "Something else"].map((n) => linked.find((i) => i.name === n)!.productId), [oak, tile, null, null]);
  assert.equal(linked[0].unit, "sqm"); assert.equal(two.length, 2);
  await store.runStore(studioId); await store.runStore(studioId);
  // The first job gets all of it; the second only sees that a part is left.
  const got = await row(leadId, "Oak Floor");
  assert.deepEqual([got.stock, got.toOrder, got.stage, await have(oak)], [20, 0, "delivered", 10]);
  assert.equal((await row(leadId, "Tile 60x60")).stock, 0);
  assert.equal(await committedNet(db, leadId), 20_000);
  const offers = (await store.fromStore(db, studioId)).map((o) => [o.p.name, o.take, o.all]);
  assert.deepEqual(offers, [["Tile 60 x 60", 5, false], ["Oak floor", 10, false]]);
  const [send] = await db.select().from(tasks).where(and(eq(tasks.studioId, studioId), like(tasks.autoKey, "stock:send:%")));
  assert.equal(send.note, "20 sqm Oak floor");
  // A person may take the part. Never more than is there or needed.
  const t = await row(leadId, "Tile 60x60");
  await assert.rejects(store.takeForJob(site, t.id, 5));
  await assert.rejects(store.takeForJob(boss, t.id, 6), /isn't enough/);
  await assert.rejects(store.takeForJob(boss, t.id, 9), /doesn't need that much/);
  await assert.rejects(store.takeForJob({ ...boss, studioId: other }, t.id, 1), /not found/);
  await store.takeForJob(boss, t.id, 5);
  assert.deepEqual([(await row(leadId, "Tile 60x60")).toOrder, await have(tile)], [3, 0]);
  await assert.rejects(deleteItem(boss, t.id), /Put back/);
  await store.putBack(boss, t.id);
  await assert.rejects(store.putBack(boss, t.id), /Nothing from your store/);
  assert.deepEqual([(await row(leadId, "Tile 60x60")).toOrder, await have(tile), await committedNet(db, leadId)], [8, 5, 20_000]);
  // Written down on the product's own page, it counts for the job's list as well.
  await moveStock(boss, tile, { kind: "out", quantity: 4, leadId, note: null });
  assert.equal((await row(leadId, "Tile 60x60")).stock, 4);
});
it("asks for more once, counts, tidies and joins", async () => {
  const [s] = await db.insert(suppliers).values({ studioId, name: "Glue House", phone: "+971500000200", trades: ["painting"] }).returning();
  const glue = await product("Glue", { unit: "Nos", trade: "painting", reorderAt: 10 });
  await moveStock(boss, glue, { kind: "in", quantity: 4, leadId: null, note: null });
  await store.runStore(studioId);
  const lowTask = async () => (await db.select().from(tasks).where(and(eq(tasks.studioId, studioId), like(tasks.autoKey, "stock:low:%"))))[0];
  assert.equal((await lowTask()).doneAt, null);
  await store.tidy(boss);
  const p = async (id: string) => (await db.select().from(products).where(eq(products.id, id)))[0];
  assert.deepEqual([(await p(glue)).unit, (await p(glue)).supplierId], ["pcs", s.id]);
  const g = (await store.storeDesk(studioId)).groups.find((x) => x.supplierId === s.id)!;
  assert.match(g.message, /16 pcs Glue/); assert.equal(g.asked, false);
  await store.askedFor(boss, (await store.storeDesk(studioId)).groups.flatMap((x) => x.items.map((i) => i.id))); await store.runStore(studioId);
  assert.notEqual((await lowTask()).doneAt, null);
  assert.equal((await store.storeDesk(studioId)).groups.find((x) => x.supplierId === s.id)!.asked, true);
  await moveStock(boss, glue, { kind: "in", quantity: 16, leadId: null, note: null });
  assert.equal((await p(glue)).askedOn, null);
  await assert.rejects(store.saveCount(site, [{ id: glue, quantity: 1 }]));
  assert.deepEqual(await store.saveCount(boss, [{ id: glue, quantity: 19 }]), { counted: 1, off: 1 });
  assert.deepEqual(await store.saveCount(boss, [{ id: glue, quantity: 19 }]), { counted: 1, off: 0 });
  assert.deepEqual([await have(glue), (await p(glue)).countedAt != null], [19, true]);
  const twin = await product("glue.", { unit: "pcs" });
  await moveStock(boss, twin, { kind: "in", quantity: 3, leadId: null, note: null });
  await assert.rejects(store.joinTwins({ ...boss, studioId: other }, glue, twin));
  await store.joinTwins(boss, glue, twin);
  assert.deepEqual([await have(glue), await have(twin), (await p(twin)).active], [22, 0, false]);
  assert.equal((await db.select().from(stockMoves).where(eq(stockMoves.productId, twin))).length, 2);
});
