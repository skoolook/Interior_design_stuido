/** The studio's automations, client payments and who may do what, against a real database. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, asc, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { activities, approvals, clientPayments, clients, leads, memberships, notifications, quotations, studioSettings, studios, tasks, users, type LeadStage, type Role } from "@/db/schema";
import { AUTO_KEYS, readTerms, rulesFrom, splitByShare } from "@/lib/automations";
import * as auto from "@/lib/automation-service";
import type { StudioContext } from "@/lib/auth";
import * as pay from "@/lib/client-money";
import { daysHeld, isStuck, whoseMove } from "@/lib/flow";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { can } from "@/lib/roles";
import * as svc from "@/lib/studio-service";
import { board, dayReport, sellers } from "@/lib/team-data";

const D = today();
const tag = `auto-${Date.now()}`;
const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
const ids: { studios: string[]; users: string[] } = { studios: [], users: [] };
async function makeStudio(roles: Role[]) {
  const [s] = await db.insert(studios).values({ name: `${tag} ${ids.studios.length}`, minMarginPct: 20, trn: "100000000000003" }).returning();
  ids.studios.push(s.id);
  await db.insert(studioSettings).values({ studioId: s.id });
  const actors = {} as Record<Role, Actor>;
  for (const role of roles) {
    const [u] = await db.insert(users).values({ email: `${tag}-${ids.users.length}@example.test`, name: role, passwordHash: "x" }).returning();
    ids.users.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
    actors[role] ??= { studioId: s.id, userId: u.id, name: role, role };
  }
  const [client] = await db.insert(clients).values({ studioId: s.id, name: "Noor", phone: "+971500000000" }).returning();
  const lead = async (v: Partial<typeof leads.$inferInsert> = {}) => (await db.insert(leads).values({ studioId: s.id, clientId: client.id, title: "Villa", projectType: "villa", ownerId: actors.salesperson?.userId, timelineWeeks: 10, ...v }).returning())[0];
  const ctx = (role: Role) => ({ studio: s, role, user: { id: actors[role].userId, name: role }, studios: [] }) as unknown as StudioContext;
  return { id: s.id, actors, lead, ctx };
}
const FULL: Role[] = ["owner", "sales_manager", "sales_coordinator", "salesperson", "surveyor", "designer", "estimator", "buyer", "project_manager", "accountant"];
let a: Awaited<ReturnType<typeof makeStudio>>;
let small: typeof a;
before(async () => {
  a = await makeStudio(FULL);
  small = await makeStudio(["owner"]);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, ids.studios));
  await db.delete(users).where(inArray(users.id, ids.users));
  await db.$client.end();
});
const open = (leadId: string) => db.select().from(tasks).where(and(eq(tasks.leadId, leadId), isNull(tasks.doneAt))).orderBy(asc(tasks.createdAt), asc(tasks.title));
const move = async (l: typeof leads.$inferSelect, stage: LeadStage) => db.transaction((tx) => auto.onStage(tx, l, stage));

it("reads payment terms, and splits to the last fils", () => {
  assert.deepEqual(readTerms("50% advance, 40% on delivery of joinery, 10% after handover"), [{ name: "Advance", pct: 50 }, { name: "Delivery of joinery", pct: 40 }, { name: "Handover", pct: 10 }]);
  assert.equal(readTerms("100%")[0].name, "Stage 1");
  for (const bad of [null, "", "30 days", "50% now, 30% later"]) assert.deepEqual(readTerms(bad).map((t) => t.pct), [40, 40, 20]);
  assert.deepEqual(splitByShare(100_01, [33, 33, 34]), [3300, 3300, 3401]);
});
it("keeps a studio's own settings and ignores unknown ones", () => {
  const r = rulesFrom([{ key: "chase", on: false, days: 9 }, { key: "gone", on: true, days: 1 }]);
  assert.deepEqual([r.chase, r.pass_on.on, r.quiet.days, Object.keys(r).length], [{ on: false, days: 9 }, false, 5, AUTO_KEYS.length]);
});
it("knows whose move it is", () => {
  const lead = { stage: "new" as LeadStage, stageAt: ago(1), assignedAt: ago(4), createdAt: ago(5), firstContactAt: null, owner: "Sara" };
  const q = { status: "sent" as const, number: "QT-0001", updatedAt: ago(1), readyAt: null, sentAt: ago(9), decidedAt: null, createdAt: ago(12), estimator: "Lena" };
  const first = whoseMove(lead, null)!;
  assert.deepEqual([first.desk, daysHeld(first), isStuck(first)], ["sales", 4, true]);
  assert.equal(whoseMove({ ...lead, stage: "design" }, null)!.desk, "design");
  assert.equal(whoseMove({ ...lead, stage: "design" }, { ...q, status: "pricing" })!.who, "Lena");
  assert.deepEqual([whoseMove({ ...lead, stage: "quoted" }, q)!.desk, isStuck(whoseMove({ ...lead, stage: "quoted" }, q)!)], ["client", true]);
  assert.equal(whoseMove({ ...lead, stage: "won" }, null, { step: null, blocker: null, since: null, daysLate: 0 }), null);
  assert.equal(whoseMove({ ...lead, stage: "won" }, null, null, { name: "Advance", dueOn: D, invoiced: true })!.desk, "accounts");
  assert.equal(whoseMove({ ...lead, stage: "lost" }, null), null);
});
it("gives each stage to the right person, and clears it when the lead moves on", async () => {
  const l = await a.lead();
  await move(l, "qualified");
  await move(l, "qualified");
  assert.deepEqual((await open(l.id)).map((t) => [t.assigneeId, t.kind]), [[a.actors.salesperson.userId, "follow_up"]], "once, however often it is asked");
  await move(l, "survey");
  let now = await open(l.id);
  assert.deepEqual(now.map((t) => t.assigneeId), [a.actors.surveyor.userId]);
  assert.match(now[0].note!, /\+971/);
  await move(l, "design");
  now = await open(l.id);
  assert.deepEqual(now.map((t) => t.assigneeId), [a.actors.designer.userId]);
  // One person who does everything still gets it all.
  const own = await small.lead();
  await move(own, "survey");
  assert.equal((await open(own.id))[0].assigneeId, small.actors.owner.userId);
});
it("does nothing for an automation that is off", async () => {
  await assert.rejects(auto.saveRule(a.actors.salesperson, "measure", { on: false, days: null }), /role/i);
  await assert.rejects(auto.saveRule(a.actors.owner, "measure", { on: true, days: 0 }), /1 to 30/);
  await assert.rejects(auto.saveRule(a.actors.owner, "nonsense", { on: true, days: 1 }), /not found/);
  await auto.saveRule(a.actors.owner, "measure", { on: false, days: null });
  const l = await a.lead();
  await move(l, "survey");
  assert.equal((await open(l.id)).length, 0);
  await auto.saveRule(a.actors.owner, "measure", { on: true, days: 4 });
  await move(l, "survey");
  assert.equal((await open(l.id))[0].dueOn, addDays(D, 4));
});
it("runs from a sent quotation through three follow-ups to a won job with its money planned", async () => {
  const l = await a.lead({ stage: "design" });
  const id = await svc.requestQuote(a.actors.sales_coordinator, l.id, { brief: null, neededOn: null });
  const q = async () => (await db.select().from(quotations).where(eq(quotations.id, id)))[0];
  await svc.saveQuote(a.actors.estimator, id, (await q()).updatedAt.toISOString(), { discountPct: 0, validUntil: null, paymentTerms: "50% advance, 50% on handover", notes: null, lines: [{ productId: null, room: null, name: "Wardrobe", spec: null, trade: "joinery", labour: false, optional: false, unit: "pcs", quantity: 1, costFils: 60_000_01, priceFils: 100_000_01 }] });
  await svc.submitQuote(a.actors.estimator, id);
  await svc.sendQuote(a.actors.sales_coordinator, id);
  for (const n of [1, 2, 3]) {
    const [t] = (await open(l.id)).filter((x) => x.autoKey?.startsWith("chase:"));
    assert.ok(t.autoKey!.endsWith(`:${n}`), `follow-up ${n}`);
    assert.equal(t.assigneeId, a.actors.salesperson.userId);
    await svc.setTaskDone(a.actors.salesperson, t.id, true);
  }
  assert.equal((await open(l.id)).filter((x) => x.autoKey?.startsWith("chase:")).length, 0);
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, a.actors.sales_manager.userId))).some((n) => /three follow-ups/.test(n.title)));
  await svc.quoteViewed((await q()).token);
  assert.ok((await open(l.id)).some((t) => /just opened/.test(t.title) && t.dueOn === D));
  await svc.answerQuote((await q()).token, { accept: true, name: "Noor", reason: null });
  const rows = await db.select().from(clientPayments).where(eq(clientPayments.leadId, l.id)).orderBy(asc(clientPayments.position));
  assert.deepEqual(rows.map((r) => [r.name, r.netFils]), [["Advance", 5_000_001], ["Handover", 5_000_000]]);
  assert.ok(rows[0].dueOn < rows[1].dueOn);
  const left = await open(l.id);
  assert.ok(!left.some((t) => t.kind === "follow_up"), "nobody calls about a quotation that was accepted");
  assert.deepEqual(new Set(left.map((t) => t.assigneeId)), new Set([a.actors.salesperson, a.actors.sales_coordinator, a.actors.designer, a.actors.buyer, a.actors.project_manager].map((x) => x.userId)));

  // Extra work adds a stage and does not start the job again.
  const extra = await svc.requestQuote(a.actors.salesperson, l.id, { brief: null, neededOn: null });
  const [e] = await db.select().from(quotations).where(eq(quotations.id, extra));
  await svc.saveQuote(a.actors.estimator, extra, e.updatedAt.toISOString(), { discountPct: 0, validUntil: null, paymentTerms: null, notes: null, lines: [{ productId: null, room: null, name: "Shelf", spec: null, trade: "joinery", labour: false, optional: false, unit: "pcs", quantity: 1, costFils: 100_00, priceFils: 900_00 }] });
  await svc.submitQuote(a.actors.estimator, extra);
  await svc.sendQuote(a.actors.salesperson, extra);
  await svc.answerQuote(e.token, { accept: true, name: "Noor", reason: null });
  assert.equal((await db.select().from(clientPayments).where(eq(clientPayments.leadId, l.id))).length, 3);
  assert.equal((await db.select().from(tasks).where(like(tasks.autoKey, `won:${l.id}:%`))).length, 5);
});
it("a call done is a follow-up done, only for the one who called", async () => {
  const l = await a.lead({ stage: "qualified" });
  await db.transaction((tx) => auto.onOpened(tx, l, "the 3D room", "room"));
  assert.equal(await db.transaction((tx) => auto.onContact(tx, l, a.actors.owner.userId)), 0);
  assert.equal(await db.transaction((tx) => auto.onContact(tx, l, a.actors.salesperson.userId)), 1);
});
it("finds quiet leads, old permits and late money, once each", async () => {
  const quiet = await a.lead({ stage: "qualified", createdAt: ago(20), stageAt: ago(12), firstContactAt: ago(12) });
  const fresh = await a.lead({ stage: "qualified", createdAt: ago(20), stageAt: ago(12), firstContactAt: ago(12) });
  await db.insert(activities).values({ studioId: a.id, leadId: fresh.id, type: "call", body: "x", createdAt: ago(1) });
  const job = await a.lead({ stage: "won", wonValueAed: 1000 });
  await db.insert(approvals).values({ studioId: a.id, leadId: job.id, name: "Civil defence", authority: "DCD", stage: "start", status: "approved", expiresOn: addDays(D, 10), docs: [], position: 0 });
  await pay.startPayments(a.actors.accountant, job.id);
  const [first] = await db.select().from(clientPayments).where(eq(clientPayments.leadId, job.id)).orderBy(asc(clientPayments.position));
  await pay.invoicePayment(a.actors.accountant, first.id);
  await db.update(clientPayments).set({ dueOn: addDays(D, -4) }).where(eq(clientPayments.id, first.id));
  await Promise.all([auto.sweep(a.id), auto.sweep(a.id)]);
  await auto.sweep(a.id);
  assert.equal((await open(quiet.id)).length, 1);
  assert.equal((await open(fresh.id)).length, 0);
  assert.deepEqual((await open(job.id)).map((t) => t.assigneeId).sort(), [a.actors.project_manager.userId, a.actors.salesperson.userId].sort());
  const cold = (await db.select().from(notifications).where(eq(notifications.userId, a.actors.owner.userId))).filter((n) => /Going cold/.test(n.title));
  assert.equal(cold.length, 1, "a manager is told once");
  await pay.receivePayment(a.actors.accountant, first.id, { paidOn: D, paymentRef: "TT-1" });
  assert.equal((await open(job.id)).some((t) => t.autoKey?.startsWith("late:")), false, "paid, so no call");
});
it("passes on a lead nobody calls, only when asked to and only once", async () => {
  const s = await makeStudio(["owner", "salesperson", "salesperson"]);
  const l = await s.lead({ stage: "new", assignedAt: ago(3), createdAt: ago(3) });
  const owner = async () => (await db.select().from(leads).where(eq(leads.id, l.id)))[0].ownerId;
  await auto.sweep(s.id);
  assert.equal(await owner(), l.ownerId);
  await auto.saveRule(s.actors.owner, "pass_on", { on: true, days: 1 });
  await auto.sweep(s.id);
  const next = await owner();
  assert.notEqual(next, l.ownerId);
  await db.update(leads).set({ assignedAt: ago(3) }).where(eq(leads.id, l.id));
  await auto.sweep(s.id);
  assert.equal(await owner(), next);
});
it("guards client money", async () => {
  const job = await a.lead({ stage: "won", wonValueAed: 1000 });
  for (const role of ["salesperson", "sales_coordinator", "buyer", "project_manager", "designer", "estimator", "surveyor"] as Role[]) await assert.rejects(pay.startPayments(a.actors[role], job.id), /role/i, role);
  await assert.rejects(pay.startPayments(small.actors.owner, job.id), /not found/i, "another studio");
  await pay.startPayments(a.actors.accountant, job.id);
  await assert.rejects(pay.startPayments(a.actors.accountant, job.id), /already/);
  const rows = await db.select().from(clientPayments).where(eq(clientPayments.leadId, job.id)).orderBy(asc(clientPayments.position));
  assert.deepEqual(rows.map((r) => r.netFils), [400_00, 400_00, 200_00]);
  assert.equal(await pay.invoiceByToken(rows[0].token), null, "no invoice yet, so no page");
  await assert.rejects(pay.receivePayment(a.actors.accountant, rows[0].id, { paidOn: D, paymentRef: "x" }), /invoice first/);
  await assert.rejects(pay.invoicePayment(small.actors.owner, rows[0].id), /not found/i);
  const both = await Promise.allSettled([1, 2].map(() => pay.invoicePayment(a.actors.accountant, rows[0].id)));
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1);
  assert.match((await pay.invoiceByToken(rows[0].token))!.p.invoiceNo!, /^INV-\d{4}$/);
  await assert.rejects(pay.savePayment(a.actors.accountant, job.id, rows[0].id, { name: "x", netFils: 1, vatPct: 5, dueOn: D }), /already invoiced/);
  await assert.rejects(pay.removePayment(a.actors.accountant, rows[0].id), /already invoiced/);
  await assert.rejects(pay.receivePayment(a.actors.accountant, rows[0].id, { paidOn: addDays(D, 1), paymentRef: "x" }), /future/);
  await pay.savePayment(a.actors.accountant, job.id, rows[1].id, { name: "Joinery on site", netFils: 500_00, vatPct: 5, dueOn: D });
  await pay.removePayment(a.actors.accountant, rows[2].id);
  assert.equal(await pay.paymentsOf(a.ctx("buyer"), job.id), null);
  assert.equal(await pay.paymentsOf(a.ctx("designer"), job.id), null);
  assert.equal((await pay.paymentsOf(a.ctx("salesperson"), job.id))!.plannedFils, 900_00);
  assert.equal(await pay.paymentsOf(small.ctx("owner"), job.id), null);
});
it("gives the new roles what their day needs and no more", () => {
  const may = (r: Role) => [can(r, "approve_spend"), can(r, "manage_money"), can(r, "view_costs"), can(r, "manage_procurement"), can(r, "view_all_leads"), can(r, "manage_team")];
  assert.deepEqual(may("sales_coordinator"), [false, false, false, false, true, false]);
  assert.deepEqual(may("buyer"), [false, false, true, true, false, false]);
  assert.deepEqual(may("accountant"), [false, true, true, false, false, false]);
});
it("shows each person their own work, and managers everyone's", async () => {
  await db.insert(activities).values({ studioId: a.id, leadId: (await a.lead()).id, userId: a.actors.salesperson.userId, type: "call", body: "Spoke" });
  const all = await dayReport(a.ctx("sales_manager"), D);
  assert.ok(all.length === FULL.length && all.find((p) => p.role === "salesperson")!.calls >= 1);
  assert.deepEqual((await dayReport(a.ctx("designer"), D)).map((p) => p.role), ["designer"]);
  assert.equal((await dayReport(a.ctx("owner"), addDays(D, -40))).flatMap((p) => p.lines).length, 0);
  const me = (await sellers(a.id, a.actors.salesperson.userId))[0];
  assert.ok(me.quotes >= 1 && me.wonAed >= 0 && me.wonCount >= 1);
  assert.equal((await sellers(small.id)).length, 1);
  const rows = await board(a.ctx("owner"));
  assert.ok(rows.length > 3 && rows.every((r) => r.move.what));
  assert.equal((await board(small.ctx("owner"))).some((r) => rows.some((x) => x.id === r.id)), false, "studios stay apart");
});
