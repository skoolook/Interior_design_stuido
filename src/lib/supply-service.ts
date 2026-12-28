import "server-only";
import { and, asc, desc, eq, gt, gte, inArray, isNull, like, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { autoRuns, gatePasses, gateRules, hauls, leads, memberships, poLines, procurementEvents, procurementItems, procurementProjects, purchaseOrders, rfqAsks, rfqItems, rfqQuotes, rfqs, studios, supplierInvoices, supplierMessages, supplierReplies, suppliers, tasks, trips, trucks, users, type PoProgress, type SupplyKind } from "@/db/schema";
import { make, managersOf, pick, rulesOf } from "./automation-service";
import { DOES } from "./automations";
import { listOf, sourcesFor } from "./buy-plan";
import { UNFINISHED, isDemo } from "./demo-account";
import { addDays, dayText, isDay, today } from "./procurement";
import { listOrders, listSuppliers, runningSchedule } from "./procurement-data";
import { fail, lockPo, markPoSent, need, record, type Actor, type Tx } from "./procurement-service";
import { notify } from "./studio-service";
import { dueOf, gapsOf, risksOf, safetyOf, sayAbout, sayAboutQuote, stepsOf, stillAsks, type Said, type Say, type SupplyOrder } from "./supply";
import { coreOf, readDate, readReply, wordsFor, type Words } from "./supply-words";
import { ENGLISH, type Tongue } from "./say";
import { waNumber } from "./uae";
import { sendWhatsApp, whatsappReady, whatsappStudio, type WaNews } from "./whatsapp";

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
    db.select({ poId: poLines.poId, day: sql<string | null>`min(${procurementItems.requiredOn})::text`, trades: sql<string[]>`array_agg(distinct ${procurementItems.trade}::text)` }).from(poLines).innerJoin(procurementItems, eq(procurementItems.id, poLines.itemId)).where(inArray(poLines.poId, ids)).groupBy(poLines.poId),
    db.select({ poId: procurementEvents.poId, actor: procurementEvents.actor, body: procurementEvents.body, at: procurementEvents.createdAt }).from(procurementEvents).where(inArray(procurementEvents.poId, ids)).orderBy(asc(procurementEvents.createdAt)),
    db.select({ poId: supplierInvoices.poId, status: supplierInvoices.status }).from(supplierInvoices).where(and(inArray(supplierInvoices.poId, ids), ne(supplierInvoices.status, "rejected"))),
    db.select({ poId: hauls.poId, day: trips.day, plate: trips.plate, driver: trips.driverName, truck: trucks.plate, own: trucks.driverName }).from(hauls).innerJoin(trips, eq(trips.id, hauls.tripId)).leftJoin(trucks, eq(trucks.id, trips.truckId)).where(and(inArray(hauls.poId, ids), eq(hauls.what, "order"), isNull(hauls.droppedAt))),
    db.select({ poId: gatePasses.poId, status: gatePasses.status, driver: gatePasses.driverName, plate: gatePasses.plate }).from(gatePasses).innerJoin(gateRules, eq(gateRules.leadId, gatePasses.leadId)).where(and(inArray(gatePasses.poId, ids), isNull(gatePasses.tripId), eq(gateRules.on, true), notInArray(gatePasses.status, ["used", "cancelled"]))),
    db.select({ poId: supplierMessages.poId, n: sql<number>`count(*)::int` }).from(supplierMessages).where(and(inArray(supplierMessages.poId, ids), eq(supplierMessages.state, "sent"))).groupBy(supplierMessages.poId),
  ]);
  return rows.map((o): OrderFacts => {
    const { po, site } = pos.find((p) => p.po.id === o.id)!, s = scored.find((x) => x.id === o.supplierId)!, need = needed.find((n) => n.poId === o.id), load = loads.find((l) => l.poId === o.id), pass = passes.find((p) => p.poId === o.id);
    const mine = events.filter((e) => e.poId === o.id);
    // "delivery promised for 5 Jan 2027", each time later than before.
    const dates = mine.flatMap((e) => { const d = e.body.match(/delivery promised for (\d{1,2} \w{3,4} \d{4})/)?.[1]; const day = d && readDate(d, today(e.at)); return day ? [day] : []; });
    const heard = mine.filter((e) => e.actor === s.name || / update: | confirmed /.test(e.body)).at(-1)?.at ?? po.acknowledgedAt;
    const base = {
      id: o.id, number: o.number, status: o.status, progress: o.progress, supplier: o.supplier, phone: waNumber(s.phone) ? s.phone : null,
      approvedOn: o.approvedAt && today(o.approvedAt), sentOn: o.sentAt && today(o.sentAt), expectedOn: o.expectedOn, promisedOn: o.promisedOn, neededOn: need?.day ?? null,
      moved: dates.filter((d, n) => n > 0 && d > dates[n - 1]).length,
      collect: s.collect, address: po.deliveryAddress, siteContact: !!site.siteContact && !!site.siteContactPhone, advancePct: po.advancePct, advancePaid: bills.some((b) => b.poId === o.id && b.status === "paid"), advanceBilled: bills.some((b) => b.poId === o.id),
      truck: load ? { day: load.day, known: !!((load.plate ?? load.truck) && (load.driver ?? load.own)) } : null, pass: pass ? { approved: pass.status === "approved", driver: !!(pass.driver && pass.plate) } : null,
      part: o.delivery === "part", licenceExpiry: s.licenceExpiry, score: s.score.overall, heardOn: heard ? today(heard) : null, sureFor: null, unanswered: asked.find((a) => a.poId === o.id)?.n ?? 0,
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

type Line = Say & { supplierId: string; supplier: string; poId: string | null; quoteId: string | null; leadId: string; number: string };
/** What has to be said today, and to whom. */
export async function followUp(studioId: string) {
  const r = await rulesOf(db, studioId);
  const D = today();
  if (!r.supply.on) return void (await db.delete(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.state, "ready"))));
  const [orders, quotes] = await Promise.all([openFacts(studioId), quotesOpen(studioId)]);
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`supply:${studioId}`}))`);
    await settle(tx, studioId, orders, quotes.map(({ q, round }) => ({ id: q.id, asks: round != null || (q.termsAskedAt && q.termsYes == null) ? "better" : q.status === "invited" ? "price" : null })));
    const said = await saidSoFar(tx, studioId);
    const lines: Line[] = [
      ...orders.flatMap((o) => { const s = sayAbout(o, D, said); return s ? [{ ...s, supplierId: o.supplierId, supplier: o.supplier, poId: o.id, quoteId: null, leadId: o.leadId, number: o.number }] : []; }),
      ...quotes.flatMap(({ q, rfq, s: sup, round }) => { const s = sayAboutQuote({ id: q.id, status: q.status, closesOn: rfq.dueOn, better: round != null ? Number(round) : q.termsAskedAt && q.termsYes == null ? 0 : null }, D, said); return s ? [{ ...s, supplierId: sup.id, supplier: sup.name, poId: null, quoteId: q.id, leadId: rfq.leadId, number: rfq.number }] : []; }),
    ];
    // Overtaken by events: nobody has to send it any more.
    await tx.delete(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.state, "ready"), lines.length ? notInArray(supplierMessages.key, lines.map((l) => l.key)) : undefined));
    if (lines.length) await tx.insert(supplierMessages).values(lines.map((l) => ({ studioId, supplierId: l.supplierId, poId: l.poId, quoteId: l.quoteId, key: l.key, kind: l.kind, way: l.way }))).onConflictDoNothing();
    // Somebody has to pick up the phone. Requests for prices have their own reminders.
    const calls = lines.filter((l) => l.way === "call" && l.poId);
    const buyer = calls.length || orders.length ? await pick(tx, studioId, DOES.buy) : null;
    for (const c of calls) await make(tx, studioId, { key: `supply:${c.key}`, to: buyer, title: `Call ${c.supplier} about ${c.number}`.slice(0, 200), note: "Two messages went unanswered. What to ask is on the supplier desk.", due: D, leadId: c.leadId });
    await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "supply:%"), calls.length ? notInArray(tasks.autoKey, calls.map((c) => `supply:${c.key}`)) : undefined));
    // Each danger is told once, the day it shows up.
    const bosses = await managersOf(tx, studioId);
    for (const o of orders) for (const x of risksOf(o, D).filter((x) => x.high && ["late", "after", "moved"].includes(x.key))) {
      const [fresh] = await tx.insert(autoRuns).values({ studioId, dept: "buying", key: `risk:${o.id}:${x.key}:${x.key === "moved" ? o.moved : dueOf(o)}`, say: `${o.number}: ${x.say}`.slice(0, 300), href: "/procurement/desk" }).onConflictDoNothing().returning({ id: autoRuns.id });
      if (fresh) await notify(tx, studioId, [...new Set([buyer, ...(x.key === "after" ? bosses : [])])], null, { title: `${o.number}: ${x.say}`.slice(0, 200), detail: `${o.supplier}, ${o.job}`, href: `/procurement/desk#${o.id}` });
    }
  });
}

/** Questions that were answered, on the supplier's own page or in the order itself, or that came to nothing. */
async function settle(tx: Tx, studioId: string, orders: OrderFacts[], quotes: { id: string; asks: SupplyKind | null }[]) {
  const open = await tx.select({ m: supplierMessages, heard: sql<string | null>`(select max(e.created_at)::text from ${procurementEvents} e where e.po_id = ${sql.raw('"supplier_messages"."po_id"')} and (e.body like '% update: %' or (e.actor = ${sql.raw('"suppliers"."name"')} and e.body not ilike '%invoice%')))` }).from(supplierMessages).innerJoin(suppliers, eq(suppliers.id, supplierMessages.supplierId)).where(and(eq(supplierMessages.studioId, studioId), inArray(supplierMessages.state, ["sent", "failed"])));
  const over = open.filter(({ m, heard }) => {
    if (m.quoteId) return quotes.find((q) => q.id === m.quoteId)?.asks !== m.kind;
    const o = orders.find((x) => x.id === m.poId);
    return !o || !stillAsks(o, m.kind, m.key) || (["late", "halfway", "ready"].includes(m.kind) && !!heard && new Date(heard) > m.sentAt!);
  });
  if (over.length) await tx.update(supplierMessages).set({ state: "done" }).where(inArray(supplierMessages.id, over.map((x) => x.m.id)));
}

/** The words of a message, or null when what it was about is gone. */
type Row = typeof supplierMessages.$inferSelect;
type Told = { m: Row; words: Words; lang: "en" | "ar"; path: string; phone: string | null; supplier: string; job: string; agreed: boolean; href: string };
async function tell(studioId: string, rows: Row[], base: string): Promise<Told[]> {
  if (!rows.length) return [];
  const poIds = rows.flatMap((r) => r.poId ?? []), quoteIds = rows.flatMap((r) => r.quoteId ?? []);
  const [[studio], sup, pos, quotes, asked] = await Promise.all([
    db.select({ name: studios.name }).from(studios).where(eq(studios.id, studioId)),
    db.select().from(suppliers).where(inArray(suppliers.id, [...new Set(rows.map((r) => r.supplierId))])),
    poIds.length ? db.select({ po: purchaseOrders, job: leads.title }).from(purchaseOrders).innerJoin(leads, eq(leads.id, purchaseOrders.leadId)).where(inArray(purchaseOrders.id, poIds)) : [],
    quoteIds.length ? db.select({ q: rfqQuotes, rfq: rfqs, job: leads.title }).from(rfqQuotes).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).innerJoin(leads, eq(leads.id, rfqs.leadId)).where(inArray(rfqQuotes.id, quoteIds)) : [],
    quoteIds.length ? db.select({ quoteId: rfqAsks.quoteId, name: rfqItems.name }).from(rfqAsks).innerJoin(rfqItems, eq(rfqItems.id, rfqAsks.rfqItemId)).where(and(inArray(rfqAsks.quoteId, quoteIds), isNull(rfqAsks.answeredAt))).orderBy(asc(rfqItems.name)) : [],
  ]);
  return rows.flatMap((m): Told[] => {
    const s = sup.find((x) => x.id === m.supplierId), o = pos.find((p) => p.po.id === m.poId), q = quotes.find((x) => x.q.id === m.quoteId);
    if (!s || (!o && !q)) return [];
    const path = o ? `/po/${o.po.token}` : `/rfq/${q!.q.token}`, n = Number(m.key.slice(m.key.lastIndexOf(":") + 1));
    const names = q ? asked.filter((a) => a.quoteId === q.q.id).map((a) => a.name) : [];
    return [{
      m, lang: s.lang, path, phone: waNumber(s.phone) ? s.phone : null, supplier: s.name, job: (o ?? q)!.job, agreed: s.whatsapp, href: o ? `/procurement/orders/${o.po.id}` : `/procurement/rfqs/${q!.rfq.id}`,
      words: { studio: studio.name, contact: s.contactName, number: o ? o.po.number : q!.rfq.number, what: m.kind === "better" ? (names.length ? (s.lang === "ar" ? names.slice(0, 3).join("، ") : listOf(names)) : "") : (q?.rfq.title ?? ""), day: o ? (o.po.promisedOn ?? o.po.expectedOn) : q!.rfq.dueOn, days: q?.q.termsAskedAt && q.q.termsYes == null ? q.q.termsDays : null, collect: s.collect, n, url: `${base}${path}` },
    }];
  });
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
  const rows = await db.select({ m: supplierMessages }).from(supplierMessages).innerJoin(suppliers, eq(suppliers.id, supplierMessages.supplierId)).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.state, "ready"), eq(supplierMessages.way, "write"), eq(suppliers.whatsapp, true))).orderBy(asc(supplierMessages.createdAt)).limit(Math.max(0, MOST_A_DAY - n));
  let done = 0;
  for (const x of await tell(studioId, rows.map((r) => r.m), base)) {
    if (!x.phone) continue;
    // Claimed first: two servers, or a crash half way, never say it twice.
    const [mine] = await db.update(supplierMessages).set({ state: "sending", auto: true, sentAt: new Date() }).where(and(eq(supplierMessages.id, x.m.id), eq(supplierMessages.state, "ready"))).returning({ id: supplierMessages.id });
    if (!mine) continue;
    try {
      // The link only opens for an order that is marked as sent.
      if (x.m.kind === "confirm" && x.m.poId) await sentIfApproved(actor, x.m.poId);
      const [wrote] = await db.select({ id: supplierReplies.id }).from(supplierReplies).where(and(eq(supplierReplies.supplierId, x.m.supplierId), sql`${supplierReplies.waId} is not null`, gt(supplierReplies.createdAt, new Date(Date.now() - 23 * 3_600_000)))).limit(1);
      const res = await sendWhatsApp({ to: waNumber(x.phone), lang: x.lang, text: wrote ? wordsFor(x.m.kind, x.lang, x.words) : null, blanks: [x.words.contact ?? x.supplier, x.words.studio, coreOf(x.m.kind, x.lang, x.words), x.words.url] });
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
async function hear(tx: Tx, actor: Actor, poId: string, h: Heard, how: string) {
  const { po } = await lockPo(tx, actor.studioId, poId);
  if (po.status !== "sent" && po.status !== "acknowledged") fail(po.status === "approved" ? "Send them the order first" : "This order isn't open for updates");
  if (h.day && (!isDay(h.day) || h.day < today())) fail("The delivery date has already passed");
  const [s] = await tx.select({ name: suppliers.name, contact: suppliers.contactName }).from(suppliers).where(eq(suppliers.id, po.supplierId));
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
    if (what !== "cannot") return hear(tx, actor, m.poId, { day: what === "day" ? day : null, progress: null, yes: true }, "on the phone");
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
  await db.insert(supplierReplies).values({ studioId: actor.studioId, supplierId: m.supplierId, poId: m.poId, quoteId: m.quoteId, text: words });
}
export async function useReply(actor: Actor, id: string, h: Heard | null) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const [r] = await tx.select().from(supplierReplies).where(and(eq(supplierReplies.id, id), eq(supplierReplies.studioId, actor.studioId))).for("update");
    if (!r || r.doneAt) fail("This has been settled already. Reload the page.");
    if (h && r.poId) await hear(tx, actor, r.poId, h, "on WhatsApp");
    await tx.update(supplierReplies).set({ doneAt: new Date() }).where(eq(supplierReplies.id, id));
  });
}

/** News from WhatsApp. Its number belongs to one studio, and only suppliers on that studio's list are heard. */
export async function takeNews(n: WaNews) {
  const studioId = whatsappStudio();
  if (!studioId) return;
  for (const s of n.news) await db.update(supplierMessages).set(s.status === "read" ? { readAt: new Date() } : { state: "failed", note: "WhatsApp couldn't deliver it. Call them, or check the number." }).where(and(eq(supplierMessages.studioId, studioId), eq(supplierMessages.waId, s.id), ...(s.status === "read" ? [] : [eq(supplierMessages.state, "sent")])));
  if (!n.replies.length) return;
  const list = await db.select({ id: suppliers.id, name: suppliers.name, phone: suppliers.phone }).from(suppliers).where(eq(suppliers.studioId, studioId));
  for (const r of n.replies) {
    const s = list.find((x) => waNumber(x.phone) === waNumber(r.from) && waNumber(r.from));
    if (!s) continue;
    await db.transaction(async (tx) => {
      const [last] = await tx.select().from(supplierMessages).where(and(eq(supplierMessages.supplierId, s.id), eq(supplierMessages.state, "sent"))).orderBy(desc(supplierMessages.sentAt)).limit(1);
      const [row] = await tx.insert(supplierReplies).values({ studioId, supplierId: s.id, poId: last?.poId ?? null, quoteId: last?.quoteId ?? null, text: r.text, waId: r.id }).onConflictDoNothing().returning({ id: supplierReplies.id });
      if (row) await notify(tx, studioId, [await pick(tx, studioId, DOES.buy)], null, { title: `${s.name} answered`, detail: r.text.replace(/\s+/g, " ").slice(0, 160), href: "/procurement/desk#answers" });
    });
  }
}

// The desk -------------------------------------------------------------------------------------------------------

export async function desk(studioId: string, base: string, speaks: Tongue = ENGLISH) {
  const D = today();
  const [orders, rows, replies, scored, items, r] = await Promise.all([
    openFacts(studioId),
    db.select().from(supplierMessages).where(and(eq(supplierMessages.studioId, studioId), or(inArray(supplierMessages.state, ["ready", "failed"]), and(eq(supplierMessages.state, "sending"), sql`${supplierMessages.sentAt} < now() - interval '10 minutes'`), and(eq(supplierMessages.state, "sent"), gt(supplierMessages.sentAt, new Date(Date.now() - 14 * 86_400_000)))))).orderBy(asc(supplierMessages.createdAt)),
    db.select({ r: supplierReplies, supplier: suppliers.name, number: purchaseOrders.number, status: purchaseOrders.status, rfqId: rfqQuotes.rfqId }).from(supplierReplies).innerJoin(suppliers, eq(suppliers.id, supplierReplies.supplierId)).leftJoin(purchaseOrders, eq(purchaseOrders.id, supplierReplies.poId)).leftJoin(rfqQuotes, eq(rfqQuotes.id, supplierReplies.quoteId)).where(and(eq(supplierReplies.studioId, studioId), isNull(supplierReplies.doneAt))).orderBy(desc(supplierReplies.createdAt)).limit(50),
    listSuppliers(studioId), runningSchedule(studioId), rulesOf(db, studioId),
  ]);
  const told = (await tell(studioId, rows, base)).map((x) => ({ ...x, text: wordsFor(x.m.kind, x.lang, x.words), core: coreOf(x.m.kind, x.lang, x.words) }));
  const track = orders.map((o) => {
    const risks = risksOf(o, D, speaks);
    return { ...o, due: dueOf(o), steps: stepsOf(o, D), risks, safety: safetyOf(risks), others: safetyOf(risks) === "risk" ? [...new Set(o.trades.flatMap((t) => sourcesFor(t as Parameters<typeof sourcesFor>[0], scored)).filter((s) => s.id !== o.supplierId).map((s) => s.name))].slice(0, 2) : [] };
  });
  const rank = { risk: 0, watch: 1, safe: 2 };
  // The last word on a subject is what counts: older ones don't wait for an answer any more.
  const waiting = told.filter((x) => x.m.state === "sent");
  return {
    orders: track.sort((a, b) => rank[a.safety] - rank[b.safety] || (a.due ?? "9").localeCompare(b.due ?? "9")),
    toSend: told.filter((x) => x.m.way === "write" && x.m.state !== "sent"), toCall: told.filter((x) => x.m.way === "call" && x.m.state !== "sent"),
    waiting: waiting.filter((x) => !waiting.some((y) => y !== x && (y.m.poId ?? y.m.quoteId) === (x.m.poId ?? x.m.quoteId) && y.m.sentAt! > x.m.sentAt!) && !told.some((y) => y.m.state !== "sent" && (y.m.poId ?? y.m.quoteId) === (x.m.poId ?? x.m.quoteId))),
    replies: replies.map((x) => ({ ...x, read: readReply(x.r.text, D) })),
    gaps: gapsOf(items, scored, D, speaks), on: r.supply.on, sends: r.supply_send.on, connected: whatsappReady(studioId), agreed: scored.filter((s) => s.whatsapp && s.status === "active").length, suppliers: scored.filter((s) => s.status === "active").length,
  };
}
export type Desk = Awaited<ReturnType<typeof desk>>;

export async function supplyAll() {
  for (const { id } of await db.select({ id: studios.id }).from(studios).where(gt(studios.createdAt, UNFINISHED))) await followUp(id).then(async () => void (whatsappReady(id) && (await sendOwn(id, (await rulesOf(db, id)).supply_send.on)))).catch((e) => console.error("Following up on orders failed for a studio:", e instanceof Error ? e.message : e));
}
