import "server-only";
import { sweepSubmittals } from "./submittal-service";
import { sweepChecks } from "./order-check-service";
import { owedOf } from "./owing";
import { and, asc, desc, eq, gte, isNotNull, isNull, like, lt, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { eachStudio } from "./each-studio";
import { db } from "@/db";
import { activities, allies, approvals, automations, clientPayments, clients, followPlans, leads, memberships, milestones, notifications, quotations, rewards, rfqQuotes, rfqs, siteChanges, snags, studioSettings, studios, suppliers, tasks, type LeadStage, type Role, sentForms } from "@/db/schema";
import { isTheirs } from "./leads";
import { AUTO_KEYS, DOES, autoInfo, readTerms, rulesFrom, splitByShare, type AutoKey, type Rules } from "./automations";
import { awayOn, coverOf, leastBusy, present, standIn } from "./cover";
import { deptOf } from "./depts";
import { HOW, planOf } from "./funnel";
import { pickAssignee } from "./lead-data";
import { rewardFor } from "./allies";
import { CARE } from "./lifecycle";
import { messageInfo } from "./messages";
import { sweepRepeats, useful } from "./habit-service";
import { fire, sweepOwn } from "./own-rule-service";
import { addDays, dayText, money, today } from "./procurement";
import { fail, need, newToken, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { rehold } from "./hold";
import { sweepAccounts } from "./closing-service";
import { sweepQuestions } from "./question-service";
import { sweepTax } from "./company-tax-service";
import { sweepPay } from "./pay-service";
import { sweepTerms } from "./terms-service";
import { segmentOf } from "./segments";
import { notify } from "./studio-service";
import { timeText, visitText } from "./visits";

/**
 * Runs the automations. The first half reacts to something that just happened and
 * works in that transaction. `sweep` looks for what time has brought, and can run
 * as often as it likes: every task has a key, so none is made twice.
 */
type Lead = typeof leads.$inferSelect;

export const rulesOf = async (tx: Tx | typeof db, studioId: string): Promise<Rules> => rulesFrom(await tx.select().from(automations).where(eq(automations.studioId, studioId)));

export async function saveRule(actor: Actor, key: string, input: { on: boolean; days: number | null }) {
  need(actor, "manage_team");
  if (!AUTO_KEYS.includes(key as AutoKey)) fail("Automation not found");
  const set = autoInfo(key as AutoKey).days;
  const days = set ? (input.days ?? set.usual) : null;
  if (days != null && (days < 1 || days > set!.max)) fail(`Choose 1 to ${set!.max} days`);
  await db.insert(automations).values({ studioId: actor.studioId, key, on: input.on, days }).onConflictDoUpdate({ target: [automations.studioId, automations.key], set: { on: input.on, days } });
}

/** The person for a kind of work with the fewest open tasks. */
export async function pick(tx: Tx, studioId: string, work: Role[]): Promise<string | null> {
  const cover = await coverOf(tx, studioId, deptOf(work[0]));
  if (cover !== undefined) return cover;
  const people = present(await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, work))), await awayOn(tx, studioId));
  const role = work.find((r) => people.some((p) => p.role === r));
  return leastBusy(tx, studioId, people.filter((p) => p.role === role).map((p) => p.id));
}
export const managersOf = async (tx: Tx, studioId: string) => (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, ["owner", "sales_manager"])))).map((m) => m.id);

export type NewTask = { key: string; to: string | null; title: string; note?: string | null; due: string; leadId: string | null; quotationId?: string; call?: boolean; /** Back to a stage: its task opens again. */ again?: boolean };
export async function make(tx: Tx, studioId: string, t: NewTask) {
  if (!t.to) return false;
  const to = await standIn(tx, studioId, t.to, t.due);
  const now = { assigneeId: to, title: t.title, note: t.note ?? null, dueOn: t.due };
  const add = tx.insert(tasks).values({ ...now, studioId, autoKey: t.key, leadId: t.leadId, quotationId: t.quotationId ?? null, kind: t.call ? "follow_up" : "task" });
  const made = await (t.again ? add.onConflictDoUpdate({ target: [tasks.studioId, tasks.autoKey], set: { ...now, doneAt: null } }) : add.onConflictDoNothing()).returning({ id: tasks.id });
  if (made.length) await notify(tx, studioId, [to], null, { title: t.title, detail: `Due ${dayText(t.due)}`, href: "/tasks" });
  return made.length > 0;
}
/** Ticks off what has been overtaken by events. */
const finish = (tx: Tx, studioId: string, ...keys: string[]) =>
  tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), or(...keys.map((k) => like(tasks.autoKey, k)))));
export const clientOf = async (tx: Tx, lead: Lead) => (await tx.select({ name: clients.name, phone: clients.phone }).from(clients).where(eq(clients.id, lead.clientId)))[0];

/** A lead moved to another stage. What the last stage asked for is done; the next one starts. */
export async function onStage(tx: Tx, lead: Lead, to: LeadStage) {
  const { studioId, id } = lead;
  const r = await rulesOf(tx, studioId);
  const D = today();
  const client = await clientOf(tx, lead);
  await finish(tx, studioId, `stage:${id}:%`, `quiet:${id}:%`, ...(to === "won" || to === "lost" ? [`decides:${id}`, `opened:${id}:%`, `chase:${id}:%`, `visit:${id}`, `confirm:${id}:%`] : []));
  if (to !== "new" && to !== "qualified") await finish(tx, studioId, `plan:${id}:%`);
  const stage = { key: `stage:${id}:${to}`, leadId: id, again: true };
  if (to === "lost") await tx.delete(rewards).where(and(eq(rewards.leadId, id), isNull(rewards.paidOn)));
  const sales = lead.ownerId ?? (await pick(tx, studioId, DOES.coordinate));
  if (to === "qualified" && r.book_visit.on) await make(tx, studioId, { ...stage, to: sales, title: `Book the site visit with ${client.name}`, due: addDays(D, r.book_visit.days), call: true });
  if (to === "survey" && r.measure.on)
    await make(tx, studioId, { ...stage, to: await pick(tx, studioId, DOES.measure), title: `Measure ${lead.title}`, note: [[lead.building, lead.community].filter(Boolean).join(", "), client.phone].filter(Boolean).join(" · ") || null, due: addDays(D, r.measure.days) });
  if (to === "design" && r.layout.on) await make(tx, studioId, { ...stage, to: await pick(tx, studioId, DOES.design), title: `Prepare the layout and 3D room for ${lead.title}`, note: lead.notes, due: addDays(D, r.layout.days) });
  if (to === "lost" && r.win_back.on && lead.lostReason !== "Out of our scope") await make(tx, studioId, { ...stage, to: sales, title: `Ask ${client.name} how their project went`, note: "They said no last time. Things change.", due: addDays(D, r.win_back.days), call: true });
  await fire(tx, { ...lead, stage: to }, "stage", to);
}

/** A visit is in the diary. It takes the place of the task to book one. */
export async function onVisit(tx: Tx, lead: Lead, at: Date) {
  await finish(tx, lead.studioId, `stage:${lead.id}:qualified`, `quiet:${lead.id}:%`, `plan:${lead.id}:%`);
  const client = await clientOf(tx, lead);
  await make(tx, lead.studioId, { key: `visit:${lead.id}`, again: true, to: lead.ownerId ?? (await pick(tx, lead.studioId, DOES.coordinate)), title: `Site visit with ${client.name}, ${timeText(at)}`, note: [[lead.building, lead.community].filter(Boolean).join(", "), client.phone].filter(Boolean).join(" · ") || null, due: today(at), leadId: lead.id });
  await fire(tx, lead, "visit", "visit");
}

/** A job was won, by the client's yes or by hand. Safe to call again for extra work. */
export async function onWon(tx: Tx, lead: Lead, deal: { netFils: number; vatPct: number; terms: string | null; extra: string | null }) {
  const { studioId, id } = lead;
  const r = await rulesOf(tx, studioId);
  const D = today();
  if (r.kick_off.on && !deal.extra) {
    const [coordinator, designer, buyer, manager] = await Promise.all([DOES.coordinate, DOES.design, DOES.buy, DOES.run].map((w) => pick(tx, studioId, w)));
    for (const t of [
      { key: `won:${id}:contract`, to: coordinator, title: `Get the contract signed: ${lead.title}`, due: addDays(D, 2) },
      { key: `won:${id}:handover`, to: lead.ownerId ?? coordinator, title: `Tell the project team what you promised: ${lead.title}`, note: "Five short questions on the lead. It saves them from asking the client again.", due: addDays(D, 1) },
      { key: `won:${id}:meeting`, to: manager, title: `Kick-off meeting: ${lead.title}`, note: "Sales, design and site together. Check the programme and the access to the site.", due: addDays(D, 3) },
      { key: `won:${id}:orders`, to: buyer, title: `Order what takes longest: ${lead.title}`, due: addDays(D, 4) },
      { key: `won:${id}:drawings`, to: designer, title: `Final drawings and material board: ${lead.title}`, due: addDays(D, 5) },
    ])
      await make(tx, studioId, { ...t, leadId: id });
  }
  if (r.pay_plan.on) await planPayments(tx, lead, deal);
  if (!deal.extra) await rewardSender(tx, lead, deal.netFils);
}

/** Whoever sent this customer gets what was agreed with them. Once per job. */
async function rewardSender(tx: Tx, lead: Lead, netFils: number) {
  const { studioId } = lead;
  const [ally] = lead.allyId ? await tx.select().from(allies).where(eq(allies.id, lead.allyId)) : [];
  let owed = ally && { toName: ally.name, amountFils: rewardFor(ally, netFils), allyId: ally.id as string | null, friendId: null as string | null };
  if (!owed && lead.referredById) {
    const [friend] = await tx.select({ id: leads.id, name: clients.name }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(eq(leads.id, lead.referredById));
    const [st] = await tx.select({ aed: studioSettings.friendRewardAed }).from(studioSettings).where(eq(studioSettings.studioId, studioId));
    if (friend) owed = { toName: friend.name, amountFils: (st?.aed ?? 0) * 100, allyId: null, friendId: friend.id };
  }
  if (!owed || owed.amountFils <= 0) return;
  const made = await tx.insert(rewards).values({ ...owed, studioId, leadId: lead.id }).onConflictDoNothing().returning({ id: rewards.leadId });
  if (made.length) await notify(tx, studioId, [await pick(tx, studioId, DOES.account)], null, { title: `Reward for ${owed.toName}: ${money(owed.amountFils)}`, detail: `They sent ${lead.title}. Pay it once the client has paid.`, href: "/accounts/rewards" });
}

/** Payment stages from the terms, spread over the programme. Extra work is one stage of its own. */
export async function planPayments(tx: Tx, lead: Lead, deal: { netFils: number; vatPct: number; terms: string | null; extra: string | null }) {
  if (deal.netFils <= 0) return 0;
  const have = await tx.select({ position: clientPayments.position }).from(clientPayments).where(eq(clientPayments.leadId, lead.id)).orderBy(desc(clientPayments.position));
  if (have.length && !deal.extra) return 0;
  const [{ end }] = await tx.select({ end: sql<string | null>`max(${milestones.dueOn})` }).from(milestones).where(eq(milestones.leadId, lead.id));
  const D = today();
  const last = end && end > D ? end : addDays(D, (lead.timelineWeeks || 12) * 7);
  const stages = deal.extra ? [{ name: `Extra work, ${deal.extra}`, pct: 100 }] : readTerms(deal.terms);
  const nets = splitByShare(deal.netFils, stages.map((s) => s.pct));
  const length = Math.round((Date.parse(last) - Date.parse(D)) / 86_400_000);
  const rows = stages
    .map((s, n) => ({
      studioId: lead.studioId, leadId: lead.id, position: (have[0]?.position ?? -1) + 1 + n, name: s.name, netFils: nets[n], vatFils: Math.round((nets[n] * deal.vatPct) / 100), token: newToken(),
      // The first is due in a week, the last at handover, the rest in between.
      dueOn: n === 0 ? addDays(D, 7) : addDays(D, Math.max(7, Math.round((length * n) / (stages.length - 1)))),
    }))
    .filter((p) => p.netFils > 0);
  if (rows.length) await tx.insert(clientPayments).values(rows);
  if (rows.length) await rehold(tx, lead);
  return rows.length;
}

/** The contract got smaller. It comes off what isn't invoiced yet, the last stage first; what is left over is credited by the accountant. */
export async function onReduced(tx: Tx, lead: Lead, netFils: number, what: string) {
  let left = netFils;
  const stages = await tx.select().from(clientPayments).where(and(eq(clientPayments.leadId, lead.id), isNull(clientPayments.paidOn), isNull(clientPayments.invoicedOn), isNull(clientPayments.hold))).orderBy(desc(clientPayments.position));
  // Kept money is shared out again afterwards, unless it is invoiced already.
  const [fixed] = await tx.select({ id: clientPayments.id }).from(clientPayments).where(and(eq(clientPayments.leadId, lead.id), isNotNull(clientPayments.hold), isNotNull(clientPayments.invoicedOn))).limit(1);
  for (const p of stages) {
    if (!left) break;
    const whole = p.netFils + (fixed ? 0 : p.heldFils);
    const off = Math.min(left, whole);
    left -= off;
    if (off === whole) await tx.delete(clientPayments).where(eq(clientPayments.id, p.id));
    else await tx.update(clientPayments).set({ netFils: whole - off, vatFils: Math.round((p.vatFils * (whole - off)) / p.netFils), heldFils: fixed ? p.heldFils : 0 }).where(eq(clientPayments.id, p.id));
  }
  await rehold(tx, lead);
  const any = left && (await tx.select({ id: clientPayments.id }).from(clientPayments).where(eq(clientPayments.leadId, lead.id)).limit(1)).length;
  if (any) await make(tx, lead.studioId, { key: `credit:${lead.id}:${what}`.slice(0, 200), to: await pick(tx, lead.studioId, DOES.account), title: `Credit ${(await clientOf(tx, lead)).name} ${money(left)} before VAT`, note: `${lead.title}, ${what}. Everything else is already invoiced, so it needs a credit note.`.slice(0, 500), due: addDays(today(), 2), leadId: lead.id });
}

const chaseKey = (lead: Lead, quoteId: string, n: number) => `chase:${lead.id}:${quoteId}:${n}`;
export async function onQuoteSent(tx: Tx, lead: Lead, quote: { id: string; number: string }, by: string) {
  const r = await rulesOf(tx, lead.studioId);
  if (r.chase.on) await make(tx, lead.studioId, { key: chaseKey(lead, quote.id, 1), to: lead.ownerId ?? by, title: `Follow up on ${quote.number}`, note: lead.title, due: addDays(today(), r.chase.days), leadId: lead.id, quotationId: quote.id, call: true });
}
/** The client is looking at it now. */
export async function onOpened(tx: Tx, lead: Lead, what: string, id: string, quotationId?: string) {
  const r = await rulesOf(tx, lead.studioId);
  if (r.opened.on && lead.ownerId && lead.stage !== "won" && lead.stage !== "lost")
    await make(tx, lead.studioId, { key: `opened:${lead.id}:${id}`, to: lead.ownerId, title: `Call ${(await clientOf(tx, lead)).name}: they just opened ${what}`, due: today(), leadId: lead.id, quotationId, call: true });
  await fire(tx, lead, "opened", id);
}
/** The client wrote or made an offer. Someone answers the same day, and one answer settles all of it. */
export async function onClientWrote(tx: Tx, lead: Lead, quote: { id: string; number: string }, offer: boolean) {
  await make(tx, lead.studioId, { key: `answer:${quote.id}`, again: true, to: lead.ownerId ?? (await pick(tx, lead.studioId, DOES.coordinate)), title: `${offer ? "Answer the offer of" : "Answer"} ${(await clientOf(tx, lead)).name} on ${quote.number}`, note: lead.title, due: today(), leadId: lead.id, quotationId: quote.id, call: true });
}
export const onAnswered = (tx: Tx, studioId: string, quoteId: string) => finish(tx, studioId, `answer:${quoteId}`);

/** A follow-up is done and there is still no answer: the next one, or a word to the manager after the third. */
export async function onTaskDone(tx: Tx, task: typeof tasks.$inferSelect) {
  await useful(tx, task);
  const [, planned, step] = task.autoKey?.match(/^plan:([^:]+):(\d+)$/) ?? [];
  if (planned) {
    const [lead] = await tx.select().from(leads).where(eq(leads.id, planned));
    if (lead) await planStep(tx, lead, Number(step) + 1);
    return;
  }
  const [, leadId, quoteId, n] = task.autoKey?.match(/^chase:([^:]+):([^:]+):(\d)$/) ?? [];
  if (!leadId) return;
  const r = await rulesOf(tx, task.studioId);
  const [row] = await tx.select({ q: quotations, lead: leads }).from(quotations).innerJoin(leads, eq(leads.id, quotations.leadId)).where(and(eq(quotations.id, quoteId), eq(quotations.status, "sent")));
  if (!row || !r.chase.on) return;
  const next = Number(n) + 1;
  if (next <= 3) await make(tx, task.studioId, { key: chaseKey(row.lead, quoteId, next), to: row.lead.ownerId ?? task.assigneeId, title: `Follow up on ${row.q.number} again`, note: row.lead.title, due: addDays(today(), r.chase.days + next), leadId, quotationId: quoteId, call: true });
  else await notify(tx, task.studioId, await managersOf(tx, task.studioId), null, { title: `No answer on ${row.q.number} after three follow-ups`, detail: row.lead.title, href: `/quotes/${quoteId}` });
}
/** The next step of the plan for this kind of customer, counted from the step before it. */
async function planStep(tx: Tx, lead: Lead, n: number) {
  if ((lead.stage !== "new" && lead.stage !== "qualified") || (lead.visitAt && lead.visitAt > new Date()) || !(await rulesOf(tx, lead.studioId)).plan.on) return;
  const steps = planOf(segmentOf(lead), await tx.select({ segment: followPlans.segment, steps: followPlans.steps }).from(followPlans).where(eq(followPlans.studioId, lead.studioId)));
  const step = steps[n];
  if (!step) return;
  const wait = step.day - (steps[n - 1]?.day ?? 0);
  await make(tx, lead.studioId, { key: `plan:${lead.id}:${n}`, to: lead.ownerId, title: `${HOW[step.how]} ${(await clientOf(tx, lead)).name}`, note: `${step.say}.${step.message ? ` The message "${messageInfo(step.message).label}" is ready on the lead.` : ""}`, due: addDays(today(), Math.max(1, wait)), leadId: lead.id, call: true });
}
/** Someone logged a call or a meeting: today's follow-ups on that lead are done with it. */
export async function onContact(tx: Tx, lead: Lead, userId: string) {
  const open = await tx.select().from(tasks).where(and(eq(tasks.leadId, lead.id), eq(tasks.assigneeId, userId), eq(tasks.kind, "follow_up"), isNull(tasks.doneAt), lte(tasks.dueOn, today()), isNotNull(tasks.autoKey)));
  for (const t of open) {
    await tx.update(tasks).set({ doneAt: new Date() }).where(eq(tasks.id, t.id));
    await onTaskDone(tx, t);
  }
  // The first talk starts the plan. Its key makes sure that happens once.
  await planStep(tx, lead, 0);
  return open.length;
}
export async function onJobDone(tx: Tx, lead: Lead) {
  const r = await rulesOf(tx, lead.studioId);
  if (r.thanks.on) await make(tx, lead.studioId, { key: `done:${lead.id}`, to: lead.ownerId ?? (await pick(tx, lead.studioId, DOES.coordinate)), title: `Ask ${(await clientOf(tx, lead)).name} for a review and a referral`, due: addDays(today(), r.thanks.days), leadId: lead.id, call: true });
  await fire(tx, lead, "job_done", "done");
}

/** The client told us how it was. Good news goes to who sold it, bad news to a manager, today. */
export async function onReview(tx: Tx, lead: Lead, stars: number, body: string | null) {
  await finish(tx, lead.studioId, `done:${lead.id}`);
  const r = await rulesOf(tx, lead.studioId);
  const managers = await managersOf(tx, lead.studioId);
  await notify(tx, lead.studioId, [lead.ownerId, ...managers], null, { title: `${stars} of 5 stars for ${lead.title}`, detail: body?.slice(0, 200), href: `/leads/${lead.id}` });
  const name = (await clientOf(tx, lead)).name;
  if (stars <= 3 && r.unhappy.on) await make(tx, lead.studioId, { key: `unhappy:${lead.id}`, to: managers[0] ?? lead.ownerId, title: `Call ${name}: they gave ${stars} of 5 stars`, note: body?.slice(0, 500) ?? null, due: today(), leadId: lead.id, call: true });
  if (stars >= 4) await fire(tx, lead, "happy", "review");
}
/** The client named the day they decide. The call is on that morning, and earlier chasing isn't doubled. */
export async function onCloseDay(tx: Tx, lead: Lead, day: string | null) {
  await finish(tx, lead.studioId, `decides:${lead.id}`);
  if (day) await make(tx, lead.studioId, { key: `decides:${lead.id}`, again: true, to: lead.ownerId ?? (await pick(tx, lead.studioId, DOES.coordinate)), title: `Decision day: call ${(await clientOf(tx, lead)).name}`, note: lead.title, due: day, leadId: lead.id, call: true });
}
export const onHandedToTeam = (tx: Tx, studioId: string, leadId: string) => finish(tx, studioId, `won:${leadId}:handover`);

/** Tells people once. The same words to the same person within two weeks are not repeated. */
async function tellOnce(tx: Tx, studioId: string, to: (string | null)[], n: { title: string; detail?: string; href: string }) {
  const ids = [...new Set(to.filter((x): x is string => !!x))];
  if (!ids.length) return;
  const told = await tx.select({ id: notifications.userId }).from(notifications).where(and(eq(notifications.studioId, studioId), eq(notifications.title, n.title), eq(notifications.href, n.href), inArray(notifications.userId, ids), gte(notifications.createdAt, new Date(Date.now() - 14 * 86_400_000))));
  await notify(tx, studioId, ids.filter((id) => !told.some((t) => t.id === id)), null, n);
}

const settle = (tx: Tx, studioId: string, key: string) => tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, `${key}:%`)));
export const onReport = (tx: Tx, studioId: string, leadId: string) => settle(tx, studioId, `report:${leadId}`);
export const onSurveyDone = (tx: Tx, studioId: string, leadId: string) => finish(tx, studioId, `stage:${leadId}:survey`);
export const onSnagFixed = (tx: Tx, studioId: string, id: string) => settle(tx, studioId, `snag:${id}`);
export const onChangeSettled = (tx: Tx, studioId: string, id: string) => settle(tx, studioId, `change:${id}`);

/** A copy was just saved: the reminder is done. */
export async function onBackup(studioId: string) {
  await db.insert(studioSettings).values({ studioId, backedUpAt: new Date() }).onConflictDoUpdate({ target: studioSettings.studioId, set: { backedUpAt: new Date() } });
  await db.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "backup:%")));
}

/** Looks through one studio for what has become due. */
export async function sweep(studioId: string) {
  await db.transaction(async (tx) => {
    // Two servers at once would only do the same work twice.
    const [{ mine }] = await tx.execute<{ mine: boolean }>(sql`select pg_try_advisory_xact_lock(hashtext(${`sweep:${studioId}`})) as mine`);
    if (!mine) return;
    const r = await rulesOf(tx, studioId);
    const D = today();
    const managers = await managersOf(tx, studioId);
    const open = await tx.select().from(leads).where(and(eq(leads.studioId, studioId), notInArray(leads.stage, ["won", "lost"])));

    if (r.pass_on.on)
      for (const l of open) {
        if (l.stage !== "new" || l.firstContactAt || !l.ownerId || (l.assignedAt ?? l.createdAt).getTime() > Date.now() - r.pass_on.days * 86_400_000) continue;
        const [before] = await tx.select({ id: activities.id }).from(activities).where(and(eq(activities.leadId, l.id), eq(activities.body, PASSED))).limit(1);
        // The next in turn can be the person who didn't call. Then it is the one after.
        let next = before ? null : await pickAssignee(tx, studioId);
        if (next === l.ownerId) next = await pickAssignee(tx, studioId);
        if (!next || next === l.ownerId) continue;
        await tx.update(leads).set({ ownerId: next, assignedAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, l.id));
        await tx.insert(activities).values({ studioId, leadId: l.id, type: "assignment", body: PASSED });
        await notify(tx, studioId, [next], null, { title: `A lead was passed to you: ${l.title}`, detail: "Nobody has called them yet", href: `/leads/${l.id}` });
      }

    if (r.quiet.on && open.length) {
      const rows = await tx.select({ id: activities.leadId, at: sql<string>`max(${activities.createdAt})` }).from(activities).where(inArray(activities.leadId, open.map((l) => l.id))).groupBy(activities.leadId);
      const last = new Map(rows.map((x) => [x.id, new Date(x.at)]));
      const planned = new Set((await tx.select({ id: tasks.leadId }).from(tasks).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), eq(tasks.kind, "follow_up"), isNotNull(tasks.leadId)))).map((t) => t.id));
      for (const l of open) {
        // A new lead has its own clock, in minutes.
        if (l.stage === "new" && !l.firstContactAt) continue;
        const touched = [last.get(l.id), l.stageAt, l.createdAt].reduce<Date>((a, b) => (b && b > a ? b : a), l.createdAt);
        const days = Math.floor((Date.now() - touched.getTime()) / 86_400_000);
        if (days < r.quiet.days) continue;
        if (!planned.has(l.id)) await make(tx, studioId, { key: `quiet:${l.id}:${today(touched)}`, to: l.ownerId ?? managers[0] ?? null, title: `Get in touch with ${(await clientOf(tx, l)).name}`, note: `Nothing has happened for ${days} days.`, due: D, leadId: l.id, call: true });
        if (days >= r.quiet.days * 2) await tellOnce(tx, studioId, managers, { title: `Going cold: ${l.title}`, detail: `Nothing for ${days} days`, href: `/leads/${l.id}` });
      }
    }

    if (r.backup.on) {
      const [st] = await tx.select({ made: studios.createdAt, at: studioSettings.backedUpAt }).from(studios).leftJoin(studioSettings, eq(studioSettings.studioId, studios.id)).where(eq(studios.id, studioId));
      const last = st?.at ?? st?.made;
      // A demo that is still being filled has no birthday yet.
      if (last && last.getTime() > 0 && last.getTime() < Date.now() - r.backup.days * 86_400_000) {
        const [waiting] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "backup:%"))).limit(1);
        // Ticked off without a backup, it comes back after the same number of days.
        const round = Math.floor((Date.now() - last.getTime()) / (r.backup.days * 86_400_000));
        if (!waiting) await make(tx, studioId, { key: `backup:${today(last)}:${round}`, to: await pick(tx, studioId, ["owner"]), title: "Save a copy of your data", note: `${st?.at ? `The last one is from ${dayText(today(last))}.` : "There is no copy yet."} Settings, Backup: one press, one file.`, due: D, leadId: null });
      }
    }

    if (r.confirm_visit.on)
      for (const l of open)
        if (l.visitAt && today(l.visitAt) === addDays(D, 1))
          await make(tx, studioId, { key: `confirm:${l.id}:${l.visitAt.getTime()}`, to: l.ownerId ?? managers[0] ?? null, title: `Confirm tomorrow's visit with ${(await clientOf(tx, l)).name}`, note: `${visitText(l.visitAt)}. The message is ready on the lead.`, due: D, leadId: l.id });

    if (r.quote_late.on) {
      const due = await tx.select({ q: quotations, title: leads.title, owner: leads.ownerId }).from(quotations).innerJoin(leads, eq(leads.id, quotations.leadId)).where(and(eq(quotations.studioId, studioId), inArray(quotations.status, ["requested", "pricing"]), lte(quotations.neededOn, addDays(D, 1))));
      if (due.length) {
        const helpers = (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), eq(memberships.role, "sales_coordinator")))).map((m) => m.id);
        for (const { q, title, owner } of due) await tellOnce(tx, studioId, [q.estimatorId, owner, ...helpers], { title: `${q.number} ${q.neededOn! < D ? "is late" : "is needed soon and isn't priced"}`, detail: title, href: `/quotes/${q.id}` });
      }
    }

    if (r.permits.on) {
      const ending = await tx.select({ a: approvals, title: leads.title }).from(approvals).innerJoin(leads, eq(leads.id, approvals.leadId)).where(and(eq(approvals.studioId, studioId), eq(approvals.status, "approved"), lte(approvals.expiresOn, addDays(D, r.permits.days)), ne(leads.stage, "lost")));
      for (const { a, title } of ending) await make(tx, studioId, { key: `permit:${a.id}:${a.expiresOn}`, to: a.assigneeId ?? (await pick(tx, studioId, DOES.run)), title: `Renew "${a.name}" for ${title}`, note: `It ${a.expiresOn! < D ? "ran" : "runs"} out on ${dayText(a.expiresOn)}.`, due: a.expiresOn! < D ? D : a.expiresOn!, leadId: a.leadId });
    }

    if (r.site_report.on) {
      const running = await tx
        .select({ lead: leads, from: sql<string>`min(${milestones.startOn})`, last: sql<string | null>`(select max(day) from site_reports s where s.lead_id = ${sql.raw('"leads"."id"')})` })
        .from(milestones)
        .innerJoin(leads, eq(leads.id, milestones.leadId))
        // Drawings come first, and happen in the office.
        .where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt), lte(milestones.startOn, D), lt(milestones.progress, 100), sql`${milestones.name} not ilike 'drawing%'`))
        .groupBy(leads.id);
      for (const { lead, from, last } of running) {
        const since = last && last > from ? last : from;
        if (addDays(since, r.site_report.days) <= D) await make(tx, studioId, { key: `report:${lead.id}:${since}`, to: await pick(tx, studioId, DOES.run), title: `Write the site report for ${lead.title}`, note: last ? `The last one is from ${dayText(last)}.` : "There is none yet.", due: D, leadId: lead.id });
      }
    }

    if (r.snag_late.on) {
      const late = await tx.select({ s: snags, title: leads.title }).from(snags).innerJoin(leads, eq(leads.id, snags.leadId)).where(and(eq(snags.studioId, studioId), eq(snags.status, "open"), lt(snags.dueOn, D)));
      for (const { s, title } of late) await make(tx, studioId, { key: `snag:${s.id}:${s.dueOn}`, to: s.assigneeId ?? (await pick(tx, studioId, DOES.run)), title: `Fix snag ${s.no}: ${s.title}`.slice(0, 200), note: `${title}, ${s.place}. It was due on ${dayText(s.dueOn)}.`, due: D, leadId: s.leadId });
    }

    if (r.care.on) {
      const past = await tx.select().from(leads).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"), gte(leads.handedOverAt, new Date(Date.now() - 400 * 86_400_000))));
      for (const l of past) {
        const days = Math.floor((Date.parse(D) - Date.parse(today(l.handedOverAt!))) / 86_400_000);
        const n = CARE.findLastIndex((c) => days >= c.day);
        // Only the latest one, and not when it is long past.
        if (n >= 0 && days < CARE[n].day + 30) await make(tx, studioId, { key: `care:${l.id}:${n}`, to: l.ownerId ?? managers[0] ?? null, title: CARE[n].title((await clientOf(tx, l)).name), note: CARE[n].say, due: D, leadId: l.id, call: true });
      }
    }

    if (r.allies.on) {
      const soon = await tx.select().from(allies).where(and(eq(allies.studioId, studioId), ne(allies.status, "paused"), or(lte(allies.nextOn, D), lte(allies.listedUntil, addDays(D, 42)))));
      for (const a of soon) {
        const to = a.ownerId ?? managers[0] ?? null;
        if (a.nextOn && a.nextOn <= D) await make(tx, studioId, { key: `ally:${a.id}:call:${a.nextOn}`, to, title: `Call ${a.person ? `${a.person}, ` : ""}${a.name}`, note: "Ask who is planning something, and tell them what happened to the last people they sent.", due: D, leadId: null, call: true });
        if (a.listedUntil && a.listedUntil <= addDays(D, 42)) await make(tx, studioId, { key: `ally:${a.id}:list:${a.listedUntil}`, to, title: `Renew your place on the contractor list: ${a.name}`, note: `It ${a.listedUntil < D ? "ended" : "ends"} on ${dayText(a.listedUntil)}.`, due: D, leadId: null });
      }
    }

    if (r.change_wait.on) {
      const waiting = await tx.select({ c: siteChanges, lead: leads }).from(siteChanges).innerJoin(leads, eq(leads.id, siteChanges.leadId)).where(and(eq(siteChanges.studioId, studioId), eq(siteChanges.status, "sent"), lt(siteChanges.sentAt, new Date(Date.now() - r.change_wait.days * 86_400_000))));
      for (const { c, lead } of waiting) await make(tx, studioId, { key: `change:${c.id}:${c.sentAt!.getTime()}`, to: lead.ownerId ?? managers[0] ?? null, title: `Ask ${(await clientOf(tx, lead)).name} to approve change ${c.no}`, note: `${c.title}. The work shouldn't start before the answer.`.slice(0, 500), due: D, leadId: lead.id, call: true });
    }

    if (r.quotes_in.on) {
      const open = await tx.select({ rfq: rfqs, quote: rfqQuotes, supplier: suppliers.name, asked: sql<string | null>`(select min(a.created_at)::text from rfq_asks a where a.quote_id = ${sql.raw('"rfq_quotes"."id"')} and a.answered_at is null)` }).from(rfqQuotes).innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId)).innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId)).where(and(eq(rfqs.studioId, studioId), eq(rfqs.status, "open"), gte(rfqs.dueOn, D)));
      const still: string[] = [];
      for (const rows of Map.groupBy(open, (o) => o.rfq.id).values()) {
        const { rfq } = rows[0];
        const quiet = rows.filter((x) => x.quote.status === "invited");
        const names = (x: typeof rows) => x.map((s) => s.supplier).join(", ");
        const jobs = [
          { kind: "send", who: quiet.filter((x) => !x.quote.viewedAt), when: today(rfq.createdAt) < D, title: "send their link again to", note: "They haven't opened it yet." },
          { kind: "last", who: quiet, when: rfq.dueOn <= addDays(D, 1), title: "ask for a price from", note: `The request closes ${rfq.dueOn === D ? "today" : "tomorrow"}.` },
          { kind: "price", who: rows.filter((x) => x.asked && addDays(today(new Date(x.asked)), r.quotes_in.days) <= D), when: true, title: "ask for an answer from", note: "You asked for a better price and they haven't answered." },
        ].filter((j) => j.when && j.who.length);
        // One reminder at a time: the most pressing.
        const j = jobs.at(-1);
        if (!j) continue;
        const key = `buy:${rfq.id}:${j.kind}${j.kind === "price" ? `:${today(new Date(j.who[0].asked!))}` : ""}`;
        still.push(key);
        await make(tx, studioId, { key, to: rfq.createdById ?? (await pick(tx, studioId, DOES.buy)), title: `${rfq.number}: ${j.title} ${names(j.who)}`.slice(0, 200), note: `${rfq.title}. ${j.note}`, due: D, leadId: rfq.leadId });
      }
      // Answered, closed or cancelled in the meantime: nothing left to do.
      await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "buy:%"), still.length ? notInArray(tasks.autoKey, still) : undefined));
    }

    if (r.pay_chase.on) {
      const late = await tx.select({ p: clientPayments, lead: leads }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).where(and(eq(clientPayments.studioId, studioId), isNull(clientPayments.paidOn), sql`${clientPayments.netFils} > ${clientPayments.creditNetFils}`, isNotNull(clientPayments.invoicedOn), lt(clientPayments.dueOn, addDays(D, 1 - r.pay_chase.days)))).orderBy(asc(clientPayments.dueOn));
      for (const { p, lead } of late) await make(tx, studioId, { key: `late:${p.id}:${p.dueOn}`, to: lead.ownerId ?? managers[0] ?? null, title: `Ask ${(await clientOf(tx, lead)).name} about invoice ${p.invoiceNo}`, note: `${money(owedOf(p))}${p.receivedFils ? " left" : ""}, due ${dayText(p.dueOn)}`, due: D, leadId: lead.id, call: true });
    }

    await sweepTerms(tx, studioId, r);
    await sweepAccounts(tx, studioId, r);
    await tx.delete(sentForms).where(and(eq(sentForms.studioId, studioId), lt(sentForms.createdAt, new Date(Date.now() - 60 * 86_400_000))));
    if (r.payroll.on) await sweepPay(tx, studioId);
    await sweepChecks(tx, studioId, { check: r.buy_check.on, signs: r.signs.on }, r.buy_check.days);
    if (r.submittals.on) await sweepSubmittals(tx, studioId, r.submittals.days);
    if (r.company_tax.on) await sweepTax(tx, studioId, r.company_tax.days);
    if (r.change_wait.on) await sweepQuestions(tx, studioId);
    await sweepOwn(tx, studioId);
    await sweepRepeats(tx, studioId);
  });
}
const PASSED = "Passed to the next salesperson: nobody had called";

export async function sweepAll() {
  await eachStudio("Automations failed", (id) => sweep(id));
}

// Client payments ---------------------------------------------------------------------

/** Clients' money is for the people who look after it, and for whoever sold the job. */
export const seesPayments = (role: Role, userId: string, lead: { ownerId: string | null; createdById: string | null }, covers?: readonly string[]) => can(role, "manage_money") || role === "sales_coordinator" || (role === "salesperson" && isTheirs({ userId, covers }, lead));
