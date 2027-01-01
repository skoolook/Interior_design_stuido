import "server-only";
import { and, asc, eq, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { bankTies, clientPayments, clientReceipts, clients, creditNotes, leads, quotations, studios } from "@/db/schema";
import { planPayments, seesPayments } from "./automation-service";
import type { StudioContext } from "./auth";
import { fire } from "./own-rule-service";
import { addDays, dayText, isId, money, today } from "./procurement";
import { fail, need, newToken, nextNumber, record, type Actor, type Tx } from "./procurement-service";
import { first, type Sent } from "./once";
import { rehold } from "./hold";
import { leftNet, owedOf } from "./owing";
import { leadFor } from "./studio-service";
import { can } from "./roles";

/** What clients owe: the stages of each job, their invoices, and what has come in. */
export type PaymentRow = typeof clientPayments.$inferSelect;

export async function paymentsOf(ctx: StudioContext, leadId: string) {
  if (!isId(leadId)) return null;
  const [lead] = await db.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.studioId, ctx.studio.id)));
  if (!lead || !seesPayments(ctx.role, ctx.user.id, lead, ctx.covers)) return null;
  const rows = await db.select().from(clientPayments).where(eq(clientPayments.leadId, leadId)).orderBy(asc(clientPayments.position));
  const credits = await db.select().from(creditNotes).where(eq(creditNotes.leadId, leadId)).orderBy(asc(creditNotes.number));
  const parts = await db.select().from(clientReceipts).where(eq(clientReceipts.leadId, leadId)).orderBy(asc(clientReceipts.receivedOn), asc(clientReceipts.createdAt));
  return { rows, credits, parts, contractFils: (lead.wonValueAed ?? 0) * 100, plannedFils: rows.reduce((s, r) => s + leftNet(r), 0) };
}

/** Something is left after its credit notes. */
export const stillOwed = sql`${clientPayments.netFils} > ${clientPayments.creditNetFils}`;

/** Every unpaid stage in the studio, soonest first, and what came in this month. */
export async function toCollect(studioId: string) {
  const month = today().slice(0, 7);
  const [rows, [got], [part]] = await Promise.all([
    db
      .select({ p: clientPayments, title: leads.title, handedOver: isNotNull(leads.handedOverAt).mapWith(Boolean), client: clients.name, phone: clients.phone, ownerId: leads.ownerId })
      .from(clientPayments)
      .innerJoin(leads, eq(leads.id, clientPayments.leadId))
      .innerJoin(clients, eq(clients.id, leads.clientId))
      .where(and(eq(clientPayments.studioId, studioId), isNull(clientPayments.paidOn), stillOwed, eq(leads.stage, "won")))
      .orderBy(asc(clientPayments.dueOn)),
    db.select({ fils: sql<string | null>`sum(${clientPayments.netFils} + ${clientPayments.vatFils} - coalesce((select sum(c.net_fils + c.vat_fils) from credit_notes c where c.payment_id = client_payments.id and not c.refund), 0) - ${clientPayments.receivedFils})` }).from(clientPayments).where(and(eq(clientPayments.studioId, studioId), sql`to_char(${clientPayments.paidOn}, 'YYYY-MM') = ${month}`)),
    db.select({ fils: sql<string | null>`sum(${clientReceipts.fils})` }).from(clientReceipts).where(and(eq(clientReceipts.studioId, studioId), sql`to_char(${clientReceipts.receivedOn}, 'YYYY-MM') = ${month}`)),
  ]);
  return { rows: rows.map(({ p, ...r }) => ({ ...p, ...r, /** Still to come. */ grossFils: owedOf(p) })), monthFils: Number(got.fils ?? 0) + Number(part.fils ?? 0) };
}
export type CollectRow = Awaited<ReturnType<typeof toCollect>>["rows"][number];

export async function lockPayment(tx: Tx, actor: Actor, id: string) {
  const [ref] = await tx.select({ leadId: clientPayments.leadId }).from(clientPayments).where(and(eq(clientPayments.id, id), eq(clientPayments.studioId, actor.studioId)));
  if (!ref) fail("Payment not found");
  const lead = await leadFor(tx, actor, ref.leadId);
  const [payment] = await tx.select().from(clientPayments).where(eq(clientPayments.id, id)).for("update");
  if (!payment) fail("Payment not found");
  return { lead, payment };
}

/** Makes the stages for a job that has none, from the accepted quotation or the contract value. */
export async function startPayments(actor: Actor, leadId: string) {
  need(actor, "manage_money");
  await db.transaction(async (tx) => {
    const lead = await leadFor(tx, actor, leadId);
    if (lead.stage !== "won") fail("Mark the lead as won first");
    const [[studio], [quote]] = await Promise.all([
      tx.select().from(studios).where(eq(studios.id, actor.studioId)),
      tx.select().from(quotations).where(and(eq(quotations.leadId, leadId), eq(quotations.status, "accepted"))).orderBy(asc(quotations.decidedAt)).limit(1),
    ]);
    const made = await planPayments(tx, lead, { netFils: (lead.wonValueAed ?? 0) * 100, vatPct: quote?.vatPct ?? (studio.trn ? 5 : 0), terms: quote?.paymentTerms ?? studio.paymentTerms, extra: null });
    if (!made) fail(lead.wonValueAed ? "This job already has payment stages" : "Add the contract value first");
    await record(tx, actor, { leadId }, "Planned the client's payments");
  });
}

async function keptOpen(tx: Tx, payment: PaymentRow) {
  if (!payment.heldFils) return;
  const [done] = await tx.select({ id: clientPayments.id }).from(clientPayments).where(and(eq(clientPayments.leadId, payment.leadId), isNotNull(clientPayments.hold), isNotNull(clientPayments.invoicedOn))).limit(1);
  if (done) fail("The retention is already invoiced, so this stage can't change");
}
export type PaymentInput = { name: string; netFils: number; vatPct: number; dueOn: string };
export async function savePayment(actor: Actor, leadId: string, id: string | null, input: PaymentInput) {
  need(actor, "manage_money");
  if (input.netFils <= 0) fail("Enter an amount above 0");
  const { vatPct, ...set } = { ...input, vatFils: Math.round((input.netFils * input.vatPct) / 100) };
  void vatPct;
  await db.transaction(async (tx) => {
    if (id) {
      const { payment, lead } = await lockPayment(tx, actor, id);
      if (payment.invoicedOn) fail("This stage is already invoiced, so its amount can't change");
      if (payment.hold) fail("This is worked out from the retention. Change that under Time and retention.");
      await keptOpen(tx, payment);
      // The amount is the whole stage. What the client keeps back is taken off again.
      await tx.update(clientPayments).set({ ...set, heldFils: 0, updatedAt: new Date() }).where(eq(clientPayments.id, id));
      await rehold(tx, lead);
      return;
    }
    const lead = await leadFor(tx, actor, leadId);
    if (lead.stage !== "won") fail("Mark the lead as won first");
    const [{ last }] = await tx.select({ last: sql<number | null>`max(${clientPayments.position})` }).from(clientPayments).where(eq(clientPayments.leadId, leadId));
    await tx.insert(clientPayments).values({ ...set, studioId: actor.studioId, leadId, position: Number(last ?? -1) + 1, token: newToken() });
    await rehold(tx, lead);
    await record(tx, actor, { leadId }, `Added the payment stage "${input.name}"`);
  });
}
export async function removePayment(actor: Actor, id: string) {
  need(actor, "manage_money");
  await db.transaction(async (tx) => {
    const { payment, lead } = await lockPayment(tx, actor, id);
    if (payment.invoicedOn) fail("This stage is already invoiced, so it can't be removed");
    if (payment.hold) fail("This is worked out from the retention. Change that under Time and retention.");
    await keptOpen(tx, payment);
    await tx.delete(clientPayments).where(eq(clientPayments.id, id));
    await rehold(tx, lead);
    await record(tx, actor, { leadId: payment.leadId }, `Removed the payment stage "${payment.name}"`);
  });
}
/** Gives the stage its invoice number. From then on the amount is fixed and the client's link works. */
export async function invoicePayment(actor: Actor, id: string) {
  need(actor, "manage_money");
  await db.transaction(async (tx) => {
    const { payment, lead } = await lockPayment(tx, actor, id);
    if (payment.invoicedOn) fail("This stage is already invoiced");
    if (lead.stage !== "won") fail("This job isn't won");
    if (payment.hold && !lead.handedOverAt) fail("The retention falls due after the client has confirmed the handover");
    if (payment.hold === 2 && payment.dueOn > addDays(today(), 30)) fail(`The defects period ends on ${dayText(payment.dueOn)}`);
    const [client] = await tx.select({ billTo: clients.billTo }).from(clients).where(eq(clients.id, lead.clientId));
    const invoiceNo = await nextNumber(tx, actor.studioId, "inv");
    await tx.update(clientPayments).set({ billTo: client.billTo, invoiceNo, invoicedOn: today(), updatedAt: new Date() }).where(eq(clientPayments.id, id));
    await record(tx, actor, { leadId: payment.leadId }, `Invoiced the client for "${payment.name}" (${invoiceNo})`);
  });
}
export type Received = { paidOn: string; paymentRef: string; /** Leave it out for all that is still to pay. */ fils?: number | null };
/** Takes in all that is left, or a part. Gives the part's id back. */
export async function receiveIn(tx: Tx, actor: Actor, id: string, { fils, ...input }: Received) {
  need(actor, "manage_money");
  if (input.paidOn > today()) fail("The payment date can't be in the future");
  const { payment, lead } = await lockPayment(tx, actor, id);
  if (!payment.invoicedOn) fail("Make the invoice first");
  if (payment.paidOn) fail("This invoice is already paid");
  if (!leftNet(payment)) fail("This invoice was credited in full, so nothing is due");
  const owed = owedOf(payment);
  if (fils != null && fils <= 0) fail("Enter an amount above 0");
  if (fils != null && fils > owed) fail(`Only ${money(owed)} is still to pay on this invoice`);
  if (fils != null && fils < owed) {
    const [part] = await tx.insert(clientReceipts).values({ studioId: actor.studioId, leadId: payment.leadId, paymentId: id, fils, receivedOn: input.paidOn, ref: input.paymentRef }).returning({ id: clientReceipts.id });
    await tx.update(clientPayments).set({ receivedFils: payment.receivedFils + fils, updatedAt: new Date() }).where(eq(clientPayments.id, id));
    // The rest is still to be asked for.
    await tx.execute(sql`update tasks set note = ${`${money(owed - fils)} left, due ${dayText(payment.dueOn)}`} where studio_id = ${actor.studioId} and done_at is null and auto_key like ${`late:${id}:%`}`);
    await record(tx, actor, { leadId: payment.leadId }, `The client paid ${money(fils)} of ${payment.invoiceNo}, ref ${input.paymentRef}`);
    return part.id;
  }
  await tx.update(clientPayments).set({ ...input, updatedAt: new Date() }).where(eq(clientPayments.id, id));
  // The call to ask for the money is no longer needed.
  await tx.execute(sql`update tasks set done_at = now() where studio_id = ${actor.studioId} and done_at is null and auto_key like ${`late:${id}:%`}`);
  await record(tx, actor, { leadId: payment.leadId }, `The client paid ${payment.invoiceNo}, ref ${input.paymentRef}`);
  await fire(tx, lead, "paid", id);
  return null;
}
export const receivePayment = (actor: Actor, id: string, input: Received, sent?: Sent | null) => db.transaction(async (tx) => (sent && !(await first(tx, actor, sent)) ? null : receiveIn(tx, actor, id, input)));
/** For a part that was written down wrong. Once the invoice is settled, nothing changes any more. */
export async function dropReceipt(actor: Actor, id: string) {
  need(actor, "manage_money");
  await db.transaction(async (tx) => {
    const [ref] = isId(id) ? await tx.select({ paymentId: clientReceipts.paymentId }).from(clientReceipts).where(and(eq(clientReceipts.id, id), eq(clientReceipts.studioId, actor.studioId))) : [];
    if (!ref) fail("This is gone already. Reload the page.");
    const { payment } = await lockPayment(tx, actor, ref.paymentId);
    if (payment.paidOn) fail("This invoice is already paid");
    const [tied] = await tx.select({ id: bankTies.id }).from(bankTies).where(and(eq(bankTies.studioId, actor.studioId), eq(bankTies.paidKind, "part"), eq(bankTies.paidId, id)));
    if (tied) fail("A line of the bank statement shows this money. Undo that line first.");
    const [gone] = await tx.delete(clientReceipts).where(eq(clientReceipts.id, id)).returning();
    if (!gone) fail("This is gone already. Reload the page.");
    await tx.update(clientPayments).set({ receivedFils: payment.receivedFils - gone.fils, updatedAt: new Date() }).where(eq(clientPayments.id, payment.id));
    await tx.execute(sql`update tasks set note = ${`${money(owedOf(payment) + gone.fils)} left, due ${dayText(payment.dueOn)}`} where studio_id = ${actor.studioId} and done_at is null and auto_key like ${`late:${payment.id}:%`}`);
    await record(tx, actor, { leadId: payment.leadId }, `Took ${money(gone.fils)} off ${payment.invoiceNo} again, ref ${gone.ref}`);
  });
}
export type PartRow = typeof clientReceipts.$inferSelect;
export const partsOn = (paymentId: string) => db.select().from(clientReceipts).where(eq(clientReceipts.paymentId, paymentId)).orderBy(asc(clientReceipts.receivedOn), asc(clientReceipts.createdAt));

/** The invoice a client opens. It exists once the stage is invoiced. */
export async function invoiceByToken(token: string) {
  const [row] = await db
    .select({ p: clientPayments, lead: { id: leads.id, title: leads.title, building: leads.building, community: leads.community }, client: { name: clients.name, company: clients.company }, studio: studios })
    .from(clientPayments)
    .innerJoin(leads, eq(leads.id, clientPayments.leadId))
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .innerJoin(studios, eq(studios.id, clientPayments.studioId))
    .where(and(eq(clientPayments.token, token), ne(leads.stage, "lost")));
  return row?.p.invoicedOn ? row : null;
}
export const managesMoney = (ctx: StudioContext) => can(ctx.role, "manage_money");
