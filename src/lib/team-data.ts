import "server-only";
import { cache } from "react";
import { and, desc, eq, gte, isNull, lt, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, contactCalls, contacts, clientPayments, clientReceipts, clients, leads, memberships, milestones, procurementEvents, quotations, tasks, users } from "@/db/schema";
import { stillOwed } from "./client-money";
import type { StudioContext } from "./auth";
import { whoseMove, type Move } from "./flow";
import { targetsOf } from "./contact-service";
import type { Tx } from "./procurement-service";
import { commission } from "./lifecycle";
import { RESULTS, type Result } from "./contacts";
import { CONTACT_ACTIVITIES, SELLING_ROLES } from "./leads";
import { visibleLeads } from "./lead-data";
import { today } from "./procurement";
import { quoteTotals } from "./quotes";
import { sumLines } from "./studio-data";
import { can } from "./roles";

/** Every open lead and running job with whose move it is. Salespeople see their own. */
export async function board(ctx: StudioContext) {
  const rows = await db
    .select({
      lead: { id: leads.id, title: leads.title, stage: leads.stage, stageAt: leads.stageAt, assignedAt: leads.assignedAt, createdAt: leads.createdAt, firstContactAt: leads.firstContactAt, wonValueAed: leads.wonValueAed, budgetMaxAed: leads.budgetMaxAed },
      client: clients.name, owner: users.name,
    })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .leftJoin(users, eq(users.id, leads.ownerId))
    .where(and(visibleLeads(ctx), sql`${leads.stage} <> 'lost'`))
    .orderBy(desc(leads.score));
  const ids = rows.map((r) => r.lead.id);
  if (!ids.length) return [];
  const [quotes, steps, late] = await Promise.all([
    db.select({ q: quotations, estimator: users.name }).from(quotations).leftJoin(users, eq(users.id, quotations.estimatorId)).where(and(inArray(quotations.leadId, ids), sql`${quotations.status} <> 'superseded'`)).orderBy(desc(quotations.createdAt)),
    db.select().from(milestones).where(inArray(milestones.leadId, ids)).orderBy(milestones.startOn, milestones.dueOn),
    db.select().from(clientPayments).where(and(inArray(clientPayments.leadId, ids), isNull(clientPayments.paidOn), stillOwed, lt(clientPayments.dueOn, today()))).orderBy(clientPayments.dueOn),
  ]);
  const D = today(), stepsOf = Map.groupBy(steps, (s) => s.leadId), quotesOf = Map.groupBy(quotes, (x) => x.q.leadId);
  return rows.flatMap(({ lead, client, owner }) => {
    const q = quotesOf.get(lead.id)?.[0];
    const mine = stepsOf.get(lead.id) ?? [];
    const step = mine.find((s) => s.blocker && s.progress < 100) ?? mine.find((s) => s.progress < 100);
    const pay = late.find((p) => p.leadId === lead.id);
    const move: Move | null = whoseMove(
      { ...lead, owner },
      q ? { ...q.q, estimator: q.estimator } : null,
      mine.length ? { step: step?.name ?? null, blocker: step?.blocker ?? null, since: step?.updatedAt ?? null, daysLate: step && step.dueOn < D ? 1 : 0 } : null,
      pay ? { name: pay.name, dueOn: pay.dueOn, invoiced: !!pay.invoicedOn } : null,
    );
    return move ? [{ id: lead.id, title: lead.title, client, stage: lead.stage, valueAed: lead.wonValueAed ?? lead.budgetMaxAed, move, href: lead.stage === "won" ? `/projects/${lead.id}` : `/leads/${lead.id}` }] : [];
  });
}
export type BoardRow = Awaited<ReturnType<typeof board>>[number];

const startOf = (day: string) => new Date(`${day}T00:00:00+04:00`);
const median = (list: number[]) => (list.length ? list.sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)] : null);

/** What the clients of each salesperson paid in a month, before VAT. An invoice paid in parts counts part by part, each in its own month. */
export async function paidFor(studioId: string, ids: string[], month: string, tx: Tx | typeof db = db) {
  if (!ids.length) return new Map<string, number>();
  const gross = sql`nullif(${clientPayments.netFils} + ${clientPayments.vatFils} - ${clientPayments.creditNetFils} - ${clientPayments.creditVatFils}, 0)`, net = sql`(${clientPayments.netFils} - ${clientPayments.creditNetFils})`;
  const rows = (await Promise.all([
    tx.select({ id: leads.ownerId, net: sql<string>`sum(${net} - round(${net}::numeric * ${clientPayments.receivedFils} / ${gross}))` }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).where(and(eq(clientPayments.studioId, studioId), sql`to_char(${clientPayments.paidOn}, 'YYYY-MM') = ${month}`, inArray(leads.ownerId, ids))).groupBy(leads.ownerId),
    tx.select({ id: leads.ownerId, net: sql<string>`sum(round(${net}::numeric * ${clientReceipts.fils} / ${gross}))` }).from(clientReceipts).innerJoin(clientPayments, eq(clientPayments.id, clientReceipts.paymentId)).innerJoin(leads, eq(leads.id, clientReceipts.leadId)).where(and(eq(clientReceipts.studioId, studioId), sql`to_char(${clientReceipts.receivedOn}, 'YYYY-MM') = ${month}`, inArray(leads.ownerId, ids))).groupBy(leads.ownerId),
  ])).flat();
  const out = new Map<string, number>();
  for (const r of rows) out.set(r.id!, (out.get(r.id!) ?? 0) + Number(r.net ?? 0));
  return out;
}

/** How each person who sells is doing this month. */
export const sellers = cache(readSellers);
async function readSellers(studioId: string, userId?: string) {
  const thisMonth = today().slice(0, 7);
  const month = startOf(`${today().slice(0, 7)}-01`);
  const people = await db
    .select({ id: users.id, name: users.name, role: memberships.role, membershipId: memberships.id, targetAed: memberships.monthlyTargetAed, bps: memberships.commissionBps })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.studioId, studioId), inArray(memberships.role, SELLING_ROLES), userId ? eq(users.id, userId) : undefined))
    .orderBy(users.name);
  if (!people.length) return [];
  const ids = people.map((p) => p.id);
  const [rows, sent, talks] = await Promise.all([
    db.select({ ownerId: leads.ownerId, stage: leads.stage, budget: leads.budgetMaxAed, won: leads.wonValueAed, closedAt: leads.closedAt, assignedAt: leads.assignedAt, createdAt: leads.createdAt, first: leads.firstContactAt }).from(leads).where(and(eq(leads.studioId, studioId), inArray(leads.ownerId, ids))),
    db.select({ q: quotations, ownerId: leads.ownerId }).from(quotations).innerJoin(leads, eq(leads.id, quotations.leadId)).where(and(eq(quotations.studioId, studioId), gte(quotations.sentAt, month), inArray(leads.ownerId, ids))),
    db.select({ id: activities.userId, n: sql<string>`count(*)` }).from(activities).where(and(eq(activities.studioId, studioId), gte(activities.createdAt, month), inArray(activities.type, [...CONTACT_ACTIVITIES]), inArray(activities.userId, ids))).groupBy(activities.userId),
  ]);
  const targets = await targetsOf(studioId, thisMonth, ids);
  const paid = await paidFor(studioId, ids, thisMonth);
  const lines = sent.length ? Map.groupBy(await sumLines(sent.map((s) => s.q.id)), (l) => l.quotationId) : new Map();
  return people.map((p) => {
    const mine = rows.filter((r) => r.ownerId === p.id);
    const open = mine.filter((r) => r.stage !== "won" && r.stage !== "lost");
    const closed = mine.filter((r) => r.stage === "won" || r.stage === "lost");
    const won = mine.filter((r) => r.stage === "won" && r.closedAt && r.closedAt >= month);
    const recent = mine.filter((r) => r.first && r.createdAt.getTime() > Date.now() - 60 * 86_400_000);
    const quotes = sent.filter((s) => s.ownerId === p.id);
    const goal = targets.get(p.id)!;
    return {
      ...p,
      // A target for this month wins over the usual one.
      usualAed: p.targetAed,
      targetAed: goal.total?.wonAed ?? p.targetAed,
      goal,
      // Earned when the client pays, not when they sign.
      earnedFils: commission(paid.get(p.id) ?? 0, p.bps),
      comingFils: commission(won.reduce((s, r) => s + (r.won ?? 0), 0) * 100, p.bps),
      open: open.length,
      openAed: open.reduce((s, r) => s + (r.budget ?? 0), 0),
      wonAed: won.reduce((s, r) => s + (r.won ?? 0), 0),
      wonCount: won.length,
      winRate: closed.length ? Math.round((mine.filter((r) => r.stage === "won").length / closed.length) * 100) : null,
      firstCallMin: median(recent.map((r) => Math.max(0, Math.round((r.first!.getTime() - (r.assignedAt ?? r.createdAt).getTime()) / 60_000)))),
      talks: Number(talks.find((t) => t.id === p.id)?.n ?? 0) + goal.calls,
      quotes: quotes.length,
      quotedFils: quotes.reduce((s, x) => s + quoteTotals(x.q, lines.get(x.q.id) ?? []).netFils, 0),
    };
  });
}
export type Seller = Awaited<ReturnType<typeof sellers>>[number];

/** What everyone did on a day, from what they did in the app. People who don't manage the team see themselves. */
export async function dayReport(ctx: StudioContext, day: string) {
  const [from, to] = [startOf(day), new Date(startOf(day).getTime() + 86_400_000)];
  const s = ctx.studio.id;
  const only = can(ctx.role, "manage_team") ? undefined : ctx.user.id;
  const [people, talks, buying, done, cold] = await Promise.all([
    db.select({ id: users.id, name: users.name, role: memberships.role }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, s), sql`${memberships.role} <> 'partner'`, only ? eq(users.id, only) : undefined)).orderBy(users.name),
    db.select({ id: activities.id, userId: activities.userId, type: activities.type, body: activities.body, at: activities.createdAt, job: leads.title, leadId: leads.id }).from(activities).innerJoin(leads, eq(leads.id, activities.leadId)).where(and(eq(activities.studioId, s), eq(activities.partnerVisible, false), gte(activities.createdAt, from), lt(activities.createdAt, to), only ? eq(activities.userId, only) : undefined)).orderBy(activities.createdAt),
    db.select({ id: procurementEvents.id, userId: procurementEvents.userId, body: procurementEvents.body, at: procurementEvents.createdAt, job: leads.title, leadId: procurementEvents.leadId }).from(procurementEvents).leftJoin(leads, eq(leads.id, procurementEvents.leadId)).where(and(eq(procurementEvents.studioId, s), gte(procurementEvents.createdAt, from), lt(procurementEvents.createdAt, to), only ? eq(procurementEvents.userId, only) : undefined)).orderBy(procurementEvents.createdAt),
    db.select({ id: tasks.id, userId: tasks.assigneeId, body: tasks.title, at: tasks.doneAt, job: leads.title, leadId: tasks.leadId }).from(tasks).leftJoin(leads, eq(leads.id, tasks.leadId)).where(and(eq(tasks.studioId, s), gte(tasks.doneAt, from), lt(tasks.doneAt, to), isNull(tasks.leadId), only ? eq(tasks.assigneeId, only) : undefined)),
    db.select({ id: contactCalls.id, userId: contactCalls.userId, result: contactCalls.result, note: contactCalls.note, at: contactCalls.createdAt, name: contacts.name }).from(contactCalls).innerJoin(contacts, eq(contacts.id, contactCalls.contactId)).where(and(eq(contactCalls.studioId, s), gte(contactCalls.createdAt, from), lt(contactCalls.createdAt, to), only ? eq(contactCalls.userId, only) : undefined)),
  ]);
  const D = today();
  for (const c of cold) talks.push({ ...c, type: "call", body: `${RESULTS[c.result as Result]}${c.note ? `: ${c.note}` : ""}`, job: c.name, leadId: null as never });
  const next = await db.select({ userId: tasks.assigneeId, title: tasks.title, dueOn: tasks.dueOn }).from(tasks).where(and(eq(tasks.studioId, s), isNull(tasks.doneAt), sql`${tasks.dueOn} <= ${new Date(to.getTime() + 4 * 3_600_000).toISOString().slice(0, 10)}`)).orderBy(tasks.dueOn);
  return people.map((p) => {
    const contact = talks.filter((t) => t.userId === p.id);
    const count = (...types: string[]) => contact.filter((t) => types.includes(t.type)).length;
    const lines = [...contact, ...buying.filter((b) => b.userId === p.id).map((b) => ({ ...b, type: "work" })), ...done.filter((b) => b.userId === p.id).map((b) => ({ ...b, body: `Done: ${b.body}`, type: "work" }))]
      .sort((a, b) => a.at!.getTime() - b.at!.getTime())
      .map((l) => ({ id: l.id, type: l.type, body: l.body, at: l.at!, job: l.job, leadId: l.leadId }));
    return { ...p, calls: count("call", "whatsapp", "email"), visits: count("meeting", "site_visit"), lines, next: day === D ? next.filter((n) => n.userId === p.id) : [] };
  });
}
export type DayRow = Awaited<ReturnType<typeof dayReport>>[number];
