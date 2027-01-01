/** The parts of a customer's life before and after the job: the decision day, the handover to the team, reviews, friends and the forecast. */
import "server-only";
import { and, count, desc, eq, notInArray, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { clientPayments, clientReviews, leads, memberships, milestones, quotationLines, quotations, studioSettings, tasks, users } from "@/db/schema";
import * as auto from "./automation-service";
import { ownLeads, chances } from "./lead-data";
import { SALES_DESK, canEditLead } from "./leads";
import { HANDOVER, forecast, type Deal, type Handover, type HandoverKey } from "./lifecycle";
import { addDays, dayText, isId, today } from "./procurement";
import { fail, need, type Actor } from "./procurement-service";
import { quoteTotals } from "./quotes";
import { can } from "./roles";
import { leadFor, log, notify } from "./studio-service";

/** The day the client decides moves the forecast and the next call. */
export async function setCloseOn(actor: Actor, leadId: string, day: string | null) {
  await db.transaction(async (tx) => {
    const lead = isId(leadId) ? await leadFor(tx, actor, leadId) : fail("Lead not found");
    if (!canEditLead(actor.role, actor.userId, lead, actor.covers)) fail("You can't change this lead");
    if (lead.stage === "won" || lead.stage === "lost") fail("This lead is closed");
    if (day && (day < today() || day > addDays(today(), 730))) fail("Choose a day from today on");
    if (lead.closeOn === day) return;
    await tx.update(leads).set({ closeOn: day, updatedAt: new Date() }).where(eq(leads.id, leadId));
    await log(tx, actor.studioId, leadId, actor.userId, day ? `They decide on ${dayText(day)}${lead.closeOn ? `, was ${dayText(lead.closeOn)}` : ""}` : "No decision day any more");
    await auto.onCloseDay(tx, lead, day);
  });
}
export async function saveHandover(actor: Actor, leadId: string, input: Partial<Record<HandoverKey, string>>) {
  await db.transaction(async (tx) => {
    const lead = isId(leadId) ? await leadFor(tx, actor, leadId) : fail("Lead not found");
    if (!canEditLead(actor.role, actor.userId, lead, actor.covers)) fail("You can't change this lead");
    if (lead.stage !== "won") fail("This is for jobs you have won");
    const said = Object.fromEntries((Object.keys(HANDOVER) as HandoverKey[]).flatMap((k) => { const v = input[k]?.trim().slice(0, 1_000); return v ? [[k, v]] : []; })) as Handover;
    if (!said.promised) fail("Say what you promised, or write 'nothing'");
    await tx.update(leads).set({ handover: { ...said, by: actor.name, on: today() }, updatedAt: new Date() }).where(eq(leads.id, leadId));
    await auto.onHandedToTeam(tx, actor.studioId, leadId);
    if (lead.handover) return;
    await log(tx, actor.studioId, leadId, actor.userId, "Handed the job over to the project team");
    const team = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), inArray(memberships.role, ["project_manager", "designer"])));
    await notify(tx, actor.studioId, team.map((t) => t.id), actor.userId, { title: `Handover notes: ${lead.title}`, detail: `What was promised: ${said.promised}`.slice(0, 200), href: `/projects/${leadId}/site` });
  });
}

// From the client -------------------------------------------------------------------------------------

export async function review(jobToken: string, input: { stars: number; body: string | null; name: string; mayShow: boolean }) {
  await db.transaction(async (tx) => {
    const [lead] = isId(jobToken) ? await tx.select().from(leads).where(and(eq(leads.jobToken, jobToken), eq(leads.stage, "won"))).for("no key update") : [];
    if (!lead) fail("This link is no longer in use. Please contact the studio.");
    if (!lead.handedOverAt) fail("You can do this after the handover");
    const [row] = await tx.insert(clientReviews).values({ ...input, leadId: lead.id, studioId: lead.studioId }).onConflictDoNothing().returning();
    if (!row) fail("You have already told us. Thank you.");
    await log(tx, lead.studioId, lead.id, null, `${input.name} gave ${input.stars} of 5 stars${input.body ? `: ${input.body}` : ""}`);
    await auto.onReview(tx, lead, input.stars, input.body);
  });
}
/** A review with the link for friends, when the enquiry page is on. */
export async function reviewOf(leadId: string) {
  const [row] = await db.select({ r: clientReviews, page: studioSettings.enquiryToken }).from(clientReviews).leftJoin(studioSettings, eq(studioSettings.studioId, clientReviews.studioId)).where(eq(clientReviews.leadId, leadId));
  return row ? { ...row.r, friendPath: row.page ? `/enquire/${row.page}?from=${row.r.token}` : null } : null;
}

// For the lead page and the managers ------------------------------------------------------------------------

export async function lifeOf(leadId: string) {
  const [said, [pay], [steps], [friends], [wrote]] = await Promise.all([
    reviewOf(leadId),
    db.select({ all: count(), paid: sql<number>`(count(*) filter (where ${clientPayments.paidOn} is not null or ${clientPayments.netFils} = ${clientPayments.creditNetFils}))::int` }).from(clientPayments).where(eq(clientPayments.leadId, leadId)),
    db.select({ n: count() }).from(milestones).where(eq(milestones.leadId, leadId)),
    db.select({ n: count() }).from(leads).where(eq(leads.referredById, leadId)),
    db.select({ n: count() }).from(tasks).where(and(eq(tasks.leadId, leadId), sql`${tasks.doneAt} is null`, sql`${tasks.autoKey} like 'answer:%'`)),
  ]);
  return { review: said, payments: pay, steps: steps.n, friends: friends.n, waiting: wrote.n > 0 };
}
export async function reviewsOf(actor: Actor) {
  need(actor, "manage_team");
  return db.select({ r: clientReviews, title: leads.title, owner: users.name }).from(clientReviews).innerJoin(leads, eq(leads.id, clientReviews.leadId)).leftJoin(users, eq(users.id, leads.ownerId)).where(eq(clientReviews.studioId, actor.studioId)).orderBy(desc(clientReviews.createdAt)).limit(50);
}
export async function forecastOf(actor: Actor) {
  if (!SALES_DESK.includes(actor.role)) fail("Your role can't do that");
  const rows = await db.select().from(leads).where(and(eq(leads.studioId, actor.studioId), notInArray(leads.stage, ["won", "lost"]), can(actor.role, "view_all_leads") ? undefined : ownLeads(actor)));
  const ids = rows.map((r) => r.id);
  const [chance, quotes] = await Promise.all([chances(rows), ids.length ? db.select().from(quotations).where(and(inArray(quotations.leadId, ids), inArray(quotations.status, ["ready", "sent"]))) : []]);
  const lines = quotes.length ? Map.groupBy(await db.select().from(quotationLines).where(inArray(quotationLines.quotationId, quotes.map((q) => q.id))), (l) => l.quotationId) : new Map();
  const deals = rows.map((l): Deal => {
    const q = quotes.filter((x) => x.leadId === l.id).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
    // A price on paper says more than a budget.
    const valueAed = q ? Math.round(quoteTotals(q, lines.get(q.id) ?? []).netFils / 100) : (l.budgetMaxAed ?? l.budgetMinAed ?? 0);
    return { id: l.id, title: l.title, ownerId: l.ownerId, stage: l.stage, stageAt: l.stageAt, valueAed, chance: chance.get(l.id)!.pct, closeOn: l.closeOn };
  });
  return { ...forecast(deals, today()), noValue: deals.filter((d) => !d.valueAed) };
}
export async function setCommission(actor: Actor, userId: string, bps: number) {
  need(actor, "manage_team");
  if (!Number.isInteger(bps) || bps < 0 || bps > 2_000) fail("Commission can be 0 to 20%");
  const [row] = isId(userId) ? await db.update(memberships).set({ commissionBps: bps }).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, userId))).returning({ id: memberships.id }) : [];
  if (!row) fail("Person not found");
}
