import assert from "node:assert/strict";
import { after, it } from "node:test";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, memberships, notifications, poLines, procurementItems, purchaseOrders, studios, supplierRatings, suppliers, users } from "@/db/schema";
import { addDays, today } from "@/lib/procurement";
import { listSuppliers, toRequest } from "@/lib/procurement-data";
import { addItems, createDirectPo, decidePo, markPoSent, recordReceipt, saveProject, submitPo, type Actor } from "@/lib/procurement-service";
import { sourcesFor, type Source } from "@/lib/buy-plan";
import { USUAL, byRating, placesOf, rate, type VendorFacts } from "@/lib/vendor-rating";
import { keepRatings, setPrefer, setWeights, vendorStory } from "@/lib/vendor-rating-service";

const base: VendorFacts = { orders: [], goods: [], above: null, compared: 0, bills: 0, wrongBills: 0, asked: 0, answered: 0, answerDays: null, creditDays: null, advancePct: 0, licence: "valid", usable: true, prefer: null };
const good = (x: Partial<VendorFacts> = {}): VendorFacts => ({ ...base, orders: Array.from({ length: 4 }, () => ({ late: 0, never: false, ago: 20 })), goods: [{ accepted: 100, rejected: 0, ago: 20 }], above: 2, compared: 5, bills: 4, asked: 5, answered: 5, answerDays: 1, creditDays: 30, ...x });

it("makes the best preferred, and says what is missing for the others", () => {
  const a = rate(good());
  assert.equal(a.tier, "preferred");
  assert.ok(a.points! >= 90 && a.next === null && a.strong.length > 0);
  const young = rate(good({ orders: [{ late: 0, never: false, ago: 5 }] }));
  assert.deepEqual([young.tier, young.sure, young.next], ["approved", "few", "2 more finished orders"]);
  assert.equal(rate({ ...base, asked: 3, answered: 3, answerDays: 0.2 }).tier, "new", "answering isn't delivering");
  const late = rate(good({ orders: [{ late: 12, never: false, ago: 10 }, { late: 9, never: false, ago: 20 }, { late: 0, never: false, ago: 30 }] }));
  assert.equal(late.tier, "watch", "cheap and friendly doesn't make up for late");
  assert.match(late.weak[0], /1 of 3 orders on time, late by 11 days/);
  assert.equal(rate(good({ licence: "expired" })).tier, "stopped");
  assert.equal(rate(good({ usable: false, prefer: true })).tier, "stopped", "a yes doesn't open a blocked supplier");
  assert.deepEqual([rate(good({ prefer: false })).tier, rate({ ...base, prefer: true }).tier], ["avoid", "preferred"]);
});
it("weighs what the studio finds important, and what is recent", () => {
  const dear = good({ above: 25 });
  assert.ok(rate(dear, { ...USUAL, price: 0 }).points! > rate(dear).points!);
  assert.equal(rate(dear).trust, rate(good()).trust, "the price is counted by itself when quotes are compared");
  const before = rate(good({ orders: [{ late: 20, never: false, ago: 700 }, { late: 0, never: false, ago: 5 }, { late: 0, never: false, ago: 9 }] })), now = rate(good({ orders: [{ late: 0, never: false, ago: 700 }, { late: 0, never: false, ago: 9 }, { late: 20, never: false, ago: 5 }] }));
  assert.ok(before.points! > now.points!, "the last orders count most");
});
it("orders them, and asks the preferred ones first", () => {
  const all = [{ id: "b", name: "B", trades: ["lighting"], rating: rate(good({ above: 20 })) }, { id: "a", name: "A", trades: ["lighting", "mep"], rating: rate(good()) }, { id: "n", name: "N", trades: ["lighting"], rating: rate(base) }];
  assert.deepEqual([...all].sort(byRating).map((s) => s.id), ["a", "b", "n"]);
  assert.deepEqual(placesOf(all).get("b"), [{ trade: "lighting", place: 2, of: 2 }]);
  const s = (id: string, tier: Source["tier"], overall: number | null): Source => ({ id, name: id, trades: ["mep"], status: "active", leadTimeDays: 5, licenceExpired: false, score: { overall, response: 90 }, tier });
  assert.deepEqual(sourcesFor("mep", [s("bad", "avoid", 99), s("fine", "approved", 79), s("top", "preferred", 70)]).map((x) => x.id), ["top", "fine"]);
  assert.deepEqual(sourcesFor("mep", [s("bad", "avoid", 40)]).map((x) => x.id), ["bad"], "better than nobody");
});

const tag = `rating-${Date.now()}`, D = today();
let studioId = "";
const A: Record<string, Actor> = {};
after(async () => { if (studioId) await db.delete(studios).where(eq(studios.id, studioId)); for (const a of Object.values(A)) await db.delete(users).where(eq(users.id, a.userId)); await db.$client.end(); });
it("follows real orders, keeps the history and tells the buyer", async () => {
  studioId = (await db.insert(studios).values({ name: tag }).returning())[0].id;
  for (const role of ["owner", "buyer", "salesperson"] as const) {
    const [u] = await db.insert(users).values({ name: role, email: `${role}@${tag}.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ studioId, userId: u.id, role });
    A[role] = { studioId, userId: u.id, name: role, role };
  }
  const [c] = await db.insert(clients).values({ studioId, name: "C" }).returning();
  const [job] = await db.insert(leads).values({ studioId, clientId: c.id, title: "Villa", projectType: "villa", stage: "won" }).returning();
  await saveProject(A.owner, job.id, { budgetFils: 100_000_000, siteAddress: "Site", siteContact: null, sitePhone: null } as never);
  const [s, other] = await db.insert(suppliers).values(["Lamp House", "Second"].map((name) => ({ studioId, name, trades: ["lighting" as const], licenceExpiry: addDays(D, 200), paymentTerms: "30 days" }))).returning();
  const deliver = async (late: number) => {
    const name = `Lamp ${Math.random()}`;
    await addItems(A.buyer, job.id, [{ name, quantity: 5, unit: "pcs", trade: "lighting", room: null, spec: null, wastagePct: 0, budgetRateFils: 10_000, requiredOn: null, leadTimeDays: null } as never]);
    const id = (await db.select().from(procurementItems).where(eq(procurementItems.name, name)))[0].id;
    const po = await createDirectPo(A.buyer, job.id, s.id, [id]);
    const [line] = await db.select().from(poLines).where(eq(poLines.poId, po));
    await db.update(purchaseOrders).set({ expectedOn: addDays(D, 5) }).where(eq(purchaseOrders.id, po));
    await submitPo(A.buyer, po);
    if ((await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, po)))[0].status === "pending_approval") await decidePo(A.owner, po, true, null);
    await markPoSent(A.buyer, po);
    await db.update(purchaseOrders).set({ expectedOn: addDays(D, -late) }).where(eq(purchaseOrders.id, po));
    await recordReceipt(A.buyer, po, { receivedOn: D, deliveryNote: null, notes: null, lines: { [line.id]: { accepted: 5, rejected: 0, reason: null } } } as never);
  };
  const mine = async () => (await listSuppliers(studioId)).find((x) => x.id === s.id)!;
  assert.equal((await mine()).rating.tier, "new");
  await deliver(0);
  await keepRatings(studioId);
  assert.equal((await mine()).rating.tier, "approved");
  await deliver(0); await deliver(0);
  await keepRatings(studioId);
  assert.equal((await mine()).rating.tier, "preferred");
  const news = await db.select().from(notifications).where(eq(notifications.studioId, studioId));
  assert.ok(news.some((n) => n.userId === A.buyer.userId && n.title === "Lamp House is now a preferred supplier"));
  assert.ok(!news.some((n) => n.userId === A.salesperson.userId));
  assert.equal((await mine()).score.overall, (await mine()).rating.points, "one score everywhere");
  await keepRatings(studioId);
  assert.equal((await db.select().from(supplierRatings).where(eq(supplierRatings.supplierId, s.id))).length, 1, "one row a day");
  await assert.rejects(setPrefer(A.buyer, s.id, false, "x"));
  await assert.rejects(setPrefer(A.owner, s.id, false, null), /Write why/);
  await setPrefer(A.owner, s.id, false, "Rude on site");
  assert.deepEqual([(await mine()).rating.tier, (await mine()).rating.byHand], ["avoid", true]);
  await setPrefer(A.owner, other.id, true, "Our own brand");
  assert.deepEqual((await vendorStory(studioId, s.id))!.instead.map((x) => x.name), ["Second"]);
  assert.equal(await vendorStory(A.buyer.userId, s.id), null, "another studio sees nothing");
  await setPrefer(A.owner, s.id, null, null);
  await assert.rejects(setWeights(A.owner, { ...USUAL, delivery: 0, quality: 0 }), /has to count/);
  await assert.rejects(setWeights(A.buyer, USUAL));
  const was = (await mine()).rating.points!;
  await setWeights(A.owner, { ...USUAL, terms: 100 });
  assert.ok((await mine()).rating.points! < was);
  assert.ok(Array.isArray(await toRequest(studioId, new Set())));
});
