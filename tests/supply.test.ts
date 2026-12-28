/** The supplier desk: following orders until they arrive, what is said to suppliers, and reading their answers. */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { createServer } from "node:http";
import { after, before, it } from "node:test";
import { and, asc, desc, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, listings, memberships, poLines, procurementEvents, procurementItems, procurementProjects, purchaseOrders, rfqItems, rfqQuoteLines, rfqQuotes, rfqs, shops, studioSettings, studios, supplierMessages, supplierReplies, suppliers, tasks, users } from "@/db/schema";
import { answerTerms, analyse, askSuppliers } from "@/lib/bargain-service";
import { addDays, dayText, today } from "@/lib/procurement";
import { progressByToken, type Actor } from "@/lib/procurement-service";
import { creditDays, gapsOf, risksOf, safetyOf, sayAbout, sayAboutQuote, stepsOf, termsGoal, type SupplyOrder } from "@/lib/supply";
import * as desk from "@/lib/supply-service";
import { isPlain, readDate, readReply, wordsFor, type Words } from "@/lib/supply-words";
import { POST, GET } from "@/app/api/whatsapp/route";

const D = today();
const NOW = "2027-01-04"; // a Monday
const order = (v: Partial<SupplyOrder> = {}): SupplyOrder => ({ id: "o", number: "PO-1", status: "acknowledged", progress: "in_production", supplier: "Joinery", phone: "+971500000001", approvedOn: "2026-12-20", sentOn: "2026-12-20", expectedOn: "2027-01-20", promisedOn: "2027-01-20", neededOn: "2027-01-25", moved: 0, collect: false, address: "Dubai", siteContact: true, advancePct: 0, advancePaid: false, advanceBilled: false, truck: null, pass: null, part: false, licenceExpiry: null, score: 90, heardOn: "2027-01-02", sureFor: null, unanswered: 0, ...v });
const keys = (v: Partial<SupplyOrder>) => risksOf(order(v), NOW).map((r) => r.key);
const say = (v: Partial<SupplyOrder>, said?: Parameters<typeof sayAbout>[2]) => { const s = sayAbout(order(v), NOW, said); return s && `${s.kind} ${s.way} ${s.n}`; };

it("finds what can go wrong with an order", () => {
  assert.deepEqual(keys({}), []);
  assert.equal(safetyOf(risksOf(order(), NOW)), "safe");
  assert.deepEqual(keys({ promisedOn: "2027-01-02" }), ["late"]);
  assert.deepEqual(keys({ promisedOn: "2027-01-28" }), ["after"]);
  assert.deepEqual(keys({ neededOn: "2027-01-21" }), ["tight"]);
  assert.deepEqual(keys({ promisedOn: null, expectedOn: null }), ["nodate"]);
  assert.deepEqual(keys({ status: "approved", sentOn: null, approvedOn: "2027-01-02" }), ["unsent"]);
  assert.deepEqual(keys({ status: "sent", sentOn: "2027-01-01" }), ["unconfirmed"]);
  assert.deepEqual(keys({ status: "sent", sentOn: NOW, promisedOn: null, expectedOn: NOW }), ["unconfirmed"]);
  assert.equal(safetyOf(risksOf(order({ unanswered: 2, promisedOn: "2027-01-07" }), NOW)), "risk");
  assert.deepEqual(keys({ unanswered: 2 }), ["quiet"]);
  assert.deepEqual(keys({ advancePct: 40 }), ["advance"]);
  assert.deepEqual(keys({ advancePct: 40, advancePaid: true }), []);
  assert.deepEqual(keys({ promisedOn: "2027-01-06", collect: true }), ["truck"]);
  assert.deepEqual(keys({ promisedOn: "2027-01-06", collect: true, truck: { day: "2027-01-06", known: true } }), []);
  assert.deepEqual(keys({ promisedOn: "2027-01-06", pass: { approved: false, driver: true } }), ["pass"]);
  assert.deepEqual(keys({ heardOn: "2026-12-20" }), ["silent"]);
  assert.deepEqual(keys({ promisedOn: "2027-01-24", neededOn: "2027-02-01" }), ["sunday"]);
  assert.deepEqual(keys({ phone: null, siteContact: false, moved: 2, score: 40, licenceExpiry: "2027-01-05", part: true }), ["moved", "nophone", "nocontact", "record", "licence", "part"]);
});
it("shows the steps of an order, and which one is late", () => {
  const states = (v: Partial<SupplyOrder>) => stepsOf(order(v), NOW).map((s) => `${s.key}:${s.state}`).join(" ");
  assert.equal(states({}), "approved:done sent:done confirmed:done started:done ready:now sure:ahead arrived:ahead");
  assert.equal(states({ status: "sent", progress: "not_started", advancePct: 30 }), "approved:done sent:done confirmed:late advance:late started:ahead ready:ahead sure:ahead arrived:ahead");
  assert.equal(states({ status: "approved", sentOn: null, progress: "not_started", collect: true, approvedOn: NOW }), "approved:done sent:now confirmed:ahead ready:ahead truck:ahead sure:ahead arrived:ahead");
});
it("gives no step longer than the ones after it", () => {
  const s = stepsOf(order({ status: "sent", sentOn: NOW, expectedOn: NOW, promisedOn: null, progress: "not_started" }), NOW).find((x) => x.key === "confirmed")!;
  assert.deepEqual([s.by, s.state], ["2027-01-02", "late"]);
});
it("says one thing at a time, reminds the next day, and then calls", () => {
  assert.equal(say({}), null);
  assert.equal(say({ status: "approved", sentOn: null }), "confirm write 0");
  assert.equal(say({ status: "sent", sentOn: NOW }), null);
  assert.equal(say({ status: "sent", sentOn: "2027-01-03" }), "confirm write 1");
  assert.equal(say({ status: "sent" }, new Map([["confirm:o", { n: 1, on: "2027-01-03" }]])), "confirm call 2");
  assert.equal(say({ status: "sent" }, new Map([["confirm:o", { n: 1, on: NOW }]])), null);
  assert.equal(say({ advancePct: 50 }), "advance write 0");
  assert.equal(say({ advancePct: 50, advanceBilled: true }), null);
  assert.equal(say({ progress: "not_started", sentOn: "2026-12-10" }), "halfway write 0");
  assert.equal(say({ heardOn: "2026-12-20" }), "halfway write 0");
  assert.equal(say({ promisedOn: "2027-01-07" }), "ready write 0");
  assert.equal(say({ promisedOn: "2027-01-07", pass: { approved: false, driver: false } }), "driver write 0");
  assert.equal(say({ promisedOn: "2027-01-05", progress: "ready" }), "tomorrow write 0");
  assert.equal(say({ promisedOn: "2027-01-05", progress: "ready", sureFor: "2027-01-05" }), null);
  assert.equal(say({ promisedOn: "2027-01-05", progress: "out_for_delivery" }), null);
  assert.equal(say({ promisedOn: "2027-01-02" }), "late write 0");
  // A new date starts afresh.
  assert.equal(say({ promisedOn: "2027-01-03" }, new Map([["late:o:2027-01-02", { n: 1, on: "2027-01-03" }]])), "late write 0");
  assert.equal(say({ status: "closed" }), null);
});
it("reminds about prices while the request is open", () => {
  const q = { id: "q", status: "invited" as const, closesOn: "2027-01-10", better: null };
  assert.equal(sayAboutQuote(q, NOW)?.key, "price:q:0");
  assert.equal(sayAboutQuote(q, NOW, new Map([["price:q", { n: 0, on: "2027-01-03" }]])), null);
  assert.equal(sayAboutQuote({ ...q, closesOn: "2027-01-05" }, NOW, new Map([["price:q", { n: 0, on: "2027-01-03" }]]))?.n, 1);
  assert.equal(sayAboutQuote({ ...q, closesOn: "2027-01-03" }, NOW), null);
  assert.equal(sayAboutQuote({ ...q, status: "quoted" }, NOW), null);
  assert.equal(sayAboutQuote({ ...q, status: "quoted", better: 2 }, NOW)?.key, "better:q:2:0");
});
it("reads dates the way suppliers write them", () => {
  const d = (s: string) => readDate(s, NOW);
  assert.equal(d("will deliver on 9/1"), "2027-01-09");
  assert.equal(d("9.1.2027 inshallah"), "2027-01-09");
  assert.equal(d("on 12th January"), "2027-01-12");
  assert.equal(d("Jan 12"), "2027-01-12");
  assert.equal(d("٩ يناير"), "2027-01-09");
  assert.equal(d("inshallah tomorrow"), "2027-01-05");
  assert.equal(d("day after tomorrow"), "2027-01-06");
  assert.equal(d("بعد بكرة"), "2027-01-06");
  assert.equal(d("Thursday morning"), "2027-01-07");
  assert.equal(d("monday"), "2027-01-11");
  assert.equal(d("3 more days"), "2027-01-07");
  assert.equal(d("2 to 3 days"), "2027-01-07");
  assert.equal(d("2 weeks"), "2027-01-18");
  assert.equal(d("sent it 3 days ago"), null);
  assert.equal(d("31/2"), null);
  assert.equal(d("sheets 18 mm, 2.5 kg, AED 1,200"), null);
  assert.equal(d("ok"), null);
});
it("understands an answer, and says when it isn't sure", () => {
  const r = (s: string) => { const x = readReply(s, NOW); return `${x.day ?? "-"} ${x.progress ?? "-"} ${x.yes ? "yes" : ""}${x.no ? "no" : ""}${x.asks ? "?" : ""}${isPlain(x) ? " plain" : ""}`; };
  assert.equal(r("Yes, confirmed for 9/1"), "2027-01-09 - yes plain");
  assert.equal(r("Material is ready"), "- ready  plain");
  assert.equal(r("will be ready on Thursday"), "2027-01-07 - yes plain");
  assert.equal(r("Yes, everything is ready and packed. We deliver on 7 Jan 2027 in the morning"), "2027-01-07 ready yes plain");
  assert.equal(r("ready by Thursday"), "2027-01-07 -  plain");
  assert.equal(r("driver left, on the way"), "- out_for_delivery  plain");
  assert.equal(r("not ready yet, 3 more days"), "2027-01-07 - no");
  assert.equal(r("sorry out of stock"), "- - no");
  assert.equal(r("which gate?"), "- - ?");
  assert.equal(r("تمام، جاهز"), "- ready yes plain");
  assert.equal(r("للاسف غير جاهز"), "- - no");
  assert.equal(r("👍"), "- - ");
});
it("writes to suppliers in their language, with nothing they shouldn't see", () => {
  const w: Words = { studio: "Studio", contact: "Omar", number: "PO-7", what: "chairs", day: "2027-01-09", n: 0, url: "https://x/po/1" };
  assert.equal(wordsFor("confirm", "en", w), "Hello Omar, this is Studio. Here is our order PO-7. Please confirm it, delivered by 9 Jan 2027.\nhttps://x/po/1");
  assert.match(wordsFor("confirm", "ar", w), /^مرحباً Omar.*PO-7/);
  assert.match(wordsFor("better", "en", { ...w, days: 30, what: "" }), /Can you give us 30 days to pay\?/);
});
it("asks for time to pay only with a reason to give", () => {
  assert.deepEqual([creditDays("Net 30 days"), creditDays("PDC 60 days"), creditDays("Cash on delivery"), creditDays("50% advance, balance 30 days"), creditDays("as agreed"), creditDays(null), creditDays("net 45")], [30, 60, 0, 30, null, null, 45]);
  const q = { supplier: "A", terms: "cash", netFils: 1_000_000 };
  assert.deepEqual(termsGoal(q, null, []), { days: 30, why: "usual", who: null, now: 0 });
  assert.deepEqual(termsGoal({ ...q, terms: "30 days" }, null, [{ supplier: "B", terms: "60 days" }]), { days: 60, why: "other", who: "B", now: 30 });
  assert.equal(termsGoal({ ...q, terms: "cash" }, 90, [])?.days, 30);
  assert.equal(termsGoal({ ...q, terms: "30 days" }, null, []), null);
  assert.equal(termsGoal({ ...q, netFils: 100_000 }, null, []), null);
  assert.equal(termsGoal({ ...q, terms: "as agreed" }, null, []), null);
});
it("finds the holes before there is an order", () => {
  const item = { id: "i", leadId: "l", name: "Doors", trade: "joinery", toOrder: 1000, requiredOn: "2027-02-01", budgetRateFils: 100, stage: "to_order", orderByDay: "2027-01-10" };
  const from = (n: number) => Array.from({ length: n }, () => ({ trades: ["joinery"], status: "active", licenceExpired: false, phone: null }));
  const g = (v: object, n: number) => gapsOf([{ ...item, ...v }], from(n), NOW).map((x) => x.key);
  assert.deepEqual(g({}, 2), []);
  assert.deepEqual(g({}, 1), ["single"]);
  assert.deepEqual(g({}, 0), ["nobody"]);
  assert.deepEqual(g({ requiredOn: null, budgetRateFils: null }, 2), ["noday", "norate"]);
  assert.deepEqual(g({ orderByDay: "2027-01-01" }, 2), ["late"]);
  assert.deepEqual(g({ toOrder: 0, requiredOn: null }, 0), []);
});
it("sends only at decent hours", () => {
  assert.equal(desk.goodHour(new Date("2027-01-04T03:59:00Z")), false);
  assert.equal(desk.goodHour(new Date("2027-01-04T04:00:00Z")), true);
  assert.equal(desk.goodHour(new Date("2027-01-04T14:00:00Z")), false);
  assert.equal(desk.goodHour(new Date("2027-01-03T08:00:00Z")), false);
});

// Against a real database -------------------------------------------------------------------------------------
const tag = `supply-${Date.now()}`;
let studioId = "", other = "", leadId = "", boss: Actor, designer: Actor, sup: typeof suppliers.$inferSelect;
const people: string[] = [];
const put = async (v: Partial<typeof purchaseOrders.$inferInsert> = {}, need = addDays(D, 30), s = sup.id) => {
  const [it] = await db.insert(procurementItems).values({ studioId, leadId, name: "Oak doors", trade: "joinery", unit: "nr", quantity: 5000, budgetRateFils: 90_000, requiredOn: need }).returning();
  const [po] = await db.insert(purchaseOrders).values({ studioId, leadId, supplierId: s, number: `PO-${Math.random().toString(36).slice(2, 8)}`, token: `${tag}-${Math.random()}`, status: "approved", approvedAt: new Date(), expectedOn: addDays(D, 20), deliveryAddress: "Dubai", subtotalFils: 500_000, netFils: 500_000, vatFils: 25_000, totalFils: 525_000, ...v } as typeof purchaseOrders.$inferInsert).returning();
  await db.insert(poLines).values({ poId: po.id, itemId: it.id, name: it.name, unit: "nr", quantity: 5000, rateFils: 100_000, position: 1 } as typeof poLines.$inferInsert);
  return po;
};
const msgs = (poId: string) => db.select().from(supplierMessages).where(eq(supplierMessages.poId, poId)).orderBy(asc(supplierMessages.createdAt));
const poOf = async (id: string) => (await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)))[0];
/** As if it had been said some days ago. */
const older = (id: string, days: number) => db.update(supplierMessages).set({ sentAt: new Date(Date.now() - days * 86_400_000) }).where(eq(supplierMessages.id, id));
before(async () => {
  for (const name of ["own", "other"]) {
    const [s] = await db.insert(studios).values({ name: `${tag} ${name}`, minMarginPct: 20 }).returning();
    await db.insert(studioSettings).values({ studioId: s.id });
    if (name === "own") studioId = s.id; else other = s.id;
  }
  const person = async (role: "owner" | "designer") => {
    const [u] = await db.insert(users).values({ email: `${tag}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    people.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId, role });
    return { studioId, userId: u.id, name: role, role } as Actor;
  };
  boss = await person("owner"); designer = await person("designer");
  const [c] = await db.insert(clients).values({ studioId, name: "Noor" }).returning();
  leadId = (await db.insert(leads).values({ studioId, clientId: c.id, title: "Villa", projectType: "villa" }).returning())[0].id;
  await db.insert(procurementProjects).values({ leadId, studioId, siteContact: "Sam", siteContactPhone: "+971500000009" } as typeof procurementProjects.$inferInsert);
  sup = (await db.insert(suppliers).values({ studioId, name: "Sample Doors", contactName: "Omar", phone: "+971 50 123 4567", trades: ["joinery"], paymentTerms: "30 days" }).returning())[0];
});
after(async () => {
  await db.delete(shops).where(like(shops.slug, `${tag}%`));
  await db.delete(studios).where(inArray(studios.id, [studioId, other]));
  await db.delete(users).where(inArray(users.id, people));
  await db.$client.end();
});

it("follows an order from the approval to a sure date", async () => {
  const po = await put();
  await desk.followUp(studioId); await desk.followUp(studioId);
  let m = await msgs(po.id);
  assert.deepEqual(m.map((x) => [x.kind, x.way, x.state]), [["confirm", "write", "ready"]]);
  await assert.rejects(desk.wasSent(designer, m[0].id), /not|allowed|can/i);
  await assert.rejects(desk.wasSent({ ...boss, studioId: other }, m[0].id));
  await desk.wasSent(boss, m[0].id);
  assert.equal((await poOf(po.id)).status, "sent");
  await desk.followUp(studioId);
  assert.equal((await msgs(po.id)).length, 1);
  // A day later: a reminder. Two days later: a call, with a task for somebody.
  await older(m[0].id, 1); await desk.followUp(studioId);
  m = await msgs(po.id);
  assert.deepEqual(m.map((x) => x.key.split(":").pop()), ["0", "1"]);
  await desk.wasSent(boss, m[1].id); await older(m[1].id, 1); await desk.followUp(studioId);
  m = await msgs(po.id);
  assert.equal(m[2].way, "call");
  const todo = () => db.select().from(tasks).where(and(eq(tasks.studioId, studioId), like(tasks.autoKey, "supply:%"), isNull(tasks.doneAt)));
  assert.match((await todo())[0].title, /^Call Sample Doors about PO-/);
  await assert.rejects(desk.called(boss, m[2].id, "day", null), /Choose the day/);
  await assert.rejects(desk.called(boss, m[2].id, "day", addDays(D, -1)), /already passed/);
  await desk.called(boss, m[2].id, "day", addDays(D, 1));
  const now = await poOf(po.id);
  assert.deepEqual([now.status, now.promisedOn, now.acknowledgedBy], ["acknowledged", addDays(D, 1), "Omar"]);
  await desk.followUp(studioId);
  assert.equal((await todo()).length, 0);
  // They just gave that day, so it counts as sure and isn't asked again.
  const facts = (await desk.openFacts(studioId)).find((o) => o.id === po.id)!;
  assert.equal(facts.sureFor, addDays(D, 1));
  assert.ok(!(await msgs(po.id)).some((x) => x.state === "ready" && x.kind === "tomorrow"));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.id, po.id));
});
it("checks the day before, on the supplier's own page", async () => {
  const day = addDays(D, 1), po = await put({ status: "acknowledged", sentAt: new Date(Date.now() - 12 * 86_400_000), promisedOn: day, progress: "ready", acknowledgedAt: new Date(Date.now() - 11 * 86_400_000) });
  await desk.followUp(studioId);
  const [m] = await msgs(po.id);
  assert.equal(m.kind, "tomorrow");
  await desk.wasSent(boss, m.id);
  assert.deepEqual(await desk.asksIfComing(await poOf(po.id)), { due: day, said: false });
  await desk.comesByToken(po.token!);
  assert.equal((await desk.asksIfComing(await poOf(po.id)))?.said, true);
  assert.equal((await msgs(po.id))[0].state, "done");
  // Another day starts it all again.
  await progressByToken(po.token!, { progress: "ready", promisedOn: addDays(D, 2), note: null });
  assert.equal((await desk.openFacts(studioId)).find((o) => o.id === po.id)!.sureFor, null);
  await db.delete(purchaseOrders).where(eq(purchaseOrders.id, po.id));
});
it("uses a pasted answer only once a person agrees, and tells when they can't supply", async () => {
  const po = await put({ status: "sent", sentAt: new Date(Date.now() - 86_400_000) });
  await desk.followUp(studioId);
  const [m] = await msgs(po.id); await desk.wasSent(boss, m.id);
  await desk.addReply(boss, m.id, `Yes confirmed ${dayText(addDays(D, 9))}`);
  const d = await desk.desk(studioId, "");
  assert.equal(d.replies[0].read.day, addDays(D, 9));
  assert.equal((await poOf(po.id)).status, "sent");
  await assert.rejects(desk.useReply({ ...boss, studioId: other }, d.replies[0].r.id, { day: addDays(D, 9), progress: null, yes: true }));
  await desk.useReply(boss, d.replies[0].r.id, { day: addDays(D, 9), progress: "in_production", yes: true });
  assert.deepEqual([(await poOf(po.id)).status, (await poOf(po.id)).promisedOn, (await poOf(po.id)).progress], ["acknowledged", addDays(D, 9), "in_production"]);
  await assert.rejects(desk.useReply(boss, d.replies[0].r.id, null), /settled already/);
  const [ev] = await db.select().from(procurementEvents).where(eq(procurementEvents.poId, po.id)).orderBy(desc(procurementEvents.createdAt));
  assert.match(ev.body, /Omar confirmed .* on WhatsApp/);
  await db.insert(supplierMessages).values({ studioId, supplierId: sup.id, poId: po.id, key: `halfway:${po.id}:9`, kind: "halfway", way: "call" });
  const call = (await msgs(po.id)).find((x) => x.way === "call")!;
  await desk.called(boss, call.id, "cannot", null);
  const [t] = await db.select().from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.autoKey, `buy-again:${po.id}`)));
  assert.match(t.title, /^Find another supplier/);
  await db.delete(purchaseOrders).where(eq(purchaseOrders.id, po.id));
});
it("asks for time to pay, and knows the marketplace price", async () => {
  const [rfq] = await db.insert(rfqs).values({ studioId, leadId, number: "RFQ-T", title: "Doors", dueOn: addDays(D, 5), createdById: boss.userId } as typeof rfqs.$inferInsert).returning();
  const [thing] = await db.insert(procurementItems).values({ studioId, leadId, name: "Oak doors", trade: "joinery", unit: "nr", quantity: 5000 }).returning();
  const [line] = await db.insert(rfqItems).values({ rfqId: rfq.id, itemId: thing.id, name: "Oak doors", unit: "nr", quantity: 5000 }).returning();
  const [q] = await db.insert(rfqQuotes).values({ rfqId: rfq.id, supplierId: sup.id, token: `${tag}-q-long-enough`, status: "quoted", paymentTerms: "Cash", submittedAt: new Date() } as typeof rfqQuotes.$inferInsert).returning();
  await db.insert(rfqQuoteLines).values({ quoteId: q.id, rfqItemId: line.id, rateFils: 100_000 } as typeof rfqQuoteLines.$inferInsert);
  const [shop] = await db.insert(shops).values({ name: "Door shop", slug: tag, status: "live", ownerId: boss.userId, contactName: "Lina", phone: "+971500000002", email: "shop@example.test", licenceNo: "1", licenceExpiry: "2099-01-01", areas: ["Dubai"], payBy: [] }).returning();
  await db.insert(listings).values({ shopId: shop.id, code: "OAK", category: "Doors", name: "Oak Doors", unit: "nr", priceFils: 95_000 });
  const a = await analyse(studioId, rfq.id);
  assert.deepEqual(a!.terms.map((x) => [x.days, x.now, x.why]), [[30, 0, "before"]]);
  assert.match(JSON.stringify(a!.asks), /marketplace ask/);
  await askSuppliers(boss, rfq.id, [], [{ quoteId: q.id, days: 30 }]);
  await desk.followUp(studioId);
  const about = () => db.select().from(supplierMessages).where(eq(supplierMessages.quoteId, q.id));
  assert.equal((await about())[0].kind, "better");
  await desk.wasSent(boss, (await about())[0].id);
  const text = (await desk.desk(studioId, "https://x")).waiting.find((x) => x.m.quoteId === q.id)!.text;
  assert.match(text, /30 days to pay/); assert.doesNotMatch(text, /Villa|Noor|100/);
  await answerTerms(q.token!, true);
  await assert.rejects(answerTerms(q.token!, true), /answered already/);
  assert.equal((await db.select().from(rfqQuotes).where(eq(rfqQuotes.id, q.id)))[0].paymentTerms, "30 days from delivery");
  await desk.followUp(studioId);
  assert.equal((await about())[0].state, "done");
});
it("sends by itself only where that was agreed, once, and hears the answers", async () => {
  const got: { url: string; auth: string | undefined; body: { to: string; type: string; template?: { components: { parameters: { text: string }[] }[] } } }[] = [];
  let refuse = false;
  const srv = createServer((req, res) => { let b = ""; req.on("data", (c) => (b += c)).on("end", () => { got.push({ url: req.url!, auth: req.headers.authorization, body: JSON.parse(b) }); res.writeHead(refuse ? 400 : 200, { "Content-Type": "application/json" }).end(JSON.stringify(refuse ? { error: { code: 131026 } } : { messages: [{ id: `wamid.${tag}.${got.length}` }] })); }); });
  await new Promise<void>((r) => srv.listen(0, r));
  const keep = { ...process.env };
  Object.assign(process.env, { WHATSAPP_API_URL: `http://127.0.0.1:${(srv.address() as { port: number }).port}`, WHATSAPP_TOKEN: "t", WHATSAPP_PHONE_ID: "555", WHATSAPP_TEMPLATE: "order_update", WHATSAPP_APP_SECRET: "s3cret", WHATSAPP_VERIFY_TOKEN: "word", WHATSAPP_STUDIO_ID: other, RAILWAY_PUBLIC_DOMAIN: "fitwise.example" });
  const noon = new Date("2027-01-04T08:00:00Z");
  try {
    const po = await put(); await desk.followUp(studioId);
    // Another studio's number, a supplier who didn't agree, the switch off, or the night: nothing goes out.
    assert.equal(await desk.sendOwn(studioId, true, noon), 0);
    process.env.WHATSAPP_STUDIO_ID = studioId;
    assert.equal(await desk.sendOwn(studioId, true, noon), 0);
    await db.update(suppliers).set({ whatsapp: true }).where(eq(suppliers.id, sup.id));
    assert.equal(await desk.sendOwn(studioId, false, noon), 0);
    assert.equal(await desk.sendOwn(studioId, true, new Date("2027-01-04T20:00:00Z")), 0);
    assert.equal(got.length, 0);
    await Promise.all([desk.sendOwn(studioId, true, noon), desk.sendOwn(studioId, true, noon)]);
    assert.equal(got.length, 1);
    assert.deepEqual([got[0].url, got[0].auth, got[0].body.to, got[0].body.type], ["/555/messages", "Bearer t", "971501234567", "template"]);
    assert.match(got[0].body.template!.components[0].parameters[3].text, /^https:\/\/fitwise\.example\/po\//);
    assert.equal((await poOf(po.id)).status, "sent");
    const [m] = await msgs(po.id);
    assert.deepEqual([m.state, m.auto, m.waId], ["sent", true, `wamid.${tag}.1`]);

    const post = (value: object, secret = "s3cret") => { const raw = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: "555" }, ...value } }] }] }); return POST(new Request("http://x/api/whatsapp", { method: "POST", body: raw, headers: { "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}` } })); };
    const hello = { messages: [{ id: `in.${tag}`, from: "971501234567", type: "text", text: { body: "Confirmed, tomorrow" } }], statuses: [{ id: m.waId, status: "read" }] };
    assert.equal((await post(hello, "wrong")).status, 403);
    assert.equal((await post(hello)).status, 200); assert.equal((await post(hello)).status, 200);
    await post({ messages: [{ id: `stranger.${tag}`, from: "971509999999", type: "text", text: { body: "hi" } }] });
    const replies = await db.select().from(supplierReplies).where(and(eq(supplierReplies.studioId, studioId), isNull(supplierReplies.doneAt)));
    assert.deepEqual(replies.map((r) => [r.poId, r.text]), [[po.id, "Confirmed, tomorrow"]]);
    assert.ok((await msgs(po.id))[0].readAt);
    // Nothing changes until a person has read it.
    assert.equal((await poOf(po.id)).status, "sent");

    // They wrote today, so plain words may be sent. A refusal is shown and never repeated by itself.
    refuse = true; await older(m.id, 1); await desk.followUp(studioId); await desk.sendOwn(studioId, true, noon);
    assert.equal(got[1].body.type, "text");
    const bad = (await msgs(po.id))[1];
    assert.equal(bad.state, "failed");
    await desk.sendOwn(studioId, true, noon);
    assert.equal(got.length, 2);
    assert.ok((await desk.desk(studioId, "")).toSend.some((x) => x.m.id === bad.id && x.m.note));
    assert.equal((await GET(new Request("http://x/api/whatsapp?hub.mode=subscribe&hub.verify_token=word&hub.challenge=42"))).status, 200);
    assert.equal((await GET(new Request("http://x/api/whatsapp?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=42"))).status, 403);
  } finally {
    for (const k of Object.keys(process.env)) if (!(k in keep)) delete process.env[k];
    srv.close();
  }
});
