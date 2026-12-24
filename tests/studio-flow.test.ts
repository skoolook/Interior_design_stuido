/** From a lead to a running job, against a real database. Everything sits in its own studios, deleted at the end. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  clients, procurementProjects, leads, memberships, milestones, notifications, procurementItems, products, quotationLines, quotations, stockMoves, studioSettings, studios, tasks, users, type Role,
} from "@/db/schema";
import { starterProducts } from "@/lib/library";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import * as svc from "@/lib/studio-service";

const D = today();
const tag = `flow-${Date.now()}`;
const studioIds: string[] = [];
const userIds: string[] = [];

async function makeStudio(name: string, roles: Role[]) {
  const [studio] = await db.insert(studios).values({ name: `${tag} ${name}`, minMarginPct: 20 }).returning();
  studioIds.push(studio.id);
  await db.insert(studioSettings).values({ studioId: studio.id });
  const actors = {} as Record<Role, Actor>;
  for (const role of roles) {
    const [u] = await db.insert(users).values({ email: `${tag}-${name}-${role}@example.test`, name: `${name} ${role}`, passwordHash: "x" }).returning();
    userIds.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: studio.id, role });
    actors[role] = { studioId: studio.id, userId: u.id, name: u.name, role };
  }
  const [client] = await db.insert(clients).values({ studioId: studio.id, name: "Client" }).returning();
  const lead = async (title: string) =>
    (await db.insert(leads).values({ studioId: studio.id, clientId: client.id, title, projectType: "villa", stage: "design", ownerId: actors.salesperson?.userId, timelineWeeks: 10 }).returning())[0].id;
  return { id: studio.id, actors, lead };
}
type S = Awaited<ReturnType<typeof makeStudio>>;
let a: S;
let b: S;
before(async () => {
  a = await makeStudio("A", ["owner", "sales_manager", "salesperson", "estimator", "project_manager", "surveyor", "partner"]);
  b = await makeStudio("B", ["owner"]);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, studioIds));
  await db.delete(users).where(inArray(users.id, userIds));
  await db.$client.end();
});

const get = async (id: string) => (await db.select().from(quotations).where(eq(quotations.id, id)))[0];
const line = (name: string, costFils: number, priceFils: number, extra: Partial<svc.QuoteLineInput> = {}): svc.QuoteLineInput => ({
  productId: null, room: "Living", name, spec: null, trade: "joinery", labour: false, optional: false, unit: "pcs", quantity: 2, costFils, priceFils, ...extra,
});
const input = (lines: svc.QuoteLineInput[], extra: Partial<svc.QuoteInput> = {}): svc.QuoteInput => ({ discountPct: 0, validUntil: addDays(D, 30), paymentTerms: null, notes: null, lines, ...extra });
async function priced(lines: svc.QuoteLineInput[], extra: Partial<svc.QuoteInput> = {}) {
  const leadId = await a.lead(`Lead ${Math.random()}`);
  const id = await svc.requestQuote(a.actors.salesperson, leadId, { brief: "x", neededOn: null });
  await svc.saveQuote(a.actors.estimator, id, (await get(id)).updatedAt.toISOString(), input(lines, extra));
  return { id, leadId };
}
const told = async (userId: string, title: RegExp) => (await db.select().from(notifications).where(eq(notifications.userId, userId))).some((n) => title.test(n.title));

it("runs from request to a job on site", async () => {
  const { id, leadId } = await priced([line("Wardrobe", 100_000, 200_000), line("Fitting", 20_000, 40_000, { labour: true }), line("Extra", 1, 5_000, { optional: true })]);
  assert.equal((await get(id)).estimatorId, a.actors.estimator.userId, "goes to the estimator by itself");
  await assert.rejects(svc.sendQuote(a.actors.salesperson, id), /./, "not before it is ready");
  assert.equal(await svc.submitQuote(a.actors.estimator, id), "ready");
  assert.ok(await told(a.actors.salesperson.userId, /ready/i), "sales is told");
  const { token } = await get(id);
  await assert.rejects(svc.answerQuote(token, { accept: true, name: "Noor", reason: null }), /./, "a client can't accept what was not sent");
  await svc.sendQuote(a.actors.salesperson, id);
  assert.equal((await db.select().from(leads).where(eq(leads.id, leadId)))[0].stage, "quoted");
  const followUps = () => db.select().from(tasks).where(and(eq(tasks.quotationId, id), eq(tasks.kind, "follow_up")));
  assert.equal((await followUps()).length, 1);

  // Two clicks at once must still make one job.
  const twice = await Promise.allSettled([1, 2].map(() => svc.answerQuote(token, { accept: true, name: "Noor", reason: null })));
  assert.equal(twice.filter((r) => r.status === "fulfilled").length, 1);
  const [won] = await db.select().from(leads).where(eq(leads.id, leadId));
  assert.deepEqual([won.stage, won.wonValueAed], ["won", 4_800]);
  const items = await db.select().from(procurementItems).where(eq(procurementItems.leadId, leadId));
  assert.deepEqual(items.map((i) => [i.name, i.quantity, i.budgetRateFils]), [["Wardrobe", 2, 100_000]], "materials only, at cost");
  const [job] = await db.select().from(procurementProjects).where(eq(procurementProjects.leadId, leadId));
  assert.deepEqual([job.budgetFils, job.otherCostsFils], [200_000, 40_000]);
  assert.equal((await db.select().from(milestones).where(eq(milestones.leadId, leadId))).length, 7);
  assert.ok((await followUps()).every((t) => t.doneAt), "the follow-up closes itself");
});

it("sends a thin margin to a manager first", async () => {
  const { id } = await priced([line("Cheap", 90_000, 100_000)]);
  assert.equal(await svc.submitQuote(a.actors.estimator, id), "review");
  await assert.rejects(svc.sendQuote(a.actors.salesperson, id), /./);
  await assert.rejects(svc.reviewQuote(a.actors.estimator, id, true, null), /role/);
  await svc.reviewQuote(a.actors.owner, id, false, "Raise the price");
  assert.deepEqual([(await get(id)).status, (await get(id)).reason], ["pricing", "Raise the price"]);
  await svc.submitQuote(a.actors.estimator, id);
  await svc.reviewQuote(a.actors.owner, id, true, null);
  assert.equal((await get(id)).status, "ready");
});

it("never loses a colleague's changes", async () => {
  const { id } = await priced([line("A", 1, 100)]);
  const seen = (await get(id)).updatedAt.toISOString();
  const r = await Promise.allSettled([1, 2].map((n) => svc.saveQuote(a.actors.estimator, id, seen, input([line(`Take ${n}`, 1, 100)]))));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal((await db.select().from(quotationLines).where(eq(quotationLines.quotationId, id))).length, 1);
});

it("makes a new version and closes the old link", async () => {
  const { id } = await priced([line("A", 100, 1_000)]);
  await svc.submitQuote(a.actors.estimator, id);
  await svc.sendQuote(a.actors.salesperson, id);
  const old = await get(id);
  await assert.rejects(svc.saveQuote(a.actors.estimator, id, old.updatedAt.toISOString(), input([])), /new version/);
  const next = await get(await svc.reviseQuote(a.actors.salesperson, id));
  assert.deepEqual([next.number, next.version, next.status], [old.number, 2, "pricing"]);
  assert.notEqual(next.token, old.token);
  assert.equal((await db.select().from(quotationLines).where(eq(quotationLines.quotationId, next.id))).length, 1);
  await assert.rejects(svc.answerQuote(old.token, { accept: true, name: "N", reason: null }), /./);
});

it("refuses an expired quotation, an empty one, and records a no", async () => {
  const { id } = await priced([line("A", 100, 1_000)]);
  await svc.submitQuote(a.actors.estimator, id);
  await svc.sendQuote(a.actors.salesperson, id);
  const { token } = await get(id);
  await db.update(quotations).set({ validUntil: addDays(D, -1) }).where(eq(quotations.id, id));
  await assert.rejects(svc.answerQuote(token, { accept: true, name: "N", reason: null }), /expired/i);
  await db.update(quotations).set({ validUntil: addDays(D, 1) }).where(eq(quotations.id, id));
  await svc.answerQuote(token, { accept: false, name: "N", reason: "Too dear" });
  assert.deepEqual([(await get(id)).status, (await get(id)).reason], ["declined", "Too dear"]);
  const empty = await priced([]);
  await assert.rejects(svc.submitQuote(a.actors.estimator, empty.id), /./);
});

it("keeps studios and roles apart", async () => {
  const { id, leadId } = await priced([line("A", 100, 1_000)]);
  const seen = (await get(id)).updatedAt.toISOString();
  const [p] = await db.insert(products).values({ studioId: b.id, code: "X", name: "Theirs", unit: "pcs", costFils: 1, priceFils: 2 }).returning();
  for (const [what, call] of Object.entries({
    "save as another studio": () => svc.saveQuote(b.actors.owner, id, seen, input([])),
    "submit as another studio": () => svc.submitQuote(b.actors.owner, id),
    "revise as another studio": () => svc.reviseQuote(b.actors.owner, id),
    "price as sales": () => svc.saveQuote(a.actors.salesperson, id, seen, input([])),
    "another studio's product on a line": () => svc.saveQuote(a.actors.estimator, id, seen, input([line("X", 1, 2, { productId: p.id })])),
    "another studio's product": () => svc.saveProduct(a.actors.owner, p.id, { ...starterProducts(10)[0], code: "Q" }),
    "another studio's stock": () => svc.moveStock(a.actors.owner, p.id, { kind: "in", quantity: 1, leadId: null, note: null }),
    "catalogue as sales": () => svc.importProducts(a.actors.salesperson, starterProducts(10)),
    "task for a stranger": () => svc.createTask(a.actors.owner, { title: "x", note: null, assigneeId: b.actors.owner.userId, leadId: null, dueOn: null, kind: "task" }),
    "task on another studio's lead": () => svc.createTask(b.actors.owner, { title: "x", note: null, assigneeId: b.actors.owner.userId, leadId, dueOn: null, kind: "task" }),
    "task as a partner": () => svc.createTask(a.actors.partner, { title: "x", note: null, assigneeId: a.actors.owner.userId, leadId: null, dueOn: null, kind: "task" }),
  }))
    await assert.rejects(call, (e: Error) => e.name === "ProcurementError" || e.constructor.name === "ProcurementError", what);
});

it("reports progress from site and tells the others when it is held up", async () => {
  const leadId = await a.lead("Site");
  await db.update(leads).set({ stage: "won" }).where(eq(leads.id, leadId));
  await svc.startPlan(a.actors.project_manager, leadId);
  await assert.rejects(svc.startPlan(a.actors.project_manager, leadId), /./, "only one programme");
  const [step] = await db.select().from(milestones).where(eq(milestones.leadId, leadId));
  await svc.reportStep(a.actors.surveyor, step.id, { progress: 40, blocker: "No water on site" });
  assert.ok(await told(a.actors.project_manager.userId, /held up/i));
  await assert.rejects(svc.reportStep(a.actors.salesperson, step.id, { progress: 50, blocker: null }), /role/);
  await assert.rejects(svc.reportStep(b.actors.owner, step.id, { progress: 50, blocker: null }), /./);
});

it("imports, updates by code, and never lets stock go below zero", async () => {
  const rows = starterProducts(40);
  await svc.importProducts(a.actors.estimator, rows);
  await svc.importProducts(a.actors.estimator, [{ ...rows[0], name: "Renamed" }, { ...rows[0], name: "Renamed twice" }]);
  const mine = await db.select().from(products).where(eq(products.studioId, a.id));
  assert.equal(mine.length, rows.length);
  const p = mine.find((x) => x.code === rows[0].code)!;
  assert.equal(p.name, "Renamed twice");
  const move = (kind: "in" | "out" | "count", quantity: number) => svc.moveStock(a.actors.estimator, p.id, { kind, quantity, leadId: null, note: null });
  await move("in", 10);
  const r = await Promise.allSettled([1, 2, 3].map(() => move("out", 4)));
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 2, "three people can't take 12 of 10");
  await move("count", 7.5);
  assert.equal((await svc.onHand(db, [p.id])).get(p.id), 7.5);
  assert.equal((await db.select().from(stockMoves).where(eq(stockMoves.productId, p.id))).length, 4);
});
