import "server-only";
import { and, asc, desc, eq, gt, gte, isNotNull, isNull, like, ne, notInArray, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { automations, builds, itemChanges, leads, poLines, procurementItems, procurementProjects, products, purchaseOrders, scheduleSigns, stockMoves, studioSettings, submittals, suppliers, tasks, type ProcurementItem } from "@/db/schema";
import { make, pick } from "./automation-service";
import { DOES, autoInfo, rulesFrom } from "./automations";
import { SIDES, SIDE_KEYS, KINDS, PARAMS, PAPER_LABEL, gapsOf, gapsText, missingOf, packed, papersOf, withAnswers, type BuyGap, type Facts, type Paper, type ParamKey, type Side } from "./buy-check";
import { COMMITTED, addDays, money, orderBy, orderQuantity, plural, qtyText, roundQty, today } from "./procurement";
import { itemsProgress } from "./procurement-data";
import { fail, itemForChange, itemLine, keepChange, itemProgress, lockPo, lockPoByToken, lockProject, need, record, stageOf, type Actor, type Tx } from "./procurement-service";
import { ENGLISH, type Tongue } from "./say";
import { membersWith, notify, onHand } from "./studio-service";
import { sameUnit } from "./units";

/**
 * Looks at what is about to be bought: is it all written down, does the quantity fit the packs, is the supplier's list
 * still fresh, is it on the shelf already? It never stops anyone. It asks the supplier, tells the teams, and has a
 * manager look at an order that still has a gap.
 */
type Db = Tx | typeof db;
const rules = async (tx: Db, studioId: string) => rulesFrom(await tx.select().from(automations).where(eq(automations.studioId, studioId)));
/** Nobody took or added any for this long. */
export const IDLE_DAYS = 120;

/** Things on the shelf that nothing has happened to for months. */
export async function idleStock(tx: Db, studioId: string) {
  const rows = await tx.select({ id: products.id, name: products.name, code: products.code, unit: products.unit, costFils: products.costFils, n: sql<string>`sum(${stockMoves.quantity})`, last: sql<string>`max(${stockMoves.createdAt})` })
    .from(stockMoves).innerJoin(products, eq(products.id, stockMoves.productId)).where(and(eq(stockMoves.studioId, studioId), eq(products.labour, false))).groupBy(products.id)
    .having(and(sql`sum(${stockMoves.quantity}) > 0`, sql`max(${stockMoves.createdAt}) < now() - ${`${IDLE_DAYS} days`}::interval`));
  return rows.map((r) => ({ ...r, onHand: roundQty(Number(r.n)), last: new Date(r.last), worthFils: Math.round(Number(r.n) * r.costFils) })).sort((a, b) => b.worthFils - a.worthFils);
}

type Looked = Pick<ProcurementItem, "id" | "productId" | "name" | "spec" | "unit" | "trade" | "skips" | "requiredOn" | "budgetRateFils" | "mockupOf"> & { toOrder: number };
/** What the catalogue and the store know about each item. */
async function factsFor(tx: Db, studioId: string, items: Looked[]) {
  const ids = [...new Set(items.flatMap((i) => i.productId ?? []))];
  const [found, have, idle] = await Promise.all([
    ids.length ? tx.select().from(products).where(and(inArray(products.id, ids), eq(products.labour, false))) : [],
    onHand(tx, ids), idleStock(tx, studioId),
  ]);
  const by = new Map(found.map((p) => [p.id, p]));
  return items.map((i) => {
    const p = i.productId ? by.get(i.productId) : undefined, same = !!p && sameUnit(p.unit, i.unit);
    const facts: Facts = {
      toOrder: i.toOrder, unit: i.unit, requiredOn: i.requiredOn, budgetRateFils: i.budgetRateFils, mockup: !!i.mockupOf, idle,
      product: p ? { packSize: same ? p.packSize : null, minQty: same ? p.minQty : null, onHand: same ? have.get(p.id)! : 0, status: p.supplierStatus, known: !!p.supplierId && !!p.confirmedAt && !!p.spec, confirmedDays: p.supplierId && p.confirmedAt ? Math.floor((Date.now() - p.confirmedAt.getTime()) / 86_400_000) : null } : null,
    };
    // What the catalogue says about it counts as written down.
    return { i, facts, text: { name: i.name, spec: [i.spec, p?.spec].filter(Boolean).join(", ") || null, trade: i.trade, skips: i.skips } };
  });
}
export async function gapsFor(tx: Db, studioId: string, items: Looked[], speaks: Pick<Tongue, "t" | "qty"> = ENGLISH): Promise<Map<string, BuyGap[]>> {
  const open = items.filter((i) => i.toOrder > 0);
  return new Map(open.length ? (await factsFor(tx, studioId, open)).map(({ i, facts, text }) => [i.id, gapsOf(text, facts, speaks)]) : []);
}

/** What a supplier has to write with their price, because the list doesn't say it. */
export async function asksFor(tx: Db, studioId: string, items: ProcurementItem[]) {
  if (!(await rules(tx, studioId)).buy_check.on) return new Map<string, string[]>();
  return new Map((await factsFor(tx, studioId, items.map((i) => ({ ...i, toOrder: 1 })))).map(({ i, facts, text }) => [i.id, facts.product?.known ? [] : missingOf(text, i.skips)]));
}

/** What a manager should know before saying yes to an order. */
export async function orderNotes(tx: Tx, po: typeof purchaseOrders.$inferSelect, lines: (typeof poLines.$inferSelect)[]): Promise<string[]> {
  const r = await rules(tx, po.studioId), out: string[] = [];
  const items = await tx.select().from(procurementItems).where(inArray(procurementItems.id, lines.map((l) => l.itemId)));
  const main = items.filter((i) => !i.mockupOf);
  // A sample was asked for first: what came out of it has to be known before all of it is made.
  if (main.length) {
    const waiting = await tx.select({ of: procurementItems.mockupOf }).from(procurementItems).where(and(inArray(procurementItems.mockupOf, main.map((i) => i.id)), isNull(procurementItems.mockupDoneAt)));
    const held = main.find((i) => waiting.some((w) => w.of === i.id));
    if (held) fail(`The sample of ${held.name} isn't finished. Write down what came out of it first.`);
  }
  if (r.buy_check.on) {
    const looked = await factsFor(tx, po.studioId, lines.map((l) => ({ ...items.find((i) => i.id === l.itemId)!, name: l.name, spec: [l.spec, l.confirmed].filter(Boolean).join(", ") || null, toOrder: l.quantity })));
    for (const { i, facts, text } of looked) {
      const gaps = gapsOf(text, { ...facts, idle: [] }).filter((g) => g.must);
      if (gaps.length) out.push(gapsText(i.name, gaps));
    }
    out.push(...(await dearer(tx, po, lines)));
    if (!po.rfqId && !po.singleReason && po.netFils > SMALL_FILS && !(await liveprices(tx, po, lines, items))) out.push("Only one supplier was asked, and nobody wrote why");
    const bare = await withoutPapers(tx, po, main);
    if (bare.length) out.push(`No approval asked for yet: ${bare.join(", ")}`);
  }
  if (r.signs.on && main.length) {
    const open = (await signsOf(tx, po.leadId)).filter((s) => s.state !== "ok");
    if (open.length) out.push(`Hasn't looked at the list since it last changed: ${open.map((s) => SIDES[s.side].label).join(", ")}`);
  }
  return out;
}
const SMALL_FILS = 100_000;
/** Every line is at the price this supplier has in their own list. */
async function liveprices(tx: Tx, po: { supplierId: string }, lines: (typeof poLines.$inferSelect)[], items: ProcurementItem[]) {
  const ids = items.flatMap((i) => i.productId ?? []);
  if (ids.length < lines.length) return false;
  const found = await tx.select({ id: products.id, fils: products.supplierPriceFils, offer: products.offerFils }).from(products).where(and(inArray(products.id, ids), eq(products.supplierId, po.supplierId), isNotNull(products.confirmedAt)));
  return lines.every((l) => { const p = found.find((x) => x.id === items.find((i) => i.id === l.itemId)!.productId); return !!p && l.rateFils <= Math.max(p.fils ?? 0, p.offer ?? 0); });
}
const keyOf = (l: { name: string; unit: string }) => `${l.name.trim().toLowerCase()}|${l.unit}`;
/** Lines that cost over 5% more than the last time the same thing was bought. */
async function dearer(tx: Tx, po: { id: string; studioId: string }, lines: (typeof poLines.$inferSelect)[]) {
  const before = await tx.select({ name: poLines.name, unit: poLines.unit, rate: poLines.rateFils, at: purchaseOrders.approvedAt }).from(poLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId))
    .where(and(eq(purchaseOrders.studioId, po.studioId), ne(purchaseOrders.id, po.id), inArray(purchaseOrders.status, COMMITTED), gt(poLines.rateFils, 0), gt(purchaseOrders.approvedAt, new Date(Date.now() - 365 * 86_400_000)), inArray(sql`lower(trim(${poLines.name}))`, lines.map((l) => l.name.trim().toLowerCase()))))
    .orderBy(desc(purchaseOrders.approvedAt), asc(poLines.rateFils));
  return lines.flatMap((l) => {
    const last = before.find((b) => keyOf(b) === keyOf(l));
    return last && l.rateFils > last.rate * 1.05 ? [`${l.name} costs ${Math.round((l.rateFils / last.rate - 1) * 100)}% more than last time: ${money(l.rateFils)} instead of ${money(last.rate)}`] : [];
  });
}
/** Only on jobs where materials are sent for approval at all. */
async function withoutPapers(tx: Db, po: { leadId: string; studioId: string }, items: ProcurementItem[]) {
  const sent = await tx.select({ itemId: submittals.itemId, name: submittals.name }).from(submittals).where(eq(submittals.leadId, po.leadId));
  if (!sent.length) return [];
  const [s] = await tx.select({ own: studioSettings.buyPapers }).from(studioSettings).where(eq(studioSettings.studioId, po.studioId));
  return items.filter((i) => papersOf(i, s?.own).includes("approval") && !sent.some((x) => x.itemId === i.id || (!x.itemId && x.name.trim().toLowerCase() === i.name.trim().toLowerCase()))).map((i) => i.name);
}

/** Something suppliers know already was changed. Everyone who works with it hears it, and whoever buys tells the supplier. */
export async function tellTeams(tx: Tx, actor: Actor, item: { id: string; leadId: string; name: string }, stage: "asked" | "ordered", was: string, now: string, why: string | null) {
  const [job] = await tx.select({ title: leads.title }).from(leads).where(eq(leads.id, item.leadId));
  const people = await membersWith(tx, actor.studioId, ["buyer", "project_manager", "estimator", "designer"]);
  const [own] = await tx.select({ id: builds.id }).from(builds).where(and(eq(builds.itemId, item.id), ne(builds.stage, "stopped"))).limit(1);
  await notify(tx, actor.studioId, people.map((p) => p.id), actor.userId || null, { title: `Changed after ${stage === "asked" ? "suppliers were asked" : "it was ordered"}: ${item.name}`.slice(0, 200), detail: `${job.title}. It was: ${was}. Now: ${now}${why ? `. Why: ${why}` : ""}`.slice(0, 500), href: `/procurement/projects/${item.leadId}`, urgent: stage === "ordered" });
  await make(tx, actor.studioId, { key: `changed:${item.id}`, to: await pick(tx, actor.studioId, DOES.buy), title: `Tell ${own ? "the workshop" : "the supplier"}: ${item.name} was changed`.slice(0, 200), note: `${job.title}. It was: ${was}. Now: ${now}`.slice(0, 500), due: today(), leadId: item.leadId, again: true });
}

// Putting it right -----------------------------------------------------------------------

/** Writes down what was missing, or that it doesn't matter here. */
export async function fillDetails(actor: Actor, itemId: string, answers: Partial<Record<ParamKey, string>>, skips: string[]) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const item = await itemForChange(tx, actor, itemId);
    const given = Object.fromEntries(Object.entries(answers).filter(([k, v]) => Object.hasOwn(PARAMS, k) && v?.trim()));
    const add = skips.filter((k) => Object.hasOwn(PARAMS, k) || k === "spec").filter((k) => !item.skips.includes(k) && !Object.hasOwn(given, k));
    if (!Object.keys(given).length && !add.length) fail("Write at least one of them, or tick what isn't needed");
    const spec = withAnswers(item.spec, given);
    await tx.update(procurementItems).set({ spec: spec || null, skips: [...item.skips, ...add] }).where(eq(procurementItems.id, itemId));
    await keepChange(tx, actor, item, itemLine(item), itemLine({ ...item, spec: spec || null }), "Details added");
    await record(tx, actor, { leadId: item.leadId }, `Completed the details of ${item.name}`);
  });
}
/** Asks for whole packs, and not less than they sell. */
export async function fitPacks(actor: Actor, itemId: string) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const item = await itemForChange(tx, actor, itemId);
    const [p] = item.productId ? await tx.select().from(products).where(eq(products.id, item.productId)) : [];
    const { ordered } = (await itemProgress(tx, [itemId])).get(itemId)!, left = roundQty(orderQuantity(item) - ordered);
    const whole = p && sameUnit(p.unit, item.unit) ? packed(left, p) : left;
    if (left <= 0 || whole === left) fail("The quantity fits already");
    const next = { ...item, quantity: roundQty(ordered + whole), wastagePct: 0 };
    await tx.update(procurementItems).set({ quantity: next.quantity, wastagePct: 0 }).where(eq(procurementItems.id, itemId));
    await keepChange(tx, actor, item, itemLine(item), itemLine(next), "Whole packs");
    await record(tx, actor, { leadId: item.leadId }, `Updated ${item.name}: quantity ${qtyText(orderQuantity(item), item.unit)} → ${qtyText(next.quantity, item.unit)}`);
  });
}

/** One piece first. It is an item of its own, so it can be asked for, ordered for nothing and received like anything else. */
export async function askSample(actor: Actor, itemId: string) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const item = await itemForChange(tx, actor, itemId);
    if (item.mockupOf) fail("This is the sample itself");
    const [had] = await tx.select({ id: procurementItems.id }).from(procurementItems).where(eq(procurementItems.mockupOf, itemId)).limit(1);
    if (had) fail("There is a sample of this already");
    if ((await stageOf(tx, itemId)) === "ordered") fail("It is on an order already, so a sample comes too late");
    const [s] = await tx.insert(procurementItems).values({ studioId: item.studioId, leadId: item.leadId, trade: item.trade, room: item.room, name: `Sample: ${item.name}`.slice(0, 300), spec: item.spec, unit: item.unit, quantity: 1, mockupOf: item.id, skips: item.skips, requiredOn: item.requiredOn && item.leadTimeDays ? orderBy(item.requiredOn, item.leadTimeDays) : null, createdById: actor.userId || null }).returning({ id: procurementItems.id });
    await record(tx, actor, { leadId: item.leadId }, `Asked for a sample of ${item.name} first`);
    return s.id;
  });
}
/** What came out of the sample. A change goes to the real item, so all of it is made that way. */
export async function finishSample(actor: Actor, sampleId: string, input: { note: string; spec: string | null }) {
  need(actor, "manage_procurement");
  if (!input.note.trim()) fail("Write what was changed while it was made, or that nothing was");
  return db.transaction(async (tx) => {
    const sample = await itemForChange(tx, actor, sampleId);
    if (!sample.mockupOf) fail("This isn't a sample");
    const [main] = await tx.select().from(procurementItems).where(eq(procurementItems.id, sample.mockupOf));
    await tx.update(procurementItems).set({ mockupNote: input.note.trim().slice(0, 2000), mockupDoneAt: new Date() }).where(eq(procurementItems.id, sampleId));
    const spec = input.spec?.trim() || main.spec;
    if (spec !== main.spec) {
      await tx.update(procurementItems).set({ spec }).where(eq(procurementItems.id, main.id));
      await keepChange(tx, actor, main, itemLine(main), itemLine({ ...main, spec }), "Learnt from the sample");
    }
    await record(tx, actor, { leadId: main.leadId }, `The sample of ${main.name} is finished: ${input.note.trim().slice(0, 300)}`);
    return main.id;
  });
}
export const samplesOf = (itemId: string) => db.select().from(procurementItems).where(eq(procurementItems.mockupOf, itemId));

// Three departments look at the list -------------------------------------------------------

export type Sign = { side: Side; state: "open" | "changed" | "ok"; by: string | null; at: Date | null; /** Items that came or changed since. */ since: number };
export async function signsOf(tx: Db, leadId: string): Promise<Sign[]> {
  const [signs, items, changes] = await Promise.all([
    tx.select().from(scheduleSigns).where(eq(scheduleSigns.leadId, leadId)),
    tx.select({ id: procurementItems.id, at: procurementItems.createdAt }).from(procurementItems).where(and(eq(procurementItems.leadId, leadId), isNull(procurementItems.mockupOf))),
    tx.select({ id: itemChanges.itemId, at: itemChanges.createdAt }).from(itemChanges).where(eq(itemChanges.leadId, leadId)),
  ]);
  return SIDE_KEYS.map((side) => {
    const s = signs.find((x) => x.side === side), since = s ? new Set([...items, ...changes].filter((x) => x.at > s.signedAt).map((x) => x.id)).size : items.length;
    return { side, state: !s ? "open" : since ? "changed" : "ok", by: s?.byName ?? null, at: s?.signedAt ?? null, since };
  });
}
export const maySign = (role: string, side: Side) => (SIDES[side].roles as readonly string[]).includes(role);
export async function signSchedule(actor: Actor, leadId: string, side: string) {
  if (!Object.hasOwn(SIDES, side)) fail("Something went wrong. Reload the page and try again.");
  if (!maySign(actor.role, side as Side)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    await lockProject(tx, actor.studioId, leadId);
    const set = { userId: actor.userId, byName: actor.name, signedAt: new Date() };
    await tx.insert(scheduleSigns).values({ studioId: actor.studioId, leadId, side: side as Side, ...set }).onConflictDoUpdate({ target: [scheduleSigns.leadId, scheduleSigns.side], set });
    await record(tx, actor, { leadId }, `${SIDES[side as Side].label} looked at the list: it is right`);
  });
}

// The supplier looks at the lines -----------------------------------------------------------

/** Something on the order isn't what they have. Better now than at the gate. */
export async function queryByToken(token: string, input: { name: string; text: string }) {
  await db.transaction(async (tx) => {
    const { po, by } = await lockPoByToken(tx, token);
    if (po.status !== "sent" && po.status !== "acknowledged") fail("This order isn't open for updates");
    await tx.update(purchaseOrders).set({ query: input.text, queryAt: new Date(), queryAnswer: null }).where(eq(purchaseOrders.id, po.id));
    await record(tx, by, { leadId: po.leadId, poId: po.id }, `${input.name} says something isn't right on ${po.number}: ${input.text}`);
    const to = await pick(tx, po.studioId, DOES.buy);
    await notify(tx, po.studioId, [po.createdById, to], null, { title: `${by.name}: something isn't right on ${po.number}`, detail: input.text.slice(0, 500), href: `/procurement/orders/${po.id}`, urgent: true });
    await make(tx, po.studioId, { key: `query:${po.id}`, to, title: `Answer ${by.name} about ${po.number}`.slice(0, 200), note: input.text.slice(0, 500), due: today(), leadId: po.leadId, again: true });
  });
}
export async function answerQuery(actor: Actor, poId: string, answer: string) {
  need(actor, "manage_procurement");
  if (!answer.trim()) fail("Write the answer the supplier will read");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, actor.studioId, poId);
    if (!po.query) fail("This was answered already");
    await tx.update(purchaseOrders).set({ query: null, queryAt: null, queryAnswer: answer.trim().slice(0, 1000) }).where(eq(purchaseOrders.id, poId));
    await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, actor.studioId), eq(tasks.autoKey, `query:${poId}`), isNull(tasks.doneAt)));
    await record(tx, actor, { leadId: po.leadId, poId }, `Answered the supplier on ${po.number}: ${answer.trim().slice(0, 300)}`);
  });
}

// The whole studio at a glance ---------------------------------------------------------------

/** Everything still to buy on running jobs, with what is missing. */
export async function openChecks(tx: Db, studioId: string, speaks: Pick<Tongue, "t" | "qty"> = ENGLISH) {
  const rows = await tx.select({ item: procurementItems, job: leads.title }).from(procurementItems).innerJoin(leads, eq(leads.id, procurementItems.leadId)).innerJoin(procurementProjects, eq(procurementProjects.leadId, leads.id)).where(and(eq(procurementItems.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt)));
  const state = (await itemsProgress(rows.map((r) => r.item))).map((s, n) => ({ ...s, job: rows[n].job })).filter((s) => s.toOrder > 0);
  const gaps = await gapsFor(tx, studioId, state, speaks);
  return state.map((s) => ({ ...s, gaps: gaps.get(s.id) ?? [] })).sort((a, b) => (a.orderByDay ?? "9999").localeCompare(b.orderByDay ?? "9999") || a.name.localeCompare(b.name));
}
export type Checked = Awaited<ReturnType<typeof openChecks>>[number];
export async function changesOf(studioId: string, by: { leadId?: string; itemId?: string; days?: number } = {}) {
  return db.select({ c: itemChanges, item: procurementItems.name, job: leads.title }).from(itemChanges).innerJoin(procurementItems, eq(procurementItems.id, itemChanges.itemId)).innerJoin(leads, eq(leads.id, itemChanges.leadId))
    .where(and(eq(itemChanges.studioId, studioId), by.leadId ? eq(itemChanges.leadId, by.leadId) : undefined, by.itemId ? eq(itemChanges.itemId, by.itemId) : undefined, by.days ? gte(itemChanges.createdAt, new Date(Date.now() - by.days * 86_400_000)) : undefined, by.itemId ? undefined : ne(itemChanges.stage, "planned")))
    .orderBy(desc(itemChanges.createdAt)).limit(100);
}
export const openQueries = (studioId: string) => db.select({ id: purchaseOrders.id, number: purchaseOrders.number, supplier: suppliers.name, query: purchaseOrders.query, at: purchaseOrders.queryAt }).from(purchaseOrders).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(and(eq(purchaseOrders.studioId, studioId), isNotNull(purchaseOrders.query), inArray(purchaseOrders.status, ["sent", "acknowledged"]))).orderBy(asc(purchaseOrders.queryAt));

export async function paperList(studioId: string) {
  const [s] = await db.select({ own: studioSettings.buyPapers, by: studioSettings.buyPapersBy, at: studioSettings.buyPapersAt }).from(studioSettings).where(eq(studioSettings.studioId, studioId));
  return { by: s?.by ?? null, at: s?.at ?? null, own: s?.own ?? null, kinds: KINDS.map((k) => ({ key: k.key, label: k.label, needs: k.needs, papers: s?.own?.[k.key] ?? k.papers })) };
}
export const mayPapers = (role: string) => ["owner", "designer", "project_manager"].includes(role);
export async function savePapers(actor: Actor, chosen: Record<string, Paper[]>) {
  if (!mayPapers(actor.role)) fail("Your role can't do that");
  const own = Object.fromEntries(KINDS.map((k) => [k.key, (chosen[k.key] ?? []).filter((p) => Object.hasOwn(PAPER_LABEL, p))]));
  const set = { buyPapers: own, buyPapersBy: actor.name, buyPapersAt: new Date() };
  await db.transaction(async (tx) => {
    await tx.insert(studioSettings).values({ studioId: actor.studioId, ...set }).onConflictDoUpdate({ target: studioSettings.studioId, set });
    await record(tx, actor, {}, "Signed the list of papers that each kind of thing needs");
  });
}

/** One task a job, in time, for what isn't ready to be ordered. It goes away when everything is written down. */
export async function sweepChecks(tx: Tx, studioId: string, on: { check: boolean; signs: boolean }, days = autoInfo("buy_check").days!.usual) {
  const still: string[] = [], open = on.check || on.signs ? await openChecks(tx, studioId) : [], until = addDays(today(), days);
  if (on.signs)
    for (const [leadId, g] of Map.groupBy(open.filter((r) => r.orderByDay && r.orderByDay <= until), (r) => r.leadId))
      for (const s of await signsOf(tx, leadId)) if (s.state !== "ok") {
        const key = `check:${leadId}:${s.side}:${s.at?.getTime() ?? 0}`;
        still.push(key);
        await make(tx, studioId, { key, to: await pick(tx, studioId, s.side === "design" ? ["designer", "project_manager", "owner"] : s.side === "estimation" ? ["estimator", "sales_manager", "owner"] : DOES.buy), title: `Look at the list before it is bought: ${g[0].job}`.slice(0, 200), note: `${SIDES[s.side].asks}. ${s.state === "changed" ? `${plural(s.since, "item")} changed since the last look.` : "Nobody from your department has looked yet."}`, due: g[0].orderByDay! < today() ? today() : g[0].orderByDay!, leadId });
      }
  if (on.check) {
    const rows = open.filter((r) => r.orderByDay && r.orderByDay <= until && r.gaps.some((g) => g.must));
    const to = rows.length ? await pick(tx, studioId, DOES.buy) : null;
    for (const [leadId, g] of Map.groupBy(rows, (r) => r.leadId)) {
      const key = `check:${leadId}`;
      still.push(key);
      await make(tx, studioId, { key, to, title: `Complete ${plural(g.length, "item")} before ordering: ${g[0].job}`.slice(0, 200), note: g.slice(0, 5).map((r) => gapsText(r.name, r.gaps.filter((x) => x.must))).join(". ").slice(0, 900), due: g[0].orderByDay! < today() ? today() : g[0].orderByDay!, leadId });
    }
  }
  await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "check:%"), still.length ? notInArray(tasks.autoKey, still) : undefined));
}
export const isReady = (r: Pick<Checked, "gaps">) => !r.gaps.some((g) => g.must);
