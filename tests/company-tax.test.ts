import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, leads, memberships, studios, tasks, users } from "@/db/schema";
import { estimate, taxYear } from "@/lib/company-tax";
import * as tax from "@/lib/company-tax-service";
import * as pay from "@/lib/pay-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

describe("the rules of corporate tax", () => {
  it("knows the year and the day nine months after it", () => {
    assert.deepEqual(taxYear("2026-12-28", 1), { from: "2026-01-01", to: "2026-12-31", dueOn: "2027-09-30" });
    assert.deepEqual(taxYear("2026-05-31", 6), { from: "2025-06-01", to: "2026-05-31", dueOn: "2027-02-28" });
    assert.deepEqual(taxYear("2026-06-01", 6), { from: "2026-06-01", to: "2027-05-31", dueOn: "2028-02-29" });
  });
  it("takes nothing up to 375,000, 9% above it, and nothing on a loss", () => {
    const y = taxYear("2026-06-01", 1), f = { incomeFils: 1_000_000_00, suppliersFils: 400_000_00, spentFils: 0, salariesFils: 100_000_00, otherFils: 0 };
    assert.equal(estimate(f, y, false).taxFils, 11_250_00);
    assert.equal(estimate({ ...f, otherFils: 125_000_00 }, y, false).taxFils, 0);
    assert.equal(estimate({ ...f, otherFils: 900_000_00 }, y, false).taxFils, 0);
    assert.equal(estimate(f, y, true).taxFils, 0);
    assert.equal(estimate({ ...f, incomeFils: 3_000_000_01 }, y, true).taxFils, estimate({ ...f, incomeFils: 3_000_000_01 }, y, false).taxFils, "no relief above three million");
    assert.equal(estimate(f, taxYear("2030-01-01", 1), true).reliefOpen, false);
  });
});

const tag = Math.random().toString(36).slice(2, 8);
let studioId = "", owner: Actor, seller: Actor;
const Y = taxYear(today(), 1), last = taxYear(addDays(Y.from, -1), 1);
before(async () => {
  studioId = (await db.insert(studios).values({ name: `Tax ${tag}` }).returning())[0].id;
  const [a, b] = await db.insert(users).values([1, 2].map((n) => ({ name: `T${n}`, email: `t${n}-${tag}@tax.test`, passwordHash: "x" }))).returning();
  await db.insert(memberships).values([{ userId: a.id, studioId, role: "owner" }, { userId: b.id, studioId, role: "sales_manager" }]);
  owner = { studioId, userId: a.id, name: "T1", role: "owner" }; seller = { studioId, userId: b.id, name: "T2", role: "sales_manager" };
  const [c] = await db.insert(clients).values({ studioId, name: "C" }).returning();
  const [l] = await db.insert(leads).values({ studioId, clientId: c.id, title: "Office", projectType: "office", stage: "won" } as never).returning();
  await db.insert(clientPayments).values([[Y.from, 900_000_00], [last.to, 100_000_00], [null, 5_00]].map(([on, net], n) => ({ studioId, leadId: l.id, position: n, name: `Stage ${n}`, netFils: Number(net), vatFils: 0, dueOn: today(), invoicedOn: on as string | null, token: `${tag}-${n}` })));
});
after(async () => { await db.delete(studios).where(eq(studios.id, studioId)); for (const a of [owner, seller]) await db.delete(users).where(eq(users.id, a.userId)); await db.$client.end(); });

describe("the year of a company", () => {
  it("counts each invoice in its own year, approved salaries and what was typed", async () => {
    await assert.rejects(tax.taxOf(seller), /can't do that/);
    await assert.rejects(tax.saveTax(seller, Y.from, { otherFils: 0, relief: true }), /can't do that/);
    await pay.savePerson(owner, null, { name: "Someone", job: null, userId: null, joinedOn: "2020-01-01", leftOn: null, basicFils: 10_000_00, allowanceFils: 0, hoursPerDay: 8 });
    await pay.startRun(owner, today().slice(0, 7));
    assert.equal((await tax.taxOf(owner)).now.salariesFils, 0, "not before the owner's yes");
    const { run } = await pay.salariesOf(owner); await pay.approveRun(owner, run!.id, run!.fils);
    await tax.saveTax(owner, Y.from, { otherFils: 15_000_00, relief: false });
    const { now, last: l } = await tax.taxOf(owner);
    assert.equal(now.incomeFils, 900_000_00); assert.equal(now.salariesFils, 10_000_00); assert.equal(now.taxFils, 45_000_00);
    assert.equal(l!.incomeFils, 100_000_00); assert.equal(l!.taxFils, 0);
    await assert.rejects(tax.saveTax(owner, addDays(Y.from, 1), { otherFils: 0, relief: false }), /year changed/);
  });
  it("asks for the return in time, once, until it is filed", async () => {
    const list = () => db.select().from(tasks).where(and(eq(tasks.studioId, studioId), like(tasks.autoKey, "tax:%")));
    const sweep = (D: string) => db.transaction((tx) => tax.sweepTax(tx, studioId, 60, D));
    await sweep(addDays(Y.dueOn, -61)); await sweep(addDays(Y.dueOn, 1)); assert.equal((await list()).length, 0);
    await sweep(addDays(last.dueOn, -60)); await sweep(last.dueOn);
    const [task, ...more] = await list(); assert.equal(more.length, 0); assert.equal(task.dueOn, last.dueOn); assert.equal(task.assigneeId, owner.userId);
    await assert.rejects(tax.fileTax(owner, Y.from, today()), /isn't over/);
    await tax.fileTax(owner, last.from, today()); assert.ok((await list())[0].doneAt);
    assert.equal((await tax.taxOf(owner)).last!.filedOn, today());
  });
});
