import "server-only";
import { and, asc, desc, eq, isNull, like, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { memberships, payLines, payPeople, payRuns, tasks, timeOff, users } from "@/db/schema";
import { commission } from "./lifecycle";
import { make, pick } from "./automation-service";
import { DOES } from "./automations";
import { first, type Sent } from "./once";
import { daysOf, gratuity, isMonth, lastDay, monthBefore, monthName, payNotes, payOf } from "./pay";
import { isDay, isId, today } from "./procurement";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { notify } from "./studio-service";
import { paidFor } from "./team-data";

/**
 * Salaries. The owner and whoever keeps the accounts see them, nobody else, and
 * each person opens only their own payslips. The owner says yes to every month.
 */
const lock = (tx: Tx, studioId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`pay:${studioId}`}))`);
type Person = typeof payPeople.$inferSelect;

export type PersonInput = { name: string; job: string | null; userId: string | null; joinedOn: string; leftOn: string | null; basicFils: number; allowanceFils: number; hoursPerDay: number };
export async function savePerson(actor: Actor, id: string | null, input: PersonInput, sent?: Sent | null) {
  need(actor, "view_pay");
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 120) fail("Enter their name");
  if (!isDay(input.joinedOn)) fail("Enter the day they started");
  if (input.leftOn && (!isDay(input.leftOn) || input.leftOn < input.joinedOn)) fail("The last day is before the first");
  if (!Number.isSafeInteger(input.basicFils) || input.basicFils <= 0) fail("Enter the basic pay for a month");
  if (input.allowanceFils < 0 || input.basicFils + input.allowanceFils > 1e9) fail("That pay can't be right");
  if (!Number.isInteger(input.hoursPerDay) || input.hoursPerDay < 1 || input.hoursPerDay > 12) fail("Hours a day must be a whole number from 1 to 12");
  await db.transaction(async (tx) => {
    if (sent && !(await first(tx, actor, sent))) return;
    await lock(tx, actor.studioId);
    if (input.userId) {
      const [m] = await tx.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, input.userId)));
      if (!m) fail("Choose someone in your team");
      const [same] = await tx.select({ id: payPeople.id }).from(payPeople).where(and(eq(payPeople.studioId, actor.studioId), eq(payPeople.userId, input.userId)));
      if (same && same.id !== id) fail("This sign-in is with another person on the list already");
    }
    const row = { ...input, name, job: input.job?.trim().slice(0, 120) || null };
    if (id) {
      const [ok] = isId(id) ? await tx.update(payPeople).set(row).where(and(eq(payPeople.id, id), eq(payPeople.studioId, actor.studioId))).returning({ id: payPeople.id }) : [];
      if (!ok) fail("This is no longer there");
    } else await tx.insert(payPeople).values({ ...row, studioId: actor.studioId });
    // A month that isn't approved yet follows at once.
    await refreshPay(tx, actor.studioId);
  });
}
/** Only for someone who was never paid here. Everyone else gets a last day, so their payslips stay. */
export async function dropPerson(actor: Actor, id: string) {
  need(actor, "view_pay");
  await db.transaction(async (tx) => {
    await lock(tx, actor.studioId);
    if (!isId(id)) fail("This is no longer there");
    const [used] = await tx.select({ id: payLines.id }).from(payLines).innerJoin(payRuns, eq(payRuns.id, payLines.runId)).where(and(eq(payLines.personId, id), eq(payLines.studioId, actor.studioId), inArray(payRuns.status, ["approved", "paid"]))).limit(1);
    if (used) fail("They were paid here. Enter their last day instead, so the payslips stay.");
    const [gone] = await tx.delete(payPeople).where(and(eq(payPeople.id, id), eq(payPeople.studioId, actor.studioId))).returning({ id: payPeople.id });
    if (!gone) fail("This is no longer there");
  });
}

/** Puts the people and their pay into a month that isn't approved. What was typed for the month stays. */
async function fill(tx: Tx, run: typeof payRuns.$inferSelect) {
  const people = (await tx.select().from(payPeople).where(eq(payPeople.studioId, run.studioId)).orderBy(asc(payPeople.name))).filter((p) => daysOf(p, run.month) > 0);
  const have = new Map((await tx.select().from(payLines).where(eq(payLines.runId, run.id))).map((l) => [l.personId, l]));
  const earned = await earnedBy(tx, run.studioId, people, monthBefore(run.month));
  const off = await tx.select().from(timeOff).where(and(eq(timeOff.studioId, run.studioId), eq(timeOff.unpaid, true), eq(timeOff.status, "approved")));
  for (const p of people) {
    const old = have.get(p.id), monthDays = Number(lastDay(run.month).slice(8));
    const base = { name: p.name, job: p.job, basicFils: p.basicFils, allowanceFils: p.allowanceFils, days: daysOf(p, run.month), monthDays, hoursPerDay: p.hoursPerDay, commissionFils: earned.get(p.id) ?? 0 };
    // Days off without pay fill themselves in, until someone types another number.
    const offDays = off.filter((o) => o.userId === p.userId).reduce((n, o) => n + daysOf({ joinedOn: o.fromOn > p.joinedOn ? o.fromOn : p.joinedOn, leftOn: p.leftOn && p.leftOn < o.toOn ? p.leftOn : o.toOn }, run.month), 0);
    const typed = { offDays, unpaidHalves: old && old.unpaidHalves !== old.offDays * 2 ? Math.min(old.unpaidHalves, base.days * 2) : offDays * 2, overtimeMinutes: old?.overtimeMinutes ?? 0, extraFils: old?.extraFils ?? 0, lessFils: old?.lessFils ?? 0 };
    const line = { ...base, ...typed, netFils: payOf({ ...base, ...typed }).netFils };
    if (old) await tx.update(payLines).set(line).where(eq(payLines.id, old.id));
    else await tx.insert(payLines).values({ ...line, studioId: run.studioId, runId: run.id, personId: p.id });
  }
  const gone = [...have.values()].filter((l) => !people.some((p) => p.id === l.personId)).map((l) => l.id);
  if (gone.length) await tx.delete(payLines).where(inArray(payLines.id, gone));
}
/** Someone's time off changed, or their pay: months that aren't approved follow. */
export async function refreshPay(tx: Tx, studioId: string) {
  await lock(tx, studioId);
  for (const run of await tx.select().from(payRuns).where(and(eq(payRuns.studioId, studioId), eq(payRuns.status, "draft")))) await fill(tx, run);
}
/** Commission on what clients paid in a month that is over, so it can't grow after the salary went out. */
async function earnedBy(tx: Tx, studioId: string, people: Person[], month: string) {
  const ids = people.flatMap((p) => (p.userId ? [p.userId] : []));
  const rates = ids.length ? (await tx.select({ id: memberships.userId, bps: memberships.commissionBps }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.userId, ids)))).filter((m) => m.bps > 0) : [];
  const paid = await paidFor(studioId, rates.map((r) => r.id), month, tx);
  return new Map(people.flatMap((p) => { const r = rates.find((x) => x.id === p.userId); return r ? [[p.id, commission(paid.get(r.id) ?? 0, r.bps)] as const] : []; }));
}

async function start(tx: Tx, studioId: string, month: string) {
  const [run] = await tx.insert(payRuns).values({ studioId, month }).onConflictDoNothing().returning();
  if (!run) return null;
  await fill(tx, run);
  const [n] = await tx.select({ n: sql<number>`count(*)::int` }).from(payLines).where(eq(payLines.runId, run.id));
  if (n.n) return run;
  await tx.delete(payRuns).where(eq(payRuns.id, run.id));
  return null;
}
export async function startRun(actor: Actor, month: string) {
  need(actor, "view_pay");
  if (!isMonth(month) || month > today().slice(0, 7)) fail("Choose this month or an earlier one");
  await db.transaction(async (tx) => {
    await lock(tx, actor.studioId);
    const [same] = await tx.select({ id: payRuns.id }).from(payRuns).where(and(eq(payRuns.studioId, actor.studioId), eq(payRuns.month, month)));
    if (same) fail("This month is there already");
    if (!(await start(tx, actor.studioId, month))) fail("Nobody on the list worked in that month. Add your people first.");
  });
}
async function runFor(tx: Tx, actor: Actor, id: string) {
  await lock(tx, actor.studioId);
  const [run] = isId(id) ? await tx.select().from(payRuns).where(and(eq(payRuns.id, id), eq(payRuns.studioId, actor.studioId))).for("update") : [];
  return run ?? fail("This is no longer there");
}
export async function saveLine(actor: Actor, id: string, input: { unpaidHalves: number; overtimeMinutes: number; extraFils: number; lessFils: number; note: string | null }) {
  need(actor, "view_pay");
  await db.transaction(async (tx) => {
    const [ref] = isId(id) ? await tx.select({ runId: payLines.runId }).from(payLines).where(and(eq(payLines.id, id), eq(payLines.studioId, actor.studioId))) : [];
    if (!ref) fail("This is no longer there");
    const run = await runFor(tx, actor, ref.runId);
    if (run.status !== "draft") fail("This month is approved already");
    const [l] = await tx.select().from(payLines).where(eq(payLines.id, id));
    if (!l) fail("This is no longer there");
    if (!Number.isInteger(input.unpaidHalves) || input.unpaidHalves < 0 || input.unpaidHalves > l.days * 2) fail("There can't be more unpaid days than days worked in the month");
    if (!Number.isInteger(input.overtimeMinutes) || input.overtimeMinutes < 0 || input.overtimeMinutes > 300 * 60) fail("Extra hours can be 300 at most");
    if ((input.extraFils || input.lessFils) && !input.note) fail("Say what the extra or the deduction is for. They read it on the payslip.");
    const { netFils } = payOf({ ...l, ...input });
    if (netFils < 0) fail("The deduction is more than the salary");
    await tx.update(payLines).set({ ...input, note: input.note?.slice(0, 300) ?? null, netFils }).where(eq(payLines.id, id));
  });
}
const done = (tx: Tx, studioId: string, key: string) => tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, key)));
const owners = async (tx: Tx, studioId: string) => (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), eq(memberships.role, "owner")))).map((m) => m.id);
/** The accountant has looked: the owner gets it to approve. */
export async function askApproval(actor: Actor, id: string) {
  need(actor, "view_pay");
  await db.transaction(async (tx) => {
    const run = await runFor(tx, actor, id);
    if (run.status !== "draft") fail("This month is approved already");
    const [owner] = await owners(tx, actor.studioId);
    await done(tx, actor.studioId, `pay:check:${run.month}`);
    await make(tx, actor.studioId, { key: `pay:yes:${run.month}`, again: true, to: owner ?? null, title: `Approve the salaries for ${monthName(run.month)}`, note: "They are checked and ready under Accounts, Salaries.", due: today(), leadId: null });
  });
}
/** The total is what the owner saw. If a line changed since, they look again. */
export async function approveRun(actor: Actor, id: string, sawFils: number) {
  if (actor.role !== "owner") fail("Only an owner approves salaries");
  await db.transaction(async (tx) => {
    const run = await runFor(tx, actor, id);
    if (run.status !== "draft") fail("This month is approved already");
    const lines = await tx.select().from(payLines).where(eq(payLines.runId, id));
    if (lines.reduce((s, l) => s + l.netFils, 0) !== sawFils) fail("The figures changed while you were looking. Reload the page.");
    if (lines.some((l) => l.netFils < 0)) fail("The deduction is more than the salary");
    await tx.update(payRuns).set({ status: "approved", approvedBy: actor.name, approvedAt: new Date() }).where(eq(payRuns.id, id));
    await done(tx, actor.studioId, `pay:%:${run.month}`);
    const D = today(), end = lastDay(run.month);
    // No amount here: whoever stands in for the accountant may not see salaries.
    await make(tx, actor.studioId, { key: `pay:pay:${run.month}`, again: true, to: await payer(tx, actor.studioId), title: `Pay the salaries for ${monthName(run.month)}`, note: "Approved. The list for your bank is under Accounts, Salaries.", due: end > D ? end : D, leadId: null });
  });
}
/** Someone who may see salaries, the accountant first. */
export async function payer(tx: Tx, studioId: string) {
  const who = await pick(tx, studioId, DOES.account);
  const [m] = who ? await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, studioId), eq(memberships.userId, who))) : [];
  return m && ["owner", "accountant"].includes(m.role) ? who : ((await owners(tx, studioId))[0] ?? null);
}
/** Back to checking, as long as nothing was paid. */
export async function reopenRun(actor: Actor, id: string) {
  if (actor.role !== "owner") fail("Only an owner approves salaries");
  await db.transaction(async (tx) => {
    const run = await runFor(tx, actor, id);
    if (run.status === "paid") fail("These salaries are paid already");
    if (run.status !== "approved") return;
    await tx.update(payRuns).set({ status: "draft", approvedBy: null, approvedAt: null }).where(eq(payRuns.id, id));
    await done(tx, actor.studioId, `pay:%:${run.month}`);
    await fill(tx, run);
  });
}
export async function payRun(actor: Actor, id: string, input: { on: string; ref: string }) {
  need(actor, "view_pay");
  if (!isDay(input.on) || input.on > today()) fail("The payment date can't be in the future");
  if (!input.ref.trim()) fail("Enter the bank reference");
  await db.transaction(async (tx) => {
    const run = await runFor(tx, actor, id);
    if (run.status === "paid") fail("These salaries are paid already");
    if (run.status !== "approved") fail("The owner hasn't approved these salaries yet");
    await tx.update(payRuns).set({ status: "paid", paidOn: input.on, ref: input.ref.trim().slice(0, 100) }).where(eq(payRuns.id, id));
    await done(tx, actor.studioId, `pay:%:${run.month}`);
    const who = await tx.select({ id: payPeople.userId }).from(payLines).innerJoin(payPeople, eq(payPeople.id, payLines.personId)).innerJoin(memberships, and(eq(memberships.userId, payPeople.userId), eq(memberships.studioId, payPeople.studioId))).where(eq(payLines.runId, id));
    await notify(tx, actor.studioId, who.map((w) => w.id!), actor.userId, { title: `Your payslip for ${monthName(run.month)} is ready`, href: "/account#payslips" });
  });
}
/** For a month that was started by mistake. */
export async function dropRun(actor: Actor, id: string) {
  need(actor, "view_pay");
  await db.transaction(async (tx) => {
    const run = await runFor(tx, actor, id);
    if (run.status !== "draft") fail("This month is approved already");
    await tx.delete(payRuns).where(eq(payRuns.id, id));
    await done(tx, actor.studioId, `pay:%:${run.month}`);
  });
}

/** From the 25th the month is worked out by itself, and someone is asked to look. Nothing is approved here. */
export async function sweepPay(tx: Tx, studioId: string, D = today()) {
  if (Number(D.slice(8)) < 25) return;
  const month = D.slice(0, 7);
  const [any] = await tx.select({ id: payPeople.id }).from(payPeople).where(eq(payPeople.studioId, studioId)).limit(1);
  if (!any) return;
  // Once a month. Somebody who removed it doesn't get it back every ten minutes.
  const [asked] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.autoKey, `pay:check:${month}`)));
  if (asked) return;
  await lock(tx, studioId);
  await start(tx, studioId, month);
  const [open] = await tx.select({ id: payRuns.id }).from(payRuns).where(and(eq(payRuns.studioId, studioId), eq(payRuns.month, month), eq(payRuns.status, "draft")));
  if (open) await make(tx, studioId, { key: `pay:check:${month}`, to: await payer(tx, studioId), title: `Check the salaries for ${monthName(month)}`, note: "They are worked out. Add unpaid days and extra hours, then send them to the owner.", due: D, leadId: null });
}

export async function salariesOf(actor: Actor, runId?: string) {
  need(actor, "view_pay");
  const D = today(), id = actor.studioId;
  const [people, runs, team] = await Promise.all([
    db.select().from(payPeople).where(eq(payPeople.studioId, id)).orderBy(asc(payPeople.name)),
    db.select({ r: payRuns, fils: sql<number>`coalesce(sum(${payLines.netFils}), 0)::float8`, n: sql<number>`count(${payLines.id})::int` }).from(payRuns).leftJoin(payLines, eq(payLines.runId, payRuns.id)).where(eq(payRuns.studioId, id)).groupBy(payRuns.id).orderBy(desc(payRuns.month)),
    db.select({ id: users.id, name: users.name, role: memberships.role }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.studioId, id)).orderBy(asc(users.name)),
  ]);
  const open = runs.find((x) => x.r.id === runId) ?? runs[0] ?? null, before = open && runs.find((x) => x.r.month === monthBefore(open.r.month));
  const [lines, last] = await Promise.all([
    open ? db.select().from(payLines).where(eq(payLines.runId, open.r.id)).orderBy(asc(payLines.name)) : [],
    before ? db.select({ personId: payLines.personId, netFils: payLines.netFils }).from(payLines).where(eq(payLines.runId, before.r.id)) : [],
  ]);
  return {
    people: people.map((p) => ({ ...p, owedFils: p.leftOn && p.leftOn < D ? 0 : gratuity(p, D) })), team: team.filter((m) => m.role !== "partner"),
    runs: runs.map((x) => ({ ...x.r, fils: x.fils, n: x.n })), beforeFils: before?.fils ?? null,
    run: open && { ...open.r, fils: open.fils, lines: lines.map((l) => ({ ...l, ...payOf(l), notes: before ? payNotes(l, last.find((x) => x.personId === l.personId) ?? null) : payNotes(l, { netFils: 0 }) })) },
  };
}
export type PayLineRow = NonNullable<Awaited<ReturnType<typeof salariesOf>>["run"]>["lines"][number];

/** The payslips of one person, once they are paid. */
export const myPayslips = (studioId: string, userId: string) =>
  db.select({ id: payLines.id, month: payRuns.month, netFils: payLines.netFils, paidOn: payRuns.paidOn }).from(payLines).innerJoin(payRuns, eq(payRuns.id, payLines.runId)).innerJoin(payPeople, eq(payPeople.id, payLines.personId))
    .where(and(eq(payLines.studioId, studioId), eq(payPeople.userId, userId), eq(payRuns.status, "paid"))).orderBy(desc(payRuns.month));
/** One payslip: for the person themselves once paid, and for who looks after salaries. */
export async function payslip(actor: Actor, id: string) {
  if (!isId(id)) return null;
  const [row] = await db.select({ line: payLines, run: payRuns, userId: payPeople.userId, joinedOn: payPeople.joinedOn }).from(payLines).innerJoin(payRuns, eq(payRuns.id, payLines.runId)).innerJoin(payPeople, eq(payPeople.id, payLines.personId)).where(and(eq(payLines.id, id), eq(payLines.studioId, actor.studioId)));
  if (!row) return null;
  const may = actor.role === "owner" || actor.role === "accountant" || (row.userId === actor.userId && row.run.status === "paid");
  return may ? { ...row, pay: payOf(row.line) } : null;
}
