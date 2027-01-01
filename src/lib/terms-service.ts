/** Contract time on a won job: what held it up, the notice to the client, their answer, and the retention. */
import "server-only";
import { and, asc, desc, eq, gte, isNotNull, isNull, lt, lte, ne, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, approvals, clientPayments, clients, jobDelays, jobQuestions, jobTerms, leads, memberships, milestones, siteChanges, siteReports, studios, tasks, type Role } from "@/db/schema";
import type { Rules } from "./automations";
import { DOES } from "./automations";
import { make, pick, clientOf } from "./automation-service";
import { dateHolds, rehold } from "./hold";
import { addDays, dayText, isId, money, plural, today } from "./procurement";
import { fail, need, record, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { leadFor, notify, ownLead } from "./studio-service";
import { CAUSES, USUAL, isCause, lasted, noticeBy, type CauseKey, type Terms } from "./terms";

type Lead = typeof leads.$inferSelect;
export type Delay = typeof jobDelays.$inferSelect;
const pathOf = (leadId: string) => `/projects/${leadId}/time`;
const ours = Object.entries(CAUSES).filter(([, c]) => c.ours).map(([k]) => k as CauseKey);

const seesJob = (actor: Pick<Actor, "role" | "userId">, lead: Lead) => actor.role !== "partner" && (can(actor.role, "view_procurement") || can(actor.role, "view_all_leads") || ownLead(actor as Actor, lead));
/** The job, locked, if it is won and this person works on it. */
async function jobFor(tx: Tx, actor: Actor, leadId: string) {
  if (!isId(leadId)) fail("Job not found");
  const lead = await leadFor(tx, actor, leadId);
  if (!seesJob(actor, lead)) fail("Job not found");
  if (lead.stage !== "won") fail("This job isn't won yet");
  return lead;
}
const withRole = async (tx: Tx, studioId: string, roles: Role[]) => (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, roles)))).map((m) => m.id);
const termsIn = async (tx: Tx | typeof db, leadId: string): Promise<Terms> => (await tx.select().from(jobTerms).where(eq(jobTerms.leadId, leadId)))[0] ?? USUAL;
/** The reminder to give notice is no longer needed. */
const settled = (tx: Tx, studioId: string, id: string) => tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), eq(tasks.autoKey, `notice:${id}`)));

// The contract ----------------------------------------------------------------------------

export async function saveTime(actor: Actor, leadId: string, input: Pick<Terms, "finishOn" | "noticeDays" | "penaltyFils" | "penaltyCapPct">) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const lead = await jobFor(tx, actor, leadId);
    await tx.insert(jobTerms).values({ ...input, leadId, studioId: lead.studioId }).onConflictDoUpdate({ target: jobTerms.leadId, set: { ...input, updatedAt: new Date() } });
    await record(tx, actor, { leadId }, `Saved the contract time${input.finishOn ? `: finish by ${dayText(input.finishOn)}` : ""}`);
  });
}
export async function saveRetention(actor: Actor, leadId: string, input: Pick<Terms, "retentionBps" | "defectsMonths">) {
  need(actor, "manage_money");
  await db.transaction(async (tx) => {
    const lead = await jobFor(tx, actor, leadId);
    const before = await termsIn(tx, leadId);
    const [invoiced] = await tx.select({ id: clientPayments.id }).from(clientPayments).where(and(eq(clientPayments.leadId, leadId), isNotNull(clientPayments.hold), isNotNull(clientPayments.invoicedOn))).limit(1);
    if (invoiced && before.retentionBps !== input.retentionBps) fail("The retention is already invoiced, so its share can't change");
    await tx.insert(jobTerms).values({ ...input, leadId, studioId: lead.studioId }).onConflictDoUpdate({ target: jobTerms.leadId, set: { ...input, updatedAt: new Date() } });
    await rehold(tx, lead);
    await dateHolds(tx, lead);
    await record(tx, actor, { leadId }, `Set the retention to ${input.retentionBps / 100}% for ${plural(input.defectsMonths, "month")}`);
  });
}

// What held the job up -----------------------------------------------------------------------

export type DelayInput = { cause: CauseKey; what: string; startedOn: string; endedOn: string | null };
function check(input: DelayInput) {
  if (!isCause(input.cause)) fail("Say what it was down to");
  if (input.startedOn > today() || (input.endedOn && input.endedOn > today())) fail("Only days that have been, not days to come");
  if (input.endedOn && input.endedOn < input.startedOn) fail("It ended before it started");
}
async function insert(tx: Tx, lead: Lead, input: DelayInput & { autoKey?: string; createdById?: string | null }) {
  const [{ last }] = await tx.select({ last: sql<number | null>`max(${jobDelays.no})` }).from(jobDelays).where(eq(jobDelays.leadId, lead.id));
  const [made] = await tx.insert(jobDelays).values({ ...input, studioId: lead.studioId, leadId: lead.id, no: Number(last ?? 0) + 1 }).onConflictDoNothing().returning();
  return made as Delay | undefined;
}
async function lockDelay(tx: Tx, actor: Actor, id: string) {
  const [ref] = isId(id) ? await tx.select({ leadId: jobDelays.leadId }).from(jobDelays).where(and(eq(jobDelays.id, id), eq(jobDelays.studioId, actor.studioId))) : [];
  if (!ref) fail("Delay not found");
  const lead = await jobFor(tx, actor, ref.leadId);
  const [delay] = await tx.select().from(jobDelays).where(eq(jobDelays.id, id));
  if (!delay) fail("Delay not found");
  return { lead, delay };
}

export async function addDelay(actor: Actor, leadId: string, input: DelayInput) {
  need(actor, "receive_goods");
  check(input);
  await db.transaction(async (tx) => {
    const lead = await jobFor(tx, actor, leadId);
    const d = await insert(tx, lead, { ...input, createdById: actor.userId });
    await record(tx, actor, { leadId }, `Noted delay ${d!.no}: ${input.what}`);
  });
}
/** The site report says why nothing moved. One that is still going on isn't written twice. */
export async function delayFromReport(tx: Tx, actor: Actor, lead: Lead, input: { cause: CauseKey; what: string; day: string }) {
  if (!isCause(input.cause)) fail("Say what it was down to");
  const [going] = await tx.select().from(jobDelays).where(and(eq(jobDelays.leadId, lead.id), eq(jobDelays.cause, input.cause), isNull(jobDelays.endedOn), isNull(jobDelays.autoKey)));
  if (going) {
    if (input.day < going.startedOn && going.status === "noted") await tx.update(jobDelays).set({ startedOn: input.day }).where(eq(jobDelays.id, going.id));
    return;
  }
  const over = await tx.select().from(jobDelays).where(and(eq(jobDelays.leadId, lead.id), eq(jobDelays.cause, input.cause), isNull(jobDelays.autoKey)));
  if (over.some((d) => d.startedOn <= input.day && d.endedOn! >= input.day)) return;
  const d = await insert(tx, lead, { cause: input.cause, what: input.what, startedOn: input.day, endedOn: null, createdById: actor.userId });
  await record(tx, actor, { leadId: lead.id }, `Noted delay ${d!.no}: ${input.what}`);
}
export async function saveDelay(actor: Actor, id: string, input: DelayInput) {
  need(actor, "receive_goods");
  check(input);
  await db.transaction(async (tx) => {
    const { delay, lead } = await lockDelay(tx, actor, id);
    if (delay.status !== "noted") fail("The client has seen this one. Only its last day can change.");
    await tx.update(jobDelays).set(input).where(eq(jobDelays.id, id));
    if (CAUSES[input.cause].ours) await settled(tx, lead.studioId, id);
  });
}
/** The hold-up is over. The record keeps the day. */
export async function endDelay(actor: Actor, id: string, endedOn: string) {
  need(actor, "receive_goods");
  await db.transaction(async (tx) => {
    const { delay, lead } = await lockDelay(tx, actor, id);
    check({ ...delay, endedOn });
    if (delay.status === "agreed") fail("The client has agreed the days already");
    await tx.update(jobDelays).set({ endedOn }).where(eq(jobDelays.id, id));
    await record(tx, actor, { leadId: lead.id }, `Delay ${delay.no} ended on ${dayText(endedOn)}`);
  });
}
export async function dropDelay(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { delay, lead } = await lockDelay(tx, actor, id);
    if (delay.status === "agreed") fail("The client has agreed to this one");
    await tx.update(jobDelays).set({ status: delay.status === "dropped" ? "noted" : "dropped", sentAt: null }).where(eq(jobDelays.id, id));
    await settled(tx, lead.studioId, id);
    await record(tx, actor, { leadId: lead.id }, delay.status === "dropped" ? `Took delay ${delay.no} up again` : `Delay ${delay.no} won't be claimed`);
  });
}

/** Tells the client, on their page. Sending it again with other days replaces what they see; the first day of notice stays. */
export async function sendNotice(actor: Actor, id: string, days: number) {
  need(actor, "manage_procurement");
  if (!Number.isInteger(days) || days < 1 || days > 730) fail("Ask for 1 to 730 days");
  await db.transaction(async (tx) => {
    const { delay, lead } = await lockDelay(tx, actor, id);
    if (CAUSES[delay.cause].ours) fail("This one is ours. It stays in the record, but the client can't be asked for days.");
    if (delay.status === "agreed") fail("The client has agreed already");
    if (lead.handedOverAt) fail("The job is handed over");
    const sentAt = new Date();
    await tx.update(jobDelays).set({ status: "sent", days, sentAt, noticeOn: delay.noticeOn ?? today(sentAt), decidedAt: null, decidedBy: null, note: null }).where(eq(jobDelays.id, id));
    await settled(tx, lead.studioId, id);
    await record(tx, actor, { leadId: lead.id }, `${delay.noticeOn ? "Updated the notice" : "Gave the client notice"} of delay ${delay.no}, ${plural(days, "day")}`);
    await tx.insert(activities).values({ studioId: lead.studioId, leadId: lead.id, type: "system", body: `Notice of delay ${delay.no} is on the client's page: ${plural(days, "more day")}` });
    await notify(tx, lead.studioId, [lead.ownerId], actor.userId, { title: `The client was told about a delay of ${plural(days, "day")}`, detail: lead.title, href: pathOf(lead.id) });
  });
}

/** Agreed days move the contract. The programme is the plan and stays, unless its last step is the only promise there is. What is held up longer than today is a new entry. */
async function agree(tx: Tx, lead: Lead, delay: Delay, days: number, by: string, note: string | null) {
  await tx.update(jobDelays).set({ status: "agreed", days, decidedAt: new Date(), decidedBy: by, note, endedOn: delay.endedOn ?? today() }).where(eq(jobDelays.id, delay.id));
  const moved = await tx.update(jobTerms).set({ finishOn: sql`${jobTerms.finishOn} + ${days}::int`, updatedAt: new Date() }).where(and(eq(jobTerms.leadId, lead.id), isNotNull(jobTerms.finishOn))).returning({ id: jobTerms.leadId });
  const [end] = await tx.select().from(milestones).where(eq(milestones.leadId, lead.id)).orderBy(desc(milestones.dueOn), desc(milestones.startOn)).limit(1);
  if (!moved.length && end && end.progress < 100) await tx.update(milestones).set({ dueOn: addDays(end.dueOn, days), updatedAt: new Date() }).where(eq(milestones.id, end.id));
  await dateHolds(tx, lead);
  await settled(tx, lead.studioId, delay.id);
}
/** Agreed by letter or in a meeting: someone writes down with whom. */
export async function recordAgreed(actor: Actor, id: string, input: { days: number; by: string; note: string | null }) {
  need(actor, "manage_procurement");
  if (input.days < 1 || input.days > 730) fail("Enter 1 to 730 days");
  await db.transaction(async (tx) => {
    const { delay, lead } = await lockDelay(tx, actor, id);
    if (CAUSES[delay.cause].ours) fail("This one is ours. The client can't be asked for days.");
    if (delay.status !== "sent" && delay.status !== "discuss") fail(delay.status === "agreed" ? "The client has agreed already" : "Give the client notice first");
    await agree(tx, lead, delay, input.days, input.by, input.note);
    await record(tx, actor, { leadId: lead.id }, `Wrote down that ${input.by} agreed to ${plural(input.days, "day")} for delay ${delay.no}`);
  });
}
/** The client's answer, from their page. */
export async function answerNotice(token: string, id: string, answer: { accept: boolean; name: string; note: string | null; sentAt: number }) {
  await db.transaction(async (tx) => {
    const [lead] = isId(token) ? await tx.select().from(leads).where(and(eq(leads.jobToken, token), eq(leads.stage, "won"))).for("no key update") : [];
    if (!lead) fail("This link is no longer in use. Please contact the studio.");
    const [d] = isId(id) ? await tx.select().from(jobDelays).where(and(eq(jobDelays.id, id), eq(jobDelays.leadId, lead.id))) : [];
    if (!d || d.status !== "sent" || d.sentAt?.getTime() !== answer.sentAt) fail("The studio changed this. Please reload the page.");
    if (answer.accept) await agree(tx, lead, d, d.days!, answer.name, answer.note);
    else await tx.update(jobDelays).set({ status: "discuss", decidedAt: new Date(), decidedBy: answer.name, note: answer.note }).where(eq(jobDelays.id, id));
    const said = answer.accept ? `agreed to ${plural(d.days!, "more day")}` : "wants to talk about the delay";
    await record(tx, { studioId: lead.studioId, name: answer.name }, { leadId: lead.id }, `${answer.accept ? `Agreed to ${plural(d.days!, "more day")}` : "Wants to talk"}, delay ${d.no}${answer.note ? `. ${answer.note}` : ""}`);
    await tx.insert(activities).values({ studioId: lead.studioId, leadId: lead.id, type: "system", body: `${answer.name} ${said}${answer.note ? `. ${answer.note}` : ""}` });
    await notify(tx, lead.studioId, [lead.ownerId, d.createdById, ...(await withRole(tx, lead.studioId, ["owner", "project_manager"]))], null, { title: `${answer.name} ${said}`, detail: answer.note ?? lead.title, href: pathOf(lead.id) });
    if (!answer.accept) await make(tx, lead.studioId, { key: `discuss:${d.id}:${answer.sentAt}`, to: await pick(tx, lead.studioId, DOES.run), title: `Talk to ${(await clientOf(tx, lead)).name} about the delay`, note: `${lead.title}: ${d.what}${answer.note ? `. They wrote: ${answer.note}` : ""}`.slice(0, 500), due: today(), leadId: lead.id, call: true });
  });
}

// What time brings -------------------------------------------------------------------------------

/** Notes hold-ups that the app can see by itself, ends them when they are settled, and warns before the time for a notice runs out. */
export async function sweepTerms(tx: Tx, studioId: string, r: Rules) {
  const D = today();
  if (r.notice.on) {
    const live = and(eq(leads.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt));
    const [changes, permits, unpaid, asked] = await Promise.all([
      tx.select({ x: siteChanges, lead: leads }).from(siteChanges).innerJoin(leads, eq(leads.id, siteChanges.leadId)).where(and(live, eq(siteChanges.status, "sent"), lt(siteChanges.sentAt, new Date(Date.now() - 7 * 86_400_000)))),
      tx.select({ x: approvals, lead: leads }).from(approvals).innerJoin(leads, eq(leads.id, approvals.leadId)).where(and(live, eq(approvals.stage, "start"), eq(approvals.status, "submitted"), lt(approvals.submittedOn, addDays(D, -21)))),
      tx.select({ x: clientPayments, lead: leads }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).where(and(live, isNull(clientPayments.paidOn), sql`${clientPayments.netFils} > ${clientPayments.creditNetFils}`, isNotNull(clientPayments.invoicedOn), lt(clientPayments.dueOn, addDays(D, -14)))),
      tx.select({ x: jobQuestions, lead: leads }).from(jobQuestions).innerJoin(leads, eq(leads.id, jobQuestions.leadId)).where(and(live, eq(jobQuestions.status, "sent"), lt(jobQuestions.dueOn, D))),
    ]);
    const seen = [
      ...changes.map(({ x, lead }) => ({ lead, autoKey: `change:${x.id}:${x.sentAt!.getTime()}`, cause: "decision" as const, what: `Change ${x.no} is waiting for an answer: ${x.title}`, startedOn: addDays(today(x.sentAt!), 7) })),
      ...permits.map(({ x, lead }) => ({ lead, autoKey: `permit:${x.id}:${x.submittedOn}`, cause: "authority" as const, what: `${x.name} was sent to ${x.authority} on ${dayText(x.submittedOn)} and isn't approved`, startedOn: addDays(x.submittedOn!, 21) })),
      ...unpaid.map(({ x, lead }) => ({ lead, autoKey: `pay:${x.id}`, cause: "payment" as const, what: `Invoice ${x.invoiceNo} was due on ${dayText(x.dueOn)}`, startedOn: addDays(x.dueOn, 14) })),
      ...asked.map(({ x, lead }) => ({ lead, autoKey: `ask:${x.id}`, cause: "decision" as const, what: `${x.kind === "material" ? "The approval of" : "The answer to"} "${x.title}" was due on ${dayText(x.dueOn)}`, startedOn: addDays(x.dueOn, 1) })),
    ];
    const known = await tx.select({ d: jobDelays }).from(jobDelays).where(and(eq(jobDelays.studioId, studioId), isNotNull(jobDelays.autoKey)));
    const run = seen.length ? await pick(tx, studioId, DOES.run) : null;
    for (const { lead, ...s } of seen) {
      if (known.some(({ d }) => d.leadId === lead.id && d.autoKey === s.autoKey)) continue;
      const d = await insert(tx, lead, { ...s, endedOn: null });
      if (d) await notify(tx, studioId, [run], null, { title: `Possible delay noted: ${lead.title}`, detail: s.what, href: pathOf(lead.id) });
    }
    for (const { d } of known) if (!d.endedOn && !seen.some((s) => s.lead.id === d.leadId && s.autoKey === d.autoKey)) await tx.update(jobDelays).set({ endedOn: D < d.startedOn ? d.startedOn : D }).where(eq(jobDelays.id, d.id));

    const open = await tx.select({ d: jobDelays, lead: leads, noticeDays: jobTerms.noticeDays }).from(jobDelays).innerJoin(leads, eq(leads.id, jobDelays.leadId)).leftJoin(jobTerms, eq(jobTerms.leadId, jobDelays.leadId)).where(and(live, eq(jobDelays.status, "noted")));
    for (const { d, lead, noticeDays } of open) {
      const by = noticeBy(d, noticeDays ?? USUAL.noticeDays);
      if (ours.includes(d.cause) || D < addDays(by, -r.notice.days)) continue;
      await make(tx, studioId, { key: `notice:${d.id}`, to: await pick(tx, studioId, DOES.run), title: `Tell the client about delay ${d.no}, or drop it: ${lead.title}`.slice(0, 200), note: `${d.what}. ${by < D ? `The time for a notice ended on ${dayText(by)}. Check your contract and send it today.` : `The last day for a notice is ${dayText(by)}.`}`.slice(0, 500), due: by < D ? D : by, leadId: lead.id });
    }
  }
  const waiting = await tx.selectDistinct({ lead: leads }).from(leads).innerJoin(clientPayments, eq(clientPayments.leadId, leads.id)).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt), isNotNull(clientPayments.hold), isNull(clientPayments.invoicedOn)));
  for (const { lead } of waiting) await dateHolds(tx, lead);
  if (r.retention.on) {
    const soon = await tx.select({ p: clientPayments, lead: leads }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).where(and(eq(clientPayments.studioId, studioId), eq(clientPayments.hold, 2), isNull(clientPayments.invoicedOn), isNotNull(leads.handedOverAt), ne(leads.stage, "lost"), lt(clientPayments.dueOn, addDays(D, r.retention.days + 1))));
    for (const { p, lead } of soon) await make(tx, studioId, { key: `retention:${p.id}`, to: await pick(tx, studioId, DOES.run), title: `Last walk before the retention is due: ${lead.title}`.slice(0, 200), note: `${money(p.netFils + p.vatFils)} falls due on ${dayText(p.dueOn)}. Put right what is still open, so nothing holds it back.`, due: addDays(p.dueOn, -14) < D ? D : addDays(p.dueOn, -14), leadId: lead.id });
  }
}

// Reading ----------------------------------------------------------------------------------------

export async function termsOf(leadId: string) {
  const [terms, delays, reports, kept] = await Promise.all([
    termsIn(db, leadId),
    db.select().from(jobDelays).where(eq(jobDelays.leadId, leadId)).orderBy(desc(jobDelays.no)),
    db.select({ day: siteReports.day, heldUp: siteReports.heldUp }).from(siteReports).where(eq(siteReports.leadId, leadId)).orderBy(asc(siteReports.day)),
    db.select().from(clientPayments).where(and(eq(clientPayments.leadId, leadId))).orderBy(asc(clientPayments.position)),
  ]);
  const D = today();
  return {
    terms, payments: kept,
    delays: delays.map((d) => ({ ...d, ours: CAUSES[d.cause].ours, lasted: lasted(d, D), noticeBy: noticeBy(d, terms.noticeDays), proof: reports.filter((x) => x.day >= d.startedOn && x.day <= (d.endedOn ?? D)).length })),
  };
}
export type DelayRow = Awaited<ReturnType<typeof termsOf>>["delays"][number];

/** Delays nobody has told the client about, soonest deadline first. */
export async function noticesDue(studioId: string) {
  const rows = await db.select({ d: jobDelays, title: leads.title, noticeDays: jobTerms.noticeDays }).from(jobDelays).innerJoin(leads, eq(leads.id, jobDelays.leadId)).leftJoin(jobTerms, eq(jobTerms.leadId, jobDelays.leadId)).where(and(eq(jobDelays.studioId, studioId), eq(jobDelays.status, "noted"), eq(leads.stage, "won"), isNull(leads.handedOverAt)));
  return rows.filter((r) => !CAUSES[r.d.cause].ours).map((r) => ({ ...r.d, title: r.title, days: lasted(r.d, today()), by: noticeBy(r.d, r.noticeDays ?? USUAL.noticeDays) })).sort((a, b) => a.by.localeCompare(b.by));
}

/** What the client's page shows. Only what was sent to them, never the studio's own reasons. */
export async function noticesByJob(leadId: string) {
  const rows = await db.select().from(jobDelays).where(and(eq(jobDelays.leadId, leadId), inArray(jobDelays.status, ["sent", "agreed", "discuss"]))).orderBy(desc(jobDelays.no));
  return rows.map((d) => ({ id: d.id, no: d.no, say: CAUSES[d.cause].say, what: d.what, startedOn: d.startedOn, endedOn: d.endedOn, days: d.days!, status: d.status, sentAt: d.sentAt!, noticeOn: d.noticeOn!, decidedAt: d.decidedAt, decidedBy: d.decidedBy, note: d.note }));
}
/** One notice as a letter. */
export async function noticeByToken(token: string, id: string) {
  if (!isId(token) || !isId(id)) return null;
  const [row] = await db.select({ lead: { id: leads.id, title: leads.title, building: leads.building, community: leads.community }, client: { name: clients.name, company: clients.company }, studio: studios }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).innerJoin(studios, eq(studios.id, leads.studioId)).where(and(eq(leads.jobToken, token), eq(leads.stage, "won")));
  if (!row) return null;
  const notice = (await noticesByJob(row.lead.id)).find((n) => n.id === id);
  if (!notice) return null;
  const [{ finishOn }, reports] = await Promise.all([
    termsIn(db, row.lead.id),
    db.select({ id: siteReports.id }).from(siteReports).where(and(eq(siteReports.leadId, row.lead.id), gte(siteReports.day, notice.startedOn), lte(siteReports.day, notice.endedOn ?? today()))).limit(1),
  ]);
  // Once agreed, the finish day has moved already.
  const before = finishOn && notice.status === "agreed" ? null : finishOn;
  return { ...row, notice, proof: reports.length > 0, finishOn: before, wanted: before && addDays(before, notice.days) };
}
