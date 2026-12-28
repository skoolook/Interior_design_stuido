import "server-only";
import { and, eq, gt, gte, isNull, like, lte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, payLines, payRuns, studioSettings, tasks, taxYears } from "@/db/schema";
import { make } from "./automation-service";
import { estimate, taxYear, type TaxFigures, type TaxYear } from "./company-tax";
import { billedToClients } from "./credit-service";
import { spentBills } from "./expense-service";
import { payer } from "./pay-service";
import { addDays, dayText, isDay, today } from "./procurement";
import { auditBills, fail, need, type Actor, type Tx } from "./procurement-service";

/**
 * What the company will owe in corporate tax. It holds the total of all salaries,
 * so only those who may see salaries see it.
 */
const startOf = async (tx: Tx | typeof db, studioId: string) => (await tx.select({ m: studioSettings.taxYearStart }).from(studioSettings).where(eq(studioSettings.studioId, studioId)))[0]?.m ?? 1;

async function figures(studioId: string, y: TaxYear) {
  const inYear = (d: string) => d >= y.from && d <= y.to;
  const [out, bills, spent, [pay], [typed]] = await Promise.all([
    billedToClients(studioId), auditBills(db, studioId), spentBills(studioId),
    db.select({ fils: sql<number>`coalesce(sum(${payLines.netFils}), 0)::float8` }).from(payLines).innerJoin(payRuns, eq(payRuns.id, payLines.runId)).where(and(eq(payRuns.studioId, studioId), ne(payRuns.status, "draft"), gte(payRuns.month, y.from.slice(0, 7)), lte(payRuns.month, y.to.slice(0, 7)))),
    db.select().from(taxYears).where(and(eq(taxYears.studioId, studioId), eq(taxYears.startsOn, y.from))),
  ]);
  // The same bills that count for the VAT: approved or paid ones.
  const cost = (rows: typeof spent) => rows.filter((b) => (b.status === "approved" || b.status === "paid") && inYear(b.invoicedOn)).reduce((s, b) => s + b.netFils, 0);
  const f: TaxFigures = { incomeFils: out.filter((b) => inYear(b.on)).reduce((s, b) => s + b.netFils, 0), suppliersFils: cost(bills), spentFils: cost(spent), salariesFils: pay.fils, otherFils: typed?.otherFils ?? 0 };
  return { ...y, ...f, ...estimate(f, y, typed?.relief ?? false), relief: typed?.relief ?? false, filedOn: typed?.filedOn ?? null };
}
/** This financial year and the one before it. */
export async function taxOf(actor: Actor, D = today()) {
  need(actor, "view_pay");
  const start = await startOf(db, actor.studioId), now = taxYear(D, start), last = taxYear(addDays(now.from, -1), start);
  const [a, b] = await Promise.all([figures(actor.studioId, now), figures(actor.studioId, last)]);
  return { start, now: a, last: b.incomeFils || b.costsFils ? b : null };
}

const mine = async (tx: Tx, actor: Actor, from: string) => {
  need(actor, "view_pay");
  if (!isDay(from) || taxYear(from, await startOf(tx, actor.studioId)).from !== from) fail("The financial year changed. Reload the page.");
};
export async function saveTax(actor: Actor, from: string, input: { otherFils: number; relief: boolean }) {
  if (!Number.isSafeInteger(input.otherFils) || input.otherFils < 0 || input.otherFils > 1e11) fail("Those costs can't be right");
  await db.transaction(async (tx) => {
    await mine(tx, actor, from);
    await tx.insert(taxYears).values({ studioId: actor.studioId, startsOn: from, ...input }).onConflictDoUpdate({ target: [taxYears.studioId, taxYears.startsOn], set: input });
  });
}
export async function saveTaxStart(actor: Actor, month: number) {
  need(actor, "view_pay");
  if (!Number.isInteger(month) || month < 1 || month > 12) fail("Choose a month");
  await db.insert(studioSettings).values({ studioId: actor.studioId, taxYearStart: month }).onConflictDoUpdate({ target: studioSettings.studioId, set: { taxYearStart: month } });
}
/** The return is in and the tax is paid. */
export async function fileTax(actor: Actor, from: string, on: string) {
  if (!isDay(on) || on > today()) fail("The day can't be in the future");
  await db.transaction(async (tx) => {
    await mine(tx, actor, from);
    if (on <= taxYear(from, await startOf(tx, actor.studioId)).to) fail("This year isn't over yet");
    await tx.insert(taxYears).values({ studioId: actor.studioId, startsOn: from, filedOn: on }).onConflictDoUpdate({ target: [taxYears.studioId, taxYears.startsOn], set: { filedOn: on } });
    await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, actor.studioId), isNull(tasks.doneAt), like(tasks.autoKey, `tax:${from}%`)));
  });
}

/** Asks for the return in good time, once, for a year in which clients were invoiced here. */
export async function sweepTax(tx: Tx, studioId: string, days: number, D = today()) {
  const start = await startOf(tx, studioId), y = taxYear(addDays(taxYear(D, start).from, -1), start);
  if (D > y.dueOn || D < addDays(y.dueOn, -days)) return;
  const [filed] = await tx.select({ on: taxYears.filedOn }).from(taxYears).where(and(eq(taxYears.studioId, studioId), eq(taxYears.startsOn, y.from)));
  if (filed?.on) return;
  const [any] = await tx.select({ id: clientPayments.id }).from(clientPayments).where(and(eq(clientPayments.studioId, studioId), gte(clientPayments.invoicedOn, y.from), lte(clientPayments.invoicedOn, y.to), gt(clientPayments.netFils, 0))).limit(1);
  if (any) await make(tx, studioId, { key: `tax:${y.from}`, to: await payer(tx, studioId), title: `File the corporate tax return for the year to ${dayText(y.to)}`, note: "The return and the payment are due on the same day. The figures are under Accounts, Corporate tax.", due: y.dueOn, leadId: null });
}
