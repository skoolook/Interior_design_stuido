import "server-only";
import { and, desc, eq, isNull, like, or } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, approvals, clients, leads, tasks } from "@/db/schema";
import type { StudioContext } from "./auth";
import { onContact } from "./automation-service";
import { toCollect } from "./client-money";
import { getLeadForUser, getStudioSettings, visibleLeads } from "./lead-data";
import { OPEN_STAGES, canEditLead } from "./leads";
import { addDays, dayText, today } from "./procurement";
import { actorOf, listOrders } from "./procurement-data";
import { auditBills, fail } from "./procurement-service";
import { can } from "./roles";
import { listJobs, listQuotes, listTasks } from "./studio-data";
import { createTask, setTaskDone } from "./studio-service";
import { tasksFor } from "./today";
import { speaksForOwner } from "./authority";

/** Everything that waits for one person today, from every corner of the studio. The dashboard and the focus view share it. */
export async function dayOf(ctx: StudioContext) {
  const { user, studio, role } = ctx;
  const money = can(role, "manage_money");
  const [settings, orders, bills, quotes, todos, jobs, collect, permits, rows] = await Promise.all([
    getStudioSettings(studio.id),
    can(role, "view_procurement") ? listOrders(studio.id) : [],
    money ? auditBills(db, studio.id) : [],
    listQuotes(ctx), listTasks(ctx, { mine: true }), listJobs(ctx),
    money ? toCollect(studio.id) : null,
    db.select({ id: approvals.id, leadId: approvals.leadId, name: approvals.name, status: approvals.status, note: approvals.note, assigneeId: approvals.assigneeId, title: leads.title }).from(approvals).innerJoin(leads, eq(leads.id, approvals.leadId)).where(and(eq(approvals.studioId, studio.id), eq(approvals.assigneeId, user.id), eq(approvals.status, "changes"))),
    db
      .select({
        id: leads.id, title: leads.title, clientName: clients.name, phone: clients.phone, stage: leads.stage, community: leads.community, score: leads.score, budgetMaxAed: leads.budgetMaxAed,
        wonValueAed: leads.wonValueAed, createdAt: leads.createdAt, assignedAt: leads.assignedAt, firstContactAt: leads.firstContactAt, closedAt: leads.closedAt, ownerId: leads.ownerId, createdById: leads.createdById,
      })
      .from(leads)
      .innerJoin(clients, eq(clients.id, leads.clientId))
      .where(visibleLeads(ctx))
      .orderBy(desc(leads.score)),
  ]);
  const now = today();
  const open = rows.filter((r) => OPEN_STAGES.includes(r.stage));
  // A call to make in three months isn't work for today.
  const isLater = (t: { dueOn: string | null }) => !!t.dueOn && t.dueOn > addDays(now, 2);
  const todo = todos.filter((t) => !t.doneAt);
  const list = tasksFor({ me: { id: user.id, role, owner: speaksForOwner(settings, { id: user.id, role }) }, minutes: settings.speedToLeadMinutes, leads: open, orders, bills, quotes, todos: todo.filter((t) => !isLater(t)).map((t) => ({ ...t, sees: open.some((l) => l.id === t.leadId) })), jobs, payments: collect?.rows, permits, today: now });
  return { settings, orders, bills, quotes, jobs, collect, rows, open, tasks: list, later: todo.filter(isLater), now };
}

export type FocusCard = Awaited<ReturnType<typeof focusOf>>[number];
/** Today's work with what one needs to know before doing it. */
export async function focusOf(ctx: StudioContext) {
  const { tasks: list, rows } = await dayOf(ctx);
  const ids = [...new Set(list.map((t) => t.leadId).filter((x): x is string => !!x))].filter((id) => rows.some((r) => r.id === id));
  // Nobody should have to open the lead to remember where they left it.
  const last = ids.length ? await db.selectDistinctOn([activities.leadId], { leadId: activities.leadId, body: activities.body, at: activities.createdAt }).from(activities).where(and(inArray(activities.leadId, ids), inArray(activities.type, ["note", "call", "whatsapp", "email", "meeting", "site_visit"]))).orderBy(activities.leadId, desc(activities.createdAt)) : [];
  const taskIds = list.map((t) => t.taskId).filter((x): x is string => !!x);
  const made = new Set(taskIds.length ? (await db.select({ id: tasks.id }).from(tasks).where(and(inArray(tasks.id, taskIds), or(like(tasks.autoKey, "own:%"), like(tasks.autoKey, "repeat:%"))))).map((t) => t.id) : []);
  return list.map((t) => {
    const lead = rows.find((r) => r.id === t.leadId);
    const l = last.find((x) => x.leadId === t.leadId);
    return {
      ...t,
      last: l ? { body: l.body.slice(0, 240), on: dayText(today(l.at)) } : null,
      // Talking to a client is only logged on leads this person may change.
      /** Made by an automation or a habit, so it can be turned down. */
      made: made.has(t.taskId ?? ""),
      talk: !!t.talk && !!lead && canEditLead(ctx.role, ctx.user.id, lead, ctx.covers),
    };
  });
}

/** A call is over: what was said, and when to call again. */
export async function afterCall(ctx: StudioContext, input: { leadId: string; taskId: string | null; talked: boolean; note: string | null; again: number | null; /** Just a note: nobody was called. */ only?: "note" }) {
  const lead = await getLeadForUser(ctx, input.leadId);
  if (!lead || !canEditLead(ctx.role, ctx.user.id, lead, ctx.covers)) fail("You can't update this lead");
  if (input.only) {
    await db.insert(activities).values({ studioId: ctx.studio.id, leadId: lead.id, userId: ctx.user.id, type: "note", body: input.note! });
    await db.update(leads).set({ updatedAt: new Date() }).where(eq(leads.id, lead.id));
    return;
  }
  const [client] = await db.select({ name: clients.name }).from(clients).where(eq(clients.id, lead.clientId));
  await db.transaction(async (tx) => {
    await tx.insert(activities).values({ studioId: ctx.studio.id, leadId: lead.id, userId: ctx.user.id, type: "call", body: input.note || (input.talked ? "We talked" : "No answer") });
    await tx.update(leads).set({ updatedAt: new Date(), ...(lead.firstContactAt ? {} : { firstContactAt: new Date() }) }).where(eq(leads.id, lead.id));
    await onContact(tx, lead, ctx.user.id);
  });
  const actor = actorOf(ctx);
  if (input.taskId) await setTaskDone(actor, input.taskId, true);
  if (!input.again) return;
  const dueOn = addDays(today(), input.again);
  // The follow-up plan may just have put its own next call on the list. The day the person chose wins, and there is one call, not two.
  const [planned] = await db.select().from(tasks).where(and(eq(tasks.studioId, ctx.studio.id), eq(tasks.leadId, lead.id), eq(tasks.assigneeId, ctx.user.id), eq(tasks.kind, "follow_up"), isNull(tasks.doneAt), like(tasks.autoKey, "plan:%"))).limit(1);
  if (planned) await db.update(tasks).set({ dueOn, note: [input.note, planned.note].filter(Boolean).join("\n") || null }).where(eq(tasks.id, planned.id));
  else await createTask(actor, { title: `Call ${client.name}${input.talked ? "" : " again"}`, note: input.note ?? (input.talked ? null : "No answer last time"), assigneeId: ctx.user.id, leadId: lead.id, dueOn, kind: "follow_up" });
}

/** Moves a task to another day. */
export async function putOff(ctx: StudioContext, id: string, days: number) {
  const [task] = await db.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.studioId, ctx.studio.id)));
  if (!task || task.doneAt) fail("This task is already done");
  if (task.assigneeId !== ctx.user.id && task.createdById !== ctx.user.id && !can(ctx.role, "manage_team")) fail("This task belongs to someone else");
  await db.update(tasks).set({ dueOn: addDays(today(), days), remindAt: null }).where(eq(tasks.id, id));
}
