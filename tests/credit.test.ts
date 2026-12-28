/** Credit notes: what they do to an invoice, to the money that is owed, and to the VAT. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, asc, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, leads, memberships, studioSettings, studios, tasks, users, type Role } from "@/db/schema";
import { onReduced } from "@/lib/automation-service";
import type { StudioContext } from "@/lib/auth";
import * as pay from "@/lib/client-money";
import * as credit from "@/lib/credit-service";
import { ideasOf } from "@/lib/idea-service";
import { vatByQuarter, type LedgerBill } from "@/lib/ledger";
import { creditDue, creditVat, gotNet, leftOf, mostCredit, owedOf } from "@/lib/owing";
import * as bank from "@/lib/bank-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { priceNow } from "@/lib/site-service";
import { sellers } from "@/lib/team-data";

const tag = `cn-${Date.now()}`, D = today(), U = {} as Record<Role, Actor>;
let S: typeof studios.$inferSelect, B: typeof studios.$inferSelect, client = "";
const ctx = (role: Role) => ({ studio: S, role, user: { id: U[role].userId, name: role, email: "x@example.test" }, studios: [] }) as unknown as StudioContext;
/** A won job of AED 1,000 with everything invoiced: 400, 400, 200. */
async function job() {
  const [l] = await db.insert(leads).values({ studioId: S.id, clientId: client, title: "Villa", projectType: "villa", stage: "won", wonValueAed: 1000, ownerId: U.salesperson.userId } as never).returning();
  await pay.startPayments(U.accountant, l.id);
  const rows = await stages(l.id);
  for (const r of rows) await pay.invoicePayment(U.accountant, r.id);
  return { l, rows };
}
const stages = (id: string) => db.select().from(clientPayments).where(eq(clientPayments.leadId, id)).orderBy(asc(clientPayments.position));
const owedOn = async (id: string) => (await pay.toCollect(S.id)).rows.filter((r) => r.leadId === id).map((r) => r.grossFils).sort((a, b) => b - a);
before(async () => {
  [S, B] = await db.insert(studios).values([{ name: tag, trn: "100000000000003" }, { name: `${tag}b` }]).returning();
  await db.insert(studioSettings).values({ studioId: S.id });
  for (const role of ["owner", "accountant", "salesperson", "project_manager"] as Role[]) {
    const [u] = await db.insert(users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[role] = { studioId: S.id, userId: u.id, name: role, role };
  }
  client = (await db.insert(clients).values({ studioId: S.id, name: "Noor" }).returning())[0].id;
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, B.id]));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("splits the VAT to the last fil, and chooses the invoice", () => {
  const p = { netFils: 333, vatFils: 17, creditNetFils: 0, creditVatFils: 0 };
  let net = 0, vat = 0;
  for (const n of [111, 111, 111]) { const v = creditVat({ ...p, creditNetFils: net, creditVatFils: vat }, n); net += n; vat += v; }
  assert.deepEqual([net, vat], [333, 17]);
  const inv = (id: string, more = {}) => ({ id, netFils: 50_000, vatFils: 2_500, creditNetFils: 0, creditVatFils: 0, invoicedOn: "2027-01-01" as string | null, paidOn: null as string | null, hold: null as number | null, ...more });
  assert.equal(creditDue([inv("a"), inv("b")], 100_000), null);
  const due = creditDue([inv("a", { paidOn: "2027-01-05", invoicedOn: "2027-01-04" }), inv("b")], 70_000)!;
  assert.deepEqual([due.payment.id, due.netFils], ["b", 30_000], "the unpaid one first");
  assert.equal(creditDue([inv("a"), inv("b", { invoicedOn: null })], 70_000), null, "a stage that isn't invoiced can be changed");
  assert.equal(creditDue([inv("a"), inv("b", { invoicedOn: null, hold: 1 })], 70_000)!.payment.id, "a");
  assert.equal(creditDue([inv("a")], 0), null, "no contract value, no claim");
});
it("shows both sides of the VAT by quarter", () => {
  const bill = (invoicedOn: string, vatFils: number, status: LedgerBill["status"] = "approved") => ({ invoiceNo: "1", supplier: "s", job: "", poNumber: "", invoicedOn, paidOn: null, paymentRef: null, netFils: vatFils * 20, vatFils, status });
  const q = vatByQuarter([{ on: "2027-01-31", netFils: 2000, vatFils: 100 }, { on: "2027-04-01", netFils: -400, vatFils: -20 }], [bill("2027-03-31", 30), bill("2027-02-01", 999, "pending"), bill("2027-04-02", 5)]);
  assert.deepEqual(q.map((x) => [x.quarter, x.outVatFils, x.inVatFils, x.dueFils]), [["2027 Q2", -20, 5, -25], ["2027 Q1", 100, 30, 70]]);
});
it("takes a credit off an invoice that isn't paid", async () => {
  const { l, rows } = await job(), [a] = rows;
  const make = (who: Actor, netFils: number, reason = "Less joinery") => credit.creditInvoice(who, a.id, { netFils, reason });
  for (const r of ["salesperson", "project_manager"] as Role[]) await assert.rejects(make(U[r], 100_00), /role/);
  await assert.rejects(make({ ...U.owner, studioId: B.id }, 100_00), /not found/i);
  await assert.rejects(make(U.accountant, 0), /above 0/);
  await assert.rejects(make(U.accountant, 100_00, " "), /what it is for/);
  await assert.rejects(make(U.accountant, 400_01), /more than/);
  const sent = { id: crypto.randomUUID(), at: new Date() };
  const c = (await credit.creditInvoice(U.accountant, a.id, { netFils: 100_00, reason: "Less joinery" }, sent))!;
  assert.equal(await credit.creditInvoice(U.accountant, a.id, { netFils: 100_00, reason: "Less joinery" }, sent), null, "sent twice, made once");
  assert.match(c.number, /^CN-\d{4}$/);
  assert.deepEqual([c.vatFils, c.refund], [5_00, false]);
  assert.deepEqual(await owedOn(l.id), [420_00, 315_00, 210_00]);
  const paper = (await credit.creditByToken(c.token))!;
  assert.equal(paper.p.invoiceNo, (await stages(l.id))[0].invoiceNo);
  assert.equal(await credit.creditByToken("nope"), null);
  await assert.rejects(credit.sendBack(U.accountant, c.id, { on: D, ref: "x" }), /settled/, "nothing was paid, so nothing goes back");
  // Two at once can't take more than there is.
  const both = await Promise.allSettled([1, 2].map(() => make(U.accountant, 200_00)));
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  await make(U.accountant, 100_00);
  assert.equal(leftOf((await stages(l.id))[0]), 0);
  assert.deepEqual(await owedOn(l.id), [420_00, 210_00], "credited in full: nobody asks for it");
  await assert.rejects(pay.receivePayment(U.accountant, a.id, { paidOn: D, paymentRef: "x" }), /credited in full/);
  assert.equal((await pay.paymentsOf(ctx("salesperson"), l.id))!.plannedFils, 600_00);
  await db.delete(leads).where(eq(leads.id, l.id));
});
it("prepares the credit when the contract gets smaller, and settles everything around it", async () => {
  const { l, rows } = await job();
  await pay.receivePayment(U.accountant, rows[0].id, { paidOn: D, paymentRef: "TT-1" });
  assert.equal((await credit.creditsDue(S.id)).length, 0);
  const lead = (await db.update(leads).set({ wonValueAed: 700 }).where(eq(leads.id, l.id)).returning())[0];
  await db.transaction((tx) => onReduced(tx, lead, 300_00, "change 1"));
  const note = () => db.select().from(tasks).where(and(eq(tasks.leadId, l.id), like(tasks.autoKey, "credit:%"), isNull(tasks.doneAt)));
  assert.equal((await note()).length, 1);
  assert.ok(!(await ideasOf(ctx("salesperson"))).some((i) => i.key.startsWith("idea:credit")));
  const idea = async () => (await ideasOf(ctx("accountant"))).find((i) => i.key.startsWith("idea:credit"));
  let i = await idea();
  while (i) { await i.run(U.accountant); i = await idea(); }
  assert.equal((await stages(l.id)).reduce((s, r) => s + r.netFils - r.creditNetFils, 0), 700_00);
  assert.equal((await stages(l.id))[0].creditNetFils, 0, "the paid invoice is left alone");
  assert.equal((await note()).length, 0, "the accountant's note is ticked off");
  // The client's page adds up again.
  const price = (await priceNow(lead))!;
  assert.deepEqual([price.totalFils, price.paidFils], [735_00, 420_00]);
  // Now one on the paid invoice: the money goes back.
  const c = (await credit.creditInvoice(U.accountant, rows[0].id, { netFils: 40_00, reason: "Goodwill" }))!;
  assert.equal(c.refund, true);
  assert.deepEqual((await credit.toSendBack(S.id)).map((x) => x.c.number), [c.number]);
  assert.equal((await pay.toCollect(S.id)).monthFils, 420_00, "it did come in");
  assert.equal((await sellers(S.id)).find((x) => x.id === U.salesperson.userId)!.name, "salesperson");
  await assert.rejects(credit.sendBack(U.project_manager, c.id, { on: D, ref: "x" }), /role/);
  await assert.rejects(credit.sendBack(U.accountant, c.id, { on: addDays(D, 1), ref: "x" }), /future/);
  await assert.rejects(credit.sendBack(U.accountant, c.id, { on: addDays(D, -1), ref: "x" }), /before/);
  await credit.sendBack(U.accountant, c.id, { on: D, ref: "TT-2" });
  assert.equal((await credit.toSendBack(S.id)).length, 0);
  const vat = vatByQuarter(await credit.billedToClients(S.id), [])[0];
  assert.equal(vat.dueFils, 50_00 - 15_00 - 2_00, "invoices less credit notes");
});

it("never credits away money that came in", () => {
  for (const [netFils, vatFils] of [[333, 17], [100_00, 5_00], [100_01, 5_00], [77_777, 0]]) for (const receivedFils of [1, 50, 299, Math.floor(netFils / 2), netFils]) {
    const p = { netFils, vatFils, creditNetFils: 0, creditVatFils: 0, receivedFils, paidOn: null }, most = mostCredit(p);
    if (!most) continue;
    const vat = creditVat(p, most);
    assert.ok(vat >= 0 && vat <= vatFils && most <= netFils, `${netFils}/${receivedFils}`);
    assert.equal(owedOf({ ...p, creditNetFils: most, creditVatFils: vat }), 0);
    for (let n = 1; n < most; n += Math.max(1, Math.floor(most / 37))) assert.ok(owedOf({ ...p, creditNetFils: n, creditVatFils: creditVat(p, n) }) >= 0, `${n} of ${netFils}/${receivedFils}`);
  }
  assert.equal(gotNet({ netFils: 100, vatFils: 5, creditNetFils: 0, creditVatFils: 0, receivedFils: 21 }), 20);
});
it("takes one invoice in parts, and every figure follows", async () => {
  const A = U.accountant, { l, rows } = await job(), [a] = rows, now = async () => (await stages(l.id))[0];
  const month = async () => (await pay.toCollect(S.id)).monthFils, start = await month(), earned = async () => (await sellers(S.id, U.salesperson.userId))[0].earnedFils;
  await db.update(memberships).set({ commissionBps: 1000 } as never).where(eq(memberships.userId, U.salesperson.userId));
  const before = await earned();
  await db.insert(tasks).values({ studioId: S.id, leadId: l.id, title: "Ask", dueOn: D, autoKey: `late:${a.id}:${D}` } as never);
  const sent = { id: crypto.randomUUID(), at: new Date() }, part = { paidOn: D, paymentRef: "TT-1", fils: 105_00 };
  await assert.rejects(pay.receivePayment(U.salesperson, a.id, part), /role/);
  await assert.rejects(pay.receivePayment(A, a.id, { ...part, fils: 0 }), /above 0/);
  await assert.rejects(pay.receivePayment(A, a.id, { ...part, fils: 420_01 }), /Only AED 420.00/);
  const id = (await pay.receivePayment(A, a.id, part, sent))!;
  assert.equal(await pay.receivePayment(A, a.id, part, sent), null, "sent twice, written once");
  assert.deepEqual([(await now()).paidOn, (await now()).receivedFils], [null, 105_00]);
  assert.deepEqual(await owedOn(l.id), [420_00, 315_00, 210_00]);
  assert.equal((await month()) - start, 105_00);
  if (before != null) assert.equal((await earned())! - before, 10_00, "a tenth of 100 before VAT");
  const price = (await priceNow(l))!;
  assert.deepEqual([price.paidFils, price.leftFils], [105_00, 945_00]);
  const [call] = await db.select().from(tasks).where(like(tasks.autoKey, `late:${a.id}:%`));
  assert.deepEqual([call.doneAt, call.note?.startsWith("AED 315.00 left")], [null, true]);
  // Written down wrong: taken off again, only by who may.
  await assert.rejects(pay.dropReceipt(U.salesperson, id), /role/);
  await assert.rejects(pay.dropReceipt({ ...U.owner, studioId: B.id }, id), /gone/);
  await pay.dropReceipt(A, id);
  assert.equal(owedOf(await now()), 420_00);
  // Two at once can't take in more than there is.
  const both = await Promise.allSettled([1, 2].map(() => pay.receivePayment(A, a.id, { ...part, fils: 300_00 })));
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  await assert.rejects(credit.creditInvoice(A, a.id, { netFils: 400_00, reason: "Too much" }), /is the most/);
  // The last part closes it like any payment.
  assert.equal(await pay.receivePayment(A, a.id, { ...part, paymentRef: "TT-9", fils: 120_00 }), null);
  assert.deepEqual([(await now()).paidOn, (await now()).paymentRef, owedOf(await now())], [D, "TT-9", 0]);
  assert.equal((await month()) - start, 420_00, "counted once");
  if (before != null) assert.equal((await earned())! - before, 40_00);
  assert.ok((await db.select().from(tasks).where(like(tasks.autoKey, `late:${a.id}:%`))).every((x) => x.doneAt));
  const [first] = await pay.partsOn(a.id);
  await assert.rejects(pay.dropReceipt(A, first.id), /already paid/);
  // A credit now sends money back.
  assert.equal((await credit.creditInvoice(A, a.id, { netFils: 40_00, reason: "Goodwill" }))!.refund, true);
  await db.delete(leads).where(eq(leads.id, l.id));
});
it("closes an invoice when a credit covers the rest, and reads parts from the bank", async () => {
  const A = U.accountant, { l, rows } = await job(), [a, b] = rows;
  await pay.receivePayment(A, a.id, { paidOn: D, paymentRef: "TT-1001", fils: 210_00 });
  const note = (await credit.creditInvoice(A, a.id, { netFils: 200_00, reason: "Less joinery" }))!;
  const done = (await stages(l.id))[0];
  assert.deepEqual([note.vatFils, note.refund, done.paidOn, done.paymentRef, leftOf(done)], [10_00, false, D, "TT-1001", 210_00]);
  await bank.addStatement(A, [{ day: D, text: `NOOR ${b.invoiceNo ?? (await stages(l.id))[1].invoiceNo} FIRST`, fils: 100_00 }, { day: D, text: "SOMEONE", fils: 90_00 }, { day: D, text: "TT-1001", fils: 210_00 }]);
  let v = await bank.bankOf(S.id);
  assert.equal(v.todo.length, 2, "the part marked before is confirmed by its line");
  const line = v.todo.find((x) => x.fils === 100_00)!;
  assert.deepEqual([line.options.length, line.partOf[0].id, v.todo.find((x) => x.fils === 90_00)!.partOf.length], [0, b.id, 0]);
  await assert.rejects(bank.tiePart(U.salesperson, line.id, b.id), /role/);
  await assert.rejects(bank.tiePart({ ...A, studioId: B.id }, line.id, b.id), /already/);
  const both = await Promise.allSettled([1, 2].map(() => bank.tiePart(A, line.id, b.id)));
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await stages(l.id))[1].receivedFils, 100_00);
  v = await bank.bankOf(S.id);
  assert.deepEqual([v.done.find((x) => x.id === line.id)!.papers[0]!.fils, v.unseen.length], [100_00, 0]);
  const [part] = await pay.partsOn(b.id);
  await assert.rejects(pay.dropReceipt(A, part.id), /bank statement/);
  await bank.untie(A, line.id);
  await pay.dropReceipt(A, part.id);
  assert.equal(owedOf((await stages(l.id))[1]), 420_00);
  await db.delete(leads).where(eq(leads.id, l.id));
});
