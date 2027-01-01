import "server-only";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { clientPayments, clientReceipts, clients, creditNotes, leads, studios } from "@/db/schema";
import { lockPayment } from "./client-money";
import { first, type Sent } from "./once";
import { creditDue, creditVat, leftNet, mostCredit, owedOf } from "./owing";
import { money, today } from "./procurement";
import { fail, need, newToken, nextNumber, record, type Actor, type Tx } from "./procurement-service";

/** Credit notes: what is taken off an invoice that is out already. */
export type CreditRow = typeof creditNotes.$inferSelect;

export async function creditInvoice(actor: Actor, paymentId: string, input: { netFils: number; reason: string }, sent?: Sent | null) {
  need(actor, "manage_money");
  if (!Number.isSafeInteger(input.netFils) || input.netFils <= 0) fail("Enter an amount above 0");
  if (input.reason.trim().length < 3) fail("Say what it is for. The client reads it.");
  return db.transaction(async (tx) => {
    if (sent && !(await first(tx, actor, sent))) return null;
    const { payment: p, lead } = await lockPayment(tx, actor, paymentId);
    if (!p.invoicedOn) fail("This stage isn't invoiced yet. Change its amount instead.");
    if (input.netFils > leftNet(p)) fail("That is more than what is left of this invoice");
    if (input.netFils > mostCredit(p)) fail(`A part of this invoice is paid already, so ${money(mostCredit(p))} is the most this note can take off. Make another one for the rest, and that money goes back to the client.`);
    const vatFils = creditVat(p, input.netFils), number = await nextNumber(tx, actor.studioId, "cn");
    const [made] = await tx.insert(creditNotes).values({ studioId: actor.studioId, leadId: lead.id, paymentId, number, netFils: input.netFils, vatFils, reason: input.reason.trim().slice(0, 300), madeOn: today(), madeById: actor.userId, token: newToken(), refund: !!p.paidOn }).returning();
    // Parts came in and the credit covers the rest: the invoice is settled with the last of them.
    const settled = !p.paidOn && p.receivedFils > 0 && owedOf(p) === input.netFils + vatFils;
    const [last] = settled ? await tx.select().from(clientReceipts).where(eq(clientReceipts.paymentId, p.id)).orderBy(desc(clientReceipts.receivedOn), desc(clientReceipts.createdAt)).limit(1) : [];
    const closed = last ? { paidOn: last.receivedOn, paymentRef: last.ref } : {};
    await tx.update(clientPayments).set({ creditNetFils: p.creditNetFils + input.netFils, creditVatFils: p.creditVatFils + vatFils, ...closed, updatedAt: new Date() }).where(eq(clientPayments.id, p.id));
    const all = await tx.select().from(clientPayments).where(eq(clientPayments.leadId, lead.id));
    // The note to the accountant is settled once the invoices fit the contract again, and a call for this money once none is left.
    if (!creditDue(all, (lead.wonValueAed ?? 0) * 100)) await tx.execute(sql`update tasks set done_at = now() where studio_id = ${actor.studioId} and done_at is null and auto_key like ${`credit:${lead.id}:%`}`);
    if (settled || input.netFils === leftNet(p)) await tx.execute(sql`update tasks set done_at = now() where studio_id = ${actor.studioId} and done_at is null and auto_key like ${`late:${p.id}:%`}`);
    await record(tx, actor, { leadId: lead.id }, `Credited ${number} on ${p.invoiceNo}: ${made.reason}`);
    return made;
  });
}
export async function sendBackIn(tx: Tx, actor: Actor, id: string, input: { on: string; ref: string }) {
  need(actor, "manage_money");
  if (input.on > today()) fail("The payment date can't be in the future");
  const [c] = await tx.update(creditNotes).set({ refundedOn: input.on, refundRef: input.ref })
    .where(and(eq(creditNotes.id, id), eq(creditNotes.studioId, actor.studioId), eq(creditNotes.refund, true), isNull(creditNotes.refundedOn))).returning();
  if (!c) fail("This is settled already");
  if (input.on < c.madeOn) fail("That is before the credit note");
  await record(tx, actor, { leadId: c.leadId }, `Sent the money of ${c.number} back to the client, ref ${input.ref}`);
}
export const sendBack = (actor: Actor, id: string, input: { on: string; ref: string }) => db.transaction((tx) => sendBackIn(tx, actor, id, input));
export const creditsOf = (leadId: string) => db.select().from(creditNotes).where(eq(creditNotes.leadId, leadId)).orderBy(asc(creditNotes.number));
export const creditsOn = (paymentId: string) => db.select().from(creditNotes).where(eq(creditNotes.paymentId, paymentId)).orderBy(asc(creditNotes.number));
/** Money that still has to go back to clients. */
export async function toSendBack(studioId: string) {
  return db.select({ c: creditNotes, client: clients.name, title: leads.title }).from(creditNotes).innerJoin(leads, eq(leads.id, creditNotes.leadId)).innerJoin(clients, eq(clients.id, leads.clientId))
    .where(and(eq(creditNotes.studioId, studioId), eq(creditNotes.refund, true), isNull(creditNotes.refundedOn))).orderBy(asc(creditNotes.madeOn));
}
/** Jobs that are smaller now than what was invoiced for them. */
export async function creditsDue(studioId: string) {
  const over = db.select({ id: clientPayments.leadId }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId))
    .where(and(eq(clientPayments.studioId, studioId), eq(leads.stage, "won"), isNotNull(leads.wonValueAed))).groupBy(clientPayments.leadId, leads.wonValueAed)
    .having(sql`bool_and(${clientPayments.invoicedOn} is not null or ${clientPayments.hold} is not null) and sum(${clientPayments.netFils} - ${clientPayments.creditNetFils}) >= ${leads.wonValueAed}::bigint * 100 + 100`);
  const rows = await db.select({ p: clientPayments, title: leads.title, client: clients.name, aed: leads.wonValueAed }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).where(inArray(clientPayments.leadId, over));
  return [...Map.groupBy(rows, (r) => r.p.leadId).values()].flatMap((l) => { const due = creditDue(l.map((r) => r.p), l[0].aed! * 100); return due ? [{ ...due, title: l[0].title, client: l[0].client }] : []; });
}
/** The paper a client opens. */
export async function creditByToken(token: string) {
  const [row] = await db.select({ c: creditNotes, p: clientPayments, lead: { title: leads.title, building: leads.building, community: leads.community }, client: { name: clients.name, company: clients.company }, studio: studios })
    .from(creditNotes).innerJoin(clientPayments, eq(clientPayments.id, creditNotes.paymentId)).innerJoin(leads, eq(leads.id, creditNotes.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).innerJoin(studios, eq(studios.id, creditNotes.studioId)).where(eq(creditNotes.token, token));
  return row ?? null;
}
/** Invoices to clients and what was credited, for the VAT. Each counts on its own day. */
export async function billedToClients(studioId: string) {
  const [a, b] = await Promise.all([
    db.select({ on: clientPayments.invoicedOn, netFils: clientPayments.netFils, vatFils: clientPayments.vatFils }).from(clientPayments).where(and(eq(clientPayments.studioId, studioId), isNotNull(clientPayments.invoicedOn))),
    db.select({ on: creditNotes.madeOn, netFils: creditNotes.netFils, vatFils: creditNotes.vatFils }).from(creditNotes).where(eq(creditNotes.studioId, studioId)).orderBy(desc(creditNotes.madeOn)),
  ]);
  return [...a.map((x) => ({ on: x.on!, netFils: x.netFils, vatFils: x.vatFils })), ...b.map((x) => ({ on: x.on, netFils: -x.netFils, vatFils: -x.vatFils }))];
}
