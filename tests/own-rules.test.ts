/** Automations a studio makes itself, the focus view's actions, and reading messages. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db";
import { activities, clientPayments, clients, leads, memberships, milestones, notifications, ownRuns, ownRules, studioSettings, studios, tasks, users, type Role } from "@/db/schema";
import type { StudioContext } from "@/lib/auth";
import * as auto from "@/lib/automation-service";
import * as pay from "@/lib/client-money";
import { afterCall, focusOf, putOff } from "@/lib/day";
import { addLead } from "@/lib/lead-service";
import { deleteOwnRule, listOwnRules, saveOwnRule, switchOwnRule, tryOwnRule } from "@/lib/own-rule-service";
import { RECIPES, fits, sentence, type OwnRule } from "@/lib/own-rules";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { readLead, readTask } from "@/lib/read-text";

const D = today();
const tag = `own-${Date.now()}`;
const ids: { studios: string[]; users: string[] } = { studios: [], users: [] };
const A = {} as Record<Role, Actor>;
let other: Actor;
let seller2: Actor;
async function person(studioId: string, role: Role): Promise<Actor> {
  const [u] = await db.insert(users).values({ email: `${tag}-${ids.users.length}@example.test`, name: `${role} ${ids.users.length}`, passwordHash: "x" }).returning();
  ids.users.push(u.id);
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name: u.name, role };
}
async function studio() {
  const [s] = await db.insert(studios).values({ name: `${tag} ${ids.studios.length}` }).returning();
  ids.studios.push(s.id);
  await db.insert(studioSettings).values({ studioId: s.id });
  return s;
}
let S: Awaited<ReturnType<typeof studio>>;
before(async () => {
  S = await studio();
  for (const r of ["owner", "sales_manager", "salesperson", "designer", "project_manager", "accountant", "surveyor"] as Role[]) A[r] = await person(S.id, r);
  seller2 = await person(S.id, "salesperson");
  other = await person((await studio()).id, "owner");
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, ids.studios));
  await db.delete(users).where(inArray(users.id, ids.users));
  await db.$client.end();
});
const ctx = (a: Actor) => ({ studio: S, role: a.role, user: { id: a.userId, name: a.name }, studios: [] }) as unknown as StudioContext;
const add = (v: Partial<typeof leads.$inferInsert> = {}, name = "Noor") =>
  db.transaction((tx) => addLead(tx, S.id, { title: `${name} job`, projectType: "villa", segment: null, scope: "full_fit_out", community: null, building: null, areaSqft: null, budgetMinAed: null, budgetMaxAed: 100_000, timelineWeeks: null, notes: null, source: "self", channel: "phone", partnerUserId: null, ...v, client: { name, phone: "+971501112233", email: null, company: null } } as never, { userId: null, ownerId: v.ownerId === undefined ? A.salesperson.userId : v.ownerId, log: "x" }));
const rule = (r: Partial<OwnRule>): OwnRule => ({ name: "Test rule", trigger: { when: "lead_new" }, only: {}, steps: [{ do: "task", who: "designer", text: "Look at {job} for {client}", days: 2 }], ...r });
const mine = (leadId: string) => db.select().from(tasks).where(and(eq(tasks.leadId, leadId), eq(tasks.studioId, S.id)));
const own = async (leadId: string) => (await mine(leadId)).filter((t) => t.autoKey?.startsWith("own:"));
const clear = () => db.delete(ownRules).where(eq(ownRules.studioId, S.id));

it("says every ready idea as a sentence, and saves each of them", async () => {
  for (const r of RECIPES) {
    const text = sentence(r.rule, []);
    assert.ok(/^(When|\d+ days before)/.test(text) && !/undefined|NaN|null/.test(text), text);
    await saveOwnRule(A.owner, null, r.rule);
  }
  assert.equal((await listOwnRules(S.id)).rules.length, RECIPES.length);
  await clear();
});

it("runs only for the leads it is meant for, once", async () => {
  await saveOwnRule(A.sales_manager, null, rule({ only: { types: ["villa"], fromAed: 500_000 } }));
  const small = await add({ budgetMaxAed: 499_999 });
  const flat = await add({ projectType: "apartment", budgetMaxAed: 900_000 });
  const big = await add({ budgetMaxAed: 500_000 }, "Huda");
  assert.equal((await own(small.id)).length, 0);
  assert.equal((await own(flat.id)).length, 0);
  const [t] = await own(big.id);
  assert.deepEqual([t.title, t.assigneeId, t.dueOn], ["Look at Huda job for Huda", A.designer.userId, addDays(D, 2)]);
  await clear();
});

it("hands a lead over before the steps for its salesperson", async () => {
  await saveOwnRule(A.owner, null, rule({ steps: [{ do: "call", who: "sales", text: "Call {client}", days: 0 }, { do: "give", who: seller2.userId, text: "", days: 0 }] }));
  const lead = await add();
  assert.equal(lead.ownerId, seller2.userId);
  assert.equal((await db.select().from(leads).where(eq(leads.id, lead.id)))[0].ownerId, seller2.userId);
  const [t] = await own(lead.id);
  assert.deepEqual([t.assigneeId, t.kind], [seller2.userId, "follow_up"]);
  await clear();
});

it("reacts to a step, once per lead, and tells people where they may look", async () => {
  await saveOwnRule(A.owner, null, rule({ trigger: { when: "stage", stage: "design" }, steps: [{ do: "tell", who: "designer", text: "Start {job}", days: 0 }, { do: "task", who: "designer", text: "Samples for {job}", days: 3 }] }));
  const lead = await add();
  for (const to of ["survey", "design", "survey", "design"] as const) await db.transaction((tx) => auto.onStage(tx, lead, to));
  assert.equal((await own(lead.id)).length, 1);
  const told = await db.select().from(notifications).where(and(eq(notifications.userId, A.designer.userId), eq(notifications.title, `Start ${lead.title}`)));
  assert.equal(told.length, 1);
  assert.equal(told[0].href, "/dashboard");
  await clear();
});

it("notices leads that stay too long, and starts again on the next stay", async () => {
  const lead = await add({ stage: "quoted", stageAt: new Date(Date.now() - 6 * 86_400_000) } as never);
  const r = rule({ trigger: { when: "stuck", stage: "quoted", days: 7 }, steps: [{ do: "call", who: "sales", text: "Ask {client}", days: 0 }] });
  await saveOwnRule(A.owner, null, r);
  await auto.sweep(S.id);
  assert.equal((await own(lead.id)).length, 0, "six days is not a week");
  await db.update(leads).set({ stageAt: new Date(Date.now() - 7.1 * 86_400_000) }).where(eq(leads.id, lead.id));
  assert.equal((await tryOwnRule(A.owner, r)).count, 1);
  await auto.sweep(S.id);
  await auto.sweep(S.id);
  assert.equal((await own(lead.id)).length, 1);
  await db.update(leads).set({ stageAt: new Date(Date.now() - 9 * 86_400_000) }).where(eq(leads.id, lead.id));
  await auto.sweep(S.id);
  assert.equal((await own(lead.id)).length, 2, "a new stay counts again");
  await clear();
});

it("works for payments, the end of a job and happy clients", async () => {
  for (const [when, days] of [["paid"], ["ending", 14], ["happy"], ["job_done"]] as const) await saveOwnRule(A.owner, null, rule({ trigger: { when, days }, steps: [{ do: "task", who: "project_manager", text: `${when} {client}`, days: 1 }] }));
  const lead = await add({ stage: "won", wonValueAed: 50_000 } as never);
  await db.insert(milestones).values({ studioId: S.id, leadId: lead.id, name: "Fit-out", position: 0, startOn: addDays(D, -5), dueOn: addDays(D, 14) } as never);
  const [p] = await db.insert(clientPayments).values({ studioId: S.id, leadId: lead.id, position: 0, name: "Advance", netFils: 100, vatFils: 5, token: `${tag}-token-long-enough`, dueOn: D, invoiceNo: "INV-1", invoicedOn: D }).returning();
  await pay.receivePayment(A.accountant, p.id, { paidOn: D, paymentRef: "TT" });
  await auto.sweep(S.id);
  await db.transaction((tx) => auto.onReview(tx, lead, 3, null));
  await db.transaction((tx) => auto.onReview(tx, lead, 5, null));
  await db.transaction((tx) => auto.onJobDone(tx, lead));
  assert.deepEqual((await own(lead.id)).map((t) => t.title).sort(), ["ending Noor", "happy Noor", "job_done Noor", "paid Noor"]);
  await clear();
});

it("falls back to a manager when the person is gone, and rests when switched off", async () => {
  const gone = await person(S.id, "designer");
  await saveOwnRule(A.owner, null, rule({ steps: [{ do: "task", who: gone.userId, text: "Check {job}", days: 0 }] }));
  await db.delete(memberships).where(eq(memberships.userId, gone.userId));
  const [t] = await own((await add()).id);
  assert.ok([A.owner.userId, A.sales_manager.userId].includes(t.assigneeId!));
  const [r] = (await listOwnRules(S.id)).rules;
  await switchOwnRule(A.owner, r.id, false);
  assert.equal((await own((await add()).id)).length, 0);
  // Taking a rule away keeps the tasks it made.
  await deleteOwnRule(A.owner, r.id);
  assert.equal((await db.select().from(tasks).where(eq(tasks.id, t.id))).length, 1);
  assert.equal((await db.select().from(ownRuns).where(eq(ownRuns.ruleId, r.id))).length, 0);
});

it("keeps others out", async () => {
  await assert.rejects(saveOwnRule(A.salesperson, null, rule({})), /role/);
  await assert.rejects(tryOwnRule(A.designer, rule({})), /role/);
  await assert.rejects(saveOwnRule(A.owner, null, rule({ steps: [{ do: "task", who: other.userId, text: "Spy on it", days: 0 }] })), /Choose who/);
  await assert.rejects(saveOwnRule(A.owner, null, rule({ steps: [{ do: "give", who: A.designer.userId, text: "", days: 0 }] })), /sells/);
  await saveOwnRule(A.owner, null, rule({}));
  const [r] = (await listOwnRules(S.id)).rules;
  await assert.rejects(saveOwnRule(other, r.id, rule({ name: "Stolen" })), /gone/);
  await deleteOwnRule(other, r.id);
  await switchOwnRule(other, r.id, false);
  const [still] = (await listOwnRules(S.id)).rules;
  assert.deepEqual([still.name, still.on], ["Test rule", true]);
  await clear();
});

it("logs a call from the focus view and plans the next one", async () => {
  const lead = await add();
  const card = (await focusOf(ctx(A.salesperson))).find((c) => c.leadId === lead.id)!;
  assert.deepEqual([card.kind, card.talk, card.last], ["call", true, null]);
  await afterCall(ctx(A.salesperson), { leadId: lead.id, taskId: null, talked: true, note: "Wants oak", again: 3 });
  const [now] = await db.select().from(leads).where(eq(leads.id, lead.id));
  assert.ok(now.firstContactAt);
  const waiting = (await mine(lead.id)).filter((t) => !t.doneAt);
  assert.equal(waiting.length, 1, "the follow-up plan and the person don't both ask for a call");
  const next = waiting[0];
  assert.deepEqual([next.dueOn, next.kind, next.note?.split("\n")[0]], [addDays(D, 3), "follow_up", "Wants oak"]);
  await putOff(ctx(A.salesperson), next.id, 1);
  const again = (await focusOf(ctx(A.salesperson))).find((c) => c.taskId === next.id)!;
  assert.deepEqual([again.last?.body, again.href], ["Wants oak", `/leads/${lead.id}`]);
  await afterCall(ctx(A.salesperson), { leadId: lead.id, taskId: next.id, talked: false, note: null, again: null });
  assert.equal((await db.select().from(tasks).where(and(eq(tasks.id, next.id), isNull(tasks.doneAt)))).length, 0);
  await assert.rejects(afterCall(ctx(seller2), { leadId: lead.id, taskId: null, talked: true, note: null, again: null }), /can't update/);
  await assert.rejects(putOff(ctx(A.salesperson), next.id, 1), /already done/);
  assert.equal((await db.select().from(activities).where(and(eq(activities.leadId, lead.id), eq(activities.type, "call")))).length, 2);
  assert.ok(await db.select().from(clients).limit(1));
});

it("checks conditions without a budget", () => {
  const l = { projectType: "villa" as const, channel: "phone", budgetMinAed: null, budgetMaxAed: null, wonValueAed: null };
  assert.equal(fits({}, l), true);
  assert.equal(fits({ fromAed: 1 }, l), false);
  assert.equal(fits({ channel: "phone" }, l), true);
  assert.equal(fits({ channel: "instagram" }, l), false);
});

it("reads messages as people write them", () => {
  const is = (text: string, want: ReturnType<typeof readLead>) => { const { notes, ...got } = readLead(text); assert.ok(notes); assert.deepEqual(got, want, text); };
  is("[24/12/2026, 10:12] Noor Ali: Hi! We bought a villa in Dubai Hills, 4,200 sqft. Budget is around 600k. Need it done in 4 months. 050 123 4567", { channel: "whatsapp", clientName: "Noor Ali", phone: "050 123 4567", projectType: "villa", community: "Dubai Hills", areaSqft: 4200, budgetMaxAed: 600_000, timelineWeeks: 17 });
  is("Hello, I'm looking for someone to renovate our 2 bedroom apartment in JLT. AED 150,000 - 200,000. sara.k@example.com", { projectType: "apartment", scope: "renovation", community: "JLT", budgetMinAed: 150_000, budgetMaxAed: 200_000, email: "sara.k@example.com" });
  is("My name is Omar Haddad from Cedar Café, we take a 180 sqm unit in City Walk for a restaurant, 1.2 million dirhams, +971 55 987 6543", { clientName: "Omar Haddad", phone: "+971 55 987 6543", projectType: "f_and_b", community: "City Walk", areaSqft: 1938, budgetMaxAed: 1_200_000 });
  is("السلام عليكم، اسمي خالد. عندي فيلا في Al Barsha مساحتها ٣٥٠ متر والميزانية ٥٠٠ ألف درهم. ٠٥٠١٢٣٤٥٦٧", { clientName: "خالد", phone: "0501234567", projectType: "villa", community: "Al Barsha", areaSqft: 3767, budgetMaxAed: 500_000 });
  is("300-400k for a 2500 sq ft office in Business Bay, within 6 weeks", { projectType: "office", community: "Business Bay", areaSqft: 2500, budgetMinAed: 300_000, budgetMaxAed: 400_000, timelineWeeks: 6 });
  is("Flat in JVC, 80k, +971 50 123 9876", { projectType: "apartment", community: "JVC", budgetMaxAed: 80_000, phone: "+971 50 123 9876" });
  is("The ceiling is 3m high", {});
  // Nothing certain, nothing filled in.
  is("Hi, can you call me about my place? Thanks", {});
  is("We have 12 people and 3 floors", {});
  assert.deepEqual(readLead("  "), {});
});

it("reads messy text fast", () => {
  const from = Date.now();
  for (const s of ["1".repeat(4000), "1,000 ".repeat(700), "a@".repeat(2000), " ".repeat(4000) + "x", "+9 ".repeat(1300), "my name is A".repeat(300), "[1/1/2026, 1:1 ".repeat(260), "budget ".repeat(570), "Aa ".repeat(1300)]) readLead(s);
  assert.ok(Date.now() - from < 1500, `took ${Date.now() - from} ms`);
});

it("reads a task in one line", () => {
  const thursday = "2026-12-24";
  const is = (text: string, title: string, dueOn: string) => assert.deepEqual([readTask(text, thursday).title, readTask(text, thursday).dueOn], [title, dueOn], text);
  is("call Noor on Monday", "Call Noor", "2026-12-28");
  is("Send samples tomorrow", "Send samples", "2026-12-25");
  is("order the taps in 2 weeks", "Order the taps", "2027-01-07");
  is("next week visit the factory", "Visit the factory", "2026-12-31");
  is("Pay Friday Mosque deposit by thu", "Pay Friday Mosque deposit", "2026-12-31");
  is("Order sun shades", "Order sun shades", thursday);
  is("remind me to check the lights the day after tomorrow", "Check the lights", "2026-12-26");
  is("tomorrow", "Tomorrow", "2026-12-25");
});
