import "server-only";
import { makeOf } from "./made-to-order";
import { type SQL, and, asc, desc, eq, gt, gte, isNotNull, isNull, like, ne, notInArray, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { autoRuns, gatePasses, gateRules, hauls, leads, memberships, poLines, procurementEvents, procurementItems, procurementProjects, purchaseOrders, rfqAsks, rfqItems, rfqQuoteLines, rfqQuotes, rfqs, studios, supplierPeople, supplierInvoices, supplierMessages, supplierReplies, suppliers, tasks, trips, trucks, users, type PoProgress, type SupplyKind } from "@/db/schema";
import { make, managersOf, pick, rulesOf } from "./automation-service";
import { DOES } from "./automations";
import { listOf, sourcesFor } from "./buy-plan";
import { cleanFileName } from "./files";
import { eachStudio } from "./each-studio";
import { isDemo } from "./demo-account";
import { addDays, dayText, isDay, today } from "./procurement";
import { listOrders, listSuppliers, runningSchedule } from "./procurement-data";
import { ProcurementError, enterQuote, fail, lockPo, markPoSent, need, record, type Actor, type Tx } from "./procurement-service";
import { notify } from "./studio-service";
import { dueOf, gapsOf, personFor, risksOf, safetyOf, sayAbout, sayAboutList, sayAboutQuote, stepsOf, stillAsks, type ListWant, type Person, type Said, type Say, type SupplyOrder } from "./supply";
import { listWants, wantedNames } from "./library-service";
import { coreOf, isClear, readDate, readPrices, readReply, wordsFor, type Words } from "./supply-words";
import { ENGLISH, type Tongue } from "./say";
import { waNumber } from "./uae";
import { fetchMedia, sendWhatsApp, whatsappReady, whatsappStudio, type WaNews } from "./whatsapp";

/**
 * Looks after every order until the goods are on site. `followUp` works out what has to be said to
 * which supplier today and puts it on the supplier desk; it can run as often as it likes. Nothing here
 * places an order, agrees to a price or changes a date that a supplier or a person didn't give.
 */
type Db = Tx | typeof db;
export type OrderFacts = SupplyOrder & { leadId: string; job: string; supplierId: string; contact: string | null; lang: "en" | "ar"; agreed: boolean; token: string; trades: string[] };

/** Every order that is approved and hasn't fully arrived, with all there is to know about it. */
export async function openFacts(studioId: string, only?: string): Promise<OrderFacts[]> {
  const rows = (await listOrders(studioId)).filter((o) => (o.status === "approved" || o.open) && (!only || o.id === only));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [pos, scored, needed, events, bills, loads, passes, asked] = await Promise.all([
    db.select({ po: purchaseOrders, site: procurementProjects }).from(purchaseOrders).innerJoin(procurementProjects, eq(procurementProjects.leadId, purchaseOrders.leadId)).where(inArray(purchaseOrders.id, ids)),
    listSuppliers(studioId),
    db.select({ poId: poLines.poId, day: sql<string | null>`min(${procurementItems.requiredOn})::text`, trades: sql<string[]>`array_agg(distinct ${procurementItems.trade}::text)`, goods: sql<{ name: string; trade: string }[]>`json_agg(json_build_object('name', ${procurementItems.name}, 'trade', ${procurementItems.trade}))` }).from(poLines).innerJoin(procurementItems, eq(procurementItems.id, poLines.itemId)).where(inArray(poLines.poId, ids)).groupBy(poLines.poId),
    db.select({ poId: procurementEvents.poId, actor: procurementEvents.actor, body: procurementEvents.body, at: procurementEvents.createdAt }).from(procurementEvents).where(inArray(procurementEvents.poId, ids)).orderBy(asc(procurementEvents.createdAt)),
    db.select({ poId: supplierInvoices.poId, status: supplierInvoices.status }).from(supplierInvoices).where(and(inArray(supplierInvoices.poId, ids), ne(supplierInvoices.status, "rejected"))),
    db.select({ poId: hauls.poId, day: trips.day, time: hauls.time, plate: trips.plate, driver: trips.driverName, truck: trucks.plate, own: trucks.driverName }).from(hauls).innerJoin(trips, eq(trips.id, hauls.tripId)).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(and(inArray(hauls.poId, ids), eq(hauls.what, "order"), isNull(hauls.droppedAt))),
    db.select({ poId: gatePasses.poId, status: gatePasses.status, driver: gatePasses.driverName, plate: gatePasses.plate }).from(gatePasses).innerJoin(gateRules, eq(gateRules.leadId, gatePasses.leadId)).where(and(inArray(gatePasses.poId, ids), isNull(gatePasses.tripId), eq(gateRules.on, true), notInArray(gatePasses.status, ["used", "cancelled"]))),
    db.select({ poId: supplierMessages.poId, n: sql<number>`count(*)::int` }).from(supplierMessages).where(and(inArray(supplierMessages.poId, ids), eq(supplierMessages.state, "sent"), ne(supplierMessages.kind, "place"))).groupBy(supplierMessages.poId),
  ]);
  // Sorted by order first: with a thousand orders, looking through every note for each of them takes seconds.
  const posBy = new Map(pos.map((p) => [p.po.id, p])), scoredBy = new Map(scored.map((x) => [x.id, x])), neededBy = new Map(needed.map((n) => [n.poId, n])), loadsBy = Map.groupBy(loads, (l) => l.poId), passesBy = Map.groupBy(passes, (p) => p.poId), eventsBy = Map.groupBy(events, (e) => e.poId), billsBy = Map.groupBy(bills, (b) => b.poId), askedBy = new Map(asked.map((a) => [a.poId, a.n]));
  return rows.map((o): OrderFacts => {
    const { po, site } = posBy.get(o.id)!, s = scoredBy.get(o.supplierId)!, need = neededBy.get(o.id), load = loadsBy.get(o.id)?.[0], pass = passesBy.get(o.id)?.[0];
    const mine = eventsBy.get(o.id) ?? [], billed = billsBy.get(o.id) ?? [];
    // "delivery promised for 5 Jan 2027", each time later than before.
    const dates = mine.flatMap((e) => { const d = e.body.match(/delivery promised for (\d{1,2} \w{3,4} \d{4})/)?.[1]; const day = d && readDate(d, today(e.at)); return day ? [day] : []; });
    const heard = mine.filter((e) => e.actor === s.name || / update: | confirmed /.test(e.body)).at(-1)?.at ?? po.acknowledgedAt;
    const base = {
      id: o.id, number: o.number, status: o.status, progress: o.progress, supplier: o.supplier, phone: waNumber(s.phone) ? s.phone : null,
      approvedOn: o.approvedAt && today(o.approvedAt), sentOn: o.sentAt && today(o.sentAt), expectedOn: o.expectedOn, promisedOn: o.promisedOn, neededOn: need?.day ?? null, ready: !!need && need.goods.every((g) => makeOf(g) === "ready"),
      moved: dates.filter((d, n) => n > 0 && d > dates[n - 1]).length,
      collect: s.collect, address: po.deliveryAddress, siteContact: !!site.siteContact && !!site.siteContactPhone, advancePct: po.advancePct, advancePaid: billed.some((b) => b.status === "paid"), advanceBilled: billed.length > 0,
      truck: load ? { day: load.day, time: load.time, known: !!((load.plate ?? load.truck) && (load.driver ?? load.own)) } : null, pass: pass ? { approved: pass.status === "approved", driver: !!(pass.driver && pass.plate) } : null,
      part: o.delivery === "part", licenceExpiry: s.licenceExpiry, score: s.score.overall, heardOn: heard ? today(heard) : null, sureFor: null, unanswered: askedBy.get(o.id) ?? 0,
    };
    const due = dueOf(base);
    return { ...base, sureFor: due && mine.some((e) => e.body.includes(`${COMES}${dayText(due)}`) && today(e.at) >= addDays(due, -3)) ? due : null, leadId: o.leadId, job: o.job, supplierId: o.supplierId, contact: s.contactName, lang: s.lang, agreed: s.whatsapp, token: po.token, trades: need?.trades ?? [] };
  });
}
/** How a date that was checked just before the day is written down. Only this counts as sure. */
const COMES = "It comes on ";

const quotesOpen = (studioId: string) =>
  db.select({ q: rfqQuotes, rfq: rfqs, s: suppliers, round: sql<number | null>`(select max(a.round) from ${rfqAsks} a where a.quote_id = ${sql.raw('"rfq_quotes"."id"')} and a.answered_at is null)` }).from(rfqQuotes).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId)).where(and(eq(rfqs.studioId, studioId), eq(rfqs.status, "open"), gte(rfqs.dueOn, today()))).orderBy(asc(rfqs.dueOn));

async function saidSoFar(tx: Db, studioId: string): Promise<Said> {
  const rows = await tx.select({ key: supplierMessages.key, at: supplierMessages.sentAt }).from(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), sql`${supplierMessages.sentAt} is not null`));
  const out = new Map<string, { n: number; on: string }>();
  for (const r of rows) {
    const cut = r.key.lastIndexOf(":"), about = r.key.slice(0, cut), n = Number(r.key.slice(cut + 1));
    if ((out.get(about)?.n ?? -1) < n) out.set(about, { n, on: today(r.at!) });
  }
  return out;
}

type Line = { personId?: string | null; trades: string[] } & Say & { supplierId: string; supplier: string; poId: string | null; quoteId: string | null; leadId: string | null; number: string };
/** What has to be said today, and to whom. */
export async function followUp(studioId: string) {
  const r = await rulesOf(db, studioId);
  const D = today();
  if (!r.supply.on) return void (await db.delete(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.state, "ready"))));
  const [orders, quotes, lists] = await Promise.all([openFacts(studioId), quotesOpen(studioId), listWants(studioId, r.catalogue.on ? r.catalogue.days : null)]);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`supply:${studioId}`}))`);
    await settle(tx, studioId, orders, quotes.map(({ q, round }) => ({ id: q.id, asks: round != null || (q.termsAskedAt && q.termsYes == null) ? "better" : q.status === "invited" ? "price" : null })), lists);
    const said = await saidSoFar(tx, studioId);
    // What a supplier wrote waits for one of us, so nobody asks them again.
    const answered = await tx.select({ poId: supplierReplies.poId, quoteId: supplierReplies.quoteId }).from(supplierReplies).where(and(eq(supplierReplies.studioId, studioId), isNull(supplierReplies.doneAt)));
    const people = await peopleOf(tx, studioId), whoSpoke = await spokeLast(tx, studioId);
    const wants = quotes.length ? await tx.select({ quoteId: rfqQuotes.id, trades: sql<string[]>`array_agg(distinct ${procurementItems.trade}::text)` }).from(rfqQuotes).innerJoin(rfqItems, eq(rfqItems.rfqId, rfqQuotes.rfqId)).innerJoin(procurementItems, eq(procurementItems.id, rfqItems.itemId)).where(inArray(rfqQuotes.id, quotes.map((x) => x.q.id))).groupBy(rfqQuotes.id) : [];
    const lines: Line[] = [
      ...orders.flatMap((o) => { const s = sayAbout(o, D, said); return s ? [{ ...s, supplierId: o.supplierId, supplier: o.supplier, poId: o.id, quoteId: null, leadId: o.leadId, number: o.number, trades: o.trades }] : []; }),
      ...quotes.flatMap(({ q, rfq, s: sup, round }) => { const s = sayAboutQuote({ id: q.id, status: q.status, closesOn: rfq.dueOn, better: round != null ? Number(round) : q.termsAskedAt && q.termsYes == null ? 0 : null }, D, said); return s ? [{ ...s, supplierId: sup.id, supplier: sup.name, poId: null, quoteId: q.id, leadId: rfq.leadId, number: rfq.number, trades: wants.find((w) => w.quoteId === q.id)?.trades ?? [] }] : []; }),
      ...lists.flatMap((w) => { const s = sayAboutList(w, D, said); return s ? [{ ...s, supplierId: w.supplierId, supplier: "", poId: null, quoteId: null, leadId: null, number: "", trades: [] }] : []; }),
    ].filter((l) => (!l.poId && !l.quoteId) || !answered.some((a) => (l.poId ? a.poId === l.poId : a.quoteId === l.quoteId)));
    for (const l of lines) l.personId = personFor(people.get(l.supplierId) ?? [], l.trades, l.n, whoSpoke.get(l.poId ?? l.quoteId ?? ""), D)?.id ?? null;
    // Overtaken by events: nobody has to send it any more.
    await tx.delete(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.state, "ready"), notInArray(supplierMessages.kind, ["place", "own"]), lines.length ? notInArray(supplierMessages.key, lines.map((l) => l.key)) : undefined));
    if (lines.length) await tx.insert(supplierMessages).values(lines.map((l) => ({ studioId, supplierId: l.supplierId, poId: l.poId, quoteId: l.quoteId, key: l.key, kind: l.kind, way: l.way, personId: l.personId }))).onConflictDoUpdate({ target: [supplierMessages.studioId, supplierMessages.key], set: { personId: sql`excluded.person_id` }, setWhere: eq(supplierMessages.state, "ready") });
    // Somebody has to pick up the phone. Requests for prices have their own reminders.
    const calls = lines.filter((l) => l.way === "call" && l.poId);
    const buyer = calls.length || orders.length ? await pick(tx, studioId, DOES.buy) : null;
    for (const c of calls) await make(tx, studioId, { key: `supply:${c.key}`, to: buyer, title: `Call ${c.supplier} about ${c.number}`.slice(0, 200), note: "Two messages went unanswered. What to ask is on the supplier desk.", due: D, leadId: c.leadId });
    await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "supply:%"), calls.length ? notInArray(tasks.autoKey, calls.map((c) => `supply:${c.key}`)) : undefined));
    // Each danger is told once, the day it shows up.
    const bosses = await managersOf(tx, studioId);
    for (const o of orders) for (const x of risksOf(o, D).filter((x) => x.high && ["late", "after", "moved"].includes(x.key))) {
      const [fresh] = await tx.insert(autoRuns).values({ studioId, dept: "buying", key: `risk:${o.id}:${x.key}:${x.key === "moved" ? o.moved : dueOf(o)}`, say: `${o.number}: ${x.say}`.slice(0, 300), href: "/procurement/desk" }).onConflictDoNothing().returning({ id: autoRuns.id });
      if (fresh) await notify(tx, studioId, [...new Set([buyer, ...(x.key === "after" ? bosses : [])])], null, { title: `${o.number}: ${x.say}`.slice(0, 200), detail: `${o.supplier}, ${o.job}`, href: `/procurement/desk?at=${o.id}#${o.id}` });
    }
  });
}

/** Everybody who sells for a supplier, the main contact first. */
export async function peopleOf(tx: Db, studioId: string): Promise<Map<string, Person[]>> {
  const [main, more] = [await tx.select().from(suppliers).where(eq(suppliers.studioId, studioId)), await tx.select().from(supplierPeople).where(eq(supplierPeople.studioId, studioId)).orderBy(asc(supplierPeople.createdAt), asc(supplierPeople.id))];
  const ok = (phone: string | null) => (waNumber(phone) ? phone : null);
  return new Map(main.map((s): [string, Person[]] => [s.id, [{ id: null, name: s.contactName, phone: ok(s.phone), trades: [], lang: s.lang, whatsapp: s.whatsapp, awayUntil: null }, ...more.filter((p) => p.supplierId === s.id).map((p) => ({ ...p, phone: ok(p.phone) }))]]));
}
/** Who answered last about each order and each request. */
async function spokeLast(tx: Db, studioId: string) {
  const rows = await tx.select({ about: sql<string | null>`coalesce(${supplierReplies.poId}, ${supplierReplies.quoteId})::text`, personId: supplierReplies.personId }).from(supplierReplies).where(eq(supplierReplies.studioId, studioId)).orderBy(asc(supplierReplies.createdAt));
  return new Map(rows.flatMap((r): [string, string | null][] => (r.about ? [[r.about, r.personId]] : [])));
}

/** Questions that were answered, on the supplier's own page or in the order itself, or that came to nothing. */
async function settle(tx: Tx, studioId: string, orders: OrderFacts[], quotes: { id: string; asks: SupplyKind | null }[], wants: ListWant[]) {
  const open = await tx.select({ m: supplierMessages, heard: sql<string | null>`(select max(e.created_at)::text from ${procurementEvents} e where e.po_id = ${sql.raw('"supplier_messages"."po_id"')} and (e.body like '% update: %' or (e.actor = ${sql.raw('"suppliers"."name"')} and e.body not ilike '%invoice%')))` }).from(supplierMessages).innerJoin(suppliers, eq(suppliers.id, supplierMessages.supplierId)).where(and(eq(supplierMessages.studioId, studioId), inArray(supplierMessages.state, ["sent", "failed"])));
  const over = open.filter(({ m, heard }) => {
    if (m.kind === "own") return m.state === "sent" && m.sentAt! < new Date(Date.now() - 7 * 86_400_000);
    if (m.kind === "ask" || m.kind === "papers" || m.kind === "list") return !wants.some((w) => w.supplierId === m.supplierId && w.kind === m.kind && m.key.startsWith(`${m.kind}:${w.supplierId}:${w.since}:`));
    if (m.quoteId) return quotes.find((q) => q.id === m.quoteId)?.asks !== m.kind;
    const o = orders.find((x) => x.id === m.poId);
    return !o || !stillAsks(o, m.kind, m.key) || (["late", "halfway", "ready"].includes(m.kind) && !!heard && new Date(heard) > m.sentAt!);
  });
  if (over.length) await tx.update(supplierMessages).set({ state: "done" }).where(inArray(supplierMessages.id, over.map((x) => x.m.id)));
}

/** The words of a message, or null when what it was about is gone. */
type Row = typeof supplierMessages.$inferSelect;
type Told = { person: string | null; m: Row; words: Words; lang: "en" | "ar"; path: string; phone: string | null; supplier: string; job: string; agreed: boolean; href: string };
async function tell(studioId: string, rows: Row[], base: string): Promise<Told[]> {
  if (!rows.length) return [];
  const poIds = rows.flatMap((r) => r.poId ?? []), quoteIds = rows.flatMap((r) => r.quoteId ?? []);
  const people = await peopleOf(db, studioId);
  const [[studio], sup, pos, picks, quotes, asked] = await Promise.all([
    db.select({ name: studios.name }).from(studios).where(eq(studios.id, studioId)),
    db.select().from(suppliers).where(inArray(suppliers.id, [...new Set(rows.map((r) => r.supplierId))])),
    poIds.length ? db.select({ po: purchaseOrders, job: leads.title, site: procurementProjects }).from(purchaseOrders).innerJoin(leads, eq(leads.id, purchaseOrders.leadId)).leftJoin(procurementProjects, eq(procurementProjects.leadId, purchaseOrders.leadId)).where(inArray(purchaseOrders.id, poIds)) : [],
    poIds.length ? db.select({ poId: hauls.poId, day: trips.day, time: hauls.time, from: hauls.fromAddress, kind: trips.kind, plate: sql<string | null>`coalesce(${trucks.plate}, ${trips.plate})`, driver: sql<string | null>`coalesce(${trucks.driverName}, ${trips.driverName})` }).from(hauls).innerJoin(trips, eq(trips.id, hauls.tripId)).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(and(inArray(hauls.poId, poIds), eq(hauls.what, "order"), isNull(hauls.pickedAt), isNotNull(hauls.time))) : [],
    quoteIds.length ? db.select({ q: rfqQuotes, rfq: rfqs, job: leads.title }).from(rfqQuotes).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).innerJoin(leads, eq(leads.id, rfqs.leadId)).where(inArray(rfqQuotes.id, quoteIds)) : [],
    quoteIds.length ? db.select({ quoteId: rfqAsks.quoteId, name: rfqItems.name }).from(rfqAsks).innerJoin(rfqItems, eq(rfqItems.id, rfqAsks.rfqItemId)).where(and(inArray(rfqAsks.quoteId, quoteIds), isNull(rfqAsks.answeredAt))).orderBy(asc(rfqItems.name)) : [],
  ]);
  const wanted = rows.some((r) => !r.poId && !r.quoteId) ? await wantedNames(studioId) : new Map<string, string[]>();
  return rows.flatMap((m): Told[] => {
    const s = sup.find((x) => x.id === m.supplierId), o = pos.find((p) => p.po.id === m.poId), q = quotes.find((x) => x.q.id === m.quoteId);
    if (!s) return [];
    if (!o && !q) {
      if (!s.token || !["ask", "papers", "list"].includes(m.kind)) return [];
      const p = (people.get(s.id)!).find((x) => x.id === m.personId) ?? people.get(s.id)![0], about = wanted.get(`${m.kind}:${s.id}`) ?? [];
      return [{ m, person: p.name, lang: p.lang, path: `/supplier/${s.token}${p.lang === "ar" ? "?l=ar" : ""}`, phone: p.phone, supplier: s.name, job: "", agreed: p.whatsapp, href: `/procurement/suppliers/${s.id}`, words: { studio: studio.name, contact: p.name, number: "", what: p.lang === "ar" ? about.slice(0, 3).join("، ") : listOf(about), day: null, n: Number(m.key.slice(m.key.lastIndexOf(":") + 1)), url: `${base}/supplier/${s.token}${p.lang === "ar" ? "?l=ar" : ""}` } }];
    }
    const n = Number(m.key.slice(m.key.lastIndexOf(":") + 1));
    const names = q ? asked.filter((a) => a.quoteId === q.q.id).map((a) => a.name) : [];
    const all = people.get(s.id)!, p = all.find((x) => x.id === m.personId) ?? all[0];
    // The page opens in the language of the message.
    const path = `${o ? `/po/${o.po.token}` : `/rfq/${q!.q.token}`}${p.lang === "ar" ? "?l=ar" : ""}`;
    return [{
      m, person: p.name, lang: p.lang, path, phone: p.phone, supplier: s.name, job: (o ?? q)!.job, agreed: p.whatsapp, href: o ? `/procurement/orders/${o.po.id}` : `/procurement/rfqs/${q!.rfq.id}`,
      words: { studio: studio.name, contact: p.name, number: o ? o.po.number : q!.rfq.number, what: m.kind === "better" ? (names.length ? (p.lang === "ar" ? names.slice(0, 3).join("، ") : listOf(names)) : "") : (q?.rfq.title ?? ""), day: o ? (o.po.promisedOn ?? o.po.expectedOn) : q!.rfq.dueOn, days: q?.q.termsAskedAt && q.q.termsYes == null ? q.q.termsDays : null, collect: s.collect, n, body: m.body, pick: ((k) => k && { day: k.day, time: k.time!, from: k.from, truck: [k.plate, k.driver].filter(Boolean).join(", ") || null })(picks.find((k) => k.poId === m.poId)), place: o && m.kind === "place" ? { address: o.po.deliveryAddress ?? o.site?.siteAddress ?? null, contact: [o.site?.siteContact, o.site?.siteContactPhone].filter(Boolean).join(", ") || null, map: mapOf(o.po.deliveryAddress ?? o.site?.siteAddress) } : null, url: `${base}${path}` },
    }];
  });
}

const mapOf = (address: string | null | undefined) => (address ? `https://maps.google.com/?q=${encodeURIComponent(address.slice(0, 200))}` : null);

/** Something a person wants said: their own question, or where the goods have to go. It waits on the desk like every other message. */
export async function sayToSupplier(actor: Actor, what: { supplierId: string; body: string } | { poId: string }): Promise<string> {
  need(actor, "manage_procurement");
  const mine = (w: SQL) => db.select({ id: purchaseOrders.id, supplierId: purchaseOrders.supplierId, address: purchaseOrders.deliveryAddress, site: procurementProjects.siteAddress }).from(purchaseOrders).leftJoin(procurementProjects, eq(procurementProjects.leadId, purchaseOrders.leadId)).where(and(eq(purchaseOrders.studioId, actor.studioId), inArray(purchaseOrders.status, ["sent", "acknowledged"]), w)).orderBy(desc(purchaseOrders.sentAt)).limit(1);
  let row: Pick<typeof supplierMessages.$inferInsert, "supplierId" | "poId" | "quoteId" | "key" | "kind" | "body">;
  if ("poId" in what) {
    const [o] = await mine(eq(purchaseOrders.id, what.poId));
    if (!o) fail("Send them the order first");
    if (!(o.address ?? o.site)) fail("The order has no delivery address. Write it on the job first.");
    row = { supplierId: o.supplierId, poId: o.id, key: `place:${o.id}:${Date.now()}:0`, kind: "place" };
  } else {
    const [o] = await mine(eq(purchaseOrders.supplierId, what.supplierId));
    const [q] = o ? [] : await db.select({ id: rfqQuotes.id }).from(rfqQuotes).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).where(and(eq(rfqs.studioId, actor.studioId), eq(rfqs.status, "open"), eq(rfqQuotes.supplierId, what.supplierId))).orderBy(desc(rfqs.dueOn)).limit(1);
    if (!o && !q) fail("There is no open order or request with them");
    const body = what.body.trim();
    if (!body) fail("Write a message");
    row = { supplierId: what.supplierId, poId: o?.id, quoteId: q?.id, key: `own:${o?.id ?? q.id}:${Date.now()}:0`, kind: "own", body: body.slice(0, 600) };
  }
  await db.insert(supplierMessages).values({ ...row, studioId: actor.studioId, way: "write" });
  const [s] = await db.select({ agreed: suppliers.whatsapp }).from(suppliers).where(eq(suppliers.id, row.supplierId));
  const auto = whatsappReady(actor.studioId) && s?.agreed && (await rulesOf(db, actor.studioId)).supply_send.on;
  return auto ? "get it on WhatsApp within minutes, in working hours." : "get it with one tap from the supplier desk.";
}

// Sending ------------------------------------------------------------------------------------------------------

/** From 8 to 6 in Dubai, and never on a Sunday. */
export function goodHour(at = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", weekday: "short", hour: "2-digit", hourCycle: "h23" }).formatToParts(at).map((x) => [x.type, x.value]));
  return p.weekday !== "Sun" && Number(p.hour) >= 8 && Number(p.hour) < 18;
}
const siteAddress = () => (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : null);
const MOST_A_DAY = 100;
/** Sends what is ready where the studio allowed it, its number is connected and the supplier agreed. */
export async function sendOwn(studioId: string, on: boolean, at = new Date()) {
  const base = siteAddress();
  if (!on || !base || !whatsappReady(studioId) || !goodHour(at)) return 0;
  const bosses = await db.select({ user: users }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, studioId), eq(memberships.role, "owner"))).orderBy(asc(memberships.createdAt));
  const boss = bosses[0]?.user;
  // The shared demo never writes to anybody.
  if (!boss || bosses.some((b) => isDemo(b.user.email))) return 0;
  const actor: Actor = { studioId, userId: boss.id, name: "Fitwise", role: "owner", auto: true };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.auto, true), gt(supplierMessages.sentAt, new Date(Date.now() - 86_400_000))));
  const rows = await db.select({ m: supplierMessages }).from(supplierMessages).innerJoin(suppliers, eq(suppliers.id, supplierMessages.supplierId)).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.state, "ready"), eq(supplierMessages.way, "write"))).orderBy(asc(supplierMessages.createdAt));
  let done = 0;
  for (const x of (await tell(studioId, rows.map((r) => r.m), base)).filter((x) => x.agreed && x.phone).slice(0, Math.max(0, MOST_A_DAY - n))) {
    // Claimed first: two servers, or a crash half way, never say it twice.
    const [mine] = await db.update(supplierMessages).set({ state: "sending", auto: true, sentAt: new Date() }).where(and(eq(supplierMessages.id, x.m.id), eq(supplierMessages.state, "ready"))).returning({ id: supplierMessages.id });
    if (!mine) continue;
    try {
      // The link only opens for an order that is marked as sent.
      if (x.m.kind === "confirm" && x.m.poId) await sentIfApproved(actor, x.m.poId);
      const [wrote] = await db.select({ id: supplierReplies.id }).from(supplierReplies).where(and(eq(supplierReplies.supplierId, x.m.supplierId), x.m.personId ? eq(supplierReplies.personId, x.m.personId) : isNull(supplierReplies.personId), sql`${supplierReplies.waId} is not null`, gt(supplierReplies.createdAt, new Date(Date.now() - 23 * 3_600_000)))).limit(1);
      const res = await sendWhatsApp({ to: waNumber(x.phone), lang: x.lang, text: wrote ? wordsFor(x.m.kind, x.lang, x.words) : null, blanks: [x.person ?? x.supplier, x.words.studio, coreOf(x.m.kind, x.lang, x.words), x.words.url] });
      await db.update(supplierMessages).set(res.ok ? { state: "sent", waId: res.id } : { state: "failed", note: res.why }).where(eq(supplierMessages.id, x.m.id));
      if (res.ok) done++;
    } catch (e) {
      console.error("A supplier's message failed:", e instanceof Error ? e.message : e);
      await db.update(supplierMessages).set({ state: "failed", note: "It couldn't be sent. Send it from your own phone." }).where(eq(supplierMessages.id, x.m.id));
    }
  }
  return done;
}
async function sentIfApproved(actor: Actor, poId: string) {
  const [po] = await db.select({ status: purchaseOrders.status }).from(purchaseOrders).where(and(eq(purchaseOrders.id, poId), eq(purchaseOrders.studioId, actor.studioId)));
  if (po?.status === "approved") await markPoSent(actor, poId);
}

// What people do ------------------------------------------------------------------------------------------------

async function mineOf(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  const [m] = await db.select().from(supplierMessages).where(and(eq(supplierMessages.id, id), eq(supplierMessages.studioId, actor.studioId)));
  return m ?? fail("This has been settled already. Reload the page.");
}
/** They sent it from their own WhatsApp. An approved order counts as sent from then on. */
export async function wasSent(actor: Actor, id: string) {
  const m = await mineOf(actor, id);
  if (m.state === "sent" || m.state === "done") return;
  if (m.kind === "confirm" && m.poId) await sentIfApproved(actor, m.poId);
  await db.update(supplierMessages).set({ state: "sent", auto: false, sentAt: new Date(), sentById: actor.userId, note: null }).where(eq(supplierMessages.id, m.id));
}

/** What the supplier said, whoever wrote it down. Only what they gave is changed. */
export type Heard = { day: string | null; progress: PoProgress | null; yes: boolean };
async function hear(tx: Tx, actor: Actor, poId: string, h: Heard, how: string, personId: string | null) {
  const { po } = await lockPo(tx, actor.studioId, poId);
  if (po.status !== "sent" && po.status !== "acknowledged") fail(po.status === "approved" ? "Send them the order first" : "This order isn't open for updates");
  if (h.day && (!isDay(h.day) || h.day < today())) fail("The delivery date has already passed");
  const [s] = await tx.select({ name: suppliers.name, contact: suppliers.contactName }).from(suppliers).where(eq(suppliers.id, po.supplierId));
  if (personId) s.contact = (await tx.select({ name: supplierPeople.name }).from(supplierPeople).where(eq(supplierPeople.id, personId)))[0]?.name ?? s.contact;
  const was = po.promisedOn ?? po.expectedOn, day = h.day ?? (h.yes ? was : null);
  const by = { ...actor, name: actor.auto ? "Fitwise" : actor.name };
  if (po.status === "sent") {
    if (!day) fail("Choose the day they gave you. An order without a date isn't confirmed.");
    if (day < today()) fail("The delivery date has already passed");
    await tx.update(purchaseOrders).set({ status: "acknowledged", acknowledgedAt: new Date(), acknowledgedBy: s.contact ?? s.name, promisedOn: day, ...(h.progress ? { progress: h.progress } : {}) }).where(eq(purchaseOrders.id, poId));
    await record(tx, by, { leadId: po.leadId, poId }, `${s.contact ?? s.name} confirmed ${po.number} ${how}, delivery promised for ${dayText(day)}`);
  } else {
    if (!h.day && !h.progress && !h.yes) fail("Choose what they said");
    await tx.update(purchaseOrders).set({ ...(h.day ? { promisedOn: h.day } : {}), ...(h.progress ? { progress: h.progress } : {}) }).where(eq(purchaseOrders.id, poId));
    await record(tx, by, { leadId: po.leadId, poId }, `${po.number} update: ${[h.progress && WORD[h.progress], h.day && h.day !== was ? `delivery promised for ${dayText(h.day)}` : `${dayText(was)} still stands`].filter(Boolean).join("; ")}, ${how}`);
  }
  if (day && !h.progress && day <= addDays(today(), 3)) await record(tx, by, { leadId: po.leadId, poId }, `${COMES}${dayText(day)}, ${how}`);
  // The question is answered.
  await tx.update(supplierMessages).set({ state: "done" }).where(and(eq(supplierMessages.poId, poId), inArray(supplierMessages.state, ["sent", "failed", "sending"])));
}
/** One tap on the supplier's own page, in the days before: yes, it comes. */
export async function comesByToken(token: string) {
  const [ref] = await db.select({ id: purchaseOrders.id, studioId: purchaseOrders.studioId, name: suppliers.name }).from(purchaseOrders).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(eq(purchaseOrders.token, token));
  if (!ref) fail("This link is not valid");
  await db.transaction(async (tx) => {
    const { po } = await lockPo(tx, ref.studioId, ref.id), due = po.promisedOn ?? po.expectedOn;
    if (po.status !== "acknowledged" || !due || !soon(due)) fail("This order can't be confirmed now");
    await record(tx, { studioId: ref.studioId, name: ref.name }, { leadId: po.leadId, poId: po.id }, `${COMES}${dayText(due)}`);
  });
  await followUp(ref.studioId).catch((e) => console.error("Following up on orders failed:", e instanceof Error ? e.message : e));
}
const soon = (due: string) => due >= today() && due <= addDays(today(), 3);
/** Shall their page ask whether it comes on the day? */
export async function asksIfComing(po: { id: string; status: string; promisedOn: string | null; expectedOn: string | null }) {
  const due = po.promisedOn ?? po.expectedOn;
  if (po.status !== "acknowledged" || !due || !soon(due)) return null;
  const rows = await db.select({ at: procurementEvents.createdAt }).from(procurementEvents).where(and(eq(procurementEvents.poId, po.id), like(procurementEvents.body, `${COMES}${dayText(due)}%`))).orderBy(desc(procurementEvents.createdAt)).limit(1);
  return { due, said: !!rows[0] && today(rows[0].at) >= addDays(due, -3) };
}
const WORD: Record<PoProgress, string> = { not_started: "Not started", in_production: "In production", ready: "Ready to ship", shipped: "Shipped", customs: "In customs", out_for_delivery: "Out for delivery" };

export type CallOutcome = "yes" | "day" | "none" | "cannot";
export async function called(actor: Actor, id: string, what: CallOutcome, day: string | null) {
  const m = await mineOf(actor, id);
  if (m.state === "done") return;
  await db.transaction(async (tx) => {
    const said = (set: Partial<Row>) => tx.update(supplierMessages).set({ sentAt: new Date(), sentById: actor.userId, ...set }).where(eq(supplierMessages.id, m.id));
    if (what === "none") return void (await said({ state: "sent", note: "No answer" }));
    if (!m.poId) return void (await said({ state: "done", note: what === "cannot" ? "They can't supply it" : "They will answer on their link" }));
    if (what === "day" && !day) fail("Choose the day they gave you");
    // Counted as asked before it is answered, so that it settles with the rest.
    await said({ state: "sent" });
    if (what !== "cannot") return hear(tx, actor, m.poId, { day: what === "day" ? day : null, progress: null, yes: true }, "on the phone", m.personId);
    await said({ state: "done", note: "They can't supply it" });
    const [o] = await tx.select({ number: purchaseOrders.number, leadId: purchaseOrders.leadId, name: suppliers.name }).from(purchaseOrders).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(eq(purchaseOrders.id, m.poId));
    await record(tx, actor, { leadId: o.leadId, poId: m.poId }, `${o.name} can't supply ${o.number}, said on the phone`);
    await make(tx, actor.studioId, { key: `buy-again:${m.poId}`, to: await pick(tx, actor.studioId, DOES.buy), title: `Find another supplier for ${o.number}`, note: `${o.name} can't supply it. Cancel the order, and its things are asked for again.`, due: today(), leadId: o.leadId });
    await notify(tx, actor.studioId, await managersOf(tx, actor.studioId), actor.userId, { title: `${o.name} can't supply ${o.number}`, detail: "Another supplier is needed", href: `/procurement/orders/${m.poId}`, urgent: true });
  });
}

/** An answer that came to somebody's own phone, pasted in. */
export async function addReply(actor: Actor, messageId: string, text: string) {
  const m = await mineOf(actor, messageId), words = text.trim().slice(0, 2000);
  if (!words) fail("Paste what they wrote");
  await db.insert(supplierReplies).values({ studioId: actor.studioId, supplierId: m.supplierId, poId: m.poId, quoteId: m.quoteId, personId: m.personId, text: words });
}
export async function takeReply(actor: Actor, id: string, h: Heard | null) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(supplierReplies).where(and(eq(supplierReplies.id, id), eq(supplierReplies.studioId, actor.studioId))).for("update");
    if (!r || r.doneAt) fail("This has been settled already. Reload the page.");
    if (h && r.poId) await hear(tx, actor, r.poId, h, "on WhatsApp", r.personId);
    await tx.update(supplierReplies).set({ doneAt: new Date() }).where(eq(supplierReplies.id, id));
  });
}

/** News from WhatsApp. Its number belongs to one studio, and only suppliers on that studio's list are heard. */
export async function takeNews(n: WaNews) {
  const studioId = whatsappStudio();
  if (!studioId) return;
  for (const s of n.news) await db.update(supplierMessages).set(s.status === "read" ? { readAt: new Date() } : { state: "failed", note: "WhatsApp couldn't deliver it. Call them, or check the number." }).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.waId, s.id), ...(s.status === "read" ? [] : [eq(supplierMessages.state, "sent")])));
  if (!n.replies.length) return;
  const people = await peopleOf(db, studioId), names = await db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(eq(suppliers.studioId, studioId));
  for (const r of n.replies) {
    const from = waNumber(r.from);
    const who = from ? names.flatMap((s) => people.get(s.id)!.filter((p) => waNumber(p.phone) === from).map((p) => ({ ...p, supplierId: s.id, supplier: s.name }))) : [];
    if (!who.length) continue;
    const row = await db.transaction(async (tx) => {
      // The message they answer to, the number they name, or else the last one this person got.
      const sent = await tx.select({ m: supplierMessages, number: sql<string | null>`coalesce(${purchaseOrders.number}, ${rfqs.number})` }).from(supplierMessages).leftJoin(purchaseOrders, eq(purchaseOrders.id, supplierMessages.poId)).leftJoin(rfqQuotes, eq(rfqQuotes.id, supplierMessages.quoteId)).leftJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).where(and(eq(supplierMessages.studioId, studioId), inArray(supplierMessages.supplierId, who.map((w) => w.supplierId)), sql`${supplierMessages.sentAt} is not null`)).orderBy(desc(supplierMessages.sentAt)).limit(200);
      const theirs = (m: Row) => who.some((w) => w.supplierId === m.supplierId && w.id === m.personId);
      const hit = (r.to && sent.find((x) => x.m.waId === r.to)) || sent.find((x) => x.number && new RegExp(`(?<![\\w-])${x.number}(?!\\d)`, "i").test(r.text)) || sent.find((x) => x.m.state === "sent" && theirs(x.m)) || sent.find((x) => x.m.state === "sent");
      const by = who.find((w) => w.supplierId === hit?.m.supplierId) ?? who[0];
      const [added] = await tx.insert(supplierReplies).values({ studioId, supplierId: by.supplierId, personId: by.id, poId: hit?.m.poId ?? null, quoteId: hit?.m.quoteId ?? null, text: r.text, waId: r.id }).onConflictDoNothing().returning({ id: supplierReplies.id });
      if (added) await notify(tx, studioId, [await pick(tx, studioId, DOES.buy)], null, { title: `${by.name ? `${by.name}, ` : ""}${by.supplier} answered`, detail: r.text.replace(/\s+/g, " ").slice(0, 160), href: "/procurement/desk#answers" });
      // Sure of the subject only when they answered that very message, wrote its number, or there is no other.
      const about = new Set(sent.filter((x) => x.m.state === "sent" && x.m.supplierId === by.supplierId).map((x) => aboutOf(x.m)));
      const sure = !!hit && ((!!r.to && hit.m.waId === r.to) || (!!hit.number && r.text.toUpperCase().includes(hit.number.toUpperCase())) || about.size === 1);
      return added && { ...added, sure, poId: hit?.m.poId ?? null, quoteId: hit?.m.quoteId ?? null };
    });
    if (row?.sure && !r.media) await takeClear(studioId, row, r.text).catch((e) => { if (!(e instanceof ProcurementError)) console.error("An answer couldn't be taken over:", e instanceof Error ? e.message : e); });
    if (!row || !r.media) continue;
    const file = await fetchMedia(r.media.id);
    await db.update(supplierReplies).set(file ? { file: file.data, fileType: file.type, fileName: cleanFileName(r.media.name ?? "") || "Quotation" } : { text: `${r.text}\n(The file couldn't be fetched. Ask them to send it again as a PDF or a photo under 5 MB.)` }).where(eq(supplierReplies.id, row.id));
  }
  await followUp(studioId);
}

/** Fills in what a supplier plainly said. Whatever leaves a doubt stays on the desk for a person. */
async function takeClear(studioId: string, r: { id: string; poId: string | null; quoteId: string | null }, text: string) {
  if (!(await rulesOf(db, studioId)).supply_read.on) return;
  const [boss] = await db.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), eq(memberships.role, "owner"))).orderBy(asc(memberships.createdAt)).limit(1);
  if (!boss) return;
  const actor: Actor = { studioId, userId: boss.id, name: "Fitwise", role: "owner", auto: true }, D = today(), read = readReply(text, D);
  if (r.poId) return void (isClear(text, read) && !(read.day && read.day < D) && (await takeReply(actor, r.id, { day: read.day, progress: read.progress, yes: read.yes })));
  if (!r.quoteId || read.asks || read.no || text.length > 1000) return;
  const [q] = await db.select().from(rfqQuotes).where(eq(rfqQuotes.id, r.quoteId));
  const lines = await db.select({ id: rfqItems.id, name: rfqItems.name, unit: rfqItems.unit, budget: procurementItems.budgetRateFils, was: rfqQuoteLines.rateFils, note: rfqQuoteLines.note }).from(rfqItems).innerJoin(procurementItems, eq(procurementItems.id, rfqItems.itemId)).leftJoin(rfqQuoteLines, and(eq(rfqQuoteLines.rfqItemId, rfqItems.id), eq(rfqQuoteLines.quoteId, r.quoteId))).where(eq(rfqItems.rfqId, q.rfqId));
  const p = readPrices(text, lines, D);
  // Every line, before VAT, no dearer than their last quote, and not wildly off the budget: a total or a price per box looks like that.
  if (p.open || p.vat || lines.some((l) => { const now = p.rates[l.id]; return (l.was != null && now > l.was) || (!!l.budget && (now > l.budget * 3 || now * 3 < l.budget)); })) return;
  await enterQuote(actor, q.id, { rates: p.rates, lineNotes: Object.fromEntries(lines.flatMap((l) => (l.note ? [[l.id, l.note]] : []))), deliveryFils: p.deliveryFils ?? q.deliveryFils, leadTimeDays: p.leadTimeDays ?? q.leadTimeDays, validUntil: p.validUntil ?? q.validUntil, paymentTerms: p.paymentTerms ?? q.paymentTerms, note: q.note ?? "Sent on WhatsApp" });
  await takeReply(actor, r.id, null);
}

/** A quotation that came on WhatsApp, for the page where a person checks it. */
export async function replyFor(studioId: string, id: string, quoteId: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [r] = await db.select({ id: supplierReplies.id, text: supplierReplies.text, fileName: supplierReplies.fileName, fileType: supplierReplies.fileType, at: supplierReplies.createdAt, person: supplierPeople.name }).from(supplierReplies).leftJoin(supplierPeople, eq(supplierPeople.id, supplierReplies.personId)).where(and(eq(supplierReplies.id, id), eq(supplierReplies.studioId, studioId), eq(supplierReplies.quoteId, quoteId), isNull(supplierReplies.doneAt)));
  return r ?? null;
}
export async function replyFile(studioId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const [r] = await db.select({ data: supplierReplies.file, type: supplierReplies.fileType, name: supplierReplies.fileName }).from(supplierReplies).where(and(eq(supplierReplies.id, id), eq(supplierReplies.studioId, studioId)));
  return r?.data && r.type ? { data: r.data, type: r.type, name: r.name ?? "Quotation" } : null;
}
export const putAway = (actor: Actor, id: string) => takeReply(actor, id, null);
/** It was about something else: another order or request of the same supplier. */
export async function moveReply(actor: Actor, id: string, about: string) {
  need(actor, "manage_procurement");
  const [r] = await db.select().from(supplierReplies).where(and(eq(supplierReplies.id, id), eq(supplierReplies.studioId, actor.studioId), isNull(supplierReplies.doneAt)));
  if (!r) fail("This has been settled already. Reload the page.");
  const m = (await matters(actor.studioId)).find((x) => x.key === about && x.supplierId === r.supplierId) ?? fail("Choose what it is about");
  await db.update(supplierReplies).set({ poId: m.poId, quoteId: m.quoteId }).where(eq(supplierReplies.id, id));
}
/** Every open order and request, by supplier. */
async function matters(studioId: string) {
  const [orders, quotes] = await Promise.all([db.select({ id: purchaseOrders.id, supplierId: purchaseOrders.supplierId, number: purchaseOrders.number }).from(purchaseOrders).where(and(eq(purchaseOrders.studioId, studioId), inArray(purchaseOrders.status, ["sent", "acknowledged"]))).orderBy(asc(purchaseOrders.number)), quotesOpen(studioId)]);
  return [...quotes.map(({ q, rfq }) => ({ key: `quote:${q.id}`, supplierId: q.supplierId, poId: null, quoteId: q.id, label: `${rfq.number}, ${rfq.title}` })), ...orders.map((o) => ({ key: `po:${o.id}`, supplierId: o.supplierId, poId: o.id, quoteId: null, label: o.number }))];
}

// Their people ---------------------------------------------------------------------------------------------------

export type PersonInput = { name: string; phone: string; trades: (typeof supplierPeople.$inferInsert)["trades"]; lang: "en" | "ar"; whatsapp: boolean; awayUntil: string | null };
const MOST_PEOPLE = 20;
export async function savePerson(actor: Actor, supplierId: string, id: string | null, v: PersonInput) {
  need(actor, "manage_procurement");
  if (!/^\d{9,15}$/.test(waNumber(v.phone))) fail("Enter the number with its country code, such as +971 50 123 4567");
  const [s] = await db.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.id, supplierId), eq(suppliers.studioId, actor.studioId)));
  if (!s) fail("Supplier not found");
  const all = (await peopleOf(db, actor.studioId)).get(supplierId)!;
  if (all.some((p) => p.id !== id && waNumber(p.phone) === waNumber(v.phone))) fail("Somebody at this supplier has this number already");
  if (!id && all.length > MOST_PEOPLE) fail(`A supplier can have up to ${MOST_PEOPLE} people`);
  if (!id) return void (await db.insert(supplierPeople).values({ ...v, supplierId, studioId: actor.studioId }));
  const done = await db.update(supplierPeople).set(v).where(and(eq(supplierPeople.id, id), eq(supplierPeople.supplierId, supplierId), eq(supplierPeople.studioId, actor.studioId))).returning({ id: supplierPeople.id });
  if (!done.length) fail("This person was removed. Reload the page.");
}
export async function removePerson(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.delete(supplierPeople).where(and(eq(supplierPeople.id, id), eq(supplierPeople.studioId, actor.studioId)));
}
/** Their people with how often they were written to and answered. */
export async function peopleWithRecord(studioId: string, supplierId: string) {
  const [rows, sent, came] = await Promise.all([
    db.select().from(supplierPeople).where(and(eq(supplierPeople.supplierId, supplierId), eq(supplierPeople.studioId, studioId))).orderBy(asc(supplierPeople.createdAt), asc(supplierPeople.id)),
    db.select({ id: supplierMessages.personId, n: sql<number>`count(*)::int` }).from(supplierMessages).where(and(eq(supplierMessages.supplierId, supplierId), eq(supplierMessages.studioId, studioId), sql`${supplierMessages.sentAt} is not null`)).groupBy(supplierMessages.personId),
    db.select({ id: supplierReplies.personId, n: sql<number>`count(*)::int` }).from(supplierReplies).where(and(eq(supplierReplies.supplierId, supplierId), eq(supplierReplies.studioId, studioId))).groupBy(supplierReplies.personId),
  ]);
  return rows.map((p) => ({ ...p, sent: sent.find((x) => x.id === p.id)?.n ?? 0, answers: came.find((x) => x.id === p.id)?.n ?? 0 }));
}

// The desk -------------------------------------------------------------------------------------------------------

export async function desk(studioId: string, base: string, speaks: Tongue = ENGLISH) {
  const D = today();
  const [orders, rows, replies, scored, items, r] = await Promise.all([
    openFacts(studioId),
    db.select().from(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), or(inArray(supplierMessages.state, ["ready", "failed"]), and(eq(supplierMessages.state, "sending"), sql`${supplierMessages.sentAt} < now() - interval '10 minutes'`), and(eq(supplierMessages.state, "sent"), gt(supplierMessages.sentAt, new Date(Date.now() - 14 * 86_400_000)))))).orderBy(asc(supplierMessages.createdAt)),
    db.select({ r: { id: supplierReplies.id, text: supplierReplies.text, poId: supplierReplies.poId, quoteId: supplierReplies.quoteId, createdAt: supplierReplies.createdAt, supplierId: supplierReplies.supplierId, fileName: supplierReplies.fileName }, person: sql<string | null>`coalesce(${supplierPeople.name}, ${suppliers.contactName})`, supplier: suppliers.name, number: purchaseOrders.number, status: purchaseOrders.status, rfqId: rfqQuotes.rfqId }).from(supplierReplies).innerJoin(suppliers, eq(suppliers.id, supplierReplies.supplierId)).leftJoin(supplierPeople, eq(supplierPeople.id, supplierReplies.personId)).leftJoin(purchaseOrders, eq(purchaseOrders.id, supplierReplies.poId)).leftJoin(rfqQuotes, eq(rfqQuotes.id, supplierReplies.quoteId)).where(and(eq(supplierReplies.studioId, studioId), isNull(supplierReplies.doneAt))).orderBy(desc(supplierReplies.createdAt)).limit(50),
    listSuppliers(studioId), runningSchedule(studioId), rulesOf(db, studioId),
  ]);
  const lines = replies.some((x) => x.rfqId) ? await db.select({ id: rfqItems.id, rfqId: rfqItems.rfqId, name: rfqItems.name, unit: rfqItems.unit }).from(rfqItems).where(inArray(rfqItems.rfqId, replies.flatMap((x) => x.rfqId ?? []))) : [];
  const open = replies.length ? await matters(studioId) : [], people = await peopleOf(db, studioId);
  const told = (await tell(studioId, rows, base)).map((x) => ({ ...x, text: wordsFor(x.m.kind, x.lang, x.words), core: coreOf(x.m.kind, x.lang, x.words) }));
  const track = orders.map((o) => {
    const risks = risksOf(o, D, speaks);
    return { ...o, due: dueOf(o), steps: stepsOf(o, D), risks, safety: safetyOf(risks), others: safetyOf(risks) === "risk" ? [...new Set(o.trades.flatMap((t) => sourcesFor(t as Parameters<typeof sourcesFor>[0], scored)).filter((s) => s.id !== o.supplierId).map((s) => s.name))].slice(0, 2) : [] };
  });
  const rank = { risk: 0, watch: 1, safe: 2 };
  // An order can't wait. Whether something can be had comes next, then papers, then keeping lists fresh.
  const later: string[] = ["ask", "papers", "list"], first = (x: (typeof told)[number]) => later.indexOf(x.m.kind);
  // The last word on a subject is what counts: older ones don't wait for an answer any more.
  const waiting = told.filter((x) => x.m.state === "sent");
  return {
    orders: track.sort((a, b) => rank[a.safety] - rank[b.safety] || (a.due ?? "9").localeCompare(b.due ?? "9")),
    toSend: told.filter((x) => x.m.way === "write" && x.m.state !== "sent").sort((a, b) => first(a) - first(b) || a.m.key.localeCompare(b.m.key)), toCall: told.filter((x) => x.m.way === "call" && x.m.state !== "sent"),
    waiting: waiting.filter((x) => !waiting.some((y) => y !== x && aboutOf(y.m) === aboutOf(x.m) && y.m.sentAt! > x.m.sentAt!) && !told.some((y) => y.m.state !== "sent" && aboutOf(y.m) === aboutOf(x.m))),
    replies: replies.map((x) => ({ ...x, read: readReply(x.r.text, D), prices: x.rfqId ? { of: lines.filter((l) => l.rfqId === x.rfqId).length, ...readPrices(x.r.text, lines.filter((l) => l.rfqId === x.rfqId), D) } : null, matters: open.filter((m) => m.supplierId === x.r.supplierId) })),
    gaps: gapsOf(items, scored, D, speaks), on: r.supply.on, sends: r.supply_send.on, connected: whatsappReady(studioId), agreed: scored.filter((s) => people.get(s.id)?.some((p) => p.whatsapp) && s.status === "active").length, suppliers: scored.filter((s) => s.status === "active").length,
  };
}
const aboutOf = (m: Row) => m.poId ?? m.quoteId ?? `${m.kind}:${m.supplierId}`;
export type Desk = Awaited<ReturnType<typeof desk>>;

export async function supplyAll() {
  await eachStudio("Following up on orders failed", async (id) => {
    await followUp(id);
    if (whatsappReady(id)) await sendOwn(id, (await rulesOf(db, id)).supply_send.on);
  });
}
