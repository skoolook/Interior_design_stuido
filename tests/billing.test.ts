/** Billing details: what an invoice must say, and that it stays as it was made. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, leads, memberships, studioSettings, studios, users, type Role } from "@/db/schema";
import { E_INVOICING, billProblem, isTrn, tinOf, type BillTo } from "@/lib/billing";
import { billToOf, billingGaps, saveBillTo } from "@/lib/billing-service";
import * as pay from "@/lib/client-money";
import { creditByToken, creditInvoice } from "@/lib/credit-service";
import { isDay } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

const tag = `bill-${Date.now()}`, U = {} as Record<Role, Actor>;
const FULL: BillTo = { kind: "company", name: "Noor Trading LLC", address: "Office 1", emirate: "Dubai", trn: "100000000000003", noTrn: false };
let S: typeof studios.$inferSelect, B: typeof studios.$inferSelect, job = "";
before(async () => {
  [S, B] = await db.insert(studios).values([{ name: tag, trn: "100000000000003" }, { name: `${tag}b` }]).returning();
  await db.insert(studioSettings).values({ studioId: S.id });
  for (const role of ["accountant", "salesperson"] as Role[]) {
    const [u] = await db.insert(users).values({ name: role, email: `${tag}-${role}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[role] = { studioId: S.id, userId: u.id, name: role, role };
  }
  const [c] = await db.insert(clients).values({ studioId: S.id, name: "Noor" }).returning();
  job = (await db.insert(leads).values({ studioId: S.id, clientId: c.id, title: "Office", projectType: "office", stage: "won", wonValueAed: 1000, ownerId: U.salesperson.userId } as never).returning())[0].id;
  await pay.startPayments(U.accountant, job);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, B.id]));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("knows what is missing", () => {
  assert.equal(billProblem(FULL), null);
  assert.match(billProblem(null)!, /name/);
  assert.match(billProblem({ ...FULL, address: " " })!, /address/);
  assert.match(billProblem({ ...FULL, emirate: null })!, /emirate/);
  assert.match(billProblem({ ...FULL, trn: null })!, /VAT number/);
  assert.equal(billProblem({ ...FULL, trn: null, noTrn: true }), null);
  assert.equal(billProblem({ ...FULL, kind: "person", trn: null }), null);
  assert.equal(isTrn("10000000000000"), false);
  assert.equal(tinOf("100000000000003"), "1000000000");
  for (const x of E_INVOICING) assert.ok(isDay(x.provider) && isDay(x.start) && x.provider < x.start);
});
it("puts them on new invoices only, and never changes one that is out", async () => {
  const rows = () => db.select().from(clientPayments).where(eq(clientPayments.leadId, job)).orderBy(asc(clientPayments.position));
  const [a, b] = await rows();
  await pay.invoicePayment(U.accountant, a.id);
  assert.deepEqual((await billingGaps(S.id)).gaps.map((g) => [g.client, g.leadId]), [["Noor", job]]);
  await assert.rejects(saveBillTo(U.salesperson, job, FULL), /role/);
  await assert.rejects(saveBillTo({ ...U.accountant, studioId: B.id }, job, FULL), /not found/i);
  await assert.rejects(saveBillTo(U.accountant, job, { ...FULL, trn: "123" }), /15 digits/);
  await assert.rejects(saveBillTo(U.accountant, job, { ...FULL, noTrn: true }), /not both/);
  await assert.rejects(saveBillTo(U.accountant, job, { ...FULL, emirate: "Paris" as never }), /emirate/);
  await saveBillTo(U.accountant, job, FULL);
  assert.deepEqual(await billingGaps(S.id), { all: 1, gaps: [] });
  assert.equal(await billToOf(B.id, job), null, "another studio");
  await pay.invoicePayment(U.accountant, b.id);
  await saveBillTo(U.accountant, job, { ...FULL, kind: "person", name: "Noor A" });
  assert.deepEqual((await billToOf(S.id, job))!.billTo, { ...FULL, kind: "person", name: "Noor A", trn: null, noTrn: true }, "a person has no VAT number");
  const [first, second] = await rows();
  assert.equal(first.billTo, null);
  assert.equal(second.billTo!.name, "Noor Trading LLC");
  const note = (await creditInvoice(U.accountant, b.id, { netFils: 100, reason: "Less work" }))!;
  assert.equal((await creditByToken(note.token))!.p.billTo!.trn, FULL.trn, "the credit note goes to the same company as its invoice");
});
