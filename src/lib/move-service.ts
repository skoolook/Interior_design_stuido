import "server-only";
import { gt, and, asc, eq, gte, isNotNull, isNull, like, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { eachStudio } from "./each-studio";
import { db } from "@/db";
import { builds, clients, gatePapers, gatePasses, gateRules, hauls, leads, milestones, moveRules, poLines, procurementItems, procurementProjects, purchaseOrders, receiptLines, receipts, studios, suppliers, tasks, trips, trucks, users } from "@/db/schema";
import type { StudioContext } from "./auth";
import { make, pick, rulesOf } from "./automation-service";
import { DOES } from "./automations";
import { GATES, gateGuess, missingOf, type PassItem } from "./gate";
import { TRUCKS, addLoads, areaOf, fits, forFactory, isVague, loadOf, nextWorkDay, planTrips, routeOf, savedKm, timesOf, truckFor, visitRoute, type Haul, type Load, type Trip, type TruckKey } from "./logistics";
import { LIVE, addDays, dayText, plural, qtyText, roundQty, today } from "./procurement";
import { acceptedByLine, fail, need, newToken, nextNumber, record, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { notify } from "./studio-service";
import { stillHeld } from "./stock-service";
import { broughtOut } from "./workshop-service";

/**
 * Fetching orders, taking things back, finished joinery to site, and the gate passes for all of it.
 * `moves` works everything out from the orders. It can run as often as it likes: every load and
 * pass has a key, and a trip somebody settled is left alone.
 */
/** Rejected, and nobody is still deciding whether it stays. */
const goesBack = sql`${receiptLines.rejected} > 0 and (${receiptLines.instead} is null or ${receiptLines.outcome} in ('back', 'taken'))`;

export type HaulRow = typeof hauls.$inferSelect;
export type TripRow = typeof trips.$inferSelect;
export type PassRow = typeof gatePasses.$inferSelect;
const AHEAD = 14;

export const moveRulesOf = async (tx: Tx | typeof db, studioId: string) => (await tx.select().from(moveRules).where(eq(moveRules.studioId, studioId)))[0] ?? { studioId, yard: null, factory: null, autoPass: false };
export const loadOfRow = (h: Pick<HaulRow, "kg" | "dm" | "cm" | "sure">): Load => ({ kg: h.kg, m3: h.dm / 10, cm: h.cm, sure: h.sure });
const store = (l: Load) => ({ kg: l.kg, dm: Math.round(l.m3 * 10), cm: l.cm, sure: l.sure });
export const placeFrom = (h: Pick<HaulRow, "fromAddress">) => areaOf(h.fromAddress);
export const placeTo = (h: Pick<HaulRow, "toAddress">) => areaOf(h.toAddress);
const OUR_STORE = "Our store";
/** The load that takes a delivery from the store to its job. */
export const heldKey = (receiptId: string, before = 0) => `store:${receiptId}${before ? `:${before}` : ""}`;
const nodeKey = (name: string, address: string | null) => `${name}|${address ?? ""}`;
export const asHaul = (h: HaulRow): Haul => ({ id: h.id, from: placeFrom(h) ?? "Dubai", to: placeTo(h) ?? "Dubai", fromKey: nodeKey(h.fromName, h.fromAddress), toKey: nodeKey(h.toName, h.toAddress), load: loadOfRow(h), ready: h.readyOn, by: h.byOn });

export async function moves(studioId: string) {
  await db.transaction(async (tx) => {
    // One at a time per studio. Waiting is right here: a person just changed something and expects to see it.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`moves:${studioId}`}))`);
    const r = await rulesOf(tx, studioId);
    const rules = await moveRulesOf(tx, studioId);
    if (r.passes.on) await guessGates(tx, studioId);
    if (r.trips.on) {
      await syncHauls(tx, studioId, rules);
      await plan(tx, studioId, rules, r.passes.on);
    }
    if (r.passes.on) await syncPasses(tx, studioId);
    await remind(tx, studioId, r.trips.on, r.passes.on ? r.passes.days : null);
    // A driver's ID number isn't kept longer than it can be needed.
    const old = addDays(today(), -90);
    await tx.update(gatePasses).set({ driverIdNo: null }).where(and(eq(gatePasses.studioId, studioId), lt(gatePasses.day, old), isNotNull(gatePasses.driverIdNo)));
    await tx.update(trips).set({ driverIdNo: null }).where(and(eq(trips.studioId, studioId), lt(trips.day, old), isNotNull(trips.driverIdNo)));
  });
}
export async function movesAll() {
  await eachStudio("Planning deliveries failed", (id) => moves(id));
}

// Loads --------------------------------------------------------------------------------------------------

type JobPlace = { title: string; address: string | null; contact: string | null; phone: string | null };
async function jobs(tx: Tx, studioId: string) {
  const rows = await tx.select({ lead: leads, p: procurementProjects }).from(procurementProjects).innerJoin(leads, eq(leads.id, procurementProjects.leadId)).where(eq(procurementProjects.studioId, studioId));
  return new Map(rows.map(({ lead, p }) => [lead.id, { lead, p, place: { title: lead.title, address: (areaOf(p.siteAddress) ? p.siteAddress : [...new Set([p.siteAddress, lead.building, lead.community].filter((x): x is string => !!x))].join(", ")) || null, contact: p.siteContact, phone: p.siteContactPhone } satisfies JobPlace }]));
}

/** What is still to come on each order that is with a supplier. */
async function openOrders(tx: Tx, studioId: string) {
  const pos = await tx.select({ po: purchaseOrders, supplier: suppliers }).from(purchaseOrders).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(and(eq(purchaseOrders.studioId, studioId), inArray(purchaseOrders.status, LIVE)));
  if (!pos.length) return [];
  const ids = pos.map((p) => p.po.id);
  const [lines, got, needed] = [
    await tx.select().from(poLines).where(inArray(poLines.poId, ids)).orderBy(asc(poLines.position)),
    await acceptedByLine(tx, ids),
    await tx.select({ poId: poLines.poId, day: sql<string | null>`min(${procurementItems.requiredOn})::text` }).from(poLines).innerJoin(procurementItems, eq(procurementItems.id, poLines.itemId)).where(inArray(poLines.poId, ids)).groupBy(poLines.poId),
  ];
  return pos.map((p) => ({
    ...p,
    due: lines.filter((l) => l.poId === p.po.id).map((l) => ({ name: l.name, unit: l.unit, quantity: roundQty(l.quantity - (got.get(l.id) ?? 0)) })).filter((l) => l.quantity > 0),
    needed: needed.find((n) => n.poId === p.po.id)?.day ?? null,
  }));
}

async function syncHauls(tx: Tx, studioId: string, rules: Awaited<ReturnType<typeof moveRulesOf>>) {
  const D = today();
  const [place, orders, have] = [await jobs(tx, studioId), await openOrders(tx, studioId), await tx.select().from(hauls).where(eq(hauls.studioId, studioId))];
  const given = await tx.select({ poId: receipts.poId, at: sql<string>`max(${receipts.createdAt})` }).from(receipts).where(eq(receipts.studioId, studioId)).groupBy(receipts.poId);
  const keep = new Set<string>();
  for (const o of orders) {
    if (!o.supplier.collect || !o.due.length) continue;
    const mine = have.filter((h) => h.poId === o.po.id && h.what === "order");
    const going = mine.find((h) => !h.droppedAt);
    const last = mine.reduce<Date | null>((a, h) => (h.droppedAt && (!a || h.droppedAt > a) ? h.droppedAt : a), null);
    const seen = given.find((g) => g.poId === o.po.id);
    // Brought, but nobody has counted it in yet. What is still missing isn't known until then.
    if (!going && last && !(seen && new Date(seen.at) > last)) continue;
    const job = place.get(o.po.leadId)!.place;
    const works = !!rules.factory && forFactory(o.due);
    const set = {
      title: `${o.po.number}, ${o.supplier.name}`, items: o.due as PassItem[], ...store(loadOf(o.due)),
      fromName: o.supplier.name, fromAddress: o.supplier.address, fromPhone: o.supplier.phone,
      toName: works ? "Our workshop" : job.title, toAddress: works ? rules.factory : (o.po.deliveryAddress && areaOf(o.po.deliveryAddress) ? o.po.deliveryAddress : job.address), toPhone: works ? null : job.phone, site: works ? null : ("to" as const),
      readyOn: o.po.promisedOn ?? o.po.expectedOn ?? D, byOn: o.needed && (!o.po.expectedOn || o.needed < o.po.expectedOn) ? o.needed : o.po.expectedOn,
    };
    if (going) {
      keep.add(going.id);
      if (!going.pickedAt) await tx.update(hauls).set(set).where(eq(hauls.id, going.id));
    } else {
      const [row] = await tx.insert(hauls).values({ ...set, studioId, leadId: o.po.leadId, poId: o.po.id, key: `po:${o.po.id}:${mine.length}`, what: "order" }).onConflictDoNothing().returning({ id: hauls.id });
      if (row) keep.add(row.id);
    }
  }
  const gone = have.filter((h) => h.what === "order" && !h.pickedAt && !h.droppedAt && !keep.has(h.id)).map((h) => h.id);
  if (gone.length) await tx.delete(hauls).where(inArray(hauls.id, gone));

  // Goods of a job that wait in the store go out just before they are needed. Without a day a person sends them.
  const waiting = await tx.select({ r: receipts, l: receiptLines, line: poLines, po: purchaseOrders, on: procurementItems.requiredOn }).from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId)).innerJoin(purchaseOrders, eq(purchaseOrders.id, receipts.poId)).leftJoin(procurementItems, eq(procurementItems.id, poLines.itemId)).where(and(eq(receipts.studioId, studioId), receipts.inStore, isNull(receipts.sentOn), gt(stillHeld, 0))).orderBy(asc(poLines.position));
  const held = new Set<string>();
  for (const rows of Map.groupBy(waiting, (x) => x.r.id).values()) {
    const { r, po } = rows[0], key = heldKey(r.id, have.filter((h) => h.droppedAt && h.key.startsWith(heldKey(r.id))).length);
    const by = rows.flatMap((x) => x.on ?? []).sort()[0];
    const items = rows.map((x) => ({ name: x.line.name, unit: x.line.unit, quantity: roundQty(x.l.accepted - x.l.sent) }));
    if (!by || (rules.factory && forFactory(items))) continue;
    held.add(key);
    const job = place.get(po.leadId)!.place, ready = addDays(by, -2);
    const set = { title: `${r.number} from the store`, items: items as PassItem[], ...store(loadOf(items)), fromName: OUR_STORE, fromAddress: rules.yard, toName: job.title, toAddress: job.address, toPhone: job.phone, site: "to" as const, readyOn: ready > r.receivedOn ? ready : r.receivedOn, byOn: by };
    await tx.insert(hauls).values({ ...set, studioId, leadId: po.leadId, poId: po.id, key, what: "store" }).onConflictDoUpdate({ target: [hauls.studioId, hauls.key], set, setWhere: isNull(hauls.pickedAt) });
  }
  const left = have.filter((h) => h.what === "store" && !h.pickedAt && !h.droppedAt && !held.has(h.key)).map((h) => h.id);
  if (left.length) await tx.delete(hauls).where(inArray(hauls.id, left));

  // Rejected goods go back the way they came.
  const back = await tx.select({ r: receipts, l: receiptLines, line: poLines, po: purchaseOrders, s: suppliers }).from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId)).innerJoin(purchaseOrders, eq(purchaseOrders.id, receipts.poId)).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(and(eq(receipts.studioId, studioId), eq(suppliers.collect, true), gte(sql`coalesce(${receiptLines.settledOn}, ${receipts.receivedOn})`, addDays(D, -30)), goesBack));
  for (const rows of Map.groupBy(back, (x) => x.r.id).values()) {
    const { r, po, s } = rows[0];
    const items = rows.map((x) => ({ name: x.line.name, unit: x.line.unit, quantity: x.l.rejected }));
    // It is where it was dropped.
    const came = have.find((h) => h.poId === po.id && h.droppedAt && h.what === "order");
    const job = place.get(po.leadId)!.place;
    const kept = r.inStore, shop = !kept && came?.site === null, inside = kept || shop;
    await tx.insert(hauls).values({ studioId, leadId: po.leadId, poId: po.id, key: `back:${r.id}`, what: "back", title: `Rejected goods of ${po.number}`, items, ...store(loadOf(items)), fromName: kept ? OUR_STORE : shop ? "Our workshop" : job.title, fromAddress: kept ? rules.yard : shop ? rules.factory : job.address, fromPhone: inside ? null : job.phone, site: inside ? null : "from", toName: s.name, toAddress: s.address, toPhone: s.phone, readyOn: r.receivedOn }).onConflictDoNothing();
  }

  // Boards went to the workshop, so finished joinery has to come out, the day before it is fitted.
  const shop = have.filter((h) => h.what === "order" && h.site === null && h.droppedAt);
  const pieces = await tx.select({ b: builds, name: procurementItems.name, unit: procurementItems.unit, on: procurementItems.requiredOn }).from(builds).innerJoin(procurementItems, eq(procurementItems.id, builds.itemId)).where(and(eq(builds.studioId, studioId), ne(builds.stage, "stopped")));
  const own = new Set(pieces.map((p) => p.b.leadId)), done = pieces.filter((p) => p.b.stage === "made" && place.has(p.b.leadId));
  for (const { b, name, unit, on } of done) {
    const job = place.get(b.leadId)!.place, items = [{ name, unit, quantity: b.quantity }], ready = today(b.madeAt ?? undefined);
    const set = { title: `${name}, from the workshop`.slice(0, 200), items: items as PassItem[], ...store(loadOf(items)), fromName: "Our workshop", fromAddress: rules.factory, toName: job.title, toAddress: job.address, toPhone: job.phone, site: "to" as const, readyOn: on && addDays(on, -2) > ready ? addDays(on, -2) : ready, byOn: on };
    await tx.insert(hauls).values({ ...set, studioId, leadId: b.leadId, key: `build:${b.id}`, what: "made" }).onConflictDoUpdate({ target: [hauls.studioId, hauls.key], set: { ...set, tripId: null, pickedAt: null, droppedAt: null }, setWhere: isNotNull(hauls.droppedAt) });
    await tx.update(hauls).set(set).where(and(eq(hauls.studioId, studioId), eq(hauls.key, `build:${b.id}`), isNull(hauls.pickedAt)));
  }
  // Where every piece is on the workshop's list, nobody has to guess what comes out of it.
  const idle = have.filter((h) => h.what === "made" && !h.pickedAt && !h.droppedAt && (h.key.startsWith("build:") ? !done.some((p) => h.key === `build:${p.b.id}`) : own.has(h.leadId))).map((h) => h.id);
  if (idle.length) await tx.delete(hauls).where(inArray(hauls.id, idle));
  for (const [leadId, rows] of Map.groupBy(shop.filter((h) => !own.has(h.leadId)), (h) => h.leadId)) {
    const steps = await tx.select().from(milestones).where(and(eq(milestones.leadId, leadId), lt(milestones.progress, 100))).orderBy(asc(milestones.startOn));
    const step = steps.find((m) => /joinery|carpent|cabinet|furniture/i.test(m.name) && m.startOn > D);
    if (!step) continue;
    const job = place.get(leadId)!.place;
    const load = rows.map(loadOfRow).reduce(addLoads);
    const set = { readyOn: addDays(step.startOn, -2), byOn: addDays(step.startOn, -1), toAddress: job.address, toPhone: job.phone };
    // Made up, joinery takes about four times the room of its boards.
    await tx.insert(hauls).values({ ...set, studioId, leadId, key: `made:${leadId}`, what: "made", title: `Finished joinery for ${step.name}`, items: [{ name: "Finished joinery", quantity: 1, unit: "load" }], ...store({ ...load, m3: load.m3 * 4 }), fromName: "Our workshop", fromAddress: rules.factory, toName: job.title, site: "to" }).onConflictDoUpdate({ target: [hauls.studioId, hauls.key], set, setWhere: isNull(hauls.pickedAt) });
  }
}

// Trips --------------------------------------------------------------------------------------------------

const planned = (h: HaulRow) => !!areaOf(h.fromAddress) && !!areaOf(h.toAddress);

async function plan(tx: Tx, studioId: string, rules: Awaited<ReturnType<typeof moveRulesOf>>, gated: boolean) {
  const D = today();
  const start = areaOf(rules.yard, rules.factory) ?? "Al Quoz";
  let all = await tx.select().from(hauls).where(and(eq(hauls.studioId, studioId), isNull(hauls.droppedAt)));
  const open = await tx.select().from(trips).where(and(eq(trips.studioId, studioId), isNull(trips.doneAt)));
  // A day that went by without anyone driving, or a supplier who moved the date: back in the queue.
  const free = all.filter((h) => { const t = h.tripId && open.find((x) => x.id === h.tripId); return t && !h.pickedAt && (t.day < D || h.readyOn > t.day); }).map((h) => h.id);
  if (free.length) {
    await tx.update(hauls).set({ tripId: null, time: null }).where(inArray(hauls.id, free));
    all = all.map((h) => (free.includes(h.id) ? { ...h, tripId: null, time: null } : h));
  }
  for (const t of open) {
    if (all.some((h) => h.tripId === t.id)) continue;
    const [ran] = await tx.select({ id: hauls.id }).from(hauls).where(eq(hauls.tripId, t.id)).limit(1);
    if (ran) await tx.update(trips).set({ doneAt: new Date() }).where(eq(trips.id, t.id));
    else await tx.delete(trips).where(eq(trips.id, t.id));
  }
  const live = open.filter((t) => all.some((h) => h.tripId === t.id));
  const loose = all.filter((h) => !h.tripId && !h.pickedAt && planned(h) && h.readyOn <= addDays(D, AHEAD));
  const given = live.filter((t) => t.day > D && !t.fixed);
  const before: Trip[] = given.map((t) => ({ day: t.day, hauls: all.filter((h) => h.tripId === t.id).map(asHaul) }));
  // A truck without a pass waits outside, so the gate gets its days first.
  const gates = new Map(gated ? (await tx.select().from(gateRules).where(and(eq(gateRules.studioId, studioId), eq(gateRules.on, true)))).map((g) => [g.leadId, GATES[g.kind].days]) : []);
  const after = planTrips(loose.map((h) => { const first = addDays(D, h.site ? (gates.get(h.leadId) ?? 0) : 0); return { ...asHaul(h), ready: h.readyOn > first ? h.readyOn : first }; }), before, start, D);
  const fleet = await tx.select().from(trucks).where(eq(trucks.studioId, studioId)).orderBy(asc(trucks.createdAt));
  const busy = new Set(live.filter((t) => t.truckId && !given.includes(t)).map((t) => `${t.truckId}:${t.day}`));
  for (const [n, trip] of after.entries()) {
    const old = given[n];
    const load = trip.hauls.map((h) => h.load).reduce(addLoads);
    const can = fleet.filter((t) => fits(load, t.kind)).sort((a, b) => TRUCKS[a.kind].kg - TRUCKS[b.kind].kg);
    let day = trip.day;
    let own = can.find((t) => !busy.has(`${t.id}:${day}`));
    // Our own truck tomorrow is cheaper than a hired one today, when nobody has to wait for it.
    if (!own && can.length && !old) {
      const until = trip.hauls.map((h) => h.by ?? addDays(trip.day, 4)).sort()[0];
      for (let d = nextWorkDay(addDays(day, 1)); d <= until && !own; d = nextWorkDay(addDays(d, 1))) {
        own = can.find((t) => !busy.has(`${t.id}:${d}`));
        if (own) day = d;
      }
    }
    if (own) busy.add(`${own.id}:${day}`);
    const set = { day, kind: own?.kind ?? truckFor(load).truck, truckId: own?.id ?? null, km: routeOf(trip.hauls, start).km, savedKm: savedKm(trip.hauls, start) };
    let id = old?.id;
    if (id) await tx.update(trips).set(set).where(eq(trips.id, id));
    else [{ id }] = await tx.insert(trips).values({ ...set, studioId, number: await nextNumber(tx, studioId, "trip"), token: newToken() }).returning({ id: trips.id });
    await tx.update(hauls).set({ tripId: id }).where(inArray(hauls.id, trip.hauls.map((h) => h.id)));
  }
}

// Gate passes ----------------------------------------------------------------------------------------------

type Wanted = Pick<PassRow, "leadId" | "key" | "direction" | "reason" | "day" | "items"> & Partial<Pick<PassRow, "poId" | "tripId" | "driverName" | "driverPhone" | "driverIdNo" | "plate" | "truck">>;

async function guessGates(tx: Tx, studioId: string) {
  const place = await jobs(tx, studioId);
  // Guess the gate once. After that the studio's own answer counts.
  const known = new Set((await tx.select({ id: gateRules.leadId }).from(gateRules).where(eq(gateRules.studioId, studioId))).map((g) => g.id));
  for (const [id, { lead, p }] of place) {
    if (known.has(id) || lead.handedOverAt) continue;
    const kind = gateGuess({ address: p.siteAddress, notes: p.deliveryNotes, building: lead.building, community: lead.community, home: lead.projectType === "villa" });
    if (kind) await tx.insert(gateRules).values({ leadId: id, studioId, kind, unit: lead.building }).onConflictDoNothing();
  }
}

async function syncPasses(tx: Tx, studioId: string) {
  const D = today();
  const until = addDays(D, AHEAD);
  const gates = new Map((await tx.select().from(gateRules).where(and(eq(gateRules.studioId, studioId), eq(gateRules.on, true)))).map((g) => [g.leadId, g]));
  const want: Wanted[] = [];
  const moving = await tx.select({ h: hauls, t: trips, truck: trucks }).from(hauls).innerJoin(trips, eq(trips.id, hauls.tripId)).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(and(eq(hauls.studioId, studioId), isNull(hauls.droppedAt), isNotNull(hauls.site), gte(trips.day, D)));
  for (const rows of Map.groupBy(moving, (m) => `${m.h.site === "to" ? "in" : "out"}:t:${m.t.id}:${m.h.leadId}`).values()) {
    const { h, t, truck } = rows[0];
    const own = truck ?? t;
    want.push({ leadId: h.leadId, key: `${h.site === "to" ? "in" : "out"}:t:${t.id}:${h.leadId}`, direction: h.site === "to" ? "in" : "out", tripId: t.id, day: t.day, items: rows.flatMap((x) => x.h.items), reason: h.site === "to" ? "Delivery of materials for the fit-out" : "Goods going back to the supplier", driverName: own.driverName, driverPhone: own.driverPhone, driverIdNo: own.driverIdNo, plate: own.plate, truck: TRUCKS[t.kind].label });
  }
  const orders = await openOrders(tx, studioId);
  const counts = new Map((await tx.select({ id: receipts.poId, n: sql<number>`count(*)::int` }).from(receipts).where(eq(receipts.studioId, studioId)).groupBy(receipts.poId)).map((r) => [r.id, r.n]));
  for (const { po, supplier, due } of orders) {
    const day = po.promisedOn ?? po.expectedOn;
    if (supplier.collect || !due.length || !day || day < D || day > until) continue;
    want.push({ leadId: po.leadId, poId: po.id, key: `in:p:${po.id}:${counts.get(po.id) ?? 0}`, direction: "in", day, items: due, reason: "Delivery of materials for the fit-out" });
  }
  const back = await tx.select({ r: receipts, l: receiptLines, line: poLines, po: purchaseOrders }).from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId)).innerJoin(purchaseOrders, eq(purchaseOrders.id, receipts.poId)).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(and(eq(receipts.studioId, studioId), eq(suppliers.collect, false), eq(receipts.inStore, false), gte(sql`coalesce(${receiptLines.settledOn}, ${receipts.receivedOn})`, addDays(D, -7)), goesBack));
  const have = await tx.select().from(gatePasses).where(eq(gatePasses.studioId, studioId));
  for (const rows of Map.groupBy(back, (x) => x.r.id).values()) {
    const { r, po } = rows[0];
    const key = `out:r:${r.id}`;
    // The day was set by hand or first guessed; it doesn't slide along with today.
    want.push({ leadId: po.leadId, poId: po.id, key, direction: "out", day: have.find((h) => h.key === key)?.day ?? nextWorkDay(addDays(D, 1)), items: rows.map((x) => ({ name: x.line.name, unit: x.line.unit, quantity: x.l.rejected })), reason: "Rejected goods going back to the supplier" });
  }
  // What went in for a while comes out again: the same list, so both sides match.
  for (const p of have) if (p.backOn && p.direction === "in" && p.status !== "cancelled" && p.backOn >= D) want.push({ leadId: p.leadId, key: `out:b:${p.id}`, direction: "out", day: p.backOn, items: p.items, reason: `${p.reason}, going back out. Came in on pass ${p.ref ?? p.number}`, driverName: p.driverName, driverPhone: p.driverPhone, driverIdNo: p.driverIdNo, plate: p.plate, truck: p.truck });

  const auto = (p: PassRow) => /^(in|out):/.test(p.key);
  for (const w of want) {
    if (!gates.has(w.leadId)) continue;
    const p = have.find((x) => x.key === w.key);
    if (!p) { await tx.insert(gatePasses).values({ ...w, studioId, number: await nextNumber(tx, studioId, "gp") }).onConflictDoNothing(); continue; }
    if (p.status === "used" || (p.status === "cancelled" && !p.note)) continue;
    // From a truck, the truck is right. From a supplier, what they or we typed stays.
    const truck = w.tripId ? { driverName: w.driverName, driverPhone: w.driverPhone, driverIdNo: w.driverIdNo, plate: w.plate, truck: w.truck, tripId: w.tripId } : {};
    const next = { day: w.day, items: w.items, reason: w.reason, ...truck };
    const differs = p.day !== w.day ? `The day moved from ${dayText(p.day)} to ${dayText(w.day)}` : JSON.stringify(sorted(p.items)) !== JSON.stringify(sorted(w.items)) ? "The list of goods changed" : w.tripId && (p.plate !== w.plate || p.driverName !== w.driverName) ? "Another truck or driver is coming" : null;
    if (!differs && p.status !== "cancelled") { if (p.status === "draft") await tx.update(gatePasses).set(next).where(eq(gatePasses.id, p.id)); continue; }
    await tx.update(gatePasses).set({ ...next, ...(p.status === "draft" ? {} : { status: "draft" as const, ref: null, note: `${differs ?? "It is coming after all"}. Ask the gate again.` }) }).where(eq(gatePasses.id, p.id));
  }
  const wanted = new Set(want.filter((w) => gates.has(w.leadId)).map((w) => w.key));
  for (const p of have) {
    if (p.day < D && (p.status === "approved" || p.status === "sent")) await tx.update(gatePasses).set({ status: "used" }).where(eq(gatePasses.id, p.id));
    else if (auto(p) && !wanted.has(p.key) && p.status === "draft") await tx.delete(gatePasses).where(eq(gatePasses.id, p.id));
    // Arrived today: the pass was used. Anything else that vanished must not leave a pass open at the gate.
    else if (auto(p) && !wanted.has(p.key) && (p.status === "sent" || p.status === "approved") && p.day >= D) {
      const came = p.poId || p.tripId ? p.day === D : false;
      await tx.update(gatePasses).set(came ? { status: "used" } : { status: "cancelled", note: "This delivery isn't coming any more. Tell the gate." }).where(eq(gatePasses.id, p.id));
    }
  }
}
const sorted = (items: PassItem[]) => items.map((i) => [i.name, i.unit, i.quantity]).sort((a, b) => String(a[0]).localeCompare(String(b[0])) || Number(a[2]) - Number(b[2]));

// Reminders -------------------------------------------------------------------------------------------------

async function remind(tx: Tx, studioId: string, doTrips: boolean, passDays: number | null) {
  const D = today();
  const still: string[] = [];
  const say = async (key: string, work: "buy" | "run", title: string, note: string, due: string, leadId: string | null) => {
    still.push(key);
    const [old] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.autoKey, key))).limit(1);
    if (!old) await make(tx, studioId, { key, to: await pick(tx, studioId, DOES[work]), title: title.slice(0, 200), note: note.slice(0, 500), due, leadId });
  };
  if (doTrips) {
    const rows = await tx.select().from(hauls).where(and(eq(hauls.studioId, studioId), isNull(hauls.droppedAt)));
    for (const h of rows)
      if (!h.tripId && !planned(h) && h.readyOn <= addDays(D, 7)) await say(`move:${h.id}:where`, "buy", `Add the address of ${(areaOf(h.fromAddress) ? h.toName : h.fromName).replace(/^Our /, "our ")}`, `${h.title} can't be put on a truck without the area it is in.`, D, h.leadId);
    const list = await tx.select({ t: trips, truck: trucks }).from(trips).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(and(eq(trips.studioId, studioId), isNull(trips.doneAt), gte(trips.day, D)));
    for (const { t, truck } of list) {
      const load = rows.filter((h) => h.tripId === t.id);
      if (!load.length) continue;
      const stops = [...new Set(load.flatMap((h) => [h.fromName, h.toName]))].join(", ");
      const lead = load.every((h) => h.leadId === load[0].leadId) ? load[0].leadId : null;
      if (!truck && !t.plate && t.day <= addDays(D, 4)) await say(`trip:${t.id}:hire:${t.day}`, "buy", `Hire a ${TRUCKS[t.kind].label} for ${dayText(t.day)}`, `${t.number}: ${stops}. Your own trucks are busy or too small.`, D, lead);
      else if ((truck || t.plate) && t.day <= nextWorkDay(addDays(D, 1))) await say(`trip:${t.id}:route:${t.day}`, "buy", `Send ${truck?.driverName ?? t.driverName ?? "the driver"} the route for ${dayText(t.day)}`, `${t.number}: ${plural(new Set(load.flatMap((h) => [h.fromName, h.toName])).size, "stop")}. ${stops}`, D, lead);
    }
  }
  if (passDays != null) {
    const list = await tx.select({ p: gatePasses, g: gateRules, job: leads.title }).from(gatePasses).innerJoin(gateRules, eq(gateRules.leadId, gatePasses.leadId)).innerJoin(leads, eq(leads.id, gatePasses.leadId)).where(and(eq(gatePasses.studioId, studioId), gte(gatePasses.day, D), inArray(gatePasses.status, ["draft", "sent"])));
    const papers = await tx.select({ kind: gatePapers.kind, name: gatePapers.name, expiresOn: gatePapers.expiresOn }).from(gatePapers).where(and(eq(gatePapers.studioId, studioId), ne(gatePapers.kind, "form")));
    for (const { p, g, job } of list) {
      const by = addDays(p.day, -Math.max(passDays, GATES[g.kind].days));
      if (by > addDays(D, 2)) continue;
      const due = by < D ? D : by;
      const miss = missingOf(p, g, papers as Parameters<typeof missingOf>[2], D);
      const what = `${p.direction === "in" ? "in" : "out"} on ${dayText(p.day)}`;
      if (p.status === "sent") { if (p.day <= addDays(D, 1)) await say(`pass:${p.id}:chase:${p.day}`, "run", `Ask ${g.host ?? "the gate"} for pass ${p.number}`, `${job}: going ${what}, and there is no answer yet.`, D, p.leadId); }
      else if (miss.length) await say(`pass:${p.id}:fill:${p.day}`, "run", `Gate pass ${p.number} needs ${miss[0]}`, `${job}: going ${what}. Still missing: ${miss.join(", ")}.`, due, p.leadId);
      else await say(`pass:${p.id}:send:${p.day}`, "run", `Send gate pass ${p.number}`, `${job}: going ${what}. It is filled in, with the papers attached.`, due, p.leadId);
    }
  }
  await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), or(like(tasks.autoKey, "trip:%"), like(tasks.autoKey, "move:%"), like(tasks.autoKey, "pass:%")), still.length ? notInArray(tasks.autoKey, still) : undefined));
}

// What the screens show ------------------------------------------------------------------------------------

export const seesMoves = (a: Pick<Actor, "role">) => can(a.role, "manage_procurement") || can(a.role, "receive_goods");
const seen = (a: Pick<Actor, "role">) => { if (!seesMoves(a)) fail("Your role can't do that"); };

export function tripView(t: TripRow, truck: typeof trucks.$inferSelect | null, rows: HaulRow[], start: string) {
  const list = rows.map(asHaul);
  const route = routeOf(list, start);
  const by = new Map(rows.map((h) => [h.id, h]));
  const load = list.length ? list.map((h) => h.load).reduce(addLoads) : { kg: 0, m3: 0, cm: 0, sure: true };
  // Where a time was agreed, the truck is there then, and everything after it moves along.
  let shift = 0;
  const stops = timesOf(route.stops, start).map((x) => {
    const agreed = x.pick.map((id) => by.get(id)!.time).filter((v): v is string => !!v).sort()[0];
    if (agreed) shift = Number(agreed.slice(0, 2)) * 60 + Number(agreed.slice(3)) - x.arrive;
    const s = { ...x, arrive: x.arrive + shift, leave: x.leave + shift };
    const one = by.get(s.pick[0] ?? s.drop[0])!;
    const from = s.pick.length > 0;
    return { ...s, name: from ? one.fromName : one.toName, address: from ? one.fromAddress : one.toAddress, phone: from ? one.fromPhone : one.toPhone, vague: isVague(s.area), pick: s.pick.map((id) => by.get(id)!), drop: s.drop.map((id) => by.get(id)!) };
  });
  return { trip: t, truck, load, stops, start, loads: truckFor(load).loads, driver: { name: truck?.driverName ?? t.driverName, phone: truck?.driverPhone ?? t.driverPhone, plate: truck?.plate ?? t.plate } };
}
export type TripView = ReturnType<typeof tripView>;

export async function movesPage(actor: Actor) {
  seen(actor);
  const { studioId } = actor;
  const D = today();
  const rules = await moveRulesOf(db, studioId);
  const start = areaOf(rules.yard, rules.factory) ?? "Al Quoz";
  const [open, done, fleet, lots, late, ids] = await Promise.all([
    db.select({ t: trips, truck: trucks }).from(trips).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(and(eq(trips.studioId, studioId), isNull(trips.doneAt))).orderBy(asc(trips.day), asc(trips.createdAt)),
    db.select({ km: trips.km, saved: trips.savedKm }).from(trips).where(and(eq(trips.studioId, studioId), gte(trips.day, addDays(D, -30)))),
    db.select().from(trucks).where(eq(trucks.studioId, studioId)).orderBy(asc(trucks.createdAt)),
    db.select().from(hauls).where(eq(hauls.studioId, studioId)).orderBy(asc(hauls.readyOn)),
    db.transaction((tx) => openOrders(tx, studioId)),
    db.select({ id: leads.id, title: leads.title }).from(leads).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"))).orderBy(asc(leads.title)),
  ]);
  const job = new Map(ids.map((i) => [i.id, i.title]));
  return {
    rules, start, fleet, jobs: ids,
    trips: open.map(({ t, truck }) => tripView(t, truck, lots.filter((h) => h.tripId === t.id), start)).filter((v) => v.stops.length),
    waiting: lots.filter((h) => !h.tripId && !h.droppedAt).map((h) => ({ ...h, job: job.get(h.leadId) ?? "", known: planned(h) })),
    // Suppliers who bring it themselves.
    coming: late.filter((o) => !o.supplier.collect && o.due.length && (o.po.promisedOn ?? o.po.expectedOn ?? "9") <= addDays(D, AHEAD)).map((o) => ({ id: o.po.id, number: o.po.number, supplier: o.supplier.name, job: job.get(o.po.leadId) ?? "", day: (o.po.promisedOn ?? o.po.expectedOn)!, load: loadOf(o.due), items: o.due.map((l) => `${qtyText(l.quantity, l.unit)} ${l.name}`).join(", ") })).sort((a, b) => a.day.localeCompare(b.day)),
    month: { trips: done.length, km: done.reduce((s, t) => s + t.km, 0), saved: done.reduce((s, t) => s + t.saved, 0) },
  };
}

// What people do ---------------------------------------------------------------------------------------------

export async function saveMoveRules(actor: Actor, input: { yard: string | null; factory: string | null; autoPass: boolean }) {
  need(actor, "manage_procurement");
  for (const [v, what] of [[input.yard, "where the trucks start"], [input.factory, "your workshop"]] as const) if (v && !areaOf(v)) fail(`Add the area to ${what}, such as Al Quoz or Mussafah`);
  const before = await moveRulesOf(db, actor.studioId);
  // Sending personal papers without a person looking is the manager's decision.
  if (input.autoPass !== before.autoPass) need(actor, "manage_team");
  await db.insert(moveRules).values({ ...input, studioId: actor.studioId }).onConflictDoUpdate({ target: moveRules.studioId, set: input });
  await moves(actor.studioId);
}
type TruckInput = { kind: TruckKey; plate: string; driverName: string | null; driverPhone: string | null; driverIdNo: string | null };
export async function saveTruck(actor: Actor, id: string | null, input: TruckInput) {
  need(actor, "manage_procurement");
  const [clash] = await db.select({ id: trucks.id }).from(trucks).where(and(eq(trucks.studioId, actor.studioId), eq(trucks.plate, input.plate)));
  if (clash && clash.id !== id) fail("You already have a truck with this plate");
  if (id) { const [r] = await db.update(trucks).set(input).where(and(eq(trucks.id, id), eq(trucks.studioId, actor.studioId))).returning({ id: trucks.id }); if (!r) fail("Truck not found"); }
  else await db.insert(trucks).values({ ...input, studioId: actor.studioId });
  await moves(actor.studioId);
}
export async function removeTruck(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.delete(trucks).where(and(eq(trucks.id, id), eq(trucks.studioId, actor.studioId)));
  await moves(actor.studioId);
}

const findTrip = async (tx: Tx, where: ReturnType<typeof eq>) => (await tx.select().from(trips).where(where).for("update"))[0] ?? fail("Trip not found");
/** Another day or another truck. After that the planner leaves it alone. */
export async function settleTrip(actor: Actor, id: string, input: { day: string; truckId: string | null; plate: string | null; driverName: string | null; driverPhone: string | null; driverIdNo: string | null }) {
  need(actor, "manage_procurement");
  if (input.day < today()) fail("That day is over");
  await db.transaction(async (tx) => {
    const t = await findTrip(tx, and(eq(trips.id, id), eq(trips.studioId, actor.studioId))!);
    if (t.doneAt) fail("This trip is finished");
    const rows = await tx.select().from(hauls).where(eq(hauls.tripId, id));
    const early = rows.find((h) => !h.pickedAt && h.readyOn > input.day);
    // Another day: the agreed time was for the old one.
    if (input.day !== t.day) await tx.update(hauls).set({ time: null }).where(eq(hauls.tripId, id));
    if (early) fail(`${early.title} isn't ready before ${dayText(early.readyOn)}`);
    let kind = t.kind;
    if (input.truckId) {
      const [truck] = await tx.select().from(trucks).where(and(eq(trucks.id, input.truckId), eq(trucks.studioId, actor.studioId)));
      if (!truck) fail("Truck not found");
      if (!fits(rows.map(loadOfRow).reduce(addLoads), truck.kind)) fail(`This is too much for a ${TRUCKS[truck.kind].label}`);
      const [other] = await tx.select({ number: trips.number }).from(trips).where(and(eq(trips.truckId, truck.id), eq(trips.day, input.day), ne(trips.id, id), isNull(trips.doneAt)));
      if (other) fail(`That truck is already on ${other.number} that day`);
      kind = truck.kind;
    } else if (!input.plate) fail("Choose one of your trucks, or enter the hired truck's plate");
    const hired = input.truckId ? { plate: null, driverName: null, driverPhone: null, driverIdNo: null } : { plate: input.plate, driverName: input.driverName, driverPhone: input.driverPhone, driverIdNo: input.driverIdNo };
    await tx.update(trips).set({ ...hired, day: input.day, truckId: input.truckId, kind, fixed: true }).where(eq(trips.id, id));
  });
  await moves(actor.studioId);
}
export async function letPlannerDecide(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.update(hauls).set({ time: null }).where(and(eq(hauls.tripId, id), eq(hauls.studioId, actor.studioId)));
  await db.update(trips).set({ fixed: false, plate: null, driverName: null, driverPhone: null, driverIdNo: null }).where(and(eq(trips.id, id), eq(trips.studioId, actor.studioId)));
  await moves(actor.studioId);
}
/** Something else to move: samples, tools, waste, furniture from the store. */
export async function addHaul(actor: Actor, input: { leadId: string; title: string; from: string | null; to: string | null; way: "to" | "from" | "none"; items: PassItem[]; readyOn: string; byOn: string | null }) {
  need(actor, "manage_procurement");
  if (!input.items.length) fail("Say what has to be moved, one thing on each line");
  if (input.byOn && input.byOn < input.readyOn) fail("It can't be needed before it is ready");
  const [job] = await db.select({ lead: leads, site: procurementProjects.siteAddress }).from(leads).leftJoin(procurementProjects, eq(procurementProjects.leadId, leads.id)).where(and(eq(leads.id, input.leadId), eq(leads.studioId, actor.studioId)));
  if (!job) fail("Job not found");
  // The site's own address counts, whatever was typed next to it.
  const site = areaOf(job.site) ? job.site : [job.lead.building, job.lead.community].filter(Boolean).join(", ") || null;
  const from = input.way === "from" ? (site ?? input.from) : input.from, to = input.way === "to" ? (site ?? input.to) : input.to;
  for (const [a, w] of [[from, "from"], [to, "to"]] as const) if (!areaOf(a)) fail(`Add the area to the address it goes ${w}, such as Al Quoz or Dubai Marina`);
  await db.insert(hauls).values({ studioId: actor.studioId, leadId: job.lead.id, key: `own:${newToken()}`, what: "own", title: input.title, items: input.items, ...store(loadOf(input.items)), fromName: input.way === "from" ? job.lead.title : from!, fromAddress: from, toName: input.way === "to" ? job.lead.title : to!, toAddress: to, site: input.way === "none" ? null : input.way, readyOn: input.readyOn, byOn: input.byOn });
  await moves(actor.studioId);
}
export async function removeHaul(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  const [h] = await db.delete(hauls).where(and(eq(hauls.id, id), eq(hauls.studioId, actor.studioId), eq(hauls.what, "own"), isNull(hauls.pickedAt))).returning({ id: hauls.id });
  if (!h) fail("This can't be removed any more");
  await moves(actor.studioId);
}

// The driver --------------------------------------------------------------------------------------------------

export async function driverPage(token: string) {
  const [row] = await db.select({ t: trips, truck: trucks, studio: studios }).from(trips).innerJoin(studios, eq(studios.id, trips.studioId)).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(eq(trips.token, token));
  // An old link shows nobody's address.
  if (!row || row.t.day < addDays(today(), -3)) return null;
  const rules = await moveRulesOf(db, row.t.studioId);
  const rows = await db.select().from(hauls).where(eq(hauls.tripId, row.t.id));
  if (!rows.length) return null;
  const passes = await db.select({ leadId: gatePasses.leadId, direction: gatePasses.direction, ref: gatePasses.ref, status: gatePasses.status, hours: gateRules.hours }).from(gatePasses).leftJoin(gateRules, eq(gateRules.leadId, gatePasses.leadId)).where(and(eq(gatePasses.tripId, row.t.id), ne(gatePasses.status, "cancelled")));
  return { studio: { name: row.studio.name, brandColor: row.studio.brandColor }, ...tripView(row.t, row.truck, rows, areaOf(rules.yard, rules.factory) ?? "Al Quoz"), passes };
}
/** One stop is done: everything there is on the truck, or off it. */
export async function driverDid(token: string, stopKey: string) {
  const studioId = await db.transaction(async (tx) => {
    const t = await findTrip(tx, eq(trips.token, token));
    if (t.day > today()) fail(`This trip is on ${dayText(t.day)}`);
    if (t.day < addDays(today(), -3)) fail("This link is no longer in use");
    const [truck] = t.truckId ? await tx.select().from(trucks).where(eq(trucks.id, t.truckId)) : [];
    const who = truck?.driverName ?? t.driverName ?? "The driver";
    const rows = await tx.select().from(hauls).where(eq(hauls.tripId, t.id)).for("update");
    const now = new Date();
    const drop = rows.filter((h) => nodeKey(h.toName, h.toAddress) === stopKey && h.pickedAt && !h.droppedAt);
    const load = rows.filter((h) => nodeKey(h.fromName, h.fromAddress) === stopKey && !h.pickedAt);
    if (!drop.length && !load.length) {
      if (rows.some((h) => nodeKey(h.toName, h.toAddress) === stopKey && !h.pickedAt)) fail("Collect it first");
      return t.studioId; // Pressed twice.
    }
    if (load.length) await tx.update(hauls).set({ pickedAt: now }).where(inArray(hauls.id, load.map((h) => h.id)));
    if (drop.length) await tx.update(hauls).set({ droppedAt: now }).where(inArray(hauls.id, drop.map((h) => h.id)));
    await broughtOut(tx, t.studioId, drop.flatMap((h) => (h.key.startsWith("build:") ? h.key.slice(6) : [])));
    const out = drop.flatMap((h) => (h.what === "store" ? h.key.split(":")[1] : []));
    if (out.length) await tx.update(receiptLines).set({ sent: sql`${receiptLines.accepted}` }).where(inArray(receiptLines.receiptId, tx.select({ id: receipts.id }).from(receipts).where(and(eq(receipts.studioId, t.studioId), inArray(receipts.id, out)))));
    if (out.length) await tx.update(receipts).set({ sentOn: today() }).where(and(eq(receipts.studioId, t.studioId), inArray(receipts.id, out), isNull(receipts.sentOn)));
    for (const h of [...load, ...drop]) if (h.poId) await record(tx, { studioId: t.studioId, name: who }, { leadId: h.leadId, poId: h.poId }, load.includes(h) ? `Collected ${h.title} from ${h.fromName}` : `Brought ${h.title} to ${h.toName}`);
    const to = [await pick(tx, t.studioId, DOES.run), await pick(tx, t.studioId, DOES.buy)];
    for (const h of drop.filter((x) => x.what === "order")) await notify(tx, t.studioId, to, null, { title: `${h.title} is at ${h.toName}`, detail: "Check it and count it in", href: h.poId ? `/procurement/orders/${h.poId}` : "/logistics" });
    const left = rows.filter((h) => !h.droppedAt && !drop.includes(h));
    if (!left.length) await tx.update(trips).set({ doneAt: now }).where(eq(trips.id, t.id));
    return t.studioId;
  });
  await moves(studioId);
}

/**
 * One sentence settles a pickup: which order, which day and what time. The order gets its own trip when
 * the rest of the load has to go on another day, and one of the studio's free trucks where there is one.
 */
export async function arrangePickup(actor: Actor, poId: string, day: string, time: string) {
  need(actor, "manage_procurement");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) fail("Choose a time");
  if (day < today()) fail("That day is over");
  if (day > addDays(today(), 60)) fail("Choose a day in the next two months");
  await moves(actor.studioId);
  const got = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`moves:${actor.studioId}`}))`);
    const [po] = await tx.select({ po: purchaseOrders, s: suppliers }).from(purchaseOrders).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.studioId, actor.studioId)));
    if (!po) fail("Order not found");
    if (!LIVE.includes(po.po.status)) fail("Send them the order first");
    if (!po.s.collect) fail(`${po.s.name} brings the goods. Switch on collecting on their page first.`);
    const [h] = await tx.select().from(hauls).where(and(eq(hauls.poId, poId), eq(hauls.what, "order"), isNull(hauls.droppedAt))).for("update");
    if (!h) fail("There is nothing left to collect");
    if (h.pickedAt) fail("It has been collected already");
    if (h.readyOn > day) fail(`${po.po.number} isn't ready before ${dayText(h.readyOn)}`);
    const old = h.tripId ? (await tx.select().from(trips).where(eq(trips.id, h.tripId)))[0] : null;
    const others = old ? await tx.select({ id: hauls.id }).from(hauls).where(and(eq(hauls.tripId, old.id), ne(hauls.id, h.id))) : [];
    const keep = old && (!others.length || old.day === day) ? old : null;
    const fleet = await tx.select().from(trucks).where(eq(trucks.studioId, actor.studioId)).orderBy(asc(trucks.createdAt));
    const out = new Set((await tx.select({ id: trips.id, truckId: trips.truckId }).from(trips).where(and(eq(trips.studioId, actor.studioId), eq(trips.day, day), isNull(trips.doneAt)))).filter((t) => t.id !== keep?.id).flatMap((t) => t.truckId ?? []));
    const load = loadOfRow(h);
    const own = (keep?.truckId && !out.has(keep.truckId) && fleet.find((t) => t.id === keep.truckId)) || (keep?.plate ? undefined : fleet.filter((t) => !out.has(t.id) && fits(load, t.kind)).sort((a, b) => TRUCKS[a.kind].kg - TRUCKS[b.kind].kg)[0]);
    const start = areaOf((await moveRulesOf(tx, actor.studioId)).yard) ?? "Al Quoz";
    const set = { day, fixed: true, truckId: own?.id ?? null, kind: own?.kind ?? keep?.kind ?? truckFor(load).truck };
    let tripId = keep?.id;
    if (keep) await tx.update(trips).set(set).where(eq(trips.id, keep.id));
    else [{ id: tripId }] = await tx.insert(trips).values({ ...set, km: routeOf([asHaul(h)], start).km, savedKm: 0, studioId: actor.studioId, number: await nextNumber(tx, actor.studioId, "trip"), token: newToken() }).returning({ id: trips.id });
    await tx.update(hauls).set({ tripId, time }).where(eq(hauls.id, h.id));
    await record(tx, actor, { leadId: po.po.leadId, poId }, `Pickup of ${po.po.number} set for ${dayText(day)} at ${time}`);
    return { day, time, driver: own?.driverName ?? keep?.driverName ?? null };
  });
  await moves(actor.studioId);
  return got;
}

/** For the supplier and the order page: when the truck comes. */
export async function pickupOf(poId: string) {
  const [r] = await db.select({ id: trips.id, day: trips.day, time: hauls.time, kind: trips.kind, plate: sql<string | null>`coalesce(${trucks.plate}, ${trips.plate})`, driver: sql<string | null>`coalesce(${trucks.driverName}, ${trips.driverName})` }).from(hauls).innerJoin(trips, eq(trips.id, hauls.tripId)).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(and(eq(hauls.poId, poId), eq(hauls.what, "order"), isNull(hauls.pickedAt))).limit(1);
  return r ?? null;
}

// Sales visits ---------------------------------------------------------------------------------------------------

/** The next two days of visits, each person's own, with the drive between them. */
export async function visitsAhead(ctx: StudioContext, all = false) {
  const D = today();
  const at = (d: string) => new Date(`${d}T00:00:00+04:00`);
  const [rows, rules] = await Promise.all([
    db.select({ id: leads.id, title: leads.title, building: leads.building, community: leads.community, at: leads.visitAt, ownerId: leads.ownerId, owner: users.name, client: clients.name, phone: clients.phone }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).leftJoin(users, eq(users.id, leads.ownerId)).where(and(eq(leads.studioId, ctx.studio.id), all && can(ctx.role, "view_all_leads") ? undefined : eq(leads.ownerId, ctx.user.id), gte(leads.visitAt, at(D)), lt(leads.visitAt, at(addDays(D, 3))), notInArray(leads.stage, ["lost"]))).orderBy(asc(leads.visitAt)),
    moveRulesOf(db, ctx.studio.id),
  ]);
  const start = areaOf(ctx.studio.address, rules.yard);
  return [...Map.groupBy(rows, (r) => `${r.ownerId}|${today(r.at!)}`).values()].map((list) => ({
    day: today(list[0].at!), who: list[0].owner ?? "Nobody yet", start,
    ...visitRoute(list.map((r) => ({ id: r.id, name: r.client, area: areaOf(r.building, r.community), at: r.at! })), start),
    info: new Map(list.map((r) => [r.id, r])),
  }));
}

export async function passesOf(actor: Actor, leadId?: string) {
  seen(actor);
  const D = today();
  const rows = await db.select({ p: gatePasses, g: gateRules, job: leads.title }).from(gatePasses).innerJoin(leads, eq(leads.id, gatePasses.leadId)).innerJoin(gateRules, eq(gateRules.leadId, gatePasses.leadId)).where(and(eq(gatePasses.studioId, actor.studioId), leadId ? eq(gatePasses.leadId, leadId) : or(gte(gatePasses.day, addDays(D, -30)), inArray(gatePasses.status, ["draft", "sent"])))).orderBy(asc(gatePasses.day), asc(gatePasses.number));
  const papers = await db.select({ kind: gatePapers.kind, name: gatePapers.name, expiresOn: gatePapers.expiresOn }).from(gatePapers).where(and(eq(gatePapers.studioId, actor.studioId), ne(gatePapers.kind, "form")));
  return rows.map(({ p, g, job }) => ({ ...p, driverIdNo: can(actor.role, "manage_procurement") ? p.driverIdNo : null, job, gate: g, missing: missingOf(p, g, papers as Parameters<typeof missingOf>[2], D), askBy: addDays(p.day, -GATES[g.kind].days) }));
}
export type PassView = Awaited<ReturnType<typeof passesOf>>[number];
