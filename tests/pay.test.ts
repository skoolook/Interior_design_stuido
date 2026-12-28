import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, leads, memberships, notifications, payLines, payPeople, payRuns, studios, tasks, users } from "@/db/schema";
import { daysOf, gratuity, payNotes, payOf } from "@/lib/pay";
import * as off from "@/lib/time-off-service";
import * as pay from "@/lib/pay-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";

const plain = { basicFils: 6_000_00, allowanceFils: 3_000_00, days: 30, monthDays: 30, unpaidHalves: 0, overtimeMinutes: 0, hoursPerDay: 8, commissionFils: 0, extraFils: 0, lessFils: 0 };
describe("what a month comes to", () => {
  it("pays the whole month, a part of it, and takes unpaid days off", () => {
    assert.equal(payOf(plain).netFils, 9_000_00);
    assert.equal(payOf({ ...plain, days: 15 }).netFils, 4_500_00);
    assert.equal(payOf({ ...plain, unpaidHalves: 3 }).unpaidFils, 450_00);
    assert.equal(payOf({ ...plain, days: 1, unpaidHalves: 2 }).netFils, 0, "never below nothing for unpaid days");
  });
  it("pays extra hours from the basic pay and a quarter more", () => {
    // 6,000 / 30 / 8 = 25 an hour, 31.25 with the quarter.
    assert.equal(payOf({ ...plain, overtimeMinutes: 90 }).overtimeFils, 46_88);
    assert.equal(payOf({ ...plain, commissionFils: 100_00, extraFils: 50_00, lessFils: 25_00 }).netFils, 9_125_00);
  });
  it("counts the days of someone who starts or leaves in the month", () => {
    assert.equal(daysOf({ joinedOn: "2026-02-10", leftOn: null }, "2026-02"), 19);
    assert.equal(daysOf({ joinedOn: "2020-01-01", leftOn: "2026-02-01" }, "2026-02"), 1);
    assert.equal(daysOf({ joinedOn: "2026-03-01", leftOn: null }, "2026-02"), 0);
    assert.equal(daysOf({ joinedOn: "2020-01-01", leftOn: "2026-01-31" }, "2026-02"), 0);
  });
  it("estimates the end of service from one year on", () => {
    const p = { joinedOn: "2020-01-01", leftOn: null, basicFils: 3_000_00, allowanceFils: 0 };
    assert.equal(gratuity(p, "2020-12-29"), 0);
    assert.equal(gratuity(p, "2020-12-30"), 2_100_00);
    assert.equal(gratuity(p, addDays("2020-01-01", 7 * 365 - 1)), (5 * 21 + 2 * 30) * 100_00);
    assert.equal(gratuity(p, addDays("2020-01-01", 60 * 365)), 24 * 3_000_00, "never more than two years");
  });
  it("points at what changed", () => {
    const l = { name: "x", netFils: 110_00, days: 30, monthDays: 30, unpaidHalves: 0, overtimeMinutes: 0 };
    assert.deepEqual(payNotes(l, null), ["First salary here"]);
    assert.deepEqual(payNotes(l, { netFils: 100_00 }), ["10% more than last month"]);
    assert.deepEqual(payNotes(l, { netFils: 105_00 }), []);
    assert.deepEqual(payNotes({ ...l, days: 5, unpaidHalves: 1 }, { netFils: 110_00 }), ["Paid for 5 of 30 days", "0.5 unpaid days"]);
  });
});

const tag = Math.random().toString(36).slice(2, 8);
let studioId = "", other = "", actors: Record<string, Actor> = {};
const month = today().slice(0, 7), before1 = addDays(`${month}-01`, -1);
before(async () => {
  const [s, o] = await db.insert(studios).values([{ name: `Pay ${tag}` }, { name: `Pay2 ${tag}` }]).returning();
  studioId = s.id; other = o.id;
  const roles = ["owner", "accountant", "sales_manager", "salesperson"] as const;
  const people = await db.insert(users).values(roles.map((r) => ({ name: r, email: `${r}-${tag}@pay.test`, passwordHash: "x" }))).returning();
  await db.insert(memberships).values(people.map((p, i) => ({ userId: p.id, studioId, role: roles[i], commissionBps: roles[i] === "salesperson" ? 200 : 0 })));
  actors = Object.fromEntries(people.map((p, i) => [roles[i], { studioId, userId: p.id, name: p.name, role: roles[i] } as Actor]));
  const [c] = await db.insert(clients).values({ studioId, name: "Client", phone: "+971500000000" }).returning();
  const [l] = await db.insert(leads).values({ studioId, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", ownerId: actors.salesperson.userId } as never).returning();
  await db.insert(clientPayments).values({ studioId, leadId: l.id, name: "Advance", netFils: 100_000_00, vatFils: 5_000_00, dueOn: before1, paidOn: before1, position: 1, token: `pay-${tag}` });
});
after(async () => { await db.delete(studios).where(eq(studios.id, studioId)); await db.delete(studios).where(eq(studios.id, other)); for (const a of Object.values(actors)) await db.delete(users).where(eq(users.id, a.userId)); await db.$client.end(); });
const person = (name: string, more: object = {}) => ({ name, job: null, userId: null, joinedOn: "2024-01-01", leftOn: null, basicFils: 6_000_00, allowanceFils: 3_000_00, hoursPerDay: 8, ...more });
const taskList = () => db.select().from(tasks).where(and(eq(tasks.studioId, studioId), like(tasks.autoKey, "pay:%")));

describe("the salaries of a month", () => {
  it("only the owner and the accountant look after them", async () => {
    for (const r of ["sales_manager", "salesperson"]) {
      await assert.rejects(pay.savePerson(actors[r], null, person("A B")), /can't do that/);
      await assert.rejects(pay.salariesOf(actors[r]), /can't do that/);
    }
    await pay.savePerson(actors.accountant, null, person("Fitter One"));
    await pay.savePerson(actors.accountant, null, person("Seller Two", { userId: actors.salesperson.userId }));
    await assert.rejects(pay.savePerson(actors.accountant, null, person("Again", { userId: actors.salesperson.userId })), /another person/);
    await assert.rejects(pay.savePerson({ ...actors.owner, studioId: other }, null, person("Elsewhere", { userId: actors.salesperson.userId })), /in your team/);
  });
  it("is worked out from the 25th, once, with last month's commission", async () => {
    await db.transaction((tx) => pay.sweepPay(tx, studioId, `${month}-24`));
    assert.equal((await db.select().from(payRuns).where(eq(payRuns.studioId, studioId))).length, 0);
    await Promise.all([1, 2].map(() => db.transaction((tx) => pay.sweepPay(tx, studioId, `${month}-25`))));
    const { run } = await pay.salariesOf(actors.accountant);
    assert.deepEqual(run!.lines.map((l) => [l.name, l.commissionFils, l.netFils]), [["Fitter One", 0, 9_000_00], ["Seller Two", 2_000_00, 11_000_00]]);
    const [t, ...more] = await taskList();
    assert.equal(more.length, 0); assert.equal(t.assigneeId, actors.accountant.userId);
    assert.doesNotMatch(`${t.title} ${t.note}`, /AED|\d{3},/, "no amount on a task others may stand in for");
  });
  it("takes unpaid days, extras with a reason, and keeps them when the pay changes", async () => {
    const { run, people } = await pay.salariesOf(actors.accountant), l = run!.lines[0], none = { unpaidHalves: 0, overtimeMinutes: 0, extraFils: 0, lessFils: 0, note: null };
    await assert.rejects(pay.saveLine(actors.accountant, l.id, { ...none, lessFils: 10_00 }), /what the extra/);
    await assert.rejects(pay.saveLine(actors.accountant, l.id, { ...none, lessFils: 10_000_00, note: "Advance" }), /more than the salary/);
    await assert.rejects(pay.saveLine({ ...actors.owner, studioId: other }, l.id, none), /no longer there/);
    await pay.saveLine(actors.accountant, l.id, { ...none, unpaidHalves: 2, lessFils: 100_00, note: "Advance" });
    const p = people.find((x) => x.name === "Fitter One")!;
    await pay.savePerson(actors.accountant, p.id, person("Fitter One", { basicFils: 7_000_00 }));
    const now = (await pay.salariesOf(actors.accountant)).run!;
    assert.equal(now.lines[0].netFils, 10_000_00 - 333_33 - 100_00);
  });
  it("takes days off without pay from the salary, until someone types another number", async () => {
    const seller = async () => (await pay.salariesOf(actors.accountant)).run!.lines.find((l) => l.name === "Seller Two")!;
    const id = (await off.askOff(actors.owner, { userId: actors.salesperson.userId, fromOn: today(), toOn: today(), coverId: null, unpaid: true }))!;
    assert.equal((await seller()).unpaidHalves, 2);
    await off.endOff(actors.owner, id);
    assert.equal((await seller()).unpaidHalves, 0);
    await pay.saveLine(actors.accountant, (await seller()).id, { unpaidHalves: 1, overtimeMinutes: 0, extraFils: 0, lessFils: 0, note: null });
    const again = (await off.askOff(actors.owner, { userId: actors.salesperson.userId, fromOn: today(), toOn: today(), coverId: null, unpaid: true }))!;
    assert.equal((await seller()).unpaidHalves, 1, "what someone typed stays");
    assert.ok((await seller()).notes.includes("1 day without pay on the time off list"));
    await off.endOff(actors.owner, again);
    await pay.saveLine(actors.accountant, (await seller()).id, { unpaidHalves: 0, overtimeMinutes: 0, extraFils: 0, lessFils: 0, note: null });
  });
  it("needs the owner's yes to exactly these figures, then the bank reference", async () => {
    const { run } = await pay.salariesOf(actors.owner); const id = run!.id;
    await assert.rejects(pay.approveRun(actors.accountant, id, run!.fils), /Only an owner/);
    await assert.rejects(pay.payRun(actors.accountant, id, { on: today(), ref: "R1" }), /hasn't approved/);
    await pay.askApproval(actors.accountant, id);
    await assert.rejects(pay.approveRun(actors.owner, id, run!.fils - 1), /figures changed/);
    await pay.approveRun(actors.owner, id, run!.fils);
    await assert.rejects(pay.saveLine(actors.accountant, run!.lines[0].id, { unpaidHalves: 0, overtimeMinutes: 0, extraFils: 0, lessFils: 0, note: null }), /approved already/);
    await assert.rejects(pay.dropPerson(actors.accountant, run!.lines[0].personId), /last day instead/);
    assert.equal(await pay.payslip(actors.salesperson, run!.lines[1].id), null, "not before it is paid");
    await pay.payRun(actors.accountant, id, { on: today(), ref: "R1" });
    await assert.rejects(pay.payRun(actors.accountant, id, { on: today(), ref: "R1" }), /paid already/);
    await assert.rejects(pay.reopenRun(actors.owner, id), /paid already/);
    assert.ok((await taskList()).every((t) => t.doneAt), "every salary task is ticked off");
  });
  it("shows each person only their own payslip", async () => {
    const lines = await db.select().from(payLines).innerJoin(payPeople, eq(payPeople.id, payLines.personId)).where(eq(payLines.studioId, studioId));
    const mine = lines.find((l) => l.pay_people.userId)!.pay_lines, theirs = lines.find((l) => !l.pay_people.userId)!.pay_lines;
    assert.ok(await pay.payslip(actors.salesperson, mine.id));
    assert.equal(await pay.payslip(actors.salesperson, theirs.id), null);
    assert.equal(await pay.payslip(actors.sales_manager, mine.id), null);
    assert.equal(await pay.payslip({ ...actors.owner, studioId: other }, mine.id), null);
    assert.deepEqual((await pay.myPayslips(studioId, actors.salesperson.userId)).map((x) => x.id), [mine.id]);
    assert.equal((await pay.myPayslips(studioId, actors.sales_manager.userId)).length, 0);
    assert.equal((await db.select().from(notifications).where(and(eq(notifications.studioId, studioId), eq(notifications.userId, actors.salesperson.userId), like(notifications.title, "Your payslip%")))).length, 1);
  });
});
