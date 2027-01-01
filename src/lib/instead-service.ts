/**
 * Something else was delivered than the client approved. Site sets it aside at the check-in, so it isn't counted, fitted
 * or paid for. A buyer sends it back or asks the client, and the client's yes books it in.
 */
import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { jobQuestions, leads, memberships, poLines, purchaseOrders, receiptLines, receipts, sitePhotos, suppliers, tasks, type InsteadOutcome, type Role } from "@/db/schema";
import { DOES } from "./automations";
import { make, pick } from "./automation-service";
import { isId, qtyText, roundQty, today } from "./procurement";
import { acceptedByLine, approvedOf, fail, lockPo, need, record, recordReceipt, type Actor, type ReceiptInput, type SetAside, type Tx } from "./procurement-service";
import type { Sent } from "./once";
import { notify } from "./studio-service";

const at = (receiptId: string, lineId: string) => and(eq(receiptLines.receiptId, receiptId), eq(receiptLines.poLineId, lineId));
const keyOf = (receiptId: string, lineId: string) => `instead:${receiptId}:${lineId}`;
const hrefOf = (poId: string) => `/procurement/orders/${poId}#aside`;

/** A delivery is checked in. When something else came, whoever buys has to decide the same day. */
export async function checkIn(actor: Actor, poId: string, input: ReceiptInput, /** Lines somebody compared with what the client approved. */ compared: string[], sent?: Sent | null) {
  const lines = isId(poId) ? await db.select({ id: poLines.id, itemId: poLines.itemId, name: poLines.name }).from(poLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId)).where(and(eq(poLines.poId, poId), eq(purchaseOrders.studioId, actor.studioId))) : [];
  const yes = await approvedOf(db, lines.map((l) => l.itemId));
  const missed = lines.find((l) => yes.has(l.itemId) && (input.lines[l.id]?.accepted ?? 0) > 0 && !compared.includes(l.id));
  if (missed) fail(`Compare ${missed.name} with what the client approved, and say if it is the same`);
  return recordReceipt(actor, poId, input, sent, async (tx, what) => {
    for (const l of what.lines) await toDecide(tx, actor.studioId, what, l);
    const design = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), inArray(memberships.role, ["project_manager", "designer"] as Role[])));
    await notify(tx, actor.studioId, design.map((d) => d.id), actor.userId, { title: `Not what the client approved: ${what.lines.map((l) => l.name).join(", ")}`.slice(0, 200), detail: `${what.lines.map((l) => l.instead).join(", ")} came. It is set aside.`.slice(0, 200), href: hrefOf(poId) });
  });
}
async function toDecide(tx: Tx, studioId: string, what: Pick<SetAside, "receiptId" | "leadId" | "number">, l: SetAside["lines"][number]) {
  await make(tx, studioId, { key: keyOf(what.receiptId, l.id), again: true, to: await pick(tx, studioId, DOES.buy), title: `Something else was delivered: ${l.name}`.slice(0, 200), note: `${what.number}: ${l.instead} came. Send it back, or ask the client on the order's page. Nobody should fit it before that.`.slice(0, 500), due: today(), leadId: what.leadId });
}

export async function findAside(tx: Tx, studioId: string, receiptId: string, lineId: string) {
  const [x] = isId(receiptId) && isId(lineId) ? await tx.select({ poId: receipts.poId, number: receipts.number, leadId: purchaseOrders.leadId }).from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).innerJoin(purchaseOrders, eq(purchaseOrders.id, receipts.poId)).where(and(at(receiptId, lineId), eq(receipts.studioId, studioId))) : [];
  return x ?? fail("Delivery not found");
}
/** Goods nobody has decided on yet, with their order locked. */
export async function lockAside(tx: Tx, studioId: string, receiptId: string, lineId: string) {
  const ref = await findAside(tx, studioId, receiptId, lineId);
  const { po } = await lockPo(tx, studioId, ref.poId);
  const [row] = await tx.select({ got: receiptLines, line: poLines }).from(receiptLines).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId)).where(at(receiptId, lineId));
  if (!row?.got.instead || row.got.outcome) fail("Someone already decided this. Reload the page.");
  return { ...row, po, number: ref.number };
}
export const setAside = (tx: Tx, receiptId: string, lineId: string, to: { outcome: InsteadOutcome | null; questionId?: string | null; settledOn?: string; accepted?: number; rejected?: number }) => tx.update(receiptLines).set(to).where(at(receiptId, lineId));
export const settleAside = (tx: Tx, studioId: string, receiptId: string, lineId: string) => tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), eq(tasks.autoKey, keyOf(receiptId, lineId))));

/** Back to the supplier. The right one is still due, and the truck and gate pass out follow by themselves. */
export async function sendBack(actor: Actor, receiptId: string, lineId: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { got, line, po } = await lockAside(tx, actor.studioId, receiptId, lineId);
    await setAside(tx, receiptId, lineId, { outcome: "back", settledOn: today() });
    await settleAside(tx, actor.studioId, receiptId, lineId);
    await record(tx, actor, { leadId: po.leadId, poId: po.id }, `Sending back ${qtyText(got.rejected, line.unit)} ${got.instead}. ${line.name} is still due on ${po.number}`);
  });
}

const askedAbout = async (tx: Tx, questionId: string) =>
  (await tx.select({ got: receiptLines, line: poLines, poId: receipts.poId, number: receipts.number, studioId: receipts.studioId }).from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId)).where(and(eq(receiptLines.questionId, questionId), eq(receiptLines.outcome, "asked"))))[0];

/** The client answered. A yes books in what is still due. Gives back what they took, in words, or null when the question wasn't about a delivery. */
export async function onAnswered(tx: Tx, by: { studioId: string; name: string }, q: { id: string }, yes: boolean): Promise<string | null> {
  const x = await askedAbout(tx, q.id);
  if (!x) return null;
  const { po } = await lockPo(tx, by.studioId, x.poId);
  const due = Math.max(0, roundQty(x.line.quantity - ((await acceptedByLine(tx, [po.id])).get(x.line.id) ?? 0)));
  const take = yes ? Math.min(due, x.got.rejected) : 0;
  const back = roundQty(x.got.rejected - take);
  await setAside(tx, x.got.receiptId, x.line.id, { outcome: yes ? "taken" : "back", settledOn: today(), accepted: roundQty(x.got.accepted + take), rejected: back });
  // What they took waits in the store, also when the rest has gone to site.
  if (yes && take > 0) await tx.update(receipts).set({ sentOn: null }).where(and(eq(receipts.id, x.got.receiptId), receipts.inStore));
  await record(tx, by, { leadId: po.leadId, poId: po.id }, yes ? `The client takes ${x.got.instead} in place of ${x.line.name}. Booked in ${qtyText(take, x.line.unit)} on ${po.number}${back ? `; ${qtyText(back, x.line.unit)} goes back` : ""}` : `The client doesn't want ${x.got.instead}. It goes back, and ${x.line.name} is still due on ${po.number}`);
  const buyers = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, by.studioId), inArray(memberships.role, ["buyer", "surveyor"] as Role[])));
  await notify(tx, by.studioId, [po.createdById, ...buyers.map((b) => b.id)], null, { title: yes ? `The client takes ${x.got.instead}` : `Send back ${x.got.instead}`, detail: yes ? "It can be used now." : `${x.line.name} is still due on ${po.number}`, href: `/procurement/orders/${po.id}` });
  return x.got.instead;
}
/** The question was taken back: someone has to decide again. */
export async function onTakenBack(tx: Tx, studioId: string, questionId: string) {
  const x = await askedAbout(tx, questionId);
  if (!x) return;
  const { po } = await lockPo(tx, studioId, x.poId);
  await setAside(tx, x.got.receiptId, x.line.id, { outcome: null, questionId: null });
  await toDecide(tx, studioId, { receiptId: x.got.receiptId, leadId: po.leadId, number: x.number }, { id: x.line.id, name: x.line.name, instead: x.got.instead! });
}

/** What the client said yes to, per order line, with a picture: shown to whoever checks the delivery in. No prices, no names. */
export async function approvedForLines(lines: { id: string; itemId: string }[]) {
  const yes = await approvedOf(db, lines.map((l) => l.itemId));
  const ids = [...yes.values()].map((q) => q.id);
  const photos = ids.length ? await db.selectDistinctOn([sitePhotos.questionId], { id: sitePhotos.id, questionId: sitePhotos.questionId }).from(sitePhotos).where(inArray(sitePhotos.questionId, ids)).orderBy(sitePhotos.questionId, sitePhotos.createdAt) : [];
  return Object.fromEntries(lines.flatMap((l) => { const q = yes.get(l.itemId); return q ? [[l.id, { title: q.title, detail: q.detail, on: today(q.decidedAt!), photo: photos.find((p) => p.questionId === q.id)?.id ?? null }]] : []; }));
}

/** Goods set aside anywhere in the studio, for the lists of what waits. */
export const asideNow = (studioId: string) =>
  db.select({ receiptId: receiptLines.receiptId, lineId: receiptLines.poLineId, name: poLines.name, instead: receiptLines.instead, outcome: receiptLines.outcome, poId: purchaseOrders.id, number: purchaseOrders.number, supplier: suppliers.name, job: leads.title, dueOn: jobQuestions.dueOn })
    .from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).innerJoin(poLines, eq(poLines.id, receiptLines.poLineId)).innerJoin(purchaseOrders, eq(purchaseOrders.id, receipts.poId)).innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).innerJoin(leads, eq(leads.id, purchaseOrders.leadId)).leftJoin(jobQuestions, eq(jobQuestions.id, receiptLines.questionId))
    .where(and(eq(receipts.studioId, studioId), sql`${receiptLines.instead} is not null and (${receiptLines.outcome} is null or ${receiptLines.outcome} = 'asked')`)).orderBy(desc(receipts.createdAt)).limit(20);
