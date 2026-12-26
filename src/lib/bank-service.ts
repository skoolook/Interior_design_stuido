import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { bankLines, clientPayments, clients, creditNotes, expenses, leads, purchaseOrders, supplierInvoices, suppliers } from "@/db/schema";
import { LABELS, MOST_LINES, match, type BankLine, type Label, type PaidKind, type Paper } from "./bank";
import { receivePayment } from "./client-money";
import { sendBack } from "./credit-service";
import { leftOf } from "./owing";
import { addDays, isDay, isId, today } from "./procurement";
import { fail, need, payInvoice, type Actor } from "./procurement-service";

/** Everything that money moved for, or still has to. */
async function papersOf(studioId: string): Promise<Paper[]> {
  const [ins, backs, bills, spent] = await Promise.all([
    db.select({ p: clientPayments, who: clients.name }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(eq(clientPayments.studioId, studioId), isNotNull(clientPayments.invoicedOn))),
    db.select({ c: creditNotes, who: clients.name }).from(creditNotes).innerJoin(leads, eq(leads.id, creditNotes.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(eq(creditNotes.studioId, studioId), eq(creditNotes.refund, true))),
    db.select({ b: supplierInvoices, who: suppliers.name, po: purchaseOrders.number }).from(supplierInvoices).innerJoin(suppliers, eq(suppliers.id, supplierInvoices.supplierId)).innerJoin(purchaseOrders, eq(purchaseOrders.id, supplierInvoices.poId)).where(and(eq(supplierInvoices.studioId, studioId), inArray(supplierInvoices.status, ["approved", "paid"]))),
    db.select({ id: expenses.id, what: expenses.what, paidTo: expenses.paidTo, on: expenses.spentOn, net: expenses.netFils, vat: expenses.vatFils }).from(expenses).where(and(eq(expenses.studioId, studioId), eq(expenses.status, "approved"), eq(expenses.ownPocket, false))),
  ]);
  // A credit after the payment went back by itself, so what came in was more than what is left.
  const later = new Map<string, number>();
  for (const { c } of backs) later.set(c.paymentId, (later.get(c.paymentId) ?? 0) + c.netFils + c.vatFils);
  return [
    ...ins.map(({ p, who }): Paper => ({ kind: "client", id: p.id, no: p.invoiceNo, who: p.billTo?.name || who, fils: leftOf(p) + (later.get(p.id) ?? 0), from: p.invoicedOn!, settledOn: p.paidOn, ref: p.paymentRef })),
    ...backs.map(({ c, who }): Paper => ({ kind: "refund", id: c.id, no: c.number, who, fils: -(c.netFils + c.vatFils), from: c.madeOn, settledOn: c.refundedOn, ref: c.refundRef })),
    ...bills.map(({ b, who, po }): Paper => ({ kind: "bill", id: b.id, no: b.invoiceNo, who, fils: -(b.netFils + b.vatFils), from: b.invoicedOn, settledOn: b.paidOn, ref: b.paymentRef ?? po })),
    ...spent.map((e): Paper => ({ kind: "expense", id: e.id, no: null, who: e.paidTo ? `${e.what}, ${e.paidTo}` : e.what, fils: -(e.net + e.vat), from: e.on, settledOn: e.on, ref: null })),
  ].filter((p) => p.fils);
}
const open = and(isNull(bankLines.paidId), isNull(bankLines.label));
const usedOf = async (studioId: string) => new Set((await db.select({ id: bankLines.paidId }).from(bankLines).where(and(eq(bankLines.studioId, studioId), isNotNull(bankLines.paidId)))).map((r) => r.id!));

/** Keeps the lines, and ties those to what was marked as paid already when nothing else fits. Nothing is marked as paid here. */
export async function addStatement(actor: Actor, lines: BankLine[]) {
  need(actor, "manage_money");
  if (!lines.length) fail("There is nothing in this statement");
  if (lines.length > MOST_LINES) fail(`Add up to ${MOST_LINES} lines at a time`);
  const D = today();
  for (const l of lines) if (!isDay(l.day) || l.day > D || l.day < "2000-01-01" || !Number.isSafeInteger(l.fils) || !l.fils || !l.text || l.text.length > 300) fail("One of the lines can't be right. Check the dates in the file.");
  const seen = new Map<string, number>();
  const rows = lines.map((l) => {
    const same = `${l.day}|${l.fils}|${l.text.toUpperCase().replace(/\s+/g, "")}`, n = seen.get(same) ?? 0;
    seen.set(same, n + 1);
    return { ...l, studioId: actor.studioId, key: createHash("sha256").update(`${same}|${n}`).digest("hex") };
  });
  let added = 0;
  for (let i = 0; i < rows.length; i += 500) added += (await db.insert(bankLines).values(rows.slice(i, i + 500)).onConflictDoNothing().returning({ id: bankLines.id })).length;
  const [papers, used, todo] = await Promise.all([papersOf(actor.studioId), usedOf(actor.studioId), db.select().from(bankLines).where(and(eq(bankLines.studioId, actor.studioId), open)).orderBy(bankLines.day)]);
  let tied = 0;
  for (const line of todo) {
    const m = match(line, papers.filter((p) => !used.has(p.id)));
    if (!m.sure) continue;
    const [p] = m.options;
    used.add(p.id);
    if (await claim(actor, line.id, p.kind, p.id)) tied++;
  }
  return { added, known: rows.length - added, tied };
}
/** One line for one paper. False when either was taken in the meantime. */
async function claim(actor: Actor, lineId: string, paidKind: PaidKind, paidId: string) {
  try {
    return (await db.update(bankLines).set({ paidKind, paidId, doneBy: actor.name }).where(and(eq(bankLines.id, lineId), eq(bankLines.studioId, actor.studioId), open)).returning({ id: bankLines.id })).length > 0;
  } catch (e) {
    if ([e, (e as Error).cause].some((x) => (x as { code?: string } | undefined)?.code === "23505")) return false;
    throw e;
  }
}
/** A person says what the line paid. If that is still open, it is marked as paid on the bank's day. */
export async function tie(actor: Actor, lineId: string, kind: PaidKind, paperId: string) {
  need(actor, "manage_money");
  const [line] = isId(lineId) ? await db.select().from(bankLines).where(and(eq(bankLines.id, lineId), eq(bankLines.studioId, actor.studioId))) : [];
  if (!line) fail("This line is gone. Reload the page.");
  const p = (await papersOf(actor.studioId)).find((x) => x.kind === kind && x.id === paperId);
  if (!p) fail("This can't be paid any more. Reload the page.");
  if (p.fils !== line.fils) fail("The amounts are not the same any more. Reload the page.");
  if (!(await claim(actor, lineId, kind, paperId))) fail("Someone sorted this out already. Reload the page.");
  if (p.settledOn) return p;
  const ref = line.text.slice(0, 100);
  try {
    if (kind === "client") await receivePayment(actor, paperId, { paidOn: line.day, paymentRef: ref });
    else if (kind === "bill") await payInvoice(actor, paperId, { paidOn: line.day, paymentRef: ref });
    else await sendBack(actor, paperId, { on: line.day, ref });
  } catch (e) {
    await untie(actor, lineId);
    throw e;
  }
  return p;
}
export async function nameLine(actor: Actor, lineId: string, label: string) {
  need(actor, "manage_money");
  if (!Object.hasOwn(LABELS, label)) fail("Choose what it was");
  const [ok] = isId(lineId) ? await db.update(bankLines).set({ label: label as Label, doneBy: actor.name }).where(and(eq(bankLines.id, lineId), eq(bankLines.studioId, actor.studioId), open)).returning({ id: bankLines.id }) : [];
  if (!ok) fail("Someone sorted this out already. Reload the page.");
}
/** The line goes back to the list. What was marked as paid stays paid. */
export async function untie(actor: Actor, lineId: string) {
  need(actor, "manage_money");
  if (isId(lineId)) await db.update(bankLines).set({ paidKind: null, paidId: null, label: null, doneBy: null }).where(and(eq(bankLines.id, lineId), eq(bankLines.studioId, actor.studioId)));
}
/** For a wrong file. Lines that were sorted out stay. */
export async function dropOpen(actor: Actor) {
  need(actor, "manage_money");
  return (await db.delete(bankLines).where(and(eq(bankLines.studioId, actor.studioId), open)).returning({ id: bankLines.id })).length;
}

const SHOWN = 100;
export async function bankOf(studioId: string) {
  const [papers, used, todo, done, [span]] = await Promise.all([
    papersOf(studioId), usedOf(studioId),
    db.select().from(bankLines).where(and(eq(bankLines.studioId, studioId), open)).orderBy(desc(bankLines.day), bankLines.id),
    db.select().from(bankLines).where(and(eq(bankLines.studioId, studioId), sql`not (${open})`)).orderBy(desc(bankLines.day), bankLines.id).limit(SHOWN),
    db.select({ from: sql<string | null>`min(${bankLines.day})::text`, to: sql<string | null>`max(${bankLines.day})::text`, all: sql<number>`count(*)::int` }).from(bankLines).where(eq(bankLines.studioId, studioId)),
  ]);
  const free = papers.filter((p) => !used.has(p.id)), byId = new Map(papers.map((p) => [p.id, p]));
  return {
    ...span, open: todo.length,
    todo: todo.slice(0, SHOWN).map((l) => ({ ...l, ...match(l, free) })),
    done: done.map((l) => ({ ...l, paper: l.paidId ? (byId.get(l.paidId) ?? null) : null })),
    sorted: span.all - todo.length,
    /** Said to be paid in the days the statements cover, and no line shows it. The last days may still be on their way. */
    unseen: span.from && span.to ? free.filter((p) => p.settledOn && p.settledOn >= span.from! && p.settledOn <= addDays(span.to!, -4)).sort((a, b) => b.settledOn!.localeCompare(a.settledOn!)) : [],
  };
}
