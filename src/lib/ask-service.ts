import "server-only";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { activities, clients, leads } from "@/db/schema";
import { KINDS, stageName, understand, type Intent, type Kind, type Show, type Who } from "./ask";
import type { StudioContext } from "./auth";
import { afterCall, dayOf } from "./day";
import { departments } from "./department-service";
import { addRepeat } from "./habit-service";
import { everyText } from "./habits";
import { visibleLeads } from "./lead-data";
import { cardOf, ideasOf, type IdeaCard } from "./idea-service";
import { TRUCKS } from "./logistics";
import { movesPage, passesOf, seesMoves } from "./move-service";
import { SALES_DESK, aed, timeAgo } from "./leads";
import { isAbout, listOf } from "./buy-plan";
import { dayText, money, moneyShort, plural, today } from "./procurement";
import { actorOf, priceBook, toRequest } from "./procurement-data";
import { fail } from "./procurement-service";
import { QUOTE_STATUS_LABEL } from "./quotes";
import { can } from "./roles";
import { sendNote } from "./note-service";
import { listJobs, listQuotes, listTasks, team } from "./studio-data";
import { createTask } from "./studio-service";
import { briefText, clockOf, momentOf, spokenTime } from "./assistant";
import { briefOf, chaseNow, shiftToday, waitingFor } from "./assistant-service";
import { sellers } from "./team-data";

export type AnswerRow = { title: string; detail: string; href: string; hot?: boolean; /** Percent, drawn as a bar. */ part?: number };
/** What the box says back. `plan` is only a proposal: nothing has happened yet. */
export type Reply = { say: string; detail?: string; plan?: Intent; yes?: string; choices?: { leadId: string; name: string }[]; rows?: AnswerRow[]; go?: { href: string; label: string }; /** Work that is ready. Each one waits for its own yes. */ ideas?: IdeaCard[]; /** What "them" means next. */ near?: string };

const CAN = "I can draft prices and design options, prepare orders and invoices for your yes, put things on your list, remember what comes back, log a call, move a lead, add a lead from a message, and tell you what is late, unpaid or next.";
const on = (day: string) => (day === today() ? "today" : dayText(day));

export async function whoIs(ctx: StudioContext): Promise<Who> {
  const [rows, people] = await Promise.all([
    db.select({ id: leads.id, client: clients.name, title: leads.title, stage: leads.stage }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(visibleLeads(ctx), ne(leads.stage, "lost"))).orderBy(desc(leads.updatedAt)).limit(2000),
    team(ctx.studio.id),
  ]);
  return { leads: rows, people: people.filter((p) => p.role !== "partner").map((p) => ({ id: p.id, name: p.name.replace(/ \(sample\)$/, "") })), me: ctx.user.id, sells: SALES_DESK.includes(ctx.role), clock: clockOf(new Date()) };
}

export async function answer(ctx: StudioContext, text: string, chosen?: string, near?: string): Promise<Reply> {
  if (ctx.role === "partner") fail("Your role can't do that");
  const i = understand(text, today(), await whoIs(ctx), chosen, near);
  const r = await reply(ctx, i, text);
  return "lead" in i && i.lead ? { ...r, near: i.lead.leadId } : r;
}

async function reply(ctx: StudioContext, i: Intent, text: string): Promise<Reply> {
  const about = (lead: { name: string } | null) => (lead ? `about ${lead.name}` : null);
  switch (i.do) {
    case "lead": return { say: "Shall I fill in a new lead?", detail: "You check it before it is saved.", go: { href: `/leads/new?${new URLSearchParams({ text: text.slice(0, 1500) })}`, label: "Fill it in" } };
    case "open": return { say: i.lead.name, go: { href: `/leads/${i.lead.leadId}`, label: "Open the lead" } };
    case "which": return { say: "Which one do you mean?", choices: i.leads };
    case "task": return { say: i.title, detail: [i.to ? `On ${i.to.name}'s list` : "On your list", `for ${on(i.dueOn)}${i.at ? ` at ${spokenTime(i.at)}` : ""}`, i.lead && `for ${i.lead.name}`].filter(Boolean).join(", "), plan: i, yes: "Put it there" };
    case "shift": return { say: "Move what is left today to tomorrow?", detail: "Only your own list. Times you set are taken off.", plan: i, yes: "Move it" };
    case "chase": {
      const w = await waitingFor(actorOf(ctx));
      return w.length ? { say: `Remind ${[...new Set(w.map((x) => x.who))].slice(0, 4).join(", ")} now?`, detail: plural(w.length, "thing") + " you gave to others.", plan: i, yes: "Remind them" } : { say: "Nobody owes you anything." };
    }
    case "repeat": return { say: i.title, detail: `On your list ${everyText(i.every, i.from)}, starting ${on(i.from)}`, plan: i, yes: "Yes, every time" };
    case "tell": return { say: `“${i.body}”`, detail: [i.to ? `To ${i.to.name}` : "To everyone in the team", about(i.lead)].filter(Boolean).join(", "), plan: i, yes: "Send it" };
    case "how": return how(ctx, i.lead);
    case "note": return { say: `“${i.note}”`, detail: `A note on ${i.lead.name}`, plan: i, yes: "Write it down" };
    case "said": return { say: i.talked ? `You talked to ${i.lead.name}` : `${i.lead.name} didn't answer`, detail: [i.note && `“${i.note}”`, i.again && `Call again in ${plural(i.again, "day")}`].filter(Boolean).join(". ") || "I'll log the call.", plan: i, yes: "Log it" };
    case "move":
      if (i.from === i.stage) return { say: `${i.lead.name} is already in ${stageName(i.stage)}.` };
      // Winning needs a price and losing a reason: the lead's own page asks for them.
      if (i.stage === "won" || i.stage === "lost") return { say: i.stage === "won" ? `Well done. What is ${i.lead.name} worth?` : `Why did ${i.lead.name} say no?`, detail: "The lead's page asks for one more thing.", go: { href: `/leads/${i.lead.leadId}`, label: "Open the lead" } };
      return { say: `${i.lead.name} goes to ${stageName(i.stage)}`, detail: `It is in ${stageName(i.from)} now.`, plan: i, yes: "Move it" };
    case "price": return priceOf(ctx, i.item);
    case "offer": return offers(ctx, i.kind, i.about, text);
    case "show": return show(ctx, i.what);
    case "none": return { say: "I didn't catch that.", detail: CAN };
  }
}

/** Work Fitwise can do right now. It only happens after a yes to that one thing. */
async function offers(ctx: StudioContext, kind: Kind, about: { leadId: string; name: string } | null, text = ""): Promise<Reply> {
  const starts: readonly string[] = KINDS[kind];
  let all = (await ideasOf(ctx)).filter((i) => !starts.length || starts.some((s) => i.key.startsWith(`idea:${s}:`)));
  // An idea about a client names them, or links to something of theirs.
  if (about) {
    const quotes = new Set((await listQuotes(ctx, { leadId: about.leadId })).map((q) => `/quotes/${q.id}`));
    const [l] = await db.select({ title: leads.title }).from(leads).where(and(visibleLeads(ctx), eq(leads.id, about.leadId)));
    all = all.filter((i) => i.href.includes(about.leadId) || quotes.has(i.href) || (!!l && `${i.say} ${i.why}`.includes(l.title)));
  }
  const ideas = all.sort((a, b) => Number(b.must) - Number(a.must)).slice(0, 6).map(cardOf);
  const whom = about ? ` for ${about.name}` : "";
  if (ideas.length) return { say: ideas.length === 1 ? "This is ready for your yes" : `${ideas.length === all.length ? ideas.length : `The first ${ideas.length} of ${all.length}`} things are ready for your yes`, ideas };
  return { say: `Nothing is waiting for your yes${whom}.`, detail: kind !== "any" ? "Shall I remind you today?" : "I look again every few minutes, and tell you when something is.", ...(kind !== "any" && { plan: { do: "task" as const, title: text.slice(0, 200), dueOn: today(), lead: about, to: null, call: false }, yes: "Put it on my list" }) };
}

async function show(ctx: StudioContext, what: Show): Promise<Reply> {
  if (what === "yes") return offers(ctx, "any", null);
  const { role } = ctx;
  if (what === "brief") {
    const b = await briefOf(ctx);
    const [say, ...rest] = briefText(b);
    return { say, detail: rest.join(" ") || undefined };
  }
  if (what === "waiting") {
    const w = await waitingFor(actorOf(ctx));
    return { say: w.length ? `${plural(w.length, "thing")} with others` : "Nobody owes you anything.", detail: w.length ? "I remind them every second day once it is late. Shall I do it now?" : undefined, rows: w.slice(0, 8).map((x) => ({ title: `${x.who}: ${x.title}`, detail: [x.dueOn && `Due ${on(x.dueOn)}`, x.chased && `reminded ${x.chased === 1 ? "once" : `${x.chased} times`}`].filter(Boolean).join(", "), href: "/tasks", hot: x.late })), ...(w.length && { plan: { do: "chase" as const }, yes: "Remind them now" }) };
  }
  if (what === "month") {
    if (!SALES_DESK.includes(role)) return { say: "Sales results are with your sales team." };
    const people = (await sellers(ctx.studio.id, can(role, "manage_team") || role === "sales_coordinator" ? undefined : ctx.user.id)).filter((p) => p.wonAed || p.targetAed);
    const won = people.reduce((s, p) => s + p.wonAed, 0);
    return { say: `${aed(won)} won this month`, rows: people.map((p) => ({ title: p.name, detail: p.targetAed ? `${aed(p.wonAed)} of ${aed(p.targetAed)}` : aed(p.wonAed), href: "/team/results", part: p.targetAed ? Math.round((p.wonAed / p.targetAed) * 100) : undefined })) };
  }
  if (what === "buy") {
    if (!can(role, "manage_procurement")) return { say: "Buying is with your procurement team." };
    const asks = await toRequest(ctx.studio.id);
    return { say: asks.length ? `${plural(asks.length, "price request")} to send` : "Nothing has to be ordered in the next two weeks.", detail: asks.length ? "They are ready for your yes on the first page." : undefined, rows: asks.slice(0, 8).map((r) => ({ title: listOf(r.items.map((x) => x.name)), detail: `Order by ${dayText(r.orderOn)}`, href: `/procurement/projects/${r.leadId}`, hot: r.orderOn < today() })) };
  }
  if (what === "trips") {
    const a = actorOf(ctx);
    if (!seesMoves(a)) return { say: "Trucks and gates are with procurement and the project team." };
    const [m, p] = await Promise.all([movesPage(a), passesOf(a)]);
    const passes = p.filter((x) => x.status === "draft" || x.status === "sent");
    return {
      say: `${plural(m.trips.length, "trip")} planned, ${plural(passes.length, "gate pass", "gate passes")} open`,
      rows: [...m.trips.slice(0, 4).map((t) => ({ title: `${dayText(t.trip.day)}: ${TRUCKS[t.trip.kind].label}`, detail: t.stops.map((s) => s.name).join(", "), href: `/logistics#${t.trip.id}`, hot: !t.driver.plate })), ...passes.slice(0, 4).map((x) => ({ title: `${x.number}, ${x.direction} on ${dayText(x.day)}`, detail: x.missing.length ? `Needs ${x.missing.join(", ")}` : x.job, href: `/logistics/passes/${x.id}`, hot: x.missing.length > 0 }))],
    };
  }
  if (what === "teams") {
    if (!can(role, "manage_team")) return { say: "Only a manager sees every department." };
    const { rows } = await departments(ctx);
    const bad = rows.filter((r) => r.health.state !== "good").length;
    return {
      say: bad ? `${plural(bad, "department needs", "departments need")} a look` : "Every department is on track.", detail: `${rows.reduce((n, r) => n + r.open, 0)} things waiting, ${rows.reduce((n, r) => n + r.late, 0)} of them late.`,
      rows: rows.map((r) => ({ title: `${r.label}: ${r.health.label.toLowerCase()}`, detail: `${r.open} waiting. ${r.health.why}`, href: `/team/departments#${r.key}`, hot: r.health.state === "bad" })),
    };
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

/** What was paid before, for those who may see it. */
async function priceOf(ctx: StudioContext, words: string): Promise<Reply> {
  if (!can(ctx.role, "view_costs")) return { say: "Buying prices are with your procurement team." };
  const hits = (await priceBook(ctx.studio.id)).filter((b) => isAbout(b.name, words));
  if (!hits.length) return { say: `You haven't bought “${words}” yet.`, go: { href: "/procurement/prices", label: "Open the price book" } };
  const [one] = hits;
  return {
    say: hits.length === 1 ? `${money(one.last.rateFils)} a ${one.unit}, from ${one.last.supplier}` : `${plural(hits.length, "item")} like that`,
    detail: hits.length === 1 ? `${one.name}, ${one.last.at ? dayText(today(one.last.at)) : "last time"}. ${one.best.rateFils < one.last.rateFils ? `The lowest was ${money(one.best.rateFils)}, from ${one.best.supplier}.` : "That is the lowest you have paid."}` : undefined,
    rows: hits.length > 1 ? hits.slice(0, 8).map((b) => ({ title: b.name, detail: `${money(b.last.rateFils)}, ${b.last.supplier}`, href: `/procurement/prices?q=${encodeURIComponent(b.name)}` })) : undefined,
  };
}

/** Where one client stands, in a few lines. */
async function how(ctx: StudioContext, lead: { leadId: string; name: string }): Promise<Reply> {
  const [l] = await db.select().from(leads).where(and(visibleLeads(ctx), eq(leads.id, lead.leadId)));
  if (!l) return { say: "I can't show you that one." };
  const [quotes, [job], open, [last]] = await Promise.all([
    listQuotes(ctx, { leadId: l.id }), listJobs(ctx, l.id), listTasks(ctx, { leadId: l.id }),
    db.select({ body: activities.body, at: activities.createdAt }).from(activities).where(and(eq(activities.leadId, l.id), inArray(activities.type, ["note", "call", "whatsapp", "email", "meeting", "site_visit"]))).orderBy(desc(activities.createdAt)).limit(1),
  ]);
  const next = open.filter((t) => !t.doneAt).sort((a, b) => (a.dueOn ?? "9").localeCompare(b.dueOn ?? "9"))[0];
  const q = quotes.find((x) => x.status !== "superseded");
  const page = l.stage === "won" ? `/projects/${l.id}` : `/leads/${l.id}`;
  const rows: AnswerRow[] = [];
  if (job?.health) rows.push({ title: job.health.blocked[0] ? `Held up: ${job.health.blocked[0].blocker}` : job.health.now ? `Now: ${job.health.now.name}` : "Every step is finished", detail: `${job.health.progress}% done`, href: page, part: job.health.progress, hot: job.health.state === "late" });
  if (q) rows.push({ title: `Quotation ${q.number}`, detail: QUOTE_STATUS_LABEL[q.status], href: `/quotes/${q.id}` });
  if (last) rows.push({ title: last.body.slice(0, 120), detail: timeAgo(last.at), href: page });
  if (next) rows.push({ title: `Next: ${next.title}`, detail: next.dueOn ? on(next.dueOn) : "", href: page, hot: !!next.dueOn && next.dueOn < today() });
  return { say: `${lead.name} is in ${stageName(l.stage)}`, detail: next || l.stage === "won" || l.stage === "lost" ? undefined : "Nothing is planned next. Tell me when to call.", rows, go: { href: page, label: "Open it" } };
}

/** Does what was agreed. Every service checks the rights again, whatever the page sent. */
export async function carryOut(ctx: StudioContext, plan: Extract<Intent, { do: "task" | "repeat" | "said" | "note" | "tell" | "shift" | "chase" }>): Promise<{ ok: string; taskId?: string }> {
  const actor = actorOf(ctx);
  if (plan.do === "shift") { const n = await shiftToday(actor); return { ok: n ? `${plural(n, "thing")} moved to tomorrow.` : "Nothing was left." }; }
  if (plan.do === "chase") { const n = await chaseNow(actor); return { ok: n ? `${plural(n, "person", "people")} reminded.` : "They all heard it today already." }; }
  if (plan.do === "task") {
    const remindAt = plan.at ? momentOf(plan.dueOn, plan.at) : null;
    if (remindAt && remindAt.getTime() < Date.now() - 60_000) fail("That time has passed. Say another one.");
    const taskId = await createTask(actor, { title: plan.title, note: null, assigneeId: plan.to?.id ?? actor.userId, leadId: plan.lead?.leadId ?? null, dueOn: plan.dueOn, kind: plan.call && plan.lead ? "follow_up" : "task", remindAt });
    return { ok: plan.to ? `${plan.to.name} has it.` : plan.at ? `I'll remind you ${on(plan.dueOn)} at ${spokenTime(plan.at)}.` : `On your list for ${on(plan.dueOn)}.`, taskId };
  }
  if (plan.do === "repeat") {
    await addRepeat(actor, plan);
    return { ok: `Done. It comes back ${everyText(plan.every, plan.from)}.` };
  }
  if (plan.do === "tell") {
    await sendNote(actor, { to: plan.to?.id ?? "all", body: plan.body, leadId: plan.lead?.leadId ?? null });
    return { ok: plan.to ? `Sent to ${plan.to.name}.` : "Sent to everyone." };
  }
  if (plan.do === "said") await afterCall(ctx, { leadId: plan.lead.leadId, taskId: null, talked: plan.talked, note: plan.note, again: plan.again });
  else await afterCall(ctx, { leadId: plan.lead.leadId, taskId: null, talked: true, note: plan.note, again: null, only: "note" });
  return { ok: "Written down." };
}
