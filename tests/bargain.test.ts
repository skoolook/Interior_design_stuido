/** Asking suppliers for a better price, and choosing between them. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, memberships, notifications, poLines, procurementItems, purchaseOrders, rfqAsks, rfqItems, rfqQuoteLines, rfqQuotes, rfqs, studioSettings, studios, tasks, users, type Role } from "@/db/schema";
import { understand } from "@/lib/ask";
import { answer } from "@/lib/ask-service";
import * as auto from "@/lib/automation-service";
import { isAbout, listOf, requestsFor, sourcesFor, type Source, type ToBuy } from "@/lib/buy-plan";
import type { StudioContext } from "@/lib/auth";
import { asksFor, bestAward, gradeOf, targetFor, type Bid, type BidItem } from "@/lib/bargain";
import { analyse, answerAsks, askSuppliers, buyingWins, openAsks, priceRecord } from "@/lib/bargain-service";
import { doIdea, ideasOf } from "@/lib/idea-service";
import { addDays, today } from "@/lib/procurement";
import * as svc from "@/lib/procurement-service";

const D = "2026-12-24";
const item = (id: string, quantity: number, x: Partial<BidItem> = {}): BidItem => ({ id, name: id, unit: "sqm", quantity, budgetRateFils: null, requiredOn: null, last: null, best: null, ...x });
const bid = (id: string, rates: Record<string, number>, x: Partial<Bid> = {}): Bid => ({ id, supplier: id, score: 90, rates, deliveryFils: 0, leadTimeDays: 10, validUntil: null, ...x });
const last = (rateFils: number) => ({ rateFils, supplier: "Old", on: "2026-10-01" });

it("asks for a price it can explain, never more than 12% off, never for pennies", () => {
  const b = bid("a", { x: 10_000 });
  assert.equal(targetFor(item("x", 100), b, [b]), null, "nothing to compare with");
  assert.equal(targetFor(item("x", 100, { last: last(9_500) }), b, [b])!.targetFils, 9_500);
  assert.match(targetFor(item("x", 100, { last: last(9_500) }), b, [b])!.why, /You paid AED 95.* to Old/);
  assert.equal(targetFor(item("x", 100, { last: last(5_000) }), b, [b])!.targetFils, 8_800, "a far lower price is not realistic");
  assert.equal(targetFor(item("x", 1, { last: last(9_500) }), b, [b]), null, "saves 5 AED");
  assert.equal(targetFor(item("x", 100, { last: last(12_000), budgetRateFils: 11_000 }), b, [b]), null, "already cheaper");
  assert.equal(targetFor(item("x", 100), b, [b, bid("c", { x: 9_200 })])!.targetFils, 9_200);
  assert.equal(targetFor(item("y", 100), b, [b]), null, "not quoted");
});

it("chooses on price, record, dates and delivery, and says why", () => {
  const items = [item("x", 100), item("y", 10)];
  // Split when it pays.
  const split = bestAward(items, [bid("a", { x: 10_000, y: 90_000 }), bid("b", { x: 12_000, y: 70_000 })], D)!;
  assert.deepEqual(split.picks, { x: "a", y: "b" });
  assert.equal(split.totalFils, 1_700_000);
  assert.equal(split.reason, "Lowest price for every item");
  // Don't split when the second delivery eats the difference.
  const one = bestAward(items, [bid("a", { x: 10_000, y: 71_000 }, { deliveryFils: 50_000 }), bid("b", { x: 12_000, y: 70_000 }, { deliveryFils: 50_000 })], D)!;
  assert.deepEqual(one.picks, { x: "a", y: "a" });
  assert.match(one.reason, /second delivery from b/);
  // A little cheaper but always late loses; a lot cheaper wins.
  assert.equal(bestAward([items[0]], [bid("good", { x: 10_000 }, { score: 95 }), bid("poor", { x: 9_800 }, { score: 40 })], D)!.picks.x, "good");
  assert.equal(bestAward([items[0]], [bid("good", { x: 10_000 }, { score: 95 }), bid("poor", { x: 8_000 }, { score: 40 })], D)!.picks.x, "poor");
  // Too late for the job.
  const late = bestAward([item("x", 100, { requiredOn: "2027-01-10" })], [bid("fast", { x: 10_000 }), bid("slow", { x: 9_700 }, { leadTimeDays: 40 })], D)!;
  assert.equal(late.picks.x, "fast");
  assert.match(late.reason, /slow would deliver too late/);
  assert.equal(bestAward([items[0]], [bid("now", { x: 10_000 }), bid("old", { x: 9_000 }, { validUntil: "2026-12-01" })], D)!.picks.x, "now");
  // Items nobody priced are left out; no quotes, no advice.
  assert.deepEqual(Object.keys(bestAward([...items, item("z", 1)], [bid("a", { x: 1, y: 1 })], D)!.picks), ["x", "y"]);
  assert.equal(bestAward(items, [], D), null);
  assert.equal(bestAward(items, [bid("a", {})], D), null);
});

it("agrees with trying every mix by hand", () => {
  let seed = 7;
  const r = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (let t = 0; t < 60; t++) {
    const items = [0, 1, 2].map((n) => item(`i${n}`, 1 + r(50)));
    const bids = [0, 1, 2, 3].map((n) => bid(`b${n}`, Object.fromEntries(items.filter(() => r(4) > 0).map((i) => [i.id, 1_000 + r(9_000)])), { deliveryFils: r(80_000), score: 100 }));
    const got = bestAward(items, bids, D);
    const can = items.map((i) => bids.filter((b) => b.rates[i.id]));
    if (can.every((c) => !c.length)) { assert.equal(got, null); continue; }
    let min = Infinity;
    const go = (n: number, used: Set<Bid>, sum: number): void => {
      if (n === items.length) { min = Math.min(min, sum + [...used].reduce((s, b) => s + b.deliveryFils, 0)); return; }
      if (!can[n].length) return go(n + 1, used, sum);
      for (const b of can[n]) go(n + 1, new Set([...used, b]), sum + Math.round(items[n].quantity * b.rates[items[n].id]));
    };
    go(0, new Set(), 0);
    assert.equal(got!.totalFils, min, `round ${t}`);
  }
});

it("counts what asking could save on the whole order, not on every line twice", () => {
  const items = [item("x", 100, { last: last(9_000) })];
  const { asks, couldSaveFils } = asksFor(items, [bid("a", { x: 10_000 }), bid("b", { x: 10_100 })], D);
  assert.equal(asks.length, 2);
  assert.equal(couldSaveFils, 100_000);
  assert.equal(gradeOf(null, 3), null);
  assert.equal(gradeOf(95, 0)!.letter, "A");
  assert.equal(gradeOf(95, 25)!.letter, "B", "good but dear");
  assert.equal(gradeOf(30, 0)!.letter, "D");
});

const tag = `bargain-${Date.now()}`;
const T = today();
const actors = {} as Record<Role, svc.Actor>;
let studioId = "", other: svc.Actor, leadId = "", rfqId = "";
let quotes: (typeof rfqQuotes.$inferSelect)[] = [], lines: (typeof rfqItems.$inferSelect)[] = [];
const sup: string[] = [];
const ctx = (a: svc.Actor) => ({ userId: a.userId, role: a.role, user: { id: a.userId, name: a.name }, studio: { id: a.studioId, name: "S" } }) as unknown as StudioContext;
const q = (n: number) => quotes.find((x) => x.supplierId === sup[n])!;
const li = (name: string) => lines.find((l) => l.name === name)!.id;
const no = (p: Promise<unknown>, m: RegExp) => assert.rejects(p, m);

async function request(title: string, rates: [number, number][], itemIds: string[]) {
  const id = await svc.createRfq(actors.buyer, leadId, { title, dueOn: addDays(T, 5), notes: null, itemIds, supplierIds: sup.slice(0, rates.length) });
  quotes = await db.select().from(rfqQuotes).where(eq(rfqQuotes.rfqId, id));
  lines = await db.select().from(rfqItems).where(eq(rfqItems.rfqId, id));
  for (const [n, r] of rates.entries())
    await svc.submitQuoteByToken(q(n).token, { rates: { [li("Tile")]: r[0], [li("Glue")]: r[1] }, lineNotes: {}, deliveryFils: 0, leadTimeDays: 7, validUntil: addDays(T, 30), paymentTerms: null, note: null });
  return id;
}
async function items() {
  await svc.addItems(actors.buyer, leadId, [["Tile", 100, 120], ["Glue", 50, 40]].map(([name, quantity, rate]) => ({ name: String(name), quantity: Number(quantity), unit: "sqm", trade: "flooring" as const, room: null, spec: null, budgetRateFils: Number(rate) * 100, requiredOn: null, leadTimeDays: null, wastagePct: 0 })));
  return (await db.select().from(procurementItems).where(eq(procurementItems.leadId, leadId)).orderBy(procurementItems.createdAt)).slice(-2).map((i) => i.id);
}

before(async () => {
  const make = async (name: string, roles: Role[]) => {
    const [s] = await db.insert(studios).values({ name: `${tag} ${name}` }).returning();
    const out = {} as Record<Role, svc.Actor>;
    for (const role of roles) {
      const [u] = await db.insert(users).values({ email: `${tag}-${name}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
      await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
      out[role] = { studioId: s.id, userId: u.id, name: role, role };
    }
    return out;
  };
  Object.assign(actors, await make("a", ["owner", "buyer", "salesperson", "surveyor"]));
  other = (await make("b", ["owner"])).owner;
  studioId = actors.owner.studioId;
  await db.insert(studioSettings).values({ studioId }).onConflictDoNothing();
  const [c] = await db.insert(clients).values({ studioId, name: "Secret Client" }).returning();
  leadId = (await db.insert(leads).values({ studioId, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", wonValueAed: 500_000 }).returning())[0].id;
  await svc.saveProject(actors.owner, leadId, { budgetFils: 20_000_000, otherCostsFils: 0, siteAddress: null, siteContact: null, siteContactPhone: null, deliveryNotes: null, handoverDate: null });
  for (const n of [1, 2, 3]) sup.push(await svc.saveSupplier(actors.owner, null, { name: `Supplier ${n}`, trades: ["flooring"], leadTimeDays: 7, trn: "100000000000003", licenceExpiry: addDays(T, 300) } as svc.SupplierInput));
  // Bought once before, at 90 and 30.
  const first = await request("Before", [[9_000, 3_000]], await items());
  const [po] = await svc.awardRfq(actors.buyer, first, { [li("Tile")]: q(0).id, [li("Glue")]: q(0).id }, "Only one asked");
  await db.update(purchaseOrders).set({ status: "sent", approvedAt: new Date() }).where(eq(purchaseOrders.id, po));
  rfqId = await request("Tiles now", [[10_000, 3_000], [10_500, 3_600], [9_800, 3_500]], await items());
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [studioId, other.studioId]));
  await db.delete(users).where(like(users.email, `${tag}%`));
  await db.$client.end();
});

it("compares with the last price and asks line by line", async () => {
  const a = (await analyse(studioId, rfqId))!;
  assert.equal(a.items.find((i) => i.name === "Tile")!.last!.rateFils, 9_000);
  assert.equal(await analyse(other.studioId, rfqId), null);
  assert.ok(a.asks.length >= 4 && a.couldSaveFils > 0);
  const want = [{ quoteId: q(0).id, itemId: li("Tile"), targetFils: 9_000 }, { quoteId: q(2).id, itemId: li("Tile"), targetFils: 9_000 }];
  await no(askSuppliers(actors.salesperson, rfqId, want), /role/);
  await no(askSuppliers(actors.surveyor, rfqId, want), /role/);
  await no(askSuppliers(other, rfqId, want), /./);
  await no(askSuppliers(actors.buyer, rfqId, []), /at least one/);
  await no(askSuppliers(actors.buyer, rfqId, [{ ...want[0], targetFils: 10_000 }]), /less than/);
  await no(askSuppliers(actors.buyer, rfqId, [{ ...want[0], targetFils: 0 }]), /less than/);
  // Two people pressing at once ask only once.
  const both = await Promise.allSettled([askSuppliers(actors.buyer, rfqId, want), askSuppliers(actors.owner, rfqId, want)]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await analyse(studioId, rfqId))!.waiting.length, 2);
  assert.ok(!(await analyse(studioId, rfqId))!.asks.some((x) => x.quoteId === q(0).id && x.itemId === li("Tile")), "not offered twice");
});

it("shows a supplier their own lines only, never why or who else", async () => {
  const seen = await openAsks(q(0).id);
  assert.deepEqual(seen.map((s) => [s.name, s.rateFils, s.targetFils]), [["Tile", 10_000, 9_000]]);
  assert.deepEqual(Object.keys(seen[0]).sort(), ["itemId", "name", "quantity", "rateFils", "targetFils", "unit"]);
  assert.equal((await openAsks(q(1).id)).length, 0);
  const text = JSON.stringify(seen);
  for (const word of ["Secret", "Villa", "Supplier", "You paid", "budget"]) assert.ok(!text.includes(word), word);
});

it("takes the answer once, and only downwards", async () => {
  await no(answerAsks("not-a-real-token-at-all-000000", { all: true }), /not valid/);
  await no(answerAsks(q(1).token, { all: true }), /answered already/);
  await no(answerAsks(q(0).token, { rates: { [li("Tile")]: 11_000 } }), /higher/);
  const both = await Promise.allSettled([answerAsks(q(0).token, { all: true }), answerAsks(q(0).token, { all: true })]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  const rate = async (n: number, name = "Tile") => (await db.select().from(rfqQuoteLines).where(and(eq(rfqQuoteLines.quoteId, q(n).id), eq(rfqQuoteLines.rfqItemId, li(name)))))[0].rateFils;
  assert.equal(await rate(0), 9_000);
  assert.equal(await rate(0, "Glue"), 3_000, "the rest stays");
  // An empty line keeps the price.
  await answerAsks(q(2).token, { rates: {} });
  assert.equal(await rate(2), 9_800);
  const a = (await analyse(studioId, rfqId))!;
  assert.equal(a.loweredFils, 100_000);
  assert.equal(a.waiting.length, 0);
  assert.ok(!a.asks.some((x) => x.quoteId === q(0).id && x.itemId === li("Tile")), "they said yes: not asked for more");
  const bell = await db.select().from(notifications).where(eq(notifications.studioId, studioId));
  assert.ok(bell.some((b) => b.title === "Supplier 1 lowered 1 price") && bell.some((b) => b.title === "Supplier 3 keeps their prices"));
  const p = await priceRecord(studioId);
  assert.deepEqual([p.get(sup[0])!.asked, p.get(sup[0])!.lowered, p.get(sup[0])!.cutPct, p.get(sup[0])!.savedFils], [1, 1, 10, 100_000]);
  assert.equal(p.get(sup[2])!.lowered, 0);
  assert.equal((await priceRecord(other.studioId)).size, 0);
});

it("stops after three rounds, and a new quote answers an open question", async () => {
  const one = [{ quoteId: q(2).id, itemId: li("Tile"), targetFils: 9_100 }];
  await askSuppliers(actors.buyer, rfqId, one);
  await svc.submitQuoteByToken(q(2).token, { rates: { [li("Tile")]: 9_700, [li("Glue")]: 3_500 }, lineNotes: {}, deliveryFils: 0, leadTimeDays: 7, validUntil: null, paymentTerms: null, note: null });
  const [closed] = await db.select().from(rfqAsks).where(and(eq(rfqAsks.quoteId, q(2).id), eq(rfqAsks.round, 2)));
  assert.equal(closed.answerFils, 9_700);
  await askSuppliers(actors.buyer, rfqId, one);
  await answerAsks(q(2).token, { rates: {} });
  await no(askSuppliers(actors.buyer, rfqId, one), /3 times/);
});

it("offers the asking and then the order as something to say yes to", async () => {
  // After talks: the order comes next.
  const forBuyer = await ideasOf(ctx(actors.buyer));
  const award = forBuyer.find((i) => i.key.startsWith(`idea:award:${rfqId}`))!;
  assert.match(award.say, /^Buy Tiles now from Supplier 1 for/);
  assert.ok(!(await ideasOf(ctx(actors.salesperson))).some((i) => /idea:(award|bargain|submit)/.test(i.key)));
  // A price that moved since makes the old yes worthless.
  await db.update(rfqQuoteLines).set({ rateFils: 9_050 }).where(and(eq(rfqQuoteLines.quoteId, q(0).id), eq(rfqQuoteLines.rfqItemId, li("Tile"))));
  await no(doIdea(ctx(actors.buyer), award.key), /./);
  const fresh = (await ideasOf(ctx(actors.buyer))).find((i) => i.key.startsWith(`idea:award:${rfqId}`))!;
  await doIdea(ctx(actors.buyer), fresh.key);
  const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.rfqId, rfqId));
  assert.equal(po.status, "draft");
  assert.deepEqual((await db.select().from(poLines).where(eq(poLines.poId, po.id))).map((l) => l.rateFils).sort(), [3_000, 9_050]);
  await no(answerAsks(q(0).token, { all: true }), /closed/);
  await no(askSuppliers(actors.buyer, rfqId, [{ quoteId: q(1).id, itemId: li("Tile"), targetFils: 9_000 }]), /closed/);
  // The draft is offered next, and goes through the normal limits.
  const submit = (await ideasOf(ctx(actors.buyer))).find((i) => i.key.startsWith(`idea:submit:${po.id}`))!;
  await doIdea(ctx(actors.buyer), submit.key);
  await db.update(purchaseOrders).set({ status: "sent", approvedAt: new Date() }).where(eq(purchaseOrders.id, po.id));
  const wins = await buyingWins(studioId);
  assert.equal(wins.askedFils, 95_000, "100 at 95.00 less than their first quote");
  assert.equal(wins.lastFils, -5_000, "and 50 fils more than last time");
  assert.equal(wins.months.at(-1)!.fils, 95_000);
  assert.equal((await buyingWins(other.studioId)).askedFils, 0);
  assert.notEqual((await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, po.id)))[0].status, "draft");

  // A new one starts with the asking.
  const next = await request("More tiles", [[10_400, 3_400], [10_500, 3_600]], await items());
  const ask = (await ideasOf(ctx(actors.buyer))).find((i) => i.key.startsWith(`idea:bargain:${next}`))!;
  assert.match(ask.say, /^Ask for better prices on More tiles/);
  await doIdea(ctx(actors.buyer), ask.key);
  assert.ok((await openAsks(q(0).id)).length >= 1);
  assert.ok(!(await ideasOf(ctx(actors.buyer))).some((i) => i.key.includes(next)), "nothing to do while they think");
  // Past the deadline nobody can ask or answer, but the order is offered.
  await db.update(rfqs).set({ dueOn: addDays(T, -1) }).where(eq(rfqs.id, next));
  await no(answerAsks(q(0).token, { all: true }), /closed/);
  assert.ok((await ideasOf(ctx(actors.buyer))).some((i) => i.key.startsWith(`idea:award:${next}`)));
});

const src = (id: string, x: Partial<Source> = {}): Source => ({ id, name: id, trades: ["lighting"], status: "active", leadTimeDays: 20, licenceExpired: false, score: { overall: null, response: null }, ...x });
const need = (id: string, requiredOn: string | null, x: Partial<ToBuy> = {}): ToBuy => ({ id, name: id, leadId: "L", trade: "lighting", requiredOn, leadTimeDays: null, toOrder: 5, stage: "to_buy", ...x });
it("knows what has to be asked for now, and whom to ask", () => {
  const good = src("good", { score: { overall: 95, response: 100 } }), poor = src("poor", { score: { overall: 30, response: 50 } });
  assert.deepEqual(sourcesFor("lighting", [poor, src("new"), good, src("fourth"), src("shut", { status: "blocked" }), src("old", { licenceExpired: true }), src("other", { trades: ["joinery"] })]).map((s) => s.id), ["good", "fourth", "new"]);
  const one = requestsFor([need("lamp", addDays(D, 30)), need("spot", addDays(D, 45)), need("later", addDays(D, 90)), need("undated", null), need("done", addDays(D, 1), { toOrder: 0 }), need("asked", addDays(D, 1), { stage: "quoting" }), need("tap", addDays(D, 1), { trade: "sanitary" })], [good, poor], D);
  assert.equal(one.length, 1);
  assert.deepEqual(one[0].items.map((i) => i.id), ["lamp", "spot"], "what is needed soon after goes along");
  assert.deepEqual([one[0].orderOn, one[0].quotesOn], [addDays(D, 7), addDays(D, 5)]);
  assert.equal(requestsFor([need("lamp", addDays(D, 60))], [good], D).length, 0, "too early");
  assert.equal(requestsFor([need("lamp", addDays(D, 60), { leadTimeDays: 55 })], [good], D).length, 1, "its own delivery time counts");
  assert.equal(requestsFor([need("lamp", addDays(D, 3))], [good], D)[0].quotesOn, addDays(D, 2), "late: as soon as can be, never in the past");
  assert.equal(listOf(["a", "b", "b", "c", "d"]), "a, b and 2 more");
});

it("answers price questions, and only about the thing meant", async () => {
  const who = { leads: [], people: [], me: "x", sells: false };
  const u = (s: string) => understand(s, T, who);
  for (const s of ["Last price of porcelain tiles", "what did we pay for porcelain tiles last time?", "Price of porcelain tiles", "cheapest porcelain tiles", "What is the price of porcelain tiles?"]) assert.deepEqual(u(s), { do: "price", item: "porcelain tiles" }, s);
  assert.deepEqual(u("What should I order?"), { do: "show", what: "buy" });
  assert.deepEqual(u("to order"), { do: "show", what: "buy" });
  assert.equal(u("Order handles by Monday").do, "task");
  assert.equal(u("what should I do today?").do, "show");
  assert.ok(isAbout("Porcelain tile 60x60", "porcelain tiles") && isAbout("Porcelain tile 60x60", "tile") && !isAbout("Marble slab", "tile") && !isAbout("Glass", "glue"));
  assert.match((await answer(ctx(actors.buyer), "last price of tiles")).say, /^AED .* from Supplier 1$/);
  assert.match((await answer(ctx(actors.salesperson), "last price of tiles")).say, /procurement team/);
  assert.match((await answer(ctx(actors.buyer), "last price of gold taps")).say, /haven't bought “gold taps”/);
  assert.match((await answer(ctx(actors.salesperson), "what should I order?")).say, /procurement team/);
});

it("prepares the request itself, and reminds about suppliers who stay quiet", async () => {
  await svc.addItems(actors.buyer, leadId, [{ name: "Oak floor", quantity: 40, unit: "sqm", trade: "flooring", room: null, spec: null, budgetRateFils: 20_000, requiredOn: addDays(T, 12), leadTimeDays: null, wastagePct: 0 }]);
  const mine = (await ideasOf(ctx(actors.buyer))).find((i) => i.key.startsWith("idea:rfq:") && i.say.includes("Oak floor"))!;
  assert.match(mine.say, /^Ask Supplier 1, Supplier \d and Supplier \d to price Oak floor$/);
  assert.ok(!(await ideasOf(ctx(actors.salesperson))).some((i) => i.key.startsWith("idea:rfq:")));
  const both = await Promise.allSettled([doIdea(ctx(actors.buyer), mine.key), doIdea(ctx(actors.buyer), mine.key)]);
  assert.ok(both.some((r) => r.status === "fulfilled"));
  const made = await db.select().from(rfqs).where(and(eq(rfqs.studioId, studioId), eq(rfqs.title, "Oak floor")));
  assert.equal(made.length, 1, "pressed twice, asked once");
  await no(doIdea(ctx(actors.buyer), mine.key), /./);
  const [r] = made;
  const open = () => db.select().from(tasks).where(and(eq(tasks.studioId, studioId), like(tasks.autoKey, `buy:${r.id}:%`), isNull(tasks.doneAt)));
  await auto.sweep(studioId);
  assert.equal((await open()).filter((t) => t.autoKey!.endsWith(":send")).length, 0, "not on the first day");
  await db.update(rfqs).set({ createdAt: new Date(Date.now() - 2 * 86_400_000), dueOn: addDays(T, 5) }).where(eq(rfqs.id, r.id));
  await auto.sweep(studioId); await auto.sweep(studioId);
  assert.deepEqual((await open()).map((t) => [t.autoKey!.split(":")[2], t.assigneeId]), [["send", actors.buyer.userId]]);
  await db.update(rfqs).set({ dueOn: addDays(T, 1) }).where(eq(rfqs.id, r.id));
  await auto.sweep(studioId);
  assert.deepEqual((await open()).map((t) => t.autoKey!.split(":")[2]), ["last"], "one reminder at a time");
  for (const x of await db.select().from(rfqQuotes).where(eq(rfqQuotes.rfqId, r.id))) await svc.submitQuoteByToken(x.token, null);
  await auto.sweep(studioId);
  assert.equal((await open()).length, 0, "answered: ticked off by itself");
});
