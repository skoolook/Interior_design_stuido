import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { clientPayments, clients, leads } from "@/db/schema";
import { EMIRATES, billProblem, isTrn, type BillTo } from "./billing";
import { fail, need, record, type Actor } from "./procurement-service";
import { leadFor } from "./studio-service";

/** Kept with the client, so their next job has them too. Invoices that are out stay as they are. */
export async function saveBillTo(actor: Actor, leadId: string, b: BillTo) {
  need(actor, "manage_money");
  if (b.trn && !isTrn(b.trn)) fail("A UAE VAT number has 15 digits");
  if (b.trn && b.noTrn) fail("Enter the VAT number or tick that they have none, not both");
  if (b.emirate && !EMIRATES.includes(b.emirate)) fail("Choose the emirate");
  if (b.kind !== "company" && b.kind !== "person") fail("Choose who pays");
  await db.transaction(async (tx) => {
    const lead = await leadFor(tx, actor, leadId);
    await tx.update(clients).set({ billTo: b.kind === "person" ? { ...b, trn: null, noTrn: true } : b }).where(and(eq(clients.id, lead.clientId), eq(clients.studioId, actor.studioId)));
    await record(tx, actor, { leadId: lead.id }, "Changed the billing details of the client");
  });
}
export async function billToOf(studioId: string, leadId: string) {
  const [row] = await db.select({ billTo: clients.billTo, name: clients.name, company: clients.company }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(eq(leads.id, leadId), eq(leads.studioId, studioId)));
  return row ?? null;
}
/** Clients who will get another invoice, and what their billing details still miss. */
export async function billingGaps(studioId: string) {
  const open = db.select({ id: clientPayments.leadId }).from(clientPayments).where(and(eq(clientPayments.studioId, studioId), isNull(clientPayments.invoicedOn)));
  const rows = await db.selectDistinctOn([clients.id], { leadId: leads.id, title: leads.title, client: sql<string>`coalesce(nullif(${clients.company}, ''), ${clients.name})`, billTo: clients.billTo })
    .from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"), inArray(leads.id, open))).orderBy(clients.id, leads.createdAt);
  return { all: rows.length, gaps: rows.flatMap((r) => { const missing = billProblem(r.billTo); return missing ? [{ ...r, missing }] : []; }).sort((a, b) => a.client.localeCompare(b.client)) };
}
