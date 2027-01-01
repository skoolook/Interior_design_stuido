import "server-only";
import { createHash } from "node:crypto";
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { bankLines, bankTies, clientPayments, clientReceipts, clients, creditNotes, expenses, leads, purchaseOrders, supplierInvoices, suppliers } from "@/db/schema";
import { LABELS, MOST_LINES, match, partOf, together, type BankLine, type Label, type PaidKind, type Paper } from "./bank";
import { receiveIn } from "./client-money";
import { sendBackIn } from "./credit-service";
import { leftOf } from "./owing";
import { addDays, isDay, isId, money, today } from "./procurement";
import { fail, need, payIn, type Actor } from "./procurement-service";

/** Everything that money moved for, or still has to. */
async function papersOf(studioId: string): Promise<Paper[]> {
  const [ins, backs, bills, spent, parts] = await Promise.all([
    db.select({ p: clientPayments, who: clients.name }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(eq(clientPayments.studioId, studioId), isNotNull(clientPayments.invoicedOn))),
    db.select({ c: creditNotes, who: clients.name }).from(creditNotes).innerJoin(leads, eq(leads.id, creditNotes.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(eq(creditNotes.studioId, studioId), eq(creditNotes.refund, true))),
    db.select({ b: supplierInvoices, who: suppliers.name, po: purchaseOrders.number }).from(supplierInvoices).innerJoin(suppliers, eq(suppliers.id, supplierInvoices.supplierId)).innerJoin(purchaseOrders, eq(purchaseOrders.id, supplierInvoices.poId)).where(and(eq(supplierInvoices.studioId, studioId), inArray(supplierInvoices.status, ["approved", "paid"]))),
    db.select({ id: expenses.id, what: expenses.what, paidTo: expenses.paidTo, on: expenses.spentOn, net: expenses.netFils, vat: expenses.vatFils }).from(expenses).where(and(eq(expenses.studioId, studioId), eq(expenses.status, "approved"), eq(expenses.ownPocket, false))),
    db.select({ r: clientReceipts, no: clientPayments.invoiceNo, billTo: clientPayments.billTo, who: clients.name }).from(clientReceipts).innerJoin(clientPayments, eq(clientPayments.id, clientReceipts.paymentId)).innerJoin(leads, eq(leads.id, clientReceipts.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).where(eq(clientReceipts.studioId, studioId)),
  ]);
  // A credit after the payment went back by itself, so what came in was more than what is left.
  const later = new Map<string, number>();
  for (const { c } of backs) later.set(c.paymentId, (later.get(c.paymentId) ?? 0) + c.netFils + c.vatFils);
  return [
    ...ins.map(({ p, who }): Paper => ({ kind: "client", id: p.id, no: p.invoiceNo, who: p.billTo?.name || who, fils: leftOf(p) + (later.get(p.id) ?? 0) - p.receivedFils, from: p.invoicedOn!, settledOn: p.paidOn, ref: p.paymentRef })),
    ...parts.map(({ r, no, billTo, who }): Paper => ({ kind: "part", id: r.id, no, who: billTo?.name || who, fils: r.fils, from: r.receivedOn, settledOn: r.receivedOn, ref: r.ref })),
    ...backs.map(({ c, who }): Paper => ({ kind: "refund", id: c.id, no: c.number, who, fils: -(c.netFils + c.vatFils), from: c.madeOn, settledOn: c.refundedOn, ref: c.refundRef })),
    ...bills.map(({ b, who, po }): Paper => ({ kind: "bill", id: b.id, no: b.invoiceNo, who, fils: -(b.netFils + b.vatFils), from: b.invoicedOn, settledOn: b.paidOn, ref: b.paymentRef ?? po })),
    ...spent.map((e): Paper => ({ kind: "expense", id: e.id, no: null, who: e.paidTo ? `${e.what}, ${e.paidTo}` : e.what, fils: -(e.net + e.vat), from: e.on, settledOn: e.on, ref: null })),
  ].filter((p) => p.fils);
}
const open = and(isNull(bankLines.label), sql`not exists (select 1 from ${bankTies} t where t.line_id = ${bankLines.id})`);
const tiesOf = (studioId: string) => db.select().from(bankTies).where(eq(bankTies.studioId, studioId));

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
  const [papers, ties, todo] = await Promise.all([papersOf(actor.studioId), tiesOf(actor.studioId), db.select().from(bankLines).where(and(eq(bankLines.studioId, actor.studioId), open)).orderBy(bankLines.day)]);
  const used = new Set(ties.map((t) => t.paidId));
  let tied = 0;
  for (const line of todo) {
    const m = match(line, papers.filter((p) => !used.has(p.id)));
    if (!m.sure) continue;
    const [p] = m.options;
    used.add(p.id);
    if (await claim(actor, line, [p])) tied++;
  }
  return { added, known: rows.length - added, tied };
}
const taken = (e: unknown) => [e, (e as Error)?.cause].some((x) => (x as { code?: string } | undefined)?.code === "23505");
/** Ties the line to its papers and marks the open ones as paid, all of it or nothing. False when a line or a paper was taken in the meantime. */
async function claim(actor: Actor, line: { id: string; day: string; text: string }, papers: Paper[]) {
  try {
    return await db.transaction(async (tx) => {
      const [mine] = await tx.select({ id: bankLines.id }).from(bankLines).where(and(eq(bankLines.id, line.id), eq(bankLines.studioId, actor.studioId))).for("update");
      const [free] = mine ? await tx.select({ id: bankLines.id }).from(bankLines).where(and(eq(bankLines.id, line.id), open)) : [];
      if (!free) return false;
      await tx.insert(bankTies).values(papers.map((p) => ({ studioId: actor.studioId, lineId: line.id, paidKind: p.kind, paidId: p.id })));
      await tx.update(bankLines).set({ doneBy: actor.name }).where(eq(bankLines.id, line.id));
      const ref = line.text.slice(0, 100);
      for (const p of papers.filter((x) => !x.settledOn).sort((a, b) => a.id.localeCompare(b.id))) {
        if (p.kind === "client") await receiveIn(tx, actor, p.id, { paidOn: line.day, paymentRef: ref });
        else if (p.kind === "bill") await payIn(tx, actor, p.id, { paidOn: line.day, paymentRef: ref });
        else await sendBackIn(tx, actor, p.id, { on: line.day, ref });
      }
      return true;
    });
  } catch (e) {
    if (taken(e)) return false;
    throw e;
  }
}
/** A person says what the line paid. What is still open is marked as paid on the bank's day. */
export async function tie(actor: Actor, lineId: string, picks: { kind: PaidKind; id: string }[]) {
  need(actor, "manage_money");
  const [line] = isId(lineId) ? await db.select().from(bankLines).where(and(eq(bankLines.id, lineId), eq(bankLines.studioId, actor.studioId))) : [];
  if (!line) fail("This line is gone. Reload the page.");
  if (!picks.length) fail("Tick what it paid");
  if (picks.length > 40 || new Set(picks.map((x) => x.id)).size !== picks.length) fail("Something went wrong. Reload the page and try again.");
  const all = await papersOf(actor.studioId);
  const papers = picks.map((x) => all.find((p) => p.kind === x.kind && p.id === x.id) ?? fail("This can't be paid any more. Reload the page."));
  const off = papers.reduce((n, p) => n + p.fils, 0) - line.fils;
  if (off) fail(`This comes to ${money(Math.abs(off))} ${Math.sign(off) === Math.sign(line.fils) ? "more" : "less"} than this line`);
  if (!(await claim(actor, line, papers))) fail("Someone sorted this out already. Reload the page.");
  return papers;
}
/** The line paid a part of an invoice. The rest stays open. */
export async function tiePart(actor: Actor, lineId: string, paymentId: string) {
  need(actor, "manage_money");
  if (!isId(lineId) || !isId(paymentId)) fail("Something went wrong. Reload the page and try again.");
  await db.transaction(async (tx) => {
    const [line] = await tx.select().from(bankLines).where(and(eq(bankLines.id, lineId), eq(bankLines.studioId, actor.studioId))).for("update");
    const [free] = line ? await tx.select({ id: bankLines.id }).from(bankLines).where(and(eq(bankLines.id, lineId), open)) : [];
    if (!free) fail("Someone sorted this out already. Reload the page.");
    if (line.fils <= 0) fail("This is money that went out");
    const part = await receiveIn(tx, actor, paymentId, { paidOn: line.day, paymentRef: line.text.slice(0, 100), fils: line.fils });
    // Paid down to exactly this in the meantime: then it is the whole rest.
    await tx.insert(bankTies).values({ studioId: actor.studioId, lineId, paidKind: part ? "part" : "client", paidId: part ?? paymentId });
    await tx.update(bankLines).set({ doneBy: actor.name }).where(eq(bankLines.id, lineId));
  });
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
  if (!isId(lineId)) return;
  await db.transaction(async (tx) => {
    const [mine] = await tx.update(bankLines).set({ label: null, doneBy: null }).where(and(eq(bankLines.id, lineId), eq(bankLines.studioId, actor.studioId))).returning({ id: bankLines.id });
    if (mine) await tx.delete(bankTies).where(eq(bankTies.lineId, mine.id));
  });
}
/** For a wrong file. Lines that were sorted out stay. */
export async function dropOpen(actor: Actor) {
  need(actor, "manage_money");
  return (await db.delete(bankLines).where(and(eq(bankLines.studioId, actor.studioId), open)).returning({ id: bankLines.id })).length;
}

const SHOWN = 100;
export async function bankOf(studioId: string) {
  const [papers, ties, todo, done, [span]] = await Promise.all([
    papersOf(studioId), tiesOf(studioId),
    db.select().from(bankLines).where(and(eq(bankLines.studioId, studioId), open)).orderBy(desc(bankLines.day), bankLines.id),
    db.select().from(bankLines).where(and(eq(bankLines.studioId, studioId), sql`not (${open})`)).orderBy(desc(bankLines.day), bankLines.id).limit(SHOWN),
    db.select({ from: sql<string | null>`min(${bankLines.day})::text`, to: sql<string | null>`max(${bankLines.day})::text`, all: sql<number>`count(*)::int` }).from(bankLines).where(eq(bankLines.studioId, studioId)),
  ]);
  const used = new Set(ties.map((t) => t.paidId)), free = papers.filter((p) => !used.has(p.id)), byId = new Map(papers.map((p) => [p.id, p]));
  const owed = free.filter((p) => !p.settledOn).sort((a, b) => a.who.localeCompare(b.who) || a.from.localeCompare(b.from));
  return {
    ...span, open: todo.length,
    todo: todo.slice(0, SHOWN).map((l) => {
      const m = match(l, free), parts = owed.filter((p) => Math.sign(p.fils) === Math.sign(l.fils) && Math.abs(p.fils) < Math.abs(l.fils));
      return { ...l, ...m, several: m.options.length ? null : together(l, free), partOf: m.options.length ? [] : partOf(l, owed), /** To tick by hand, when together they could reach the amount. */ parts: Math.abs(parts.reduce((n, p) => n + p.fils, 0)) >= Math.abs(l.fils) ? parts.slice(0, 40) : [] };
    }),
    done: done.map((l) => ({ ...l, papers: ties.filter((t) => t.lineId === l.id).map((t) => byId.get(t.paidId) ?? null) })),
    sorted: span.all - todo.length,
    /** Said to be paid in the days the statements cover, and no line shows it. The last days may still be on their way. */
    unseen: span.from && span.to ? free.filter((p) => p.settledOn && p.settledOn >= span.from! && p.settledOn <= addDays(span.to!, -4)).sort((a, b) => b.settledOn!.localeCompare(a.settledOn!)) : [],
  };
}
