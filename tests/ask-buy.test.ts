/** One sentence to suppliers: comparing and awarding, pickups, the place, and questions. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clients, hauls, leads, memberships, poLines, procurementItems, procurementProjects, purchaseOrders, rfqItems, rfqQuoteLines, rfqQuotes, rfqs, studioSettings, studios, supplierMessages, suppliers, trips, trucks, users } from "@/db/schema";
import { toQuestion, understandBuying, type Buys } from "@/lib/ask-buy";
import { buyDo, buyReply, buysOf, type BuyPlan } from "@/lib/ask-buy-service";
import { analyse } from "@/lib/bargain-service";
import { arrangePickup, driverPage } from "@/lib/move-service";
import { addDays, today } from "@/lib/procurement";
import { type Actor } from "@/lib/procurement-service";
import * as desk from "@/lib/supply-service";

const NOW = "2027-01-04"; // a Monday
const B: Buys = {
  orders: [{ id: "o1", number: "PO-0012", supplier: "Al Noor Tiles", supplierId: "s1" }, { id: "o2", number: "PO-0013", supplier: "Gulf Oak Joinery (sample)", supplierId: "s2" }, { id: "o3", number: "PO-0014", supplier: "Gulf Oak Joinery (sample)", supplierId: "s2" }],
  rfqs: [{ id: "r1", number: "RFQ-0004", title: "Tiles and stone", suppliers: [{ id: "s1", name: "Al Noor Tiles", quoted: true }, { id: "s3", name: "Marina Stone", quoted: true }], items: ["Porcelain tile 60x60"] }, { id: "r2", number: "RFQ-0005", title: "Lighting", suppliers: [{ id: "s4", name: "Bright Lights", quoted: true }], items: ["Downlight"] }],
};
const says = (t: string, team: string[] = []) => understandBuying(t, NOW, B, "10:00", team);
it("understands what a buyer says", () => {
  assert.deepEqual(says("Compare the quotes for tiles"), { do: "compare", rfqs: ["r1"] });
  assert.deepEqual(says("which supplier is cheapest for lighting?"), { do: "compare", rfqs: ["r2"] });
  assert.deepEqual(says("Award RFQ-0005"), { do: "award", rfqs: ["r2"], supplierId: null });
  assert.deepEqual(says("Award the tiles to Marina Stone"), { do: "award", rfqs: ["r1"], supplierId: "s3" });
  assert.deepEqual(says("Pick up PO-0012 on Thursday at 9"), { do: "pickup", orders: ["o1"], day: "2027-01-07", at: "09:00" });
  assert.deepEqual(says("Arrange the pickup from Al Noor tomorrow at 2 pm"), { do: "pickup", orders: ["o1"], day: "2027-01-05", at: "14:00" });
  assert.deepEqual(says("Move the pickup from Gulf Oak to Saturday"), { do: "pickup", orders: ["o2", "o3"], day: "2027-01-09", at: null });
  assert.deepEqual(says("Send Al Noor the location"), { do: "place", orders: ["o1"] });
  assert.deepEqual(says("Ask Al Noor if they can deliver on Sunday"), { do: "askSupplier", supplierId: "s1", name: "Al Noor Tiles", body: "Can you deliver on Sunday?" });
  // Colleagues, clients and other work are left to the rest of the assistant.
  for (const t of ["Ask Marina to send the samples", "Move Noor to negotiation", "Show quotes", "Collect the samples from Deira tomorrow", "Give Omar a task", "Ask Al if he comes", "Open quotations", "Which quotation should I follow up?", "Send the client the drawings"]) assert.equal(says(t, ["Marina", "Omar"]), null, t);
  assert.equal(toQuestion("to send the invoice"), "Please send the invoice.");
  assert.equal(toQuestion("if the tiles are ready"), "Are the tiles ready?");
  assert.equal(toQuestion("when it comes"), "When it comes?");
});

const tag = `buy-${Date.now()}`, D = today(), day = (n: number) => { let d = addDays(D, n); while (new Date(`${d}T00:00:00Z`).getUTCDay() === 0) d = addDays(d, 1); return d; };
let studioId = "", leadId = "", boss: Actor, seller: Actor, tiles = "", stone = "", poId = "", rfqId = "";
const people: string[] = [];
before(async () => {
  studioId = (await db.insert(studios).values({ name: tag, minMarginPct: 20 }).returning())[0].id;
  await db.insert(studioSettings).values({ studioId, minQuotes: 2 });
  const person = async (role: "owner" | "salesperson") => {
    const [u] = await db.insert(users).values({ email: `${tag}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    people.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId, role });
    return { studioId, userId: u.id, name: role, role } as Actor;
  };
  boss = await person("owner"); seller = await person("salesperson");
  const [c] = await db.insert(clients).values({ studioId, name: "Noor" }).returning();
  leadId = (await db.insert(leads).values({ studioId, clientId: c.id, title: "Villa", projectType: "villa", stage: "won" }).returning())[0].id;
  await db.insert(procurementProjects).values({ leadId, studioId, siteAddress: "Villa 7, Dubai Marina", siteContact: "Sam", siteContactPhone: "+971500000009" } as typeof procurementProjects.$inferInsert);
  const sup = async (name: string) => (await db.insert(suppliers).values({ studioId, name, contactName: "Omar", phone: "+971501234567", address: "Al Quoz, Dubai", trades: ["flooring"], collect: true }).returning())[0].id;
  tiles = await sup("Coral Tiles"); stone = await sup("Marina Stone");
  const [it1] = await db.insert(procurementItems).values({ studioId, leadId, name: "Porcelain tile", spec: "600x600 matt R10", trade: "flooring", unit: "sqm", quantity: 100 }).returning();
  rfqId = (await db.insert(rfqs).values({ studioId, leadId, number: "RFQ-1", title: "Floor tiles", dueOn: addDays(D, 5), createdById: boss.userId } as typeof rfqs.$inferInsert).returning())[0].id;
  const [line] = await db.insert(rfqItems).values({ rfqId, itemId: it1.id, name: it1.name, spec: it1.spec, unit: "sqm", quantity: 100 }).returning();
  for (const [s, rateFils, note] of [[tiles, 9_000, "60x60 matt R11"], [stone, 6_000, "ceramic 60x60 polished"]] as const) {
    const [q] = await db.insert(rfqQuotes).values({ rfqId, supplierId: s, token: `${tag}-${s}`, status: "quoted", submittedAt: new Date() } as typeof rfqQuotes.$inferInsert).returning();
    await db.insert(rfqQuoteLines).values({ quoteId: q.id, rfqItemId: line.id, rateFils, note } as typeof rfqQuoteLines.$inferInsert);
  }
  const [it2] = await db.insert(procurementItems).values({ studioId, leadId, name: "Marble slab", trade: "flooring", unit: "sqm", quantity: 10 }).returning();
  poId = (await db.insert(purchaseOrders).values({ studioId, leadId, supplierId: stone, number: "PO-77", token: `${tag}-po-long-enough`, status: "acknowledged", progress: "ready", approvedAt: new Date(), sentAt: new Date(), acknowledgedAt: new Date(), expectedOn: day(2), deliveryAddress: "Villa 7, Dubai Marina", subtotalFils: 5e5, netFils: 5e5, vatFils: 25e3, totalFils: 525e3 } as typeof purchaseOrders.$inferInsert).returning())[0].id;
  await db.insert(poLines).values({ poId, itemId: it2.id, name: it2.name, unit: "sqm", quantity: 10, rateFils: 5e4, position: 1 } as typeof poLines.$inferInsert);
  await db.insert(trucks).values({ studioId, kind: "three", plate: "Dubai A 1", driverName: "Ravi", driverPhone: "+971500000001" } as typeof trucks.$inferInsert);
});
after(async () => {
  await db.delete(studios).where(eq(studios.id, studioId));
  await db.delete(users).where(inArray(users.id, people));
  await db.$client.end();
});
const ready = () => db.select().from(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.state, "ready"))).orderBy(asc(supplierMessages.createdAt));

it("doesn't call something else the cheaper offer, and awards only at the prices that were seen", async () => {
  const a = (await analyse(studioId, rfqId))!;
  assert.equal(a.full.quotes.find((q) => q.id === Object.values(a.advice!.picks)[0])!.supplierId, tiles);
  assert.match(a.advice!.reason, /Marina Stone offers something else for Porcelain tile: material ceramic instead of porcelain, finish polished instead of matt/);
  const b = await buysOf(studioId);
  await assert.rejects(buyReply(seller, { do: "compare", rfqs: [rfqId] }), /can't do that/);
  const other = await buyReply(boss, understandBuying("award the floor tiles to Marina Stone", D, b)! as never);
  assert.match(other.detail!, /something else is offered than was asked for/);
  const r = await buyReply(boss, understandBuying("award the floor tiles", D, b)!);
  assert.match(r.say, /^Buy Floor tiles from Coral Tiles for AED 9,000\?$/);
  assert.match(r.rows!.find((x) => x.title.startsWith("Marina"))!.detail, /Not as asked/);
  await assert.rejects(buyDo(boss, { ...(r.plan as BuyPlan & { do: "award" }), totalFils: 1 }), /prices have changed/);
  await assert.rejects(buyDo(seller, r.plan as BuyPlan));
  assert.match(await buyDo(boss, r.plan as BuyPlan), /draft order is ready/);
  await assert.rejects(buyDo(boss, r.plan as BuyPlan));
});
it("settles a pickup, tells the supplier and the driver, and moves it", async () => {
  await assert.rejects(arrangePickup(boss, poId, D, "09:00"), /isn't ready before/);
  await assert.rejects(arrangePickup(boss, poId, day(3), "25:00"), /Choose a time/);
  await assert.rejects(arrangePickup(seller, poId, day(3), "09:00"));
  assert.match(await buyDo(boss, { do: "pickup", orders: [poId], day: day(3), at: "14:30" }), /at 2:30 pm. Ravi drives/);
  const trip = async () => (await db.select({ t: trips, time: hauls.time }).from(hauls).innerJoin(trips, eq(trips.id, hauls.tripId)).where(eq(hauls.poId, poId)))[0];
  const one = await trip();
  assert.deepEqual([one.t.day, one.time, one.t.fixed, !!one.t.truckId], [day(3), "14:30", true, true]);
  assert.equal((await driverPage(one.t.token))!.stops[0].arrive, 14 * 60 + 30);
  await desk.followUp(studioId);
  const m = (await ready()).filter((x) => x.kind === "pickup");
  assert.equal(m.length, 1);
  const text = (await desk.desk(studioId, "https://x")).toSend.find((x) => x.m.id === m[0].id)!.text;
  assert.match(text, /collects order PO-77 on .* at 14:30, Dubai A 1, Ravi\. We come to Al Quoz, Dubai\./); assert.doesNotMatch(text, /Noor|Villa/);
  await desk.wasSent(boss, m[0].id); await desk.followUp(studioId);
  assert.equal((await ready()).filter((x) => x.kind === "pickup").length, 0, "said once");
  const r = await buyReply(boss, understandBuying("Move the pickup of PO-77 to 9 am", D, await buysOf(studioId), "08:00")!);
  assert.match(r.say, /^Move the pickup PO-77 from Marina Stone, .* at 9 am\?$/);
  await buyDo(boss, r.plan as BuyPlan); await desk.followUp(studioId);
  const again = (await ready()).filter((x) => x.kind === "pickup");
  assert.equal(again.length, 1);
  assert.match((await desk.desk(studioId, "https://x")).toSend.find((x) => x.m.id === again[0].id)!.text, /The pickup has a new time/);
  assert.equal((await db.select().from(supplierMessages).where(eq(supplierMessages.id, m[0].id)))[0].state, "done", "the old question is settled");
  // They move the date: the agreed time goes with it.
  await db.update(purchaseOrders).set({ promisedOn: day(6) }).where(eq(purchaseOrders.id, poId));
  await (await import("@/lib/move-service")).moves(studioId);
  assert.equal((await db.select().from(hauls).where(eq(hauls.poId, poId)))[0].time, null);
});
it("sends the place and a person's own question, and keeps them on the desk", async () => {
  assert.match(await buyDo(boss, { do: "place", orders: [poId] }), /supplier desk/);
  assert.match(await buyDo(boss, { do: "askSupplier", supplierId: stone, name: "Marina Stone", body: "Can you add two spare slabs?" }), /^Marina Stone get it/);
  await assert.rejects(buyDo(boss, { do: "askSupplier", supplierId: people[0], name: "x", body: "Hi" }), /no open order/);
  await desk.followUp(studioId); await desk.followUp(studioId);
  const text = (await desk.desk(studioId, "https://x")).toSend.map((x) => x.text).join("\n");
  assert.match(text, /goes to Villa 7, Dubai Marina\. On site: Sam, \+971500000009\. Map: https:\/\/maps/);
  assert.match(text, /Can you add two spare slabs\?/);
});
