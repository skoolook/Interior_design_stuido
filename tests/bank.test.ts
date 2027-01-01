/** The bank statement: reading what banks export, and finding what each line paid. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bankLines, clientPayments, clients, creditNotes, leads, memberships, studioSettings, studios, users, type Role } from "@/db/schema";
import { bankAmount, bankDay, match, names, readStatement, rowsOf, together, type Paper } from "@/lib/bank";
import * as bank from "@/lib/bank-service";
import * as pay from "@/lib/client-money";
import { creditInvoice } from "@/lib/credit-service";
import { leftOf } from "@/lib/owing";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

const tag = `bank-${Date.now()}`, U = {} as Record<Role, Actor>, D = today();
let S: typeof studios.$inferSelect, B: typeof studios.$inferSelect, job = "";
before(async () => {
  [S, B] = await db.insert(studios).values([{ name: tag, trn: "100000000000003" }, { name: `${tag}b` }]).returning();
  await db.insert(studioSettings).values({ studioId: S.id });
  for (const role of ["accountant", "salesperson"] as Role[]) {
    const [u] = await db.insert(users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[role] = { studioId: S.id, userId: u.id, name: role, role };
  }
  const [c] = await db.insert(clients).values({ studioId: S.id, name: "Noor Holding" }).returning();
  job = (await db.insert(leads).values({ studioId: S.id, clientId: c.id, title: "Office", projectType: "office", stage: "won", wonValueAed: 1000, ownerId: U.salesperson.userId } as never).returning())[0].id;
  await pay.startPayments(U.accountant, job);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, B.id]));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("reads days and amounts the way banks write them", () => {
  for (const [t, d] of [["05/12/2026", "2026-12-05"], ["5-Dec-26", "2026-12-05"], ["05 December 2026", "2026-12-05"], ["2026-12-05T10:00", "2026-12-05"], ["46361", "2026-12-05"], ["31/02/2026", null], ["Total", null], ["", null]] as const) assert.equal(bankDay(t), d, t);
  assert.equal(bankDay("12/25/2026", true), "2026-12-25");
  for (const [t, n] of [["1,234.50", 123450], ["(1,234.50)", -123450], ["-10", -1000], ["10.00-", -1000], ["AED 5", 500], ["250.10 DR", -25010], ["250.10CR", 25010], ["", null], ["n/a", null], ["0.07", 7]] as const) assert.equal(bankAmount(t), n, t);
});
it("finds the lines in different kinds of statements", () => {
  const two = readStatement([["Some Bank"], ["Account", "123"], [], ["Transaction Date", "Value Date", "Narration", "Reference No", "Debit (AED)", "Credit (AED)", "Balance"], ["", "", "Opening balance", "", "", "", "5,000"], ["01/12/2026", "02/12/2026", "TRANSFER  NOOR", "FT1", "", "1,050.00", "6,050"], ["03/12/2026", "", "CHARGE", "", "25.00", "0.00", "6,025"], ["99/99/2026", "", "Broken", "", "5.00", "", ""], ["Total", "", "", "", "", "", ""]])!;
  assert.deepEqual(two, { lines: [{ day: "2026-12-01", fils: 105000, text: "TRANSFER NOOR FT1" }, { day: "2026-12-03", fils: -2500, text: "CHARGE" }], unread: 1 });
  assert.deepEqual(readStatement([["Date", "Description", "Amount", "Dr/Cr"], ["12/25/2026", "x", "10", "DR"], ["12/01/2026", "y", "20", "CR"]])!.lines.map((l) => [l.day, l.fils]), [["2026-12-25", -1000], ["2026-12-01", 2000]], "one clear month-first day decides for the sheet");
  assert.equal(readStatement([["Name", "Phone"], ["a", "b"]]), null);
});
it("reads the odd ones too", () => {
  const lines = (t: string) => readStatement(rowsOf(t))?.lines.map((l) => [l.day, l.fils, l.text]);
  const one = [["2026-12-01", 10000, "a"]];
  assert.deepEqual(lines("Date,Description,Transaction Type,Amount\n01/12/2026,VISA,Credit card payment,-50.00\n01/12/2026,A,Debit reversal,20"), [["2026-12-01", -5000, "VISA"], ["2026-12-01", 2000, "A"]], "a kind of payment is no sign");
  assert.deepEqual(lines("Date,Narration,Debit,Credit,Balance\n01/12/2026,TRANSFER,,100,1\n,FROM NOOR INV-0005,,,\n02/12/2026,FEE,5,,1\n,Total,5,100,\n,Closing balance,,,1"), [["2026-12-01", 10000, "TRANSFER FROM NOOR INV-0005"], ["2026-12-02", -500, "FEE"]], "a description over two rows");
  for (const t of ["Value Date,Description,Debit,Credit\n01/12/2026,a,,100", "Date,Particulars,Dr Amount,Cr Amount\n01/12/2026,a,,100", "Date;Description;Debit;Credit\n01/12/2026;a;;100", "My account\nDate\tDescription\tDebit\tCredit\n01/12/2026\ta\t\t100", "\ufeffDate,Description,Debit,Credit\n01/12/2026,a,,100", "Date & Time,Description,Debit,Credit\n01/12/2026 10:22 AM,a,,100", "Date,Description,Amount\n\u0660\u0661/\u0661\u0662/\u0662\u0660\u0662\u0666,a,\u0661\u0660\u0660"]) assert.deepEqual(lines(t), one, t);
  assert.deepEqual(lines('Date;Description;Debit;Credit\n01/12/2026;"a; b";;"1,000.50"'), [["2026-12-01", 100050, "a; b"]]);
});
it("finds one transfer for several invoices, and never guesses between two ways", () => {
  const P = (id: string, fils: number, who = "Noor", x: Partial<Paper> = {}): Paper => ({ kind: "client", id, no: `INV-100${id}`, who, fils, from: "2026-12-01", settledOn: null, ref: null, ...x });
  const L = (fils: number, text = "x") => ({ day: "2026-12-10", fils, text }), ids = (x: Paper[] | null) => x?.map((p) => p.id).join() ?? null;
  assert.equal(ids(together(L(350), [P("1", 100), P("2", 250), P("3", 999)])), "1,2");
  assert.equal(ids(together(L(350), [P("1", 100), P("2", 250, "Someone else")])), null, "two parties");
  assert.equal(ids(together(L(350), [P("1", 100), P("2", 250, "Noor", { settledOn: "2026-12-09" })])), null, "paid already");
  const two = [P("1", 100), P("2", 250), P("3", 150), P("4", 200)];
  assert.equal(ids(together(L(350), two)), null, "two ways");
  assert.equal(ids(together(L(350, "INV-1003 AND INV-1004"), two)), "3,4", "the bank's words settle it");
  assert.equal(ids(together(L(-350), two)), null);
});
it("matches only the same amount, and is sure only when nothing else fits", () => {
  const P = (x: Partial<Paper>): Paper => ({ kind: "client", id: "a", no: "INV-0005", who: "Noor Holding", fils: 100, from: "2026-12-01", settledOn: null, ref: null, ...x });
  const L = (text: string, fils = 100, day = "2026-12-10") => ({ text, fils, day });
  assert.ok(names("PAYMENT INV0005 THANKS", "INV-0005") && !names("INV00051", "INV-0005") && !names("INV-0005", "12"));
  assert.equal(match(L("x", 101), [P({})]).options.length, 0);
  assert.equal(match(L("x", 100, "2026-11-01"), [P({})]).options.length, 0, "before the invoice");
  assert.deepEqual([match(L("x"), [P({})]).sure, match(L("x"), [P({})]).likely], [false, true], "open: a person says yes");
  assert.equal(match(L("x"), [P({ settledOn: "2026-12-09" })]).sure, true);
  assert.equal(match(L("x"), [P({ settledOn: "2026-11-20" })]).options.length, 0);
  const pair = [P({ settledOn: "2026-12-09" }), P({ id: "b", no: "INV-0006", settledOn: "2026-12-10" })];
  assert.equal(match(L("x"), pair).sure, false, "two that fit");
  assert.equal(match(L("FOR INV-0006"), pair).options[0].id, "b");
  assert.equal(match(L("FOR INV-0006"), pair).sure, true);
});
it("marks an invoice as paid on the bank's day, once, and only by who looks after money", async () => {
  const A = U.accountant, rows = () => db.select().from(clientPayments).where(eq(clientPayments.leadId, job)).orderBy(asc(clientPayments.position));
  const [a, b] = await rows();
  await pay.invoicePayment(A, a.id); await pay.invoicePayment(A, b.id);
  await pay.receivePayment(A, a.id, { paidOn: D, paymentRef: "TT-1" });
  const file = [{ day: D, text: "TT-1 NOOR", fils: leftOf(a) }, { day: D, text: "IN NOOR HOLDING", fils: leftOf(b) }, { day: D, text: "CHARGE", fils: -2500 }, { day: D, text: "CHARGE", fils: -2500 }];
  await assert.rejects(bank.addStatement(U.salesperson, file), /role/);
  await assert.rejects(bank.addStatement(A, [{ day: addDays(D, 1), text: "x", fils: 1 }]), /can't be right/);
  const first = await bank.addStatement(A, file);
  assert.equal(first.added, 4, "two equal charges on one day are two");
  assert.deepEqual(await bank.addStatement(A, file.slice(0, 3)), { added: 0, known: 3, tied: 0 }, "read twice counts once");
  let v = await bank.bankOf(S.id);
  assert.equal(first.tied, leftOf(a) === leftOf(b) ? first.tied : 1);
  assert.equal((await rows())[1].paidOn, null, "nothing is paid without a yes");
  const line = v.todo.find((l) => l.text === "IN NOOR HOLDING")!;
  await assert.rejects(bank.tie(U.salesperson, line.id, [{ kind: "client", id: b.id }]), /role/);
  await assert.rejects(bank.tie({ ...A, studioId: B.id }, line.id, [{ kind: "client", id: b.id }]), /gone/);
  const charge = v.todo.find((l) => l.text === "CHARGE")!;
  await assert.rejects(bank.tie(A, charge.id, [{ kind: "client", id: b.id }]), /than this line/);
  const both = await Promise.allSettled([1, 2].map(() => bank.tie(A, line.id, [{ kind: "client", id: b.id }])));
  assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  const paid = (await rows())[1];
  assert.deepEqual([paid.paidOn, paid.paymentRef], [D, "IN NOOR HOLDING"]);
  await assert.rejects(bank.nameLine(A, charge.id, "toString"), /Choose/);
  await bank.nameLine(A, charge.id, "fee");
  // The money of a credit note goes back as a line of its own, and what came in stays what it was.
  await creditInvoice(A, b.id, { netFils: 100, reason: "Less work" });
  v = await bank.bankOf(S.id);
  assert.equal(v.done.find((l) => l.id === line.id)!.papers[0]!.fils, line.fils);
  assert.equal(await bank.dropOpen(A), v.open);
  assert.equal((await db.select().from(bankLines).where(eq(bankLines.studioId, S.id))).length, v.sorted, "sorted lines stay");
  await bank.untie(A, line.id);
  assert.equal((await rows())[1].paidOn, D, "undo never un-pays");
  assert.equal((await bank.bankOf(B.id)).all, 0);
});
it("says what was marked as paid and never reached the bank", async () => {
  const A = U.accountant, [a] = await db.select().from(clientPayments).where(eq(clientPayments.leadId, job)).orderBy(asc(clientPayments.position));
  await db.delete(bankLines).where(eq(bankLines.studioId, S.id));
  await db.update(clientPayments).set({ paidOn: addDays(D, -10) }).where(eq(clientPayments.id, a.id));
  await bank.addStatement(A, [{ day: addDays(D, -20), text: "x", fils: -100 }, { day: D, text: "y", fils: -200 }]);
  assert.deepEqual((await bank.bankOf(S.id)).unseen.map((p) => p.id), [a.id]);
});
it("pays several invoices with one line, all or none", async () => {
  const A = U.accountant, rows = () => db.select().from(clientPayments).where(eq(clientPayments.leadId, job)).orderBy(asc(clientPayments.position));
  await db.delete(bankLines).where(eq(bankLines.studioId, S.id));
  await db.delete(creditNotes).where(eq(creditNotes.studioId, S.id));
  await db.update(clientPayments).set({ paidOn: null, paymentRef: null, creditNetFils: 0, creditVatFils: 0 }).where(eq(clientPayments.leadId, job));
  const two = (await rows()).slice(0, 2), sum = two.reduce((n, p) => n + leftOf(p), 0), pick = two.map((p) => ({ kind: "client" as const, id: p.id }));
  await bank.addStatement(A, [{ day: D, text: "ALL OF IT", fils: sum }, { day: D, text: "TOO MUCH", fils: sum + 100 }]);
  const v = await bank.bankOf(S.id), line = v.todo.find((l) => l.text === "ALL OF IT")!, more = v.todo.find((l) => l.text === "TOO MUCH")!;
  assert.deepEqual(line.several?.map((p) => p.id).sort(), pick.map((p) => p.id).sort());
  await assert.rejects(bank.tie(A, more.id, pick), /AED 1.00 less than this line/);
  await assert.rejects(bank.tie(A, line.id, [pick[0], pick[0]]), /went wrong/);
  // The second one was paid a moment ago: then the first isn't marked either.
  const real = two[1].paidOn; assert.equal(real, null);
  const both = await Promise.allSettled([bank.tie(A, line.id, pick), pay.receivePayment(A, two[1].id, { paidOn: D, paymentRef: "HAND" })]);
  const now = await rows();
  // Both can go through only when the hand was first: the line then confirms that payment and doesn't write over it.
  if (both.every((x) => x.status === "fulfilled")) assert.equal(now[1].paymentRef, "HAND");
  else assert.equal(both.filter((x) => x.status === "fulfilled").length, 1);
  if (both[0].status === "fulfilled") assert.ok(now[0].paidOn && now[1].paidOn);
  else assert.deepEqual([now[0].paidOn, (await bank.bankOf(S.id)).sorted], [null, 0]);
  await bank.untie(A, line.id);
  await db.update(clientPayments).set({ paidOn: null, paymentRef: null }).where(eq(clientPayments.leadId, job));
  await bank.tie(A, line.id, pick);
  assert.equal((await bank.bankOf(S.id)).done[0].papers.length, 2);
  assert.ok((await rows()).slice(0, 2).every((p) => p.paidOn === D && p.paymentRef === "ALL OF IT"));
});
