import "server-only";
import { and, asc, desc, eq, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { buildHours, builds, leads, memberships, procurementItems, products, stockMoves, studioSettings, tasks, users } from "@/db/schema";
import { make, pick } from "./automation-service";
import { first, type Sent } from "./once";
import { addDays, dayText, lineTotal, moneyShort, orderQuantity, qtyText, roundQty, today } from "./procurement";
import { committedNet, fail, itemProgress, lockProject, need, record, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { moveStock, notify } from "./studio-service";
import { BUILD_LABEL, NEXT, hoursFils, isOpen, planFils, type BuildStage } from "./workshop";

/**
 * What the studio makes in its own workshop. A thing on a job's list is bought, taken from the store or made here,
 * and never two of them for the same piece. Its hours and boards count in the job's cost from the first day.
 */
const mayWork = (a: Pick<Actor, "role">) => can(a.role, "manage_procurement") || can(a.role, "receive_goods");
const needWork = (a: Actor) => { if (!mayWork(a)) fail("Your role can't do that"); };

export async function setRate(actor: Actor, rateFils: number | null) {
  need(actor, "approve_spend");
  if (!rateFils || rateFils < 100 || rateFils > 100_000) fail("An hour costs between AED 1 and AED 1,000");
  await db.insert(studioSettings).values({ studioId: actor.studioId, workshopRateFils: rateFils }).onConflictDoUpdate({ target: studioSettings.studioId, set: { workshopRateFils: rateFils } });
}
const rateOf = async (tx: Tx | typeof db, studioId: string) => (await tx.select({ r: studioSettings.workshopRateFils }).from(studioSettings).where(eq(studioSettings.studioId, studioId)))[0]?.r ?? null;
export const workshopSet = async (studioId: string) => !!(await rateOf(db, studioId));

export type Plan = { itemId: string; minutes: number; materialsFils: number };
/** Puts things on the workshop's list instead of on an order. */
export async function startBuilds(actor: Actor, leadId: string, plans: Plan[], dueOn: string, assigneeId: string | null) {
  need(actor, "manage_procurement");
  if (!plans.length) fail("Select at least one item");
  if (new Set(plans.map((p) => p.itemId)).size !== plans.length) fail("The same item is there twice");
  if (dueOn < today()) fail("The day it is needed has passed already");
  if (plans.some((p) => p.minutes <= 0)) fail("Write how many hours each one takes");
  if (plans.some((p) => p.minutes > 10_000 * 60)) fail("That is more than 10,000 hours. Check it.");
  return db.transaction(async (tx) => {
    const project = await lockProject(tx, actor.studioId, leadId), rate = await rateOf(tx, actor.studioId);
    if (!rate) fail("First a manager writes down what an hour in the workshop costs");
    const ids = plans.map((p) => p.itemId);
    const items = await tx.select().from(procurementItems).where(and(inArray(procurementItems.id, ids), eq(procurementItems.leadId, leadId)));
    if (items.length !== ids.length) fail("Item not found");
    const progress = await itemProgress(tx, ids);
    const rows = plans.map((p) => {
      const item = items.find((i) => i.id === p.itemId)!, quantity = roundQty(orderQuantity(item) - progress.get(item.id)!.ordered);
      if (quantity <= 0) fail(`${item.name} is already ordered, in your store or being made`);
      return { studioId: actor.studioId, leadId, itemId: item.id, quantity, dueOn, assigneeId, plannedMinutes: p.minutes, rateFils: rate, plannedMaterialsFils: p.materialsFils, createdById: actor.userId, name: item.name, unit: item.unit };
    });
    const cost = rows.reduce((s, r) => s + planFils(r), 0), left = project.budgetFils - (await committedNet(tx, leadId));
    if (project.budgetFils > 0 && cost > left && !can(actor.role, "approve_spend")) fail(`This takes the job ${moneyShort(cost - left)} over its budget. Ask a manager to start it.`);
    if (assigneeId) {
      const [m] = await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, assigneeId)));
      if (!m || !mayWork(m)) fail("Choose someone who works with the workshop");
    }
    const [job] = await tx.select({ title: leads.title }).from(leads).where(eq(leads.id, leadId));
    const made = await tx.insert(builds).values(rows).returning({ id: builds.id, itemId: builds.itemId });
    const to = assigneeId ?? (await pick(tx, actor.studioId, ["project_manager", "sales_manager", "owner"]));
    for (const r of rows) {
      const { id } = made.find((m) => m.itemId === r.itemId)!;
      await make(tx, actor.studioId, { key: `build:${id}`, to, title: `Make ${r.name} for ${job.title}`.slice(0, 200), note: `${qtyText(r.quantity, r.unit)}, in your workshop`, due: dueOn, leadId });
      await record(tx, actor, { leadId }, `Makes ${qtyText(r.quantity, r.unit)} ${r.name} in the workshop`);
    }
    return made.map((m) => m.id);
  });
}

async function lock(tx: Tx, actor: Actor, id: string) {
  const [ref] = await tx.select({ leadId: builds.leadId }).from(builds).where(and(eq(builds.id, id), eq(builds.studioId, actor.studioId)));
  if (!ref) fail("This is no longer there. Reload the page.");
  await lockProject(tx, actor.studioId, ref.leadId);
  const [row] = await tx.select({ b: builds, name: procurementItems.name, unit: procurementItems.unit }).from(builds).innerJoin(procurementItems, eq(procurementItems.id, builds.itemId)).where(eq(builds.id, id));
  return row ?? fail("This is no longer there. Reload the page.");
}

export async function moveBuild(actor: Actor, id: string, to: BuildStage, note: string | null) {
  needWork(actor);
  if (to === "stopped") need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { b, name } = await lock(tx, actor, id);
    if (b.stage === to) return; // Pressed twice.
    if (!NEXT[b.stage].includes(to)) fail("Someone has moved it already. Reload the page.");
    const redo = b.stage === "made" && to === "making";
    if (redo && !note) fail("Write what has to be put right");
    if (to === "made" && !(await tx.select({ id: buildHours.id }).from(buildHours).where(eq(buildHours.buildId, id)).limit(1)).length) fail("First write down the hours it took, so the job's cost is right");
    const now = new Date();
    await tx.update(builds).set({
      stage: to, ...(note && { note }), ...(to === "making" && !b.startedAt && { startedAt: now }),
      ...(to === "made" && b.stage === "making" && { madeAt: now, checkedById: actor.userId }), ...(redo && { madeAt: null, checkedById: null }), outAt: to === "out" ? now : null,
    }).where(eq(builds.id, id));
    const task = and(eq(tasks.studioId, actor.studioId), eq(tasks.autoKey, `build:${id}`));
    await tx.update(tasks).set({ doneAt: isOpen(to) ? null : sql`coalesce(${tasks.doneAt}, now())` }).where(task);
    await record(tx, actor, { leadId: b.leadId }, redo ? `Back to the workshop: ${name}. ${note}`.slice(0, 500) : `Workshop, ${name}: ${BUILD_LABEL[to]}`);
    if (redo) await notify(tx, actor.studioId, [b.assigneeId], actor.userId, { title: `Not right yet: ${name}`.slice(0, 200), detail: note!, href: `/procurement/workshop?at=${id}#${id}` });
  });
}
/** The truck that took it to site has unloaded it. */
export async function broughtOut(tx: Tx, studioId: string, ids: string[]) {
  if (ids.length) await tx.update(builds).set({ stage: "out", outAt: new Date() }).where(and(eq(builds.studioId, studioId), inArray(builds.id, ids), eq(builds.stage, "made")));
}

export async function changePlan(actor: Actor, id: string, i: { minutes: number; materialsFils: number; dueOn: string; assigneeId: string | null }) {
  need(actor, "manage_procurement");
  if (i.minutes <= 0 || i.minutes > 10_000 * 60) fail("Write how many hours each one takes");
  await db.transaction(async (tx) => {
    const { b, name } = await lock(tx, actor, id);
    if (!isOpen(b.stage)) fail("It is finished already");
    if (i.dueOn !== b.dueOn && i.dueOn < today()) fail("The day it is needed has passed already");
    if (i.assigneeId && i.assigneeId !== b.assigneeId) {
      const [m] = await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, i.assigneeId)));
      if (!m || !mayWork(m)) fail("Choose someone who works with the workshop");
    }
    await tx.update(builds).set({ plannedMinutes: i.minutes, plannedMaterialsFils: i.materialsFils, dueOn: i.dueOn, assigneeId: i.assigneeId }).where(eq(builds.id, id));
    await tx.update(tasks).set({ dueOn: i.dueOn, ...(i.assigneeId && { assigneeId: i.assigneeId }) }).where(and(eq(tasks.studioId, actor.studioId), eq(tasks.autoKey, `build:${id}`), isNull(tasks.doneAt)));
    if (i.dueOn !== b.dueOn) await record(tx, actor, { leadId: b.leadId }, `${name} is ready on ${dayText(i.dueOn)}, was ${dayText(b.dueOn)}`);
  });
}

export async function addHours(actor: Actor, id: string, i: { who: string; day: string; minutes: number }, sent?: Sent | null) {
  needWork(actor);
  if (i.minutes <= 0 || i.minutes > 24 * 60) fail("One day has between 0 and 24 hours");
  if (i.day > today()) fail("The day can't be in the future");
  if (i.day < addDays(today(), -60)) fail("That is more than two months ago. Check the day.");
  await db.transaction(async (tx) => {
    if (!(await first(tx, actor, sent))) return;
    // One at a time per studio, so two forms can't give one person more than a day has.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`hours:${actor.studioId}`}))`);
    const { b } = await lock(tx, actor, id);
    if (b.stage === "out" || b.stage === "stopped") fail("It is finished already");
    const [same] = await tx.select({ n: sql<number>`coalesce(sum(${buildHours.minutes}), 0)::int` }).from(buildHours).where(and(eq(buildHours.studioId, actor.studioId), eq(buildHours.day, i.day), sql`lower(${buildHours.who}) = lower(${i.who})`));
    if (same.n + i.minutes > 24 * 60) fail(`${i.who} has ${Math.round(same.n / 6) / 10} hours on that day already`);
    await tx.insert(buildHours).values({ studioId: actor.studioId, buildId: id, who: i.who, day: i.day, minutes: i.minutes, rateFils: (await rateOf(tx, actor.studioId)) ?? b.rateFils, byId: actor.userId });
    if (b.stage === "to_make") await tx.update(builds).set({ stage: "making", startedAt: new Date() }).where(eq(builds.id, id));
  });
}
export async function removeHours(actor: Actor, id: string) {
  needWork(actor);
  await db.transaction(async (tx) => {
    const [h] = await tx.select().from(buildHours).where(and(eq(buildHours.id, id), eq(buildHours.studioId, actor.studioId)));
    if (!h) return; // Pressed twice.
    const { b } = await lock(tx, actor, h.buildId);
    if (h.byId !== actor.userId && !can(actor.role, "approve_spend")) fail("Only the person who wrote it, or a manager, can take it off");
    if (!isOpen(b.stage) && !can(actor.role, "approve_spend")) fail("It is finished already");
    await tx.delete(buildHours).where(eq(buildHours.id, id));
  });
}
/** Boards, hinges and paint from the store, for one piece. */
export async function takeFor(actor: Actor, id: string, code: string, quantity: number) {
  const [b] = await db.select().from(builds).where(and(eq(builds.id, id), eq(builds.studioId, actor.studioId)));
  if (!b) fail("This is no longer there. Reload the page.");
  if (!isOpen(b.stage)) fail("It is finished already");
  const [p] = await db.select({ id: products.id }).from(products).where(and(eq(products.studioId, actor.studioId), sql`lower(${products.code}) = lower(${code})`)).limit(1);
  if (!p) fail("No product has this code");
  await moveStock(actor, p.id, { kind: "out", quantity, leadId: b.leadId, note: null, buildId: id });
}

// Reading ------------------------------------------------------------------------------------------------

const OLD = 30;
/** Everything open, and what was finished in the past month. */
export async function workshop(studioId: string) {
  const since = new Date(Date.now() - OLD * 86_400_000), D = today(), week = addDays(D, -6);
  const rows = await db.select({ b: builds, name: procurementItems.name, unit: procurementItems.unit, spec: procurementItems.spec, room: procurementItems.room, requiredOn: procurementItems.requiredOn, budgetRateFils: procurementItems.budgetRateFils, job: leads.title, who: users.name })
    .from(builds).innerJoin(procurementItems, eq(procurementItems.id, builds.itemId)).innerJoin(leads, eq(leads.id, builds.leadId)).leftJoin(users, eq(users.id, builds.assigneeId))
    .where(and(eq(builds.studioId, studioId), or(inArray(builds.stage, ["to_make", "making", "made"]), and(eq(builds.stage, "out"), gte(builds.outAt, since)))))
    .orderBy(asc(builds.dueOn), asc(builds.createdAt));
  const ids = rows.map((r) => r.b.id);
  const [hours, taken, rate, [worked]] = await Promise.all([
    ids.length ? db.select({ h: buildHours, by: users.name }).from(buildHours).leftJoin(users, eq(users.id, buildHours.byId)).where(inArray(buildHours.buildId, ids)).orderBy(desc(buildHours.day), desc(buildHours.createdAt)) : [],
    ids.length ? db.select({ buildId: stockMoves.buildId, name: products.name, unit: products.unit, n: sql<string>`-sum(${stockMoves.quantity})`, fils: sql<string>`-sum(${stockMoves.quantity} * coalesce(${stockMoves.costFils}, 0))` }).from(stockMoves).innerJoin(products, eq(products.id, stockMoves.productId)).where(inArray(stockMoves.buildId, ids)).groupBy(stockMoves.buildId, products.id) : [],
    rateOf(db, studioId),
    db.select({ n: sql<number>`coalesce(sum(${buildHours.minutes}), 0)::int` }).from(buildHours).where(and(eq(buildHours.studioId, studioId), gte(buildHours.day, week))),
  ]);
  const hoursOf = Map.groupBy(hours, (h) => h.h.buildId), takenOf = Map.groupBy(taken, (x) => x.buildId!);
  return {
    rate, weekMinutes: worked.n,
    rows: rows.map(({ b, ...r }) => {
      const h = hoursOf.get(b.id) ?? [], took = (takenOf.get(b.id) ?? []).map((x) => ({ name: x.name, unit: x.unit, n: roundQty(Number(x.n)), fils: Math.round(Number(x.fils)) })).filter((x) => x.n > 0);
      return { ...b, ...r, hours: h.map(({ h, by }) => ({ id: h.id, who: h.who, day: h.day, minutes: h.minutes, byId: h.byId, by })), taken: took, minutes: h.reduce((s, x) => s + x.h.minutes, 0), labourFils: h.reduce((s, x) => s + hoursFils(x.h.minutes, x.h.rateFils), 0), takenFils: took.reduce((s, x) => s + x.fils, 0), budgetFils: r.budgetRateFils == null ? null : lineTotal(b.quantity, r.budgetRateFils) };
    }),
  };
}
export type BuildRow = Awaited<ReturnType<typeof workshop>>["rows"][number];

export const makers = (studioId: string) =>
  db.select({ id: users.id, name: users.name }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, ["owner", "sales_manager", "estimator", "buyer", "project_manager", "surveyor"]))).orderBy(asc(users.name));
/** Names written before, so nobody types them twice. */
export const workers = async (studioId: string) =>
  (await db.select({ who: sql<string>`max(${buildHours.who})` }).from(buildHours).where(and(eq(buildHours.studioId, studioId), gte(buildHours.day, addDays(today(), -90)))).groupBy(sql`lower(${buildHours.who})`).limit(200)).map((r) => r.who).sort();
/** What of this job is made here. */
export const madeHere = (leadId: string) => db.select({ id: builds.id, itemId: builds.itemId, stage: builds.stage, dueOn: builds.dueOn }).from(builds).where(and(eq(builds.leadId, leadId), ne(builds.stage, "stopped")));
/** Behind their day. */
export const lateBuilds = (studioId: string) => db.select({ id: builds.id, name: procurementItems.name, job: leads.title, dueOn: builds.dueOn }).from(builds).innerJoin(procurementItems, eq(procurementItems.id, builds.itemId)).innerJoin(leads, eq(leads.id, builds.leadId)).where(and(eq(builds.studioId, studioId), inArray(builds.stage, ["to_make", "making"]), lt(builds.dueOn, today()))).orderBy(asc(builds.dueOn));
