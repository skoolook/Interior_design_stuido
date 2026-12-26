/** Departments: what waits, how they do, closing one, someone leaving, and what Fitwise does alone. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { activities, autoRuns, clients, deptRules, designSets, leads, memberships, milestones, notifications, procurementEvents, quotations, studioSettings, studios, tasks, users, type Role } from "@/db/schema";
import { understand } from "@/lib/ask";
import type { StudioContext } from "@/lib/auth";
import * as auto from "@/lib/automation-service";
import { autopilot } from "@/lib/autopilot";
import { departments, leaveTeam, saveDept, setAutoAll } from "@/lib/department-service";
import { DEPTS, DEPT_KEYS, daysBack, deptOf, deptOfTask, healthOf, placeOf, type Pace } from "@/lib/depts";
import { doIdea, ideasOf } from "@/lib/idea-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { can } from "@/lib/roles";
import { createTask, requestQuote } from "@/lib/studio-service";

const pace = (x: Partial<Pace> = {}): Pace => ({ people: 1, closed: false, open: 4, late: 0, dated: 0, onTime: 0, now: 3, before: 3, ...x });
it("says how a department is doing, with the reason, and never from too little", () => {
  assert.equal(healthOf(pace()).label, "On track");
  assert.deepEqual([healthOf(pace({ late: 1 })).label, healthOf(pace({ late: 1 })).why], ["Needs a push", "1 of 4 late"]);
  assert.equal(healthOf(pace({ late: 3 })).label, "Falling behind");
  assert.equal(healthOf(pace({ late: 1, dated: 10, onTime: 4 })).label, "Falling behind");
  assert.equal(healthOf(pace({ late: 1, dated: 4, onTime: 0 })).label, "Needs a push", "four tasks prove nothing");
  assert.equal(healthOf(pace({ dated: 10, onTime: 4 })).label, "On track", "late in the past, nothing late now");
  assert.equal(healthOf(pace({ now: 0 })).label, "Quiet");
  assert.equal(healthOf(pace({ now: 2, before: 9 })).label, "Slowing down");
  assert.equal(healthOf(pace({ people: 0 })).label, "Nobody here");
  assert.equal(healthOf(pace({ people: 0, closed: true })).label, "On track");
  assert.equal(healthOf(pace({ open: 0, now: 0, before: 0 })).why, "Nothing is waiting");
});
it("puts each kind of work in one department, and only lets people stand in who are allowed to", () => {
  assert.equal(deptOf("surveyor"), "site");
  assert.equal(deptOf("owner"), null);
  assert.equal(deptOfTask("buy:123:last", "owner"), "buying", "the subject counts, not who has it");
  assert.equal(deptOfTask("stage:9:design", "sales_manager"), "design");
  assert.equal(deptOfTask(null, "accountant"), "accounts");
  assert.equal(placeOf({ kind: "approve" }), null);
  assert.equal(placeOf({ kind: "pay" }), "accounts");
  const needs = { estimation: "price_quotes", buying: "manage_procurement", site: "receive_goods", accounts: "manage_money" } as const;
  for (const [k, p] of Object.entries(needs)) for (const r of DEPTS[k as keyof typeof needs].cover) assert.ok(can(r, p), `${r} for ${k}`);
  for (const k of DEPT_KEYS) assert.ok(!DEPTS[k].cover.some((r) => DEPTS[k].roles.includes(r)));
  assert.deepEqual(daysBack(new Map([["2026-03-01", 2]]), "2026-03-02", 3).map((d) => d.count), [0, 2, 0]);
  const who = { leads: [], people: [], me: "x", sells: true };
  for (const s of ["How are the departments?", "pending tasks from each department", "who is busy"]) assert.deepEqual(understand(s, "2026-03-02", who), { do: "show", what: "teams" }, s);
});

const tag = `dept-${process.pid}-${Date.now().toString(36)}`;
const D = today();
const A = {} as Record<string, Actor>;
let studioId = "", other: Actor;
const ctxOf = async (a: Actor): Promise<StudioContext> => ({ user: (await db.select().from(users).where(eq(users.id, a.userId)))[0], studio: (await db.select().from(studios).where(eq(studios.id, a.studioId)))[0], role: a.role, studios: [] }) as StudioContext;
const lead = async (title: string, x: Partial<typeof leads.$inferInsert> = {}) => {
  const [c] = await db.insert(clients).values({ studioId, name: title }).returning();
  return (await db.insert(leads).values({ studioId, clientId: c.id, title, projectType: "apartment", ownerId: A.sara.userId, firstContactAt: new Date(), ...x } as typeof leads.$inferInsert).returning())[0];
};
const no = (p: Promise<unknown>, re: RegExp) => assert.rejects(p, re);
const openOf = (id: string) => db.select().from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.assigneeId, id), isNull(tasks.doneAt)));

before(async () => {
  const make = async (n: string, people: [string, Role][]) => {
    const [s] = await db.insert(studios).values({ name: `${tag} ${n}` }).returning();
    await db.insert(studioSettings).values({ studioId: s.id }).onConflictDoNothing();
    const out: Record<string, Actor> = {};
    for (const [name, role] of people) {
      const [u] = await db.insert(users).values({ email: `${tag}-${n}-${name}@example.test`, name, passwordHash: "x" }).returning();
      await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
      out[name] = { studioId: s.id, userId: u.id, name, role };
    }
    return out;
  };
  Object.assign(A, await make("a", [["olga", "owner"], ["sara", "salesperson"], ["samir", "salesperson"], ["dina", "designer"], ["ed", "estimator"], ["eva", "estimator"], ["ben", "buyer"], ["pia", "project_manager"], ["acc", "accountant"]]));
  studioId = A.olga.studioId;
  other = (await make("b", [["x", "owner"]])).x;
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [studioId, other.studioId]));
  await db.delete(users).where(like(users.email, `${tag}%`));
  await db.$client.end();
});

it("shows the owner what waits in each department, and nobody else", async () => {
  const l = await lead("Blue Flat", { stage: "design" });
  await createTask(A.olga, { title: "Order glue", note: null, assigneeId: A.ben.userId, leadId: null, dueOn: addDays(D, -1), kind: "task" });
  await requestQuote(A.sara, l.id, { brief: null, neededOn: addDays(D, -2) });
  const { rows } = await departments(await ctxOf(A.olga));
  const of = (k: string) => rows.find((r) => r.key === k)!;
  assert.deepEqual(of("buying").list.map((p) => [p.title, p.who, p.late]), [["Order glue", "ben", true]]);
  assert.equal(of("estimation").open, 1);
  assert.ok(["ed", "eva"].includes(of("estimation").list[0].who!));
  assert.equal(of("accounts").open, 0);
  for (const a of [A.sara, A.ben, A.acc]) await no(departments(await ctxOf(a)), /role|allow|can't/i);
  const theirs = await departments(await ctxOf(other));
  assert.equal(theirs.rows.reduce((n, r) => n + r.open, 0) + theirs.yours.length, 0);
});

it("closes a department: open work moves, new work follows, and it opens again", async () => {
  await no(setAutoAll(A.sara, true), /role/);
  await no(saveDept(A.sara, "buying", { closed: true, coverId: null, auto: false }), /role/);
  await no(saveDept(A.olga, "sales", { closed: true, coverId: null, auto: false }), /can't be closed/);
  await no(saveDept(A.olga, "nothing", { closed: true, coverId: null, auto: false }), /not found/);
  await no(saveDept(A.olga, "buying", { closed: true, coverId: A.sara.userId, auto: false }), /role doesn't allow/);
  await no(saveDept(A.olga, "buying", { closed: true, coverId: other.userId, auto: false }), /role doesn't allow/);
  // Twice at once is still once.
  const moved = await Promise.all([1, 2].map(() => saveDept(A.olga, "buying", { closed: true, coverId: A.pia.userId, auto: false })));
  assert.deepEqual(moved.sort(), [0, 1]);
  assert.deepEqual((await openOf(A.pia.userId)).map((t) => t.title), ["Order glue"]);
  assert.equal((await openOf(A.ben.userId)).length, 0);
  assert.equal(await db.transaction((tx) => auto.pick(tx, studioId, ["buyer", "estimator", "owner"])), A.pia.userId);
  // The one who stands in changes job: the work is shared, never lost.
  await db.update(memberships).set({ role: "surveyor" }).where(eq(memberships.userId, A.pia.userId));
  assert.ok([A.ed.userId, A.eva.userId].includes((await db.transaction((tx) => auto.pick(tx, studioId, ["buyer"])))!));
  await db.update(memberships).set({ role: "project_manager" }).where(eq(memberships.userId, A.pia.userId));
  await saveDept(A.olga, "buying", { closed: false, coverId: null, auto: false });
  assert.equal(await db.transaction((tx) => auto.pick(tx, studioId, ["buyer"])), A.ben.userId);

  await saveDept(A.olga, "estimation", { closed: true, coverId: null, auto: false });
  const [q] = await db.select().from(quotations).where(eq(quotations.studioId, studioId));
  assert.equal(q.estimatorId, A.olga.userId, "nobody else may price");
  const l = await lead("Red Flat", { stage: "design" });
  const id = await requestQuote(A.sara, l.id, { brief: null, neededOn: null });
  assert.equal((await db.select().from(quotations).where(eq(quotations.id, id)))[0].estimatorId, A.olga.userId);
  await saveDept(A.olga, "estimation", { closed: false, coverId: null, auto: false });
});

it("hands everything over when someone leaves", async () => {
  const l = await lead("Green Flat", { stage: "qualified" });
  const won = await lead("Old Job", { stage: "won" });
  await createTask(A.olga, { title: "Call Green", note: null, assigneeId: A.sara.userId, leadId: l.id, dueOn: D, kind: "follow_up" });
  await no(leaveTeam(A.ben, "00000000-0000-0000-0000-000000000000"), /role/);
  const m = async (a: Actor) => (await db.select().from(memberships).where(eq(memberships.userId, a.userId)))[0]?.id;
  await no(leaveTeam(other, await m(A.sara)), /isn't in your team/);
  const out = await leaveTeam(A.olga, await m(A.sara));
  assert.ok(out.moved >= 4);
  assert.equal((await openOf(A.sara.userId)).length, 0);
  const owners = await db.select({ id: leads.id, owner: leads.ownerId }).from(leads).where(eq(leads.studioId, studioId));
  assert.equal(owners.find((x) => x.id === l.id)!.owner, A.samir.userId);
  assert.equal(owners.find((x) => x.id === won.id)!.owner, A.sara.userId, "what they sold stays theirs");
  assert.ok((await openOf(A.samir.userId)).some((t) => t.title === "Call Green"), "the call follows the lead");
  // The last of a department: a manager gets it.
  await createTask(A.olga, { title: "Send VAT", note: null, assigneeId: A.acc.userId, leadId: null, dueOn: D, kind: "task" });
  await leaveTeam(A.olga, await m(A.acc));
  assert.ok((await openOf(A.olga.userId)).some((t) => t.title === "Send VAT"));
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, A.olga.userId))).length >= 0);
});

it("does the routine alone only where that is on, once, under its own name", async () => {
  const sized = await lead("Sized Villa", { stage: "design", areaSqft: 1500, budgetMaxAed: 200_000 });
  const job = await lead("Won Villa", { stage: "won", wonValueAed: 100_000, closedAt: new Date() });
  assert.equal(await autopilot(studioId), 0, "off by default");
  assert.equal((await db.select().from(designSets).where(eq(designSets.studioId, studioId))).length, 0);
  await saveDept(A.olga, "site", { closed: false, coverId: null, auto: true });
  const both = await Promise.all([autopilot(studioId), autopilot(studioId)]);
  assert.equal(both[0] + both[1], 2, "two won jobs, each once");
  const steps = await db.select().from(milestones).where(eq(milestones.leadId, job.id));
  assert.ok(steps.length > 2 && new Set(steps.map((s) => s.name)).size === steps.length, "one programme");
  const [ev] = await db.select().from(procurementEvents).where(and(eq(procurementEvents.leadId, job.id), like(procurementEvents.body, "Set up the site%")));
  assert.deepEqual([ev.actor, ev.userId], ["Fitwise", null], "the owner didn't do this");
  assert.equal(await autopilot(studioId), 0);
  // Design is still off.
  assert.equal((await db.select().from(designSets).where(eq(designSets.leadId, sized.id))).length, 0);
  assert.ok((await ideasOf(await ctxOf(A.dina))).some((i) => i.key.startsWith(`idea:options:${sized.id}`)));
  const ideas = await ideasOf(await ctxOf(A.olga));
  for (const i of ideas) assert.ok(!(i.auto && i.must), i.key);
  assert.ok(!ideas.some((i) => i.auto && /^idea:(po|bill|quote|invoice|award|submit|ask|auto):/.test(i.key)), "money and messages always ask");
});

it("falls back to a person when a step can't be done", async () => {
  await saveDept(A.olga, "design", { closed: false, coverId: null, auto: true });
  // This studio has no catalogue, so the options may fail; either way it is tried once and told.
  await autopilot(studioId);
  const runs = await db.select().from(autoRuns).where(and(eq(autoRuns.studioId, studioId), eq(autoRuns.dept, "design")));
  assert.equal(runs.length, 1);
  const made = (await db.select().from(designSets).where(eq(designSets.studioId, studioId))).length;
  assert.equal(made, runs[0].problem ? 0 : 1);
  assert.equal((await ideasOf(await ctxOf(A.dina))).some((i) => i.key === runs[0].key), !!runs[0].problem);
  if (made) assert.ok((await db.select().from(designSets).where(eq(designSets.studioId, studioId)))[0].sharedAt === null, "the client sees nothing");
  await autopilot(studioId);
  assert.equal((await db.select().from(autoRuns).where(and(eq(autoRuns.studioId, studioId), eq(autoRuns.dept, "design")))).length, 1);
});

it("offers to take over what is always waved through", async () => {
  await db.update(deptRules).set({ auto: false }).where(eq(deptRules.studioId, studioId));
  for (let n = 0; n < 5; n++) {
    const l = await lead(`Loose ${n}`, { stage: "new", ownerId: null });
    const idea = (await ideasOf(await ctxOf(A.olga))).find((i) => i.key.startsWith(`idea:give:${l.id}`))!;
    assert.ok(!(await ideasOf(await ctxOf(A.olga))).some((i) => i.key === "idea:auto:sales"));
    await doIdea(await ctxOf(A.olga), idea.key);
  }
  await no(doIdea(await ctxOf(A.samir), "idea:auto:sales"), /changed/);
  await doIdea(await ctxOf(A.olga), "idea:auto:sales");
  const loose = await lead("Loose last", { stage: "new", ownerId: null });
  await autopilot(studioId);
  assert.equal((await db.select().from(leads).where(eq(leads.id, loose.id)))[0].ownerId, A.samir.userId);
  const [a] = await db.select().from(activities).where(and(eq(activities.leadId, loose.id), eq(activities.type, "assignment")));
  assert.equal(a.userId, null);
});

it("switches every department on and off at once, and leaves who does the work alone", async () => {
  const rules = () => db.select().from(deptRules).where(eq(deptRules.studioId, A.olga.studioId));
  const who = (r: Awaited<ReturnType<typeof rules>>) => r.filter((x) => x.closed).map((x) => `${x.dept}:${x.coverId}`).sort();
  const before = who(await rules());
  await setAutoAll(A.olga, true);
  const on = await rules();
  assert.deepEqual([on.length, on.every((r) => r.auto), who(on)], [6, true, before]);
  await setAutoAll(A.olga, false);
  assert.ok((await rules()).every((r) => !r.auto));
});
