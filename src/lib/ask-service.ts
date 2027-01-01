import "server-only";
import { spanText } from "./time-off";
import { askOff } from "./time-off-service";
import { and, desc, eq, ne } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clients, leads, suppliers } from "@/db/schema";
import { KINDS, stageName, understand, type Intent, type Kind, type Show, type Who } from "./ask";
import type { StudioContext } from "./auth";
import { afterCall, dayOf } from "./day";
import { adviceOf } from "./coach";
import { askReports, companyOf, giveOut, saveCoach, type CompanyMove } from "./coach-service";
import { departments } from "./department-service";
import { addRepeat } from "./habit-service";
import { everyText } from "./habits";
import { visibleLeads } from "./lead-data";
import { spaceInfo } from "./planner";
import { fact, inBudget, inCatalogue } from "./facts-service";
import { cardOf, ideasOf, type IdeaCard } from "./idea-service";
import { TRUCKS } from "./logistics";
import { movesPage, passesOf, seesMoves } from "./move-service";
import { SALES_DESK, aed, timeAgo } from "./leads";
import { isAbout, listOf } from "./buy-plan";
import { dayText, money, moneyShort, plural, today } from "./procurement";
import { actorOf, priceBook, toRequest } from "./procurement-data";
import { onShelf } from "./stock-service";
import { fail } from "./procurement-service";
import { QUOTE_STATUS_LABEL } from "./quotes";
import { can } from "./roles";
import { sendNote } from "./note-service";
import { listJobs, listQuotes, listTasks, team } from "./studio-data";
import { createTask } from "./studio-service";
import { briefText, clockOf, momentOf, spokenTime } from "./assistant";
import { briefOf, chaseNow, shiftToday, waitingFor } from "./assistant-service";
import { buyDo, buyReply, buysOf, type BuyPlan } from "./ask-buy-service";
import { vendorReply } from "./ask-vendor-service";
import { nextAfter, type Next } from "./next";
import { mayOf, noticedBy } from "./noticed-service";
import { sellers } from "./team-data";
import { kindOf } from "./expenses";
import { addExpense } from "./expense-service";

export type AnswerRow = { title: string; detail: string; href: string; hot?: boolean; /** Percent, drawn as a bar. */ part?: number };
/** What the box says back. `plan` is only a proposal: nothing has happened yet. */
export type Reply = { say: string; /** Claude's own words, above what a button would do. */ text?: string; by?: "claude"; /** What it offers next. Said aloud it is a question, on screen a button. */ next?: Next[]; /** What to ask again once a name is chosen, if it isn't what was typed. */ again?: string; detail?: string; plan?: Intent; yes?: string; choices?: { leadId: string; name: string }[]; rows?: AnswerRow[]; go?: { href: string; label: string }; /** Work that is ready. Each one waits for its own yes. */ ideas?: IdeaCard[]; /** What "them" means next. */ near?: string };

const CAN = "I can tell you who is off track, how to earn more, and give out the work that puts it right. I draft prices and design options, prepare orders and invoices for your yes, put things on your list, remember what comes back, log a call, move a lead, add a lead from a message, and tell you what is late, unpaid or next.";
const on = (day: string) => (day === today() ? "today" : dayText(day));

export async function whoIs(ctx: StudioContext): Promise<Who> {
  const [rows, people, buys, names] = await Promise.all([
    db.select({ id: leads.id, client: clients.name, title: leads.title, stage: leads.stage }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(visibleLeads(ctx), ne(leads.stage, "lost"))).orderBy(desc(leads.updatedAt)).limit(20_000),
    team(ctx.studio.id),
    can(ctx.role, "manage_procurement") ? buysOf(ctx.studio.id) : null,
    can(ctx.role, "view_costs") ? db.select({ id: suppliers.id, name: suppliers.name }).from(suppliers).where(eq(suppliers.studioId, ctx.studio.id)).limit(20_000) : [],
  ]);
  return { buys, vendors: names, leads: rows, people: people.filter((p) => p.role !== "partner").map((p) => ({ id: p.id, name: p.name.replace(/ \(sample\)$/, "") })), me: ctx.user.id, sells: SALES_DESK.includes(ctx.role), clock: clockOf(new Date()) };
}

export async function answer(ctx: StudioContext, text: string, chosen?: string, near?: string): Promise<Reply> {
  if (ctx.role === "partner") fail("Your role can't do that");
  const i = understand(text, today(), await whoIs(ctx), chosen, near);
  const got = await reply(ctx, i, text), next = got.next ?? nextAfter(i, mayOf(ctx));
  const r = next.length ? { ...got, next } : got;
  return "lead" in i && i.lead ? { ...r, near: i.lead.leadId } : r;
}

async function reply(ctx: StudioContext, i: Intent, text: string): Promise<Reply> {
  const about = (lead: { name: string } | null) => (lead ? `about ${lead.name}` : null);
  switch (i.do) {
    case "lead": return { say: "Shall I fill in a new lead?", detail: "You check it before it is saved.", go: { href: `/leads/new?${new URLSearchParams({ text: text.slice(0, 1500) })}`, label: "Fill it in" } };
    case "open": return { say: i.lead.name, go: { href: `/leads/${i.lead.leadId}`, label: "Open the lead" } };
    case "which": return { say: "Which one do you mean?", choices: i.leads };
    case "task": return { say: i.title, detail: [i.to ? `On ${i.to.name}'s list` : "On your list", `for ${on(i.dueOn)}${i.at ? ` at ${spokenTime(i.at)}` : ""}`, i.lead && `for ${i.lead.name}`].filter(Boolean).join(", "), plan: i, yes: "Put it there" };
    case "spent": return { say: `${money(i.fils)} for ${i.what.toLowerCase()}`, detail: `${i.lead ? `On the job of ${i.lead.name}` : "For the office"}, paid by you today. Add the photo of the receipt afterwards.`, plan: i, yes: "Note it" };
    case "off": return { say: `${ctx.role === "owner" ? "Take" : "Ask for"} ${spanText(i)} off?`, detail: ctx.role === "owner" ? "Choose who stands in on Time off." : "Your manager says yes or no. No reason is needed.", plan: i, yes: ctx.role === "owner" ? "Take it" : "Ask" };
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
    case "review": return review(ctx, i.who);
    case "report": {
      if (!can(ctx.role, "manage_team")) return { say: "Your own report is ready to check.", go: { href: "/team/week", label: "Open it" } };
      return { say: i.to ? `Ask ${i.to.name} for this week's report?` : "Ask everyone for this week's report?", detail: `The numbers are filled in already. They add what held them up, and what comes next.${i.every ? " I'll ask again every Friday." : ""}`, plan: i, yes: i.every ? "Ask every week" : "Ask now" };
    }
    case "track": {
      if (!can(ctx.role, "manage_team")) return { say: "Only a manager gives out work." };
      const c = await companyOf(ctx);
      const go = c.moves.filter((m) => !m.given || m.given === "done");
      if (!go.length) return { say: c.given.open ? "Everything important is already with someone." : "Nothing is off track.", detail: c.given.open ? `${plural(c.given.open, "task")} given out, ${c.given.late} late. I keep asking for them.` : undefined, rows: c.moves.slice(0, 8).map(moveRow) };
      return { say: `Give out ${plural(go.length, "task")}?`, detail: `To ${[...new Set(go.map((m) => m.who?.split(" ")[0] ?? "you"))].join(", ")}. I follow up until each is done.`, rows: go.map(moveRow), plan: i, yes: "Give them out" };
    }
    case "price": return priceOf(ctx, i.item);
    case "offer": return offers(ctx, i.kind, i.about, text);
    case "show": return show(ctx, i.what);
    case "fact": return fact(ctx, i.what, i.lead, i.item);
    case "vendors": return vendorReply(ctx, i.ask);
    case "stranger": return { say: `I don't know a client of yours called “${i.name.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase())}”.`, detail: "Check the name, or ask who looks after them." };
    case "ideas": return can(ctx.role, "view_catalogue")
      ? { say: `Ideas for ${/^[aeiou]/.test(i.space) ? "an" : "a"} ${spaceInfo(i.space).label.toLowerCase()}`, detail: "Give me the size and I draw a layout you can walk through in 3D. The ready sets show one part at a time, with prices.", rows: [{ title: "Draw a layout", detail: "From the size and the rooms you need", href: `/experience/plan?for=${i.space}` }, { title: "Ready sets", detail: "Reception, cabins, seating and more", href: `/experience/sets?for=${i.space}` }] }
      : { say: "Designs are with your sales and design team." };
    case "compare": case "award": case "pickup": case "place": case "askSupplier": return buyReply(actorOf(ctx), i);
    case "find": if (i.minFils || i.maxFils) return inBudget(ctx, i.item, i);
      return (await inCatalogue(ctx, i.item)) ?? { say: "I didn't catch that.", detail: CAN };
    case "none": return { say: "I didn't catch that.", detail: CAN };
  }
}

const moveRow = (m: CompanyMove): AnswerRow => ({ title: m.task, detail: [m.who?.split(" ")[0], m.worthFils && moneyShort(m.worthFils)].filter(Boolean).join(", "), href: m.href, hot: m.given === "late" });
/** One person's work, always with the reason. Whoever doesn't manage the team hears only about their own. */
async function review(ctx: StudioContext, who: { id: string; name: string }): Promise<Reply> {
  if (!can(ctx.role, "manage_team")) {
    if (who.id !== ctx.user.id) return { say: "Only a manager sees how a colleague is doing." };
    const mine = await dayOf(ctx);
    const late = mine.tasks.filter((t) => t.late).length;
    return { say: late ? `${late} of your ${plural(mine.tasks.length, "thing")} ${late === 1 ? "is" : "are"} late.` : "You are on track. Nothing is late.", go: { href: "/team/week", label: "See your week" } };
  }
  const c = await companyOf(ctx);
  const p = c.people.find((x) => x.id === who.id);
  if (!p) return show(ctx, "company");
  const { work: w, verdict: v } = p, s = w.sells;
  const rows: AnswerRow[] = [
    { title: `${w.now} done this week`, detail: `${w.before} the week before`, href: "/team/day" },
    { title: `${w.open} waiting`, detail: w.late ? `${w.late} late` : "None late", href: "/team/departments", hot: w.late > 0 },
    ...(s?.targetAed ? [{ title: "Target this month", detail: `${aed(s.wonAed)} of ${aed(s.targetAed)}`, href: "/team/results", part: Math.round((s.wonAed / s.targetAed) * 100) }] : []),
    ...(s ? [{ title: "Calls and visits this month", detail: `${s.talks}, and ${plural(s.quotes, "quotation")} sent`, href: "/team/results" }] : []),
  ];
  return {
    say: `${p.name}: ${v.label.toLowerCase()}`, detail: [`${v.why}.`, v.help].filter(Boolean).join(" "), rows,
    ...(v.ask && !p.asked && { plan: { do: "task" as const, title: v.ask, dueOn: today(), lead: null, to: { id: p.id, name: p.name }, call: false }, yes: `Ask ${p.name.split(" ")[0]} today` }),
  };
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
    const day = await dayOf(ctx);
    const seen = await noticedBy(ctx, day);
    const b = await briefOf(ctx, { tasks: day.tasks, ready: 0 });
    const [say, ...rest] = briefText(b);
    const next = [...new Map(seen.flatMap((x) => (x.next ? [[x.next.ask, x.next] as const] : []))).values()].slice(0, 5);
    return {
      say, detail: rest.join(" ") || undefined,
      rows: seen.slice(0, 6).map((x) => ({ title: x.say, detail: x.why, href: x.href, hot: x.hot })), ...(next.length && { next }),
    };
  }
  if (what === "waiting") {
    const w = await waitingFor(actorOf(ctx));
    return { say: w.length ? `${plural(w.length, "thing")} with others` : "Nobody owes you anything.", detail: w.length ? "I remind them every second day once it is late. Shall I do it now?" : undefined, rows: w.slice(0, 8).map((x) => ({ title: `${x.who}: ${x.title}`, detail: [x.dueOn && `Due ${on(x.dueOn)}`, x.chased && `reminded ${x.chased === 1 ? "once" : `${x.chased} times`}`].filter(Boolean).join(", "), href: "/tasks", hot: x.late })), ...(w.length && { plan: { do: "chase" as const }, yes: "Remind them now" }) };
  }
  if (what === "month") {
    if (!SALES_DESK.includes(role)) return { say: "Sales results are with your sales team." };
    const people = (await sellers(ctx.studio.id, can(role, "manage_team") || role === "sales_coordinator" ? undefined : ctx.user.id)).filter((p) => p.wonAed || p.targetAed);
    const won = people.reduce((s, p) => s + p.wonAed, 0);
    const target = people.reduce((s, p) => s + (p.targetAed ?? 0), 0), [y, m, d] = today().split("-").map(Number), left = new Date(Date.UTC(y, m, 0)).getUTCDate() - d + 1;
    return { say: `${aed(won)} won this month`, detail: target > won ? `${aed(target - won)} to go in ${plural(left, "day")}, about ${aed(Math.ceil((target - won) / left))} a day.` : target ? "The target is reached." : undefined, rows: people.map((p) => ({ title: p.name, detail: p.targetAed ? `${aed(p.wonAed)} of ${aed(p.targetAed)}` : aed(p.wonAed), href: "/team/results", part: p.targetAed ? Math.round((p.wonAed / p.targetAed) * 100) : undefined })) };
  }
  if (what === "buy") {
    if (!can(role, "manage_procurement")) return { say: "Buying is with your procurement team." };
    const asks = await toRequest(ctx.studio.id, await onShelf(ctx.studio.id));
    return { say: asks.length ? `${plural(asks.length, "price request")} to send` : "Nothing has to be ordered in the next two weeks.", detail: asks.length ? "They are ready for your yes on the first page." : undefined, rows: asks.slice(0, 8).map((r) => ({ title: listOf(r.items.map((x) => x.name)), detail: `Order by ${dayText(r.orderOn)}`, href: `/procurement/projects/${r.leadId}`, hot: r.orderOn < today() })) };
  }
  if (what === "trips") {
    const a = actorOf(ctx);
    if (!seesMoves(a)) return { say: "Trucks and gates are with procurement and the project team." };
    const [m, p] = await Promise.all([movesPage(a), passesOf(a)]);
    const passes = p.filter((x) => x.status === "draft" || x.status === "sent");
    return {
      say: `${plural(m.trips.length, "trip")} planned, ${plural(passes.length, "gate pass", "gate passes")} open`,
      rows: [...m.trips.slice(0, 4).map((t) => ({ title: `${dayText(t.trip.day)}: ${TRUCKS[t.trip.kind].label}`, detail: t.stops.map((s) => s.name).join(", "), href: `/logistics?at=${t.trip.id}#${t.trip.id}`, hot: !t.driver.plate })), ...passes.slice(0, 4).map((x) => ({ title: `${x.number}, ${x.direction} on ${dayText(x.day)}`, detail: x.missing.length ? `Needs ${x.missing.join(", ")}` : x.job, href: `/logistics/passes/${x.id}`, hot: x.missing.length > 0 }))],
    };
  }
  if (what === "reports") return { say: "All your registers in one Excel file, with what to decide first.", go: { href: "/reports", label: "Open reports" } };
  if (what === "week") return { say: can(role, "manage_team") ? "This week's reports" : "Your report is filled in.", go: { href: "/team/week", label: "Open" } };
  if (what === "company" || what === "people" || what === "grow" || what === "lost") {
    if (!can(role, "manage_team")) return what === "people" ? review(ctx, { id: ctx.user.id, name: ctx.user.name }) : { say: "Only a manager sees the whole company." };
    const c = await companyOf(ctx);
    if (what === "people") {
      const bad = c.people.filter((p) => p.verdict.state !== "good");
      return { say: !c.people.length ? "Invite your team, and I'll tell you how it goes." : bad.length ? `${bad.length} of ${plural(c.people.length, "person", "people")} ${bad.length === 1 ? "needs" : "need"} a look` : "Everyone is on track.", detail: bad.length ? "Say “get the team on track” and I give out what puts it right." : undefined, rows: c.people.map((p) => ({ title: `${p.name}: ${p.verdict.label.toLowerCase()}`, detail: p.verdict.why, href: "/overview#people", hot: p.verdict.state === "bad" })) };
    }
    if (what === "lost") {
      const m = c.market, [r] = m.reasons;
      if (!m.closed) return { say: "No lead has been won or lost yet." };
      return {
        say: r ? `Most often: ${r.name.toLowerCase()}` : "Nobody wrote down why leads were lost.", detail: `${m.lost} of ${plural(m.closed, "closed lead")} lost in a year.${m.best ? ` You win most with ${m.best.group.toLowerCase()}, ${m.best.rate}%.` : ""}`,
        rows: [...m.reasons.slice(0, 4).map((x) => ({ title: x.name, detail: plural(x.n, "lead"), href: "/overview#grow", part: Math.round((x.n / m.lost) * 100) })), ...m.rivals.slice(0, 2).map((x) => ({ title: `To ${x.name}`, detail: plural(x.n, "lead"), href: "/overview#grow" }))],
      };
    }
    const go = c.moves.filter((m) => !m.given);
    const offer = go.length ? { plan: { do: "track" as const }, yes: `Give out ${plural(go.length, "task")}` } : {};
    if (what === "grow") {
      const tips = adviceOf(c.market, c.pace);
      return { say: tips[0]?.say ?? "Start with what is already on the table.", detail: tips[0] ? `${tips[0].why}.` : undefined, rows: [...c.moves.filter((m) => m.area !== "time").slice(0, 4).map(moveRow), ...tips.slice(1).map((x) => ({ title: x.say, detail: "", href: "/overview#grow" }))], ...offer };
    }
    return { say: c.lines[0], detail: c.lines.slice(1).join(" "), rows: c.moves.slice(0, 5).map(moveRow), ...offer };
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
  if (what === "today") {
    const late = day.tasks.filter((t) => t.late).length, [soon] = day.later;
    return { say: day.tasks.length ? `${plural(day.tasks.length, "thing")} for you today` : "Nothing waits for you.", detail: [late && `${late} of them ${late === 1 ? "is" : "are"} late, so start there.`, soon?.dueOn && `After today: ${soon.title}, on ${dayText(soon.dueOn)}.`].filter(Boolean).join(" ") || undefined, rows: day.tasks.slice(0, 8).map((t) => ({ title: t.title, detail: t.detail, href: t.href, hot: t.late })), ...(day.tasks.length > 1 ? { go: { href: "/focus", label: "One by one" } } : {}) };
  }
  if (what === "late") {
    const rows = [...day.tasks.filter((t) => t.late).map((t) => ({ title: t.title, detail: t.detail, href: t.href, hot: true })), ...jobs.filter((j) => j.health?.state === "late" || j.health?.state === "risk").map((j) => ({ title: j.title, detail: `${j.health!.progress}% done, ${j.health!.planned}% planned`, href: `/projects/${j.id}`, hot: true, part: j.health!.progress }))];
    const worst = jobs.filter((j) => j.health && j.health.planned > j.health.progress).sort((a, b) => b.health!.planned - b.health!.progress - (a.health!.planned - a.health!.progress))[0];
    return { say: rows.length ? `${plural(rows.length, "thing")} late` : "Nothing is late.", detail: worst ? `${worst.title} is furthest behind: ${worst.health!.progress}% done, ${worst.health!.planned}% planned.${worst.health!.blocked[0] ? ` Held up: ${worst.health!.blocked[0].blocker}.` : ""}` : undefined, rows: rows.slice(0, 8) };
  }
  if (what === "unpaid") {
    if (!day.collect) return { say: "Client payments are with your accountant." };
    const rows = day.collect.rows.filter((p) => p.invoiceNo);
    const over = rows.filter((p) => p.dueOn < day.now), [old] = [...over].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
    return { say: rows.length ? `${moneyShort(rows.reduce((s, p) => s + p.grossFils, 0))} to come from clients` : "Every invoice is paid.", detail: old ? `${moneyShort(over.reduce((s, p) => s + p.grossFils, 0))} of it is late. ${old.client} has waited longest, since ${dayText(old.dueOn)}. Call them first.` : rows.length ? "None of it is late." : undefined, rows: rows.slice(0, 8).map((p) => ({ title: p.client, detail: `${moneyShort(p.grossFils)}, ${p.dueOn < day.now ? "was due" : "due"} ${dayText(p.dueOn)}`, href: `/projects/${p.leadId}#payments`, hot: p.dueOn < day.now })) };
  }
  if (what === "quotes") {
    const rows = day.quotes.filter((q) => ["requested", "pricing", "review", "ready", "sent"].includes(q.status));
    const out = rows.filter((q) => q.status === "sent" && q.sentAt).sort((a, b) => a.sentAt!.getTime() - b.sentAt!.getTime());
    return { say: rows.length ? `${plural(rows.length, "quotation")} open` : "No quotation is open.", detail: out[0] ? `${moneyShort(out.reduce((s, q) => s + q.totals.netFils, 0))} is with clients. ${out[0].client} has had theirs longest, since ${dayText(today(out[0].sentAt!))}.` : undefined, rows: rows.slice(0, 8).map((q) => ({ title: `${q.number}, ${q.client}`, detail: QUOTE_STATUS_LABEL[q.status], href: `/quotes/${q.id}` })) };
  }
  if (what === "new") {
    const rows = day.open.filter((l) => l.stage === "new" && !l.firstContactAt);
    return { say: rows.length ? `${plural(rows.length, "new lead")} to call` : "Every new lead has been called.", detail: rows.length > 1 ? `Start with ${rows[0].clientName}. Whoever calls first has the best chance.` : undefined, rows: rows.slice(0, 8).map((l) => ({ title: l.clientName, detail: `Came ${timeAgo(l.createdAt)}`, href: `/leads/${l.id}`, hot: true })) };
  }
  const slow = jobs.filter((j) => j.health?.state === "late" || j.health?.state === "risk"), held = jobs.find((j) => j.health?.blocked[0]);
  return { say: jobs.length ? `${plural(jobs.length, "job")} running` : "No job is running.", detail: jobs.length ? `${slow.length ? `${plural(slow.length, "job")} behind the programme.` : "Every job is on programme."}${held ? ` Held up: ${held.health!.blocked[0].blocker}.` : ""}` : undefined, rows: jobs.slice(0, 8).map((j) => ({ title: j.title, detail: j.health ? `${j.health.progress}% done` : "No site programme yet", href: `/projects/${j.id}`, part: j.health?.progress })) };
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
export async function carryOut(ctx: StudioContext, plan: Extract<Intent, { do: "task" | "repeat" | "said" | "note" | "tell" | "shift" | "chase" | "track" | "report" | "spent" | "off" }> | BuyPlan): Promise<{ ok: string; taskId?: string }> {
  const actor = actorOf(ctx);
  if (plan.do === "award" || plan.do === "pickup" || plan.do === "place" || plan.do === "askSupplier") return { ok: await buyDo(actor, plan) };
  if (plan.do === "track") { const g = await giveOut(ctx, null); return { ok: g.n ? `${plural(g.n, "task")} given to ${g.who.join(", ")}. I'll follow up.` : "Everything is already with someone." }; }
  if (plan.do === "report") {
    const n = await askReports(actor, plan.to?.id ?? null);
    if (plan.every) await saveCoach(actor, { weeklyReports: true });
    return { ok: `${n ? `Asked ${plan.to?.name ?? plural(n, "person", "people")}.` : "They have been asked already, or sent it."}${plan.every ? " From now on every Friday." : ""}` };
  }
  if (plan.do === "shift") { const n = await shiftToday(actor); return { ok: n ? `${plural(n, "thing")} moved to tomorrow.` : "Nothing was left." }; }
  if (plan.do === "chase") { const n = await chaseNow(actor); return { ok: n ? `${plural(n, "person", "people")} reminded.` : "They all heard it today already." }; }
  if (plan.do === "task") {
    const remindAt = plan.at ? momentOf(plan.dueOn, plan.at) : null;
    if (remindAt && remindAt.getTime() < Date.now() - 60_000) fail("That time has passed. Say another one.");
    const taskId = await createTask(actor, { title: plan.title, note: null, assigneeId: plan.to?.id ?? actor.userId, leadId: plan.lead?.leadId ?? null, dueOn: plan.dueOn, kind: plan.call && plan.lead ? "follow_up" : "task", remindAt });
    return { ok: plan.to ? `${plan.to.name} has it.` : plan.at ? `I'll remind you ${on(plan.dueOn)} at ${spokenTime(plan.at)}.` : `On your list for ${on(plan.dueOn)}.`, taskId };
  }
  if (plan.do === "off") {
    await askOff(actor, { fromOn: plan.fromOn, toOn: plan.toOn, coverId: null });
    return { ok: ctx.role === "owner" ? "Done. Your team can see it." : "Asked. You hear as soon as it is decided." };
  }
  if (plan.do === "spent") {
    await addExpense(actor, { leadId: plan.lead?.leadId ?? null, kind: kindOf(plan.what), what: plan.what, paidTo: null, spentOn: today(), grossFils: plan.fils, taxInvoice: false, ownPocket: true, receipt: null });
    return { ok: "Noted. Add the receipt on Spending." };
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
