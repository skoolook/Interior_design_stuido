/** What a studio with a turnover of hundreds of millions leans on: large contracts, large lists, and more than one yes. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { inArray as among } from "@/db/among";
import { clientPayments, clients, leads, memberships, notifications, products, siteChanges, stockMoves, supplierInvoices, clientReceipts, tasks, poLines, procurementItems, procurementProjects, purchaseOrders, quotations, studioSettings, studios, suppliers, timeOff, users, type Role } from "@/db/schema";
import type { StudioContext } from "@/lib/auth";
import { speaksForOwner } from "@/lib/authority";
import { analyse, analyseAll } from "@/lib/bargain-service";
import * as pay from "@/lib/client-money";
import { ideasOf } from "@/lib/idea-service";
import { addDays, today } from "@/lib/procurement";
import { getRfq, getRfqs, listSuppliers } from "@/lib/procurement-data";
import { priceBook } from "@/lib/procurement-data";
import * as svc from "@/lib/procurement-service";
import { hourNow } from "@/lib/today";
import { listOff } from "@/lib/time-off-service";
import { quoteTotals } from "@/lib/quotes";
import * as flow from "@/lib/studio-service";
import * as flowData from "@/lib/studio-data";
import * as site from "@/lib/site-service";
import { giveLead } from "@/lib/lead-service";


const tag = `big-${Date.now()}`, D = today(), U = {} as Record<"owner" | "sales_manager" | "second" | "buyer" | "accountant" | "salesperson" | "estimator", svc.Actor>;
let S: typeof studios.$inferSelect, client = "";
const ctx = (a: svc.Actor) => ({ studio: S, role: a.role, user: { id: a.userId, name: a.name, email: "x@example.test" }, studios: [] }) as unknown as StudioContext;
const set = (v: Partial<typeof studioSettings.$inferInsert>) => db.update(studioSettings).set(v).where(eq(studioSettings.studioId, S.id));
const orderOf = async (id: string) => (await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)))[0];
const quoteOf = async (id: string) => (await db.select().from(quotations).where(eq(quotations.id, id)))[0];
const lead = async (title: string, stage: "design" | "won" = "design") => {
  const [l] = await db.insert(leads).values({ studioId: S.id, clientId: client, title, projectType: "office", stage, ownerId: U.salesperson.userId, ...(stage === "won" && { wonValueAed: 5_000_000 }) }).returning();
  if (stage === "won") await db.insert(procurementProjects).values({ leadId: l.id, studioId: S.id, budgetFils: 5_000_000_00 });
  return l;
};
const vendor = async (name: string) => (await db.insert(suppliers).values({ studioId: S.id, name, trades: ["flooring"], status: "active" }).returning())[0].id;
/** An order of one line, submitted. */
async function order(leadId: string, supplierId: string, aed: number, by = U.buyer) {
  const name = `Stone ${crypto.randomUUID().slice(0, 8)}`;
  await svc.addItems(U.buyer, leadId, [{ name, quantity: 1, unit: "lot", trade: "flooring", room: null, spec: "60 x 60 cm, 10 mm, matt, R10", budgetRateFils: aed * 100, requiredOn: null, leadTimeDays: null, wastagePct: 0 }]);
  const [i] = await db.select().from(procurementItems).where(eq(procurementItems.name, name));
  const id = await svc.createDirectPo(U.buyer, leadId, supplierId, [i.id]);
  await db.update(purchaseOrders).set({ expectedOn: addDays(D, 20) }).where(eq(purchaseOrders.id, id));
  await svc.submitPo(by, id);
  return id;
}
before(async () => {
  [S] = await db.insert(studios).values({ name: tag, trn: "100000000000003", paymentTerms: "20% advance, 70% on progress, 10% on handover" }).returning();
  await db.insert(studioSettings).values({ studioId: S.id });
  for (const k of ["owner", "sales_manager", "second", "buyer", "accountant", "salesperson", "estimator"] as const) {
    const role: Role = k === "second" ? "sales_manager" : k;
    const [u] = await db.insert(users).values({ name: k, email: `${tag}-${k}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[k] = { studioId: S.id, userId: u.id, name: k, role };
  }
  client = (await db.insert(clients).values({ studioId: S.id, name: "Tower" }).returning())[0].id;
});
after(async () => {
  await db.delete(studios).where(eq(studios.id, S.id));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("carries a contract of 800 lines to the last fil", async () => {
  const l = await lead("Tower fit-out");
  const id = await flow.requestQuote(U.salesperson, l.id, { brief: null, neededOn: null });
  const lines = Array.from({ length: 800 }, (_, n) => ({ productId: null, name: `Line ${n}`, spec: null, trade: "flooring" as const, room: `Floor ${n % 20}`, unit: "sqm", quantity: 10 + (n % 7) * 1.25, costFils: 300_007 + n * 13, priceFils: 420_011 + n * 17, labour: n % 5 === 0, optional: false }));
  await flow.saveQuote(U.estimator, id, (await quoteOf(id)).updatedAt.toISOString(), { discountPct: 0, validUntil: null, paymentTerms: S.paymentTerms, notes: null, lines: lines as never });
  const q = await quoteOf(id), sum = quoteTotals(q, lines as never);
  assert.ok(sum.netFils > 45_000_000_00, `a contract above 45 million, not ${sum.netFils / 100}`);
  assert.equal(await flow.submitQuote(U.estimator, id), "ready");
  await flow.sendQuote(U.salesperson, id);
  await flow.answerQuote(q.token, { accept: true, name: "Client", reason: null, seenFils: sum.totalFils });
  const stages = await db.select().from(clientPayments).where(eq(clientPayments.leadId, l.id)).orderBy(asc(clientPayments.position));
  assert.equal(stages.reduce((s, p) => s + p.netFils, 0), sum.netFils, "the stages add up to the contract");
  assert.ok(Math.abs(stages.reduce((s, p) => s + p.vatFils, 0) - sum.vatFils) <= stages.length, "VAT within a fil for each stage");
  const items = await db.select().from(procurementItems).where(eq(procurementItems.leadId, l.id));
  assert.equal(items.length, 640, "everything that isn't work is on the buying list");
  await pay.invoicePayment(U.accountant, stages[0].id);
  // Everything from one supplier: one order of 640 lines.
  const po = await svc.createDirectPo(U.buyer, l.id, await vendor("All in one"), items.map((i) => i.id));
  const bought = await db.select().from(poLines).where(eq(poLines.poId, po));
  assert.equal(bought.length, 640);
  assert.equal((await orderOf(po)).netFils, sum.materialsFils, "the order is what was planned to be spent");
});

it("asks for one yes until the owner sets an amount", async () => {
  const l = await lead("One yes", "won"), id = await order(l.id, await vendor("A"), 900_000);
  assert.equal((await orderOf(id)).ownerSays, false);
  assert.equal(await svc.decidePo(U.sales_manager, id, true, null), "approved");
});

it("lets a manager check a large order, and the owner approve it", async () => {
  await set({ ownerOrderAed: 250_000 });
  const l = await lead("Two yeses", "won"), v = await vendor("B");
  const small = await order(l.id, v, 100_000), id = await order(l.id, await vendor("C"), 250_001);
  assert.equal((await orderOf(small)).ownerSays, false);
  let o = await orderOf(id);
  assert.deepEqual([o.status, o.ownerSays], ["pending_approval", true]);
  assert.ok(o.approvalReasons.some((r) => /the owner has to say yes/.test(r)));
  const seen = async (a: svc.Actor) => (await ideasOf(ctx(a))).some((i) => i.key.startsWith(`idea:po:${id}`));
  assert.deepEqual([await seen(U.sales_manager), await seen(U.owner)], [true, true]);
  assert.equal(await svc.decidePo(U.sales_manager, id, true, "Price is good"), "checked");
  o = await orderOf(id);
  assert.deepEqual([o.status, o.checkedById], ["pending_approval", U.sales_manager.userId]);
  assert.deepEqual([await seen(U.sales_manager), await seen(U.second), await seen(U.owner)], [false, false, true], "it leaves the managers' lists");
  await assert.rejects(svc.decidePo(U.second, id, true, null), /waits for the owner/, "two managers aren't an owner");
  await assert.rejects(svc.markPoSent(U.buyer, id), /approved order/);
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, U.owner.userId))).some((n) => n.href === `/procurement/orders/${id}`));
  assert.equal(await svc.decidePo(U.owner, id, true, null), "approved");
  // Sent back, it starts over.
  const back = await order(l.id, await vendor("D"), 400_000);
  await svc.decidePo(U.sales_manager, back, true, null);
  assert.equal(await svc.decidePo(U.owner, back, false, "Ask for less"), "back");
  o = await orderOf(back);
  assert.deepEqual([o.status, o.ownerSays, o.checkedById], ["draft", false, null]);
  // A purchase in pieces is still a large purchase.
  await svc.decidePo(U.sales_manager, small, true, null);
  assert.equal((await orderOf(await order(l.id, v, 160_000))).ownerSays, true);
});

it("lets someone stand in for the owner, for as long as was said", async () => {
  await set({ ownerOrderAed: 250_000, standInId: U.second.userId, standInUntil: D });
  const l = await lead("Owner away", "won"), id = await order(l.id, await vendor("E"), 300_000);
  assert.equal(await svc.decidePo(U.second, id, true, null), "approved");
  await set({ standInUntil: addDays(D, -1) });
  assert.equal(await svc.decidePo(U.second, await order(l.id, await vendor("F"), 300_000), true, null), "checked");
  const who = { id: U.buyer.userId, role: "buyer" as Role };
  assert.equal(speaksForOwner({ standInId: who.id, standInUntil: D }, who), false, "a buyer can't, whatever the settings say");
  // What the owner orders needs someone else. With no other owner, that is a manager.
  const own = await order(l.id, await vendor("G"), 300_000, U.owner);
  await assert.rejects(svc.decidePo(U.owner, own, true, null), /another manager/);
  assert.equal(await svc.decidePo(U.sales_manager, own, true, null), "approved");
  await set({ standInId: null, standInUntil: null });
});

it("holds a large quotation for the owner", async () => {
  await set({ ownerQuoteAed: 1_000_000 });
  const priced = async (title: string, aed: number, by: svc.Actor) => {
    const l = await lead(title), id = await flow.requestQuote(U.salesperson, l.id, { brief: null, neededOn: null });
    await flow.saveQuote(U.estimator, id, (await quoteOf(id)).updatedAt.toISOString(), { discountPct: 0, validUntil: null, paymentTerms: null, notes: null, lines: [{ productId: null, name: "All", spec: null, trade: "flooring", room: null, unit: "lot", quantity: 1, costFils: aed * 50, priceFils: aed * 100, labour: false, optional: false }] as never });
    return { id, said: await flow.submitQuote(by, id) };
  };
  assert.equal((await priced("Small", 1_000_000, U.estimator)).said, "ready");
  const big = await priced("Large", 1_000_001, U.estimator);
  assert.equal(big.said, "owner");
  await assert.rejects(flow.reviewQuote(U.sales_manager, big.id, true, null), /owner/);
  await assert.rejects(flow.sendQuote(U.salesperson, big.id), /isn't ready/);
  await flow.reviewQuote(U.owner, big.id, true, null);
  assert.equal((await quoteOf(big.id)).status, "ready");
  assert.equal((await priced("Owner's own", 2_000_000, U.owner)).said, "ready");
});

it("reads many requests at once as it reads one", async () => {
  const l = await lead("Quotes", "won"), ids: string[] = [], vs = [await vendor("H"), await vendor("I")];
  for (let n = 0; n < 3; n++) {
    await svc.addItems(U.buyer, l.id, [{ name: `Tile ${n}`, quantity: 5, unit: "sqm", trade: "flooring", room: null, spec: "60 x 60 cm", budgetRateFils: 9_000, requiredOn: null, leadTimeDays: null, wastagePct: 0 }]);
    const [i] = await db.select().from(procurementItems).where(eq(procurementItems.name, `Tile ${n}`));
    ids.push(await svc.createRfq(U.buyer, l.id, { title: `R${n}`, dueOn: addDays(D, 5), notes: null, itemIds: [i.id], supplierIds: vs } as never));
  }
  assert.deepEqual([...(await getRfqs(S.id, ids)).keys()].sort(), [...ids].sort());
  const all = await analyseAll(S.id, ids, { book: await priceBook(S.id), scored: await listSuppliers(S.id) });
  for (const id of ids) {
    const one = await getRfq(S.id, id);
    assert.deepEqual((await getRfqs(S.id, [id])).get(id), one);
    assert.deepEqual(all.get(id), await analyse(S.id, id));
  }
});

it("finds rows by a long list of ids", async () => {
  const mine = (await db.select({ id: leads.id }).from(leads).where(eq(leads.studioId, S.id))).map((r) => r.id);
  const many = [...mine, ...Array.from({ length: 70_000 }, () => crypto.randomUUID())];
  assert.equal((await db.select({ id: leads.id }).from(leads).where(among(leads.id, many))).length, mine.length, "more than PostgreSQL takes one by one");
  assert.equal((await db.select({ id: leads.id }).from(leads).where(among(leads.id, []))).length, 0);
});

it("never drops the newest request for time off", async () => {
  const at = Date.now() - 86_400_000 * 900;
  await db.insert(timeOff).values(Array.from({ length: 700 }, (_, n) => ({ studioId: S.id, userId: U.buyer.userId, kind: "annual", fromOn: today(new Date(at + n * 86_400_000)), toOn: today(new Date(at + n * 86_400_000)), status: "approved" })) as never);
  await db.insert(timeOff).values({ studioId: S.id, userId: U.estimator.userId, kind: "annual", fromOn: addDays(D, 3), toOn: addDays(D, 4), status: "asked" } as never);
  assert.equal((await listOff(ctx(U.owner))).filter((x) => x.status === "asked").length, 1);
});

it("keeps Dubai's day and hour", () => {
  assert.equal(today(new Date("2027-01-01T20:30:00Z")), "2027-01-02");
  assert.equal(today(new Date("2027-01-01T19:59:00Z")), "2027-01-01");
  assert.equal(hourNow(new Date("2027-01-01T20:30:00Z")), 0);
});

it("counts orders that wait side by side as one purchase", async () => {
  await set({ ownerOrderAed: 250_000 });
  const l = await lead("Two halves", "won"), v = await vendor("Halves");
  const a = await order(l.id, v, 200_000), b = await order(l.id, v, 200_000);
  assert.deepEqual([(await orderOf(a)).ownerSays, (await orderOf(b)).ownerSays], [false, true]);
  await svc.decidePo(U.sales_manager, a, true, null);
  assert.equal(await svc.decidePo(U.sales_manager, b, true, null), "checked");
});

it("holds a large change on site for the owner, also in pieces", async () => {
  await set({ ownerQuoteAed: 1_000_000 });
  const l = await lead("Site", "won"), pm = { ...U.sales_manager };
  const make = async (title: string, aed: number) => {
    await site.saveChange(pm, l.id, null, { title, reason: null, netFils: aed * 100, costFils: Math.floor(aed / 2) * 100, extraDays: 0 } as site.ChangeInput);
    return (await db.select().from(siteChanges).where(eq(siteChanges.title, title)))[0].id;
  };
  const status = async (id: string) => (await db.select().from(siteChanges).where(eq(siteChanges.id, id)))[0].status;
  const big = await make(`${tag} lobby`, 1_000_001);
  assert.equal(await site.sendChange(pm, big), "asked");
  assert.equal(await site.sendChange(pm, big), "asked");
  assert.equal(await status(big), "draft", "the client sees nothing");
  assert.equal((await db.select().from(notifications).where(eq(notifications.title, `A change waits for your yes: ${tag} lobby`))).length, 1, "the owner is told once");
  assert.equal(await site.sendChange(U.owner, big), "sent");
  assert.equal(await site.sendChange(pm, await make(`${tag} one`, 600_000)), "sent", "what the owner sent doesn't count against others");
  assert.equal(await site.sendChange(pm, await make(`${tag} two`, 600_000)), "asked");
  await set({ ownerQuoteAed: null });
  assert.equal(await site.sendChange(pm, await make(`${tag} three`, 3_000_000)), "sent");
});

it("tells the new salesperson to say hello when a quotation is out", async () => {
  const l = await lead("Handed on");
  await db.update(leads).set({ stage: "negotiation" }).where(eq(leads.id, l.id));
  await giveLead(U.owner, l.id, U.second.userId);
  assert.ok((await db.select().from(tasks).where(eq(tasks.leadId, l.id))).some((t) => t.autoKey?.startsWith("intro:") && t.assigneeId === U.second.userId));
});

/** Many people at the same moment: how many got through, and why the others didn't. */
const rush = async (n: number, run: (i: number) => Promise<unknown>) => {
  const all = await Promise.allSettled(Array.from({ length: n }, (_, i) => run(i)));
  const bad = all.flatMap((r) => (r.status === "rejected" && (r.reason as Error).name !== "ProcurementError" && !(r.reason instanceof svc.ProcurementError) ? [String(r.reason)] : []));
  assert.deepEqual(bad, [], "a plain answer, never a fault");
  return all.filter((r) => r.status === "fulfilled").length;
};
it("does everything once when many people press at the same moment", async () => {
  await set({ ownerOrderAed: 250_000, ownerQuoteAed: null });
  const l = await lead("Rush", "won"), v = await vendor("Rush");
  const id = await order(l.id, v, 200_000);
  assert.equal(await rush(12, (i) => svc.decidePo(i % 2 ? U.second : U.sales_manager, id, true, null)), 1);
  assert.equal(await rush(12, () => svc.markPoSent(U.buyer, id)), 1);
  // One bill, entered twelve times, and paid by twelve.
  const [line] = await db.select().from(poLines).where(eq(poLines.poId, id));
  assert.equal(await rush(12, () => svc.recordReceipt(U.buyer, id, { receivedOn: D, deliveryNoteNo: "DN-1", note: null, lines: { [line.id]: { accepted: 1, rejected: 0, rejectReason: null } } })), 1, "goods come in once");
  assert.equal(await rush(12, () => svc.addInvoice(U.buyer, id, { invoiceNo: "R-1", invoicedOn: D, dueOn: null, netFils: 200_000_00, vatFils: 10_000_00 })), 1);
  const [bill] = await db.select().from(supplierInvoices).where(eq(supplierInvoices.poId, id));
  if (bill.status === "pending") assert.equal(await rush(12, () => svc.decideInvoice(U.sales_manager, bill.id, true, "Right")), 1);
  assert.equal(await rush(12, () => svc.payInvoice(U.accountant, bill.id, { paidOn: D, paymentRef: "T1" })), 1);
  // The client pays in parts: never more than was asked for.
  await pay.savePayment(U.accountant, l.id, null, { name: "Rush stage", netFils: 1_000_00, vatPct: 0, dueOn: D } as Parameters<typeof pay.savePayment>[3]);
  const [stage] = await db.select().from(clientPayments).where(eq(clientPayments.leadId, l.id));
  assert.equal(await rush(12, () => pay.invoicePayment(U.accountant, stage.id)), 1);
  assert.equal(await rush(12, () => pay.receivePayment(U.accountant, stage.id, { paidOn: D, paymentRef: "P", fils: 300_00 })), 3);
  const got = await db.select().from(clientReceipts).where(eq(clientReceipts.paymentId, stage.id));
  assert.equal(got.reduce((s, r) => s + r.fils, 0), 900_00);
  // Twelve take 3 of the 20 in the store.
  const [p] = await db.insert(products).values({ studioId: S.id, name: `${tag} tile`, trade: "flooring", unit: "sqm", costFils: 100, priceFils: 200, code: "RUSH" }).returning();
  await flow.moveStock(U.buyer, p.id, { kind: "in", quantity: 20, leadId: null, note: null });
  assert.equal(await rush(12, () => flow.moveStock(U.buyer, p.id, { kind: "out", quantity: 3, leadId: null, note: null })), 6);
  assert.equal((await db.select().from(stockMoves).where(eq(stockMoves.productId, p.id))).reduce((s, m) => s + m.quantity, 0), 2);
  // Quotation numbers and order numbers never repeat.
  const more = await Promise.all(Array.from({ length: 10 }, (_, i) => lead(`Rush ${i}`, i % 2 ? "won" : "design")));
  assert.equal(await rush(10, async (i) => (i % 2 ? order(more[i].id, v, 1_000) : flow.requestQuote(U.salesperson, more[i].id, { brief: null, neededOn: null }))), 10);
  const orders = await db.select({ no: purchaseOrders.number }).from(purchaseOrders).where(eq(purchaseOrders.studioId, S.id));
  assert.equal(new Set(orders.map((o) => o.no)).size, orders.length);
});

it("shows every open task, however much was finished this week", async () => {
  const l = await lead("Tasks"), old = addDays(D, -30);
  // Finished ones that were due long ago used to come first, and pushed open work out.
  await db.insert(tasks).values(Array.from({ length: 7_000 }, (_, n) => ({ studioId: S.id, title: `Done ${n}`, assigneeId: U.buyer.userId, createdById: U.owner.userId, leadId: l.id, dueOn: old, doneAt: new Date() })));
  for (let i = 0; i < 2; i++) await db.insert(tasks).values(Array.from({ length: 7_000 }, (_, n) => ({ studioId: S.id, title: `Done too ${i} ${n}`, assigneeId: U.buyer.userId, createdById: U.owner.userId, leadId: l.id, dueOn: old, doneAt: new Date() })));
  await db.insert(tasks).values({ studioId: S.id, title: "Still open", assigneeId: U.buyer.userId, createdById: U.owner.userId, leadId: l.id, dueOn: D });
  assert.ok((await flowData.listTasks(ctx(U.owner))).some((t) => t.title === "Still open"));
  const open = await flowData.listTasks(ctx(U.owner), { open: true });
  assert.ok(open.some((t) => t.title === "Still open") && open.every((t) => !t.doneAt));
});

it("adds up many jobs at once as it does one by one", async () => {
  const won = (await db.select({ id: leads.id }).from(leads).where(eq(leads.studioId, S.id))).map((l) => l.id);
  const all = await svc.committedByJob(db, won);
  for (const id of won) assert.equal(all.get(id), await svc.committedNet(db, id));
  assert.ok([...all.values()].some((v) => v > 0));
});
