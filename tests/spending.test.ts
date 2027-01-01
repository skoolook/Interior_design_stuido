/** Money spent without an order: who may note, see, approve and pay back, and what it does to profit, VAT and the journal. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clients, expenses, leads, memberships, notifications, procurementProjects, studios, users } from "@/db/schema";
import { getJournal } from "@/lib/accounts-data";
import { understand, type Who } from "@/lib/ask";
import type { StudioContext } from "@/lib/auth";
import * as svc from "@/lib/expense-service";
import { kindOf, splitVat, twin } from "@/lib/expenses";
import { ideasOf } from "@/lib/idea-service";
import { addDays, today } from "@/lib/procurement";
import { forecastJobs, getOverview } from "@/lib/procurement-data";
import type { Actor } from "@/lib/procurement-service";
import { forecastJob } from "@/lib/profit";

const tag = `sp-${Date.now()}`, D = today(), JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const U: Record<string, Actor> = {};
let S: typeof studios.$inferSelect, B: typeof studios.$inferSelect, job = "", other = "";
const ctx = (n: string) => ({ studio: S, role: U[n].role, user: { id: U[n].userId, name: n, email: `${tag}-${n}@example.test` }, studios: [] }) as unknown as StudioContext;
const one = (more: Partial<svc.ExpenseInput> = {}): svc.ExpenseInput => ({ leadId: job, kind: "transport", what: "Taxi", paidTo: null, spentOn: D, grossFils: 10_500, taxInvoice: false, ownPocket: true, receipt: null, ...more });
const get = async (id: string) => (await db.select().from(expenses).where(eq(expenses.id, id)))[0];
before(async () => {
  [S, B] = await db.insert(studios).values([{ name: tag }, { name: `${tag}b` }]).returning();
  for (const [n, role] of [["olga", "owner"], ["max", "sales_manager"], ["acc", "accountant"], ["pia", "project_manager"], ["sam", "salesperson"], ["site", "surveyor"], ["part", "partner"]] as const) {
    const [u] = await db.insert(users).values({ name: n, email: `${tag}-${n}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[n] = { studioId: S.id, userId: u.id, name: n, role };
  }
  const lead = async (studioId: string, title: string) => {
    const [c] = await db.insert(clients).values({ studioId, name: title }).returning();
    return (await db.insert(leads).values({ studioId, clientId: c.id, title, projectType: "office", stage: "won", wonValueAed: 10_000 } as never).returning())[0].id;
  };
  job = await lead(S.id, "Zebra Tower");
  other = await lead(B.id, "Elsewhere");
  await db.insert(procurementProjects).values({ leadId: job, studioId: S.id, budgetFils: 500_000, otherCostsFils: 20_000 });
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, B.id]));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("knows what kind of spending it is, takes the VAT out, and spots a receipt handed in twice", () => {
  for (const [w, k] of [["Taxi to the site", "transport"], ["Two extra men for a day", "labour"], ["NOC fee", "permits"], ["Screws and glue", "materials"], ["Scaffold rent", "tools"], ["Lunch with the client", "food"], ["Something", "other"]]) assert.equal(kindOf(w), k, w);
  assert.deepEqual(splitVat(10_500, true), { netFils: 10_000, vatFils: 500 });
  assert.deepEqual(splitVat(10_500, false), { netFils: 10_500, vatFils: 0 });
  const a = { id: "a", grossFils: 5, spentOn: "2027-01-01", what: "x", by: "p", status: "pending" };
  assert.equal(twin(a, [a, { ...a, id: "b", spentOn: "2027-01-04" }])?.id, "b");
  assert.equal(twin(a, [a, { ...a, id: "b", spentOn: "2027-01-05" }, { ...a, id: "c", status: "rejected" }, { ...a, id: "d", grossFils: 6 }]), null);
});
it("understands spending said out loud, and leaves other sentences alone", () => {
  const who: Who = { me: "me", sells: true, clock: "10:00", people: [{ id: "me", name: "Sara" }], leads: [{ id: "1", client: "Meadow Villa", title: "Meadow Villa, kitchen", stage: "won" }] };
  const say = (s: string) => { const r = understand(s, "2027-01-04", who) as Record<string, unknown>; return r.do === "spent" ? [r.fils, r.what, (r.lead as { leadId: string } | null)?.leadId ?? null] : r.do; };
  assert.deepEqual(say("I paid 120 for parking at Meadow Villa"), [12_000, "Parking", "1"]);
  assert.deepEqual(say("I just paid AED 1,250.50 for two extra men"), [125_050, "Two extra men", null]);
  assert.deepEqual(say("we spent 80 dirhams on screws"), [8_000, "Screws", null]);
  for (const s of ["I spent 3 hours on the drawings", "What did we pay for marble?", "How much has Meadow Villa paid?", "Who hasn't paid?", "Pay the supplier 500 for the tiles tomorrow"]) assert.ok(!Array.isArray(say(s)), s);
});
it("counts what was really spent once it is more than the plan", () => {
  const f = { contractFils: 1_000_000, budgetFils: 500_000, committedFils: 450_000, otherCostsFils: 200_000, minMarginPct: 20, items: [] };
  assert.equal(forecastJob(f).profitFils, 300_000);
  assert.equal(forecastJob({ ...f, spent: { materialsFils: 0, otherFils: 150_000 } }).profitFils, 300_000, "still inside the plan");
  assert.equal(forecastJob({ ...f, spent: { materialsFils: 0, otherFils: 260_000 } }).profitFils, 240_000);
  assert.equal(forecastJob({ ...f, spent: { materialsFils: 80_000, otherFils: 0 } }).profitFils, 270_000, "materials bought for cash come on top of the orders");
});
it("checks what is noted", async () => {
  await assert.rejects(svc.addExpense(U.part, one()), /role/);
  await assert.rejects(svc.addExpense(U.site, one({ leadId: other })), /Job not found/, "another studio's job");
  await assert.rejects(svc.addExpense(U.sam, one()), /Job not found/, "a salesperson only knows their own");
  await assert.rejects(svc.addExpense(U.site, one({ spentOn: addDays(D, 1) })), /future/);
  await assert.rejects(svc.addExpense(U.site, one({ spentOn: "" })), /year ago/);
  await assert.rejects(svc.addExpense(U.site, one({ grossFils: 0 })), /what you paid/);
  await assert.rejects(svc.addExpense(U.site, one({ kind: "constructor" })), /what it was for/);
  await assert.rejects(svc.addExpense(U.site, one({ taxInvoice: true })), /tax invoice/);
  await assert.rejects(svc.addExpense(U.site, one({ receipt: Buffer.from("<script>") })), /photo or a PDF/);
  const sent = { id: crypto.randomUUID(), at: Date.now() } as never;
  assert.ok(await svc.addExpense(U.sam, one({ leadId: null, what: "Coffee" }), sent));
  assert.equal(await svc.addExpense(U.sam, one({ leadId: null, what: "Coffee" }), sent), null, "sent twice, noted once");
});
it("goes from a note to money back, with the right people at each step", async () => {
  const id = (await svc.addExpense(U.pia, one({ kind: "labour", what: "Two men", grossFils: 31_500, receipt: JPG, taxInvoice: true })))!;
  // Told: those who approve. Not the accountant yet.
  const told = await db.select().from(notifications).where(and(eq(notifications.studioId, S.id), eq(notifications.href, `/spending?at=${id}#${id}`)));
  assert.deepEqual(new Set(told.map((n) => n.userId)), new Set([U.olga.userId, U.max.userId]));
  // Seen: by the one who paid and those who approve or pay. Nobody else, and nobody else's receipt.
  const sees = async (n: string) => (await svc.listExpenses(ctx(n))).rows.some((r) => r.id === id);
  for (const [n, yes] of [["pia", true], ["olga", true], ["max", true], ["acc", true], ["site", false], ["sam", false], ["part", false]] as const) {
    assert.equal(await sees(n), yes, n);
    assert.equal(!!(await svc.receiptOf(U[n].userId, id)), yes, `${n}, receipt`);
  }
  for (const n of ["pia", "acc", "site", "sam"]) await assert.rejects(svc.decideExpense(U[n], id, true, null), /role/);
  await assert.rejects(svc.decideExpense({ ...U.olga, studioId: B.id }, id, true, null), /no longer there/);
  await assert.rejects(svc.decideExpense(U.max, id, false, null), /Say why/);
  // The gate: the forecast has it already, the journal and the VAT only once approved.
  const at = async () => forecastJobs(await getOverview(S.id), 20).find((j) => j.leadId === job)!;
  assert.equal((await at()).otherFils, 30_000);
  const year = { from: addDays(D, -300), to: D }, book = async () => (await getJournal(S.id, year)).filter((l) => l.entry.includes("Two men"));
  assert.equal((await book()).length, 0);
  const idea = (await ideasOf(ctx("max"))).find((i) => i.key.startsWith(`idea:spent:${id}`))!;
  await idea.run(U.max);
  await assert.rejects(svc.decideExpense(U.olga, id, false, "no"), /decided/);
  const lines = await book();
  assert.deepEqual(lines.map((l) => [l.code, l.debitFils, l.creditFils]), [["5100", 30_000, 0], ["1300", 1_500, 0], ["2000", 0, 31_500]]);
  await assert.rejects(svc.removeExpense(U.pia, id), /approved already/);
  // Paid back in one go, only the amount that was seen, and only once.
  await assert.rejects(svc.repay(U.pia, U.pia.userId, 31_500, D), /role/);
  await assert.rejects(svc.repay(U.acc, U.pia.userId, 31_499, D), /changed/);
  const both = await Promise.allSettled([1, 2].map(() => svc.repay(U.acc, U.pia.userId, 31_500, D)));
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await get(id)).repaidOn, D);
  const all = await book();
  assert.equal(all.reduce((s, l) => s + l.debitFils - l.creditFils, 0), 0);
  assert.equal(all.filter((l) => l.code === "2000").reduce((s, l) => s + l.debitFils - l.creditFils, 0), 0, "nothing owed any more");
});
it("lets nobody but the owner approve their own", async () => {
  const m = (await svc.addExpense(U.max, one({ what: "Hotel" })))!;
  await assert.rejects(svc.decideExpense(U.max, m, true, null), /Someone else/);
  assert.ok(!(await ideasOf(ctx("max"))).some((i) => i.key.startsWith(`idea:spent:${m}`)));
  await svc.decideExpense(U.olga, m, false, "Not for a job");
  assert.equal((await get(m)).reason, "Not for a job");
  const o = (await svc.addExpense(U.olga, one({ what: "Paint", ownPocket: false })))!;
  assert.equal((await get(o)).status, "approved");
});
it("takes the receipt later, from the person who paid", async () => {
  const id = (await svc.addExpense(U.site, one({ what: "Parking" })))!;
  await assert.rejects(svc.addReceipt(U.pia, id, JPG, true), /Only the person/);
  await svc.addReceipt(U.site, id, JPG, true);
  const e = await get(id);
  assert.deepEqual([e.netFils, e.vatFils, e.receiptType], [10_000, 500, "image/jpeg"]);
  await svc.decideExpense(U.olga, id, true, null);
  await assert.rejects(svc.addReceipt(U.site, id, JPG, false), /already/);
  const late = (await svc.addExpense(U.site, one({ what: "Tape" })))!;
  await assert.rejects(svc.removeExpense(U.pia, late), /Only the person/);
  await svc.removeExpense(U.site, late);
  assert.equal(await get(late), undefined);
});
