import "server-only";
import { and, desc, eq, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { expenses, leads, memberships, studios, users } from "@/db/schema";
import { isTheirs } from "./leads";
import type { StudioContext } from "./auth";
import { KINDS, isKind, splitVat, twin } from "./expenses";
import { MAX_FILE_BYTES, sniffType } from "./files";
import type { LedgerBill } from "./ledger";
import { first, type Sent } from "./once";
import { addDays, dayText, money, today } from "./procurement";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { notify } from "./studio-service";

/**
 * What people pay for themselves or in cash. Anyone notes it, with a photo of the receipt.
 * Someone who may approve spending says yes; the accountant pays back what came out of a person's own pocket.
 * It counts in the job's profit from the day it is noted, because the money is gone either way.
 */
export type ExpenseInput = { leadId: string | null; kind: string; what: string; paidTo: string | null; spentOn: string; grossFils: number; taxInvoice: boolean; ownPocket: boolean; receipt: Buffer | null };

function typeOf(receipt: Buffer | null) {
  if (!receipt) return null;
  if (receipt.length > MAX_FILE_BYTES) fail("The receipt can be up to 5 MB");
  return sniffType(receipt) ?? fail("Add the receipt as a photo or a PDF");
}
const seesAll = (a: Pick<Actor, "role">) => can(a.role, "approve_spend") || can(a.role, "manage_money");
const approvers = async (tx: Tx, studioId: string) => (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, ["owner", "sales_manager"])))).map((m) => m.id);
const accountants = async (tx: Tx, studioId: string) => {
  const all = await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, ["accountant", "owner"])));
  const own = all.filter((m) => m.role === "accountant");
  return (own.length ? own : all).map((m) => m.id);
};

export async function addExpense(actor: Actor, i: ExpenseInput, sent?: Sent | null) {
  if (actor.role === "partner") fail("Your role can't do that");
  if (!isKind(i.kind)) fail("Choose what it was for");
  if (!Number.isInteger(i.grossFils) || i.grossFils < 1) fail("Enter what you paid");
  if (i.spentOn > today()) fail("The day can't be in the future");
  if (i.spentOn < addDays(today(), -365)) fail("That is more than a year ago. Check the day.");
  if (i.taxInvoice && !i.receipt) fail("Add a photo of the tax invoice, so the VAT can be claimed");
  const receiptType = typeOf(i.receipt);
  // Nobody stands above the owner to ask.
  const own = actor.role === "owner";
  return db.transaction(async (tx) => {
    if (!(await first(tx, actor, sent))) return null;
    let job: string | null = null;
    if (i.leadId) {
      const [l] = await tx.select({ title: leads.title, ownerId: leads.ownerId, createdById: leads.createdById }).from(leads).where(and(eq(leads.id, i.leadId), eq(leads.studioId, actor.studioId)));
      if (!l || !(can(actor.role, "view_procurement") || can(actor.role, "view_all_leads") || isTheirs(actor, l))) fail("Job not found");
      job = l.title;
    }
    const [e] = await tx.insert(expenses).values({
      studioId: actor.studioId, leadId: i.leadId, byId: actor.userId, kind: i.kind, what: i.what, paidTo: i.paidTo, spentOn: i.spentOn, ...splitVat(i.grossFils, i.taxInvoice), ownPocket: i.ownPocket,
      receipt: i.receipt, receiptType, ...(own && { status: "approved", decidedById: actor.userId }),
    }).returning({ id: expenses.id });
    if (!own) await notify(tx, actor.studioId, await approvers(tx, actor.studioId), actor.userId, { title: `${actor.name} spent ${money(i.grossFils)}`, detail: `${i.what}, ${job ?? "for the office"}. It needs your yes.`, href: `/spending?at=${e.id}#${e.id}` });
    return e.id;
  });
}

const lock = async (tx: Tx, actor: Actor, id: string) => (await tx.select().from(expenses).where(and(eq(expenses.id, id), eq(expenses.studioId, actor.studioId))).for("update"))[0] ?? fail("This is no longer there. Reload the page.");

/** The photo comes later than the note, most of the time. */
export async function addReceipt(actor: Actor, id: string, receipt: Buffer, taxInvoice: boolean) {
  const receiptType = typeOf(receipt);
  await db.transaction(async (tx) => {
    const e = await lock(tx, actor, id);
    if (e.byId !== actor.userId && !can(actor.role, "manage_money")) fail("Only the person who paid can add the receipt");
    if (e.receiptType && e.status !== "pending") fail("It has its receipt already");
    // What was approved stays as it was approved: only the VAT inside the same total can still change.
    await tx.update(expenses).set({ receipt, receiptType, ...splitVat(e.netFils + e.vatFils, taxInvoice) }).where(eq(expenses.id, id));
  });
}
export async function removeExpense(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const e = await lock(tx, actor, id);
    if (e.byId !== actor.userId) fail("Only the person who noted it can take it off");
    if (e.status === "approved" && (actor.role !== "owner" || e.repaidOn)) fail("It has been approved already");
    await tx.delete(expenses).where(eq(expenses.id, id));
  });
}
export async function decideExpense(actor: Actor, id: string, yes: boolean, reason: string | null) {
  need(actor, "approve_spend");
  if (!yes && !reason) fail("Say why, so they can put it right");
  await db.transaction(async (tx) => {
    const e = await lock(tx, actor, id);
    if (e.status !== "pending") fail("Someone has decided on this already");
    if (e.byId === actor.userId && actor.role !== "owner") fail("Someone else has to approve what you spent yourself");
    await tx.update(expenses).set({ status: yes ? "approved" : "rejected", reason: yes ? null : reason, decidedById: actor.userId }).where(eq(expenses.id, id));
    const total = money(e.netFils + e.vatFils);
    await notify(tx, actor.studioId, [e.byId], actor.userId, { title: yes ? `Approved: ${total} for ${e.what}` : `Not approved: ${total} for ${e.what}`, detail: yes ? (e.ownPocket ? "You get it back from the accountant." : undefined) : reason!, href: "/spending" });
    if (yes && e.ownPocket) await notify(tx, actor.studioId, (await accountants(tx, actor.studioId)).filter((x) => x !== e.byId), actor.userId, { title: `Pay back ${total}`, detail: e.what, href: "/spending" });
  });
}
/** Everything one person is owed, in one go. The amount seen is the amount paid. */
export async function repay(actor: Actor, byId: string, fils: number, on: string) {
  need(actor, "manage_money");
  if (on > today()) fail("The day can't be in the future");
  await db.transaction(async (tx) => {
    const due = await tx.select({ id: expenses.id, gross: sql<string>`${expenses.netFils} + ${expenses.vatFils}`, spentOn: expenses.spentOn }).from(expenses).where(and(eq(expenses.studioId, actor.studioId), eq(expenses.byId, byId), eq(expenses.status, "approved"), eq(expenses.ownPocket, true), isNull(expenses.repaidOn))).for("update");
    if (!due.length || due.reduce((s, d) => s + Number(d.gross), 0) !== fils) fail("The amount has changed. Reload the page.");
    if (due.some((d) => d.spentOn > on)) fail("That is before the money was spent");
    await tx.update(expenses).set({ repaidOn: on }).where(inArray(expenses.id, due.map((d) => d.id)));
    await notify(tx, actor.studioId, [byId], actor.userId, { title: `Paid back to you: ${money(fils)}`, detail: `On ${dayText(on)}`, href: "/spending" });
  });
}

// Reading ----------------------------------------------------------------------------------------------------

const row = {
  id: expenses.id, leadId: expenses.leadId, job: leads.title, byId: expenses.byId, by: users.name, kind: expenses.kind, what: expenses.what, paidTo: expenses.paidTo, spentOn: expenses.spentOn, netFils: expenses.netFils, vatFils: expenses.vatFils,
  grossFils: sql<number>`(${expenses.netFils} + ${expenses.vatFils})`.mapWith(Number), ownPocket: expenses.ownPocket, status: expenses.status, reason: expenses.reason, repaidOn: expenses.repaidOn, hasReceipt: sql<boolean>`${expenses.receiptType} is not null`,
};
const read = () => db.select(row).from(expenses).leftJoin(leads, eq(leads.id, expenses.leadId)).leftJoin(users, eq(users.id, expenses.byId));
export type ExpenseRow = Awaited<ReturnType<typeof listExpenses>>["rows"][number];

const KEEP = 180;
/** Your own, or everyone's for those who approve and pay. Whatever is still open is there however old it is. */
export async function listExpenses(ctx: StudioContext) {
  const me = ctx.user.id, all = seesAll(ctx);
  if (ctx.role === "partner") return { rows: [], owed: [], all };
  const open = or(eq(expenses.status, "pending"), and(eq(expenses.status, "approved"), eq(expenses.ownPocket, true), isNull(expenses.repaidOn)));
  const rows = await read().where(and(eq(expenses.studioId, ctx.studio.id), all ? undefined : eq(expenses.byId, me), or(open, gte(expenses.spentOn, addDays(today(), -KEEP))))).orderBy(desc(expenses.spentOn), desc(expenses.createdAt)).limit(1000);
  const out = rows.map((e) => { const t = e.status === "pending" ? twin(e, rows) : null; return { ...e, warn: t ? `The same amount is there from ${t.by === e.by ? "the same person" : (t.by ?? "someone")}, ${dayText(t.spentOn)}: ${t.what}.` : null }; });
  const due = Map.groupBy(out.filter((e) => e.status === "approved" && e.ownPocket && !e.repaidOn && e.byId), (e) => e.byId!);
  return { rows: out, owed: [...due].map(([id, l]) => ({ id, name: l[0].by!, fils: l.reduce((s, e) => s + e.grossFils, 0), n: l.length })).sort((a, b) => b.fils - a.fils), all };
}
/** What this person may say yes to now. */
export async function toDecide(ctx: StudioContext) {
  if (!can(ctx.role, "approve_spend")) return [];
  return (await listExpenses(ctx)).rows.filter((e) => e.status === "pending" && (e.byId !== ctx.user.id || ctx.role === "owner"));
}
export async function receiptOf(userId: string, id: string) {
  const [e] = await db.select({ data: expenses.receipt, type: expenses.receiptType, byId: expenses.byId, role: memberships.role }).from(expenses).innerJoin(memberships, and(eq(memberships.studioId, expenses.studioId), eq(memberships.userId, userId))).where(and(eq(expenses.id, id), isNotNull(expenses.receipt)));
  return e && (e.byId === userId || seesAll(e)) ? { data: e.data!, type: e.type! } : null;
}
/** For the forecast of each job. What was turned down doesn't count. */
export async function spentByJob(studioId: string) {
  const rows = await db.select({ leadId: expenses.leadId, materials: sql<string>`coalesce(sum(${expenses.netFils}) filter (where ${expenses.kind} = 'materials'), 0)`, other: sql<string>`coalesce(sum(${expenses.netFils}) filter (where ${expenses.kind} <> 'materials'), 0)` })
    .from(expenses).where(and(eq(expenses.studioId, studioId), isNotNull(expenses.leadId), ne(expenses.status, "rejected"))).groupBy(expenses.leadId);
  return new Map(rows.map((r) => [r.leadId!, { materialsFils: Number(r.materials), otherFils: Number(r.other) }]));
}
export async function spentOn(studioId: string, leadId: string) {
  const rows = await db.select({ kind: expenses.kind, fils: sql<string>`sum(${expenses.netFils})`, n: sql<number>`count(*)::int` }).from(expenses).where(and(eq(expenses.studioId, studioId), eq(expenses.leadId, leadId), ne(expenses.status, "rejected"))).groupBy(expenses.kind);
  return rows.map((r) => ({ label: isKind(r.kind) ? KINDS[r.kind] : r.kind, fils: Number(r.fils), n: r.n })).sort((a, b) => b.fils - a.fils);
}
/** In the shape of a bill, so the journal and the VAT take it along. */
export async function spentBills(studioId: string): Promise<LedgerBill[]> {
  const [rows, [studio]] = await Promise.all([read().where(and(eq(expenses.studioId, studioId), ne(expenses.status, "rejected"))), db.select({ name: studios.name }).from(studios).where(eq(studios.id, studioId))]);
  return rows.map((e) => ({
    invoiceNo: e.what, supplier: e.ownPocket ? (e.by ?? "Former colleague") : (e.paidTo ?? studio.name), job: e.job ?? "Office", poNumber: e.paidTo ?? "", invoicedOn: e.spentOn, paidOn: e.ownPocket ? e.repaidOn : e.spentOn, paymentRef: null,
    netFils: e.netFils, vatFils: e.vatFils, spent: true, status: e.status === "pending" ? "pending" : e.ownPocket && !e.repaidOn ? "approved" : "paid",
  }));
}
