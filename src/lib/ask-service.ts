import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads } from "@/db/schema";
import { stageName, understand, type Intent, type Show, type Who } from "./ask";
import type { StudioContext } from "./auth";
import { afterCall, dayOf } from "./day";
import { addRepeat } from "./habit-service";
import { everyText } from "./habits";
import { visibleLeads } from "./lead-data";
import { SALES_DESK, aed, timeAgo } from "./leads";
import { dayText, moneyShort, plural, today } from "./procurement";
import { actorOf } from "./procurement-data";
import { fail } from "./procurement-service";
import { QUOTE_STATUS_LABEL } from "./quotes";
import { can } from "./roles";
import { team } from "./studio-data";
import { createTask } from "./studio-service";
import { sellers } from "./team-data";

export type AnswerRow = { title: string; detail: string; href: string; hot?: boolean; /** Percent, drawn as a bar. */ part?: number };
/** What the box says back. `plan` is only a proposal: nothing has happened yet. */
export type Reply = { say: string; detail?: string; plan?: Intent; yes?: string; choices?: { leadId: string; name: string }[]; rows?: AnswerRow[]; go?: { href: string; label: string } };

const CAN = "I can put things on your list, remember what comes back, log a call, move a lead, add a lead from a message, and tell you what is late, unpaid or next.";
const on = (day: string) => (day === today() ? "today" : dayText(day));

export async function whoIs(ctx: StudioContext): Promise<Who> {
  const [rows, people] = await Promise.all([
    db.select({ id: leads.id, client: clients.name, title: leads.title, stage: leads.stage }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(visibleLeads(ctx), ne(leads.stage, "lost"))).orderBy(desc(leads.updatedAt)).limit(2000),
    team(ctx.studio.id),
  ]);
  return { leads: rows, people: people.filter((p) => p.role !== "partner").map((p) => ({ id: p.id, name: p.name.replace(/ \(sample\)$/, "") })), me: ctx.user.id, sells: SALES_DESK.includes(ctx.role) };
}

export async function answer(ctx: StudioContext, text: string, chosen?: string): Promise<Reply> {
  if (ctx.role === "partner") fail("Your role can't do that");
  const i = understand(text, today(), await whoIs(ctx), chosen);
  const about = (lead: { name: string } | null) => (lead ? `For ${lead.name}` : undefined);
  switch (i.do) {
    case "lead": return { say: "Shall I fill in a new lead?", detail: "You check it before it is saved.", go: { href: `/leads/new?${new URLSearchParams({ text: text.slice(0, 1500) })}`, label: "Fill it in" } };
    case "open": return { say: i.lead.name, go: { href: `/leads/${i.lead.leadId}`, label: "Open the lead" } };
    case "which": return { say: "Which one do you mean?", choices: i.leads };
    case "task": return { say: i.title, detail: [i.to ? `On ${i.to.name}'s list` : "On your list", `for ${on(i.dueOn)}`, about(i.lead)?.toLowerCase().replace(i.lead?.name.toLowerCase() ?? "", i.lead?.name ?? "")].filter(Boolean).join(", "), plan: i, yes: "Put it there" };
    case "repeat": return { say: i.title, detail: `On your list ${everyText(i.every, i.from)}, starting ${on(i.from)}`, plan: i, yes: "Yes, every time" };
    case "note": return { say: `“${i.note}”`, detail: `A note on ${i.lead.name}`, plan: i, yes: "Write it down" };
    case "said": return { say: i.talked ? `You talked to ${i.lead.name}` : `${i.lead.name} didn't answer`, detail: [i.note && `“${i.note}”`, i.again && `Call again in ${plural(i.again, "day")}`].filter(Boolean).join(". ") || "I'll log the call.", plan: i, yes: "Log it" };
    case "move":
      if (i.from === i.stage) return { say: `${i.lead.name} is already in ${stageName(i.stage)}.` };
      // Winning needs a price and losing a reason: the lead's own page asks for them.
      if (i.stage === "won" || i.stage === "lost") return { say: i.stage === "won" ? `Well done. What is ${i.lead.name} worth?` : `Why did ${i.lead.name} say no?`, detail: "The lead's page asks for one more thing.", go: { href: `/leads/${i.lead.leadId}`, label: "Open the lead" } };
      return { say: `${i.lead.name} goes to ${stageName(i.stage)}`, detail: `It is in ${stageName(i.from)} now.`, plan: i, yes: "Move it" };
    case "show": return show(ctx, i.what);
    case "none": return { say: "I didn't catch that.", detail: CAN };
  }
}

async function show(ctx: StudioContext, what: Show): Promise<Reply> {
  const { role } = ctx;
  if (what === "month") {
    if (!SALES_DESK.includes(role)) return { say: "Sales results are with your sales team." };
    const people = (await sellers(ctx.studio.id, can(role, "manage_team") || role === "sales_coordinator" ? undefined : ctx.user.id)).filter((p) => p.wonAed || p.targetAed);
    const won = people.reduce((s, p) => s + p.wonAed, 0);
    return { say: `${aed(won)} won this month`, rows: people.map((p) => ({ title: p.name, detail: p.targetAed ? `${aed(p.wonAed)} of ${aed(p.targetAed)}` : aed(p.wonAed), href: "/team/results", part: p.targetAed ? Math.round((p.wonAed / p.targetAed) * 100) : undefined })) };
  }
  const day = await dayOf(ctx);
  const jobs = day.jobs.filter((j) => !j.over);
  if (what === "today") return { say: day.tasks.length ? `${plural(day.tasks.length, "thing")} for you today` : "Nothing waits for you.", rows: day.tasks.slice(0, 5).map((t) => ({ title: t.title, detail: t.detail, href: t.href, hot: t.late })), ...(day.tasks.length > 1 ? { go: { href: "/focus", label: "One by one" } } : {}) };
  if (what === "late") {
    const rows = [...day.tasks.filter((t) => t.late).map((t) => ({ title: t.title, detail: t.detail, href: t.href, hot: true })), ...jobs.filter((j) => j.health?.state === "late" || j.health?.state === "risk").map((j) => ({ title: j.title, detail: `${j.health!.progress}% done, ${j.health!.planned}% planned`, href: `/projects/${j.id}`, hot: true, part: j.health!.progress }))];
    return { say: rows.length ? `${plural(rows.length, "thing")} late` : "Nothing is late.", rows: rows.slice(0, 8) };
  }
  if (what === "unpaid") {
    if (!day.collect) return { say: "Client payments are with your accountant." };
    const rows = day.collect.rows.filter((p) => p.invoiceNo);
    return { say: rows.length ? `${moneyShort(rows.reduce((s, p) => s + p.grossFils, 0))} to come from clients` : "Every invoice is paid.", rows: rows.slice(0, 8).map((p) => ({ title: p.client, detail: `${moneyShort(p.grossFils)}, ${p.dueOn < day.now ? "was due" : "due"} ${dayText(p.dueOn)}`, href: `/projects/${p.leadId}#payments`, hot: p.dueOn < day.now })) };
  }
  if (what === "quotes") {
    const rows = day.quotes.filter((q) => ["requested", "pricing", "review", "ready", "sent"].includes(q.status));
    return { say: rows.length ? `${plural(rows.length, "quotation")} open` : "No quotation is open.", rows: rows.slice(0, 8).map((q) => ({ title: `${q.number}, ${q.client}`, detail: QUOTE_STATUS_LABEL[q.status], href: `/quotes/${q.id}` })) };
  }
  if (what === "new") {
    const rows = day.open.filter((l) => l.stage === "new" && !l.firstContactAt);
    return { say: rows.length ? `${plural(rows.length, "new lead")} to call` : "Every new lead has been called.", rows: rows.slice(0, 8).map((l) => ({ title: l.clientName, detail: `Waiting since ${timeAgo(l.createdAt)}`, href: `/leads/${l.id}`, hot: true })) };
  }
  return { say: jobs.length ? `${plural(jobs.length, "job")} running` : "No job is running.", rows: jobs.slice(0, 8).map((j) => ({ title: j.title, detail: j.health ? `${j.health.progress}% done` : "No site programme yet", href: `/projects/${j.id}`, part: j.health?.progress })) };
}

/** Does what was agreed. Every service checks the rights again, whatever the page sent. */
export async function carryOut(ctx: StudioContext, plan: Extract<Intent, { do: "task" | "repeat" | "said" | "note" }>): Promise<{ ok: string; taskId?: string }> {
  const actor = actorOf(ctx);
  if (plan.do === "task") {
    const taskId = await createTask(actor, { title: plan.title, note: null, assigneeId: plan.to?.id ?? actor.userId, leadId: plan.lead?.leadId ?? null, dueOn: plan.dueOn, kind: plan.call && plan.lead ? "follow_up" : "task" });
    return { ok: plan.to ? `${plan.to.name} has it.` : `On your list for ${on(plan.dueOn)}.`, taskId };
  }
  if (plan.do === "repeat") {
    await addRepeat(actor, plan);
    return { ok: `Done. It comes back ${everyText(plan.every, plan.from)}.` };
  }
  if (plan.do === "said") await afterCall(ctx, { leadId: plan.lead.leadId, taskId: null, talked: plan.talked, note: plan.note, again: plan.again });
  else await afterCall(ctx, { leadId: plan.lead.leadId, taskId: null, talked: true, note: plan.note, again: null, only: "note" });
  return { ok: "Written down." };
}
