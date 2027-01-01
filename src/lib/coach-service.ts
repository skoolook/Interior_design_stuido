import "server-only";
import { and, desc, eq, gte, isNull, like, lt, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, leads, memberships, studioSettings, tasks, users, weeklyReports, type Role } from "@/db/schema";
import type { StudioContext } from "./auth";
import { companyText, firstMoves, marketOf, monthPart, movesFrom, paceOf, verdictOf, type Move, type Work } from "./coach";
import { awayOn } from "./cover";
import { dayOf } from "./day";
import { departments } from "./department-service";
import { ENOUGH } from "./depts";
import { getStudioSettings } from "./lead-data";
import { CONTACT_ACTIVITIES } from "./leads";
import { addDays, dayText, plural, today } from "./procurement";
import { actorOf, forecastJobs, getOverview } from "./procurement-data";
import { fail, need, type Actor } from "./procurement-service";
import { segmentInfo, segmentOf } from "./segments";
import { notify } from "./studio-service";
import { sellers } from "./team-data";
import { weekOf } from "./today";

/** The company as its owner needs it: who is off track, what to do first, and where it wins. */
const FRIDAY = 5;
const monday = (day = today()) => weekOf(day)[0];
/** `track:<week>:<what>` is one move, given to someone. The same move is never on two lists. */
const trackKey = (key: string) => `track:${monday()}:${key}`;
const moveOf = (autoKey: string) => autoKey.split(":").slice(2).join(":");

type Given = { day?: Awaited<ReturnType<typeof dayOf>>; depts?: Awaited<ReturnType<typeof departments>> };
export async function companyOf(ctx: StudioContext, given: Given = {}) {
  need(actorOf(ctx), "manage_team");
  const s = ctx.studio.id, D = today();
  const day = given.day ?? (await dayOf(ctx));
  const ids = day.open.map((l) => l.id);
  const [depts, buying, selling, last, planned, tracks, closed, reports] = await Promise.all([
    given.depts ?? departments(ctx, day), getOverview(s), sellers(s),
    ids.length ? db.select({ id: activities.leadId, at: sql<string>`max(${activities.createdAt})` }).from(activities).where(and(inArray(activities.leadId, ids), inArray(activities.type, [...CONTACT_ACTIVITIES]))).groupBy(activities.leadId) : [],
    ids.length ? db.selectDistinct({ id: tasks.leadId }).from(tasks).where(and(eq(tasks.studioId, s), inArray(tasks.leadId, ids), isNull(tasks.doneAt), gte(tasks.dueOn, D))) : [],
    db.select({ id: tasks.id, key: tasks.autoKey, to: tasks.assigneeId, dueOn: tasks.dueOn, doneAt: tasks.doneAt }).from(tasks).where(and(eq(tasks.studioId, s), like(tasks.autoKey, "track:%"), or(isNull(tasks.doneAt), like(tasks.autoKey, `track:${monday()}:%`)))),
    db.select({ stage: leads.stage, closedAt: leads.closedAt, wonValueAed: leads.wonValueAed, lostReason: leads.lostReason, lostCompetitor: leads.lostCompetitor, segment: leads.segment, projectType: leads.projectType, budgetMinAed: leads.budgetMinAed, budgetMaxAed: leads.budgetMaxAed, areaSqft: leads.areaSqft }).from(leads).where(and(eq(leads.studioId, s), inArray(leads.stage, ["won", "lost"]), gte(leads.closedAt, new Date(Date.now() - 365 * 86_400_000)))),
    db.select({ userId: weeklyReports.userId }).from(weeklyReports).where(and(eq(weeklyReports.studioId, s), eq(weeklyReports.weekOn, monday()))),
  ]);
  const leadOf = new Map(day.open.map((l) => [l.id, l])), lastOf = new Map(last.map((x) => [x.id, x])), plannedOf = new Set(planned.map((p) => p.id));
  const forecast = forecastJobs(buying, ctx.studio.minMarginPct);
  // A move that is already on someone's list for a later day counts as planned, so it isn't suggested twice.
  const all = movesFrom({
    today: D, minutes: day.settings.speedToLeadMinutes, minMarginPct: ctx.studio.minMarginPct,
    leads: day.open.map((l) => ({ id: l.id, name: l.clientName, ownerId: l.ownerId, stage: l.stage, budgetMaxAed: l.budgetMaxAed, since: l.assignedAt ?? l.createdAt, called: !!l.firstContactAt, last: ((x) => (x ? new Date(x.at) : null))(lastOf.get(l.id)), planned: plannedOf.has(l.id) && !tracks.some((t) => t.key!.endsWith(`:quiet:${l.id}`)) })),
    quotes: day.quotes.map((q) => ({ id: q.id, leadId: q.leadId, number: q.number, client: q.client, status: q.status, sentAt: q.sentAt, at: q.createdAt, netFils: q.totals.netFils, ownerId: q.leadOwnerId, estimatorId: q.estimatorId, budgetMaxAed: leadOf.get(q.leadId)?.budgetMaxAed ?? null })),
    payments: (day.collect?.rows ?? []).map((p) => ({ id: p.id, leadId: p.leadId, client: p.client, name: p.name, grossFils: p.grossFils, dueOn: p.dueOn, invoiceNo: p.invoiceNo })),
    jobs: day.jobs.filter((j) => !j.over && j.health).map((j) => ({ id: j.id, title: j.title, late: j.health!.state === "late", blocker: j.health!.blocked[0]?.blocker ?? null, progress: j.health!.progress, planned: j.health!.planned, valueAed: j.wonValueAed })),
    margins: forecast.map((f) => ({ leadId: f.leadId, title: f.title, contractFils: f.contractFils, profitFils: f.profitFils, marginPct: f.marginPct, low: f.belowMinimum })),
  });

  // Whose job each one is: its own person, or whoever has that job and the least to do.
  const load = new Map(depts.people.map((p) => [p.id, p.list.length]));
  const here = depts.people.filter((p) => !p.awayTill);
  const whose = (m: Move) => {
    // Someone who is away can't do it today: then it is for whoever leads.
    if (m.to && load.has(m.to) && (!here.length || here.some((p) => p.id === m.to))) return m.to;
    for (const r of [...m.roles, "sales_manager", "owner"] as Role[]) {
      const pool = (here.length ? here : depts.people).filter((p) => p.role === r).sort((a, b) => load.get(a.id)! - load.get(b.id)! || a.id.localeCompare(b.id));
      if (pool[0]) return pool[0].id;
    }
    return ctx.user.id;
  };
  const people_ = depts.people;
  const moves = all.map((m) => {
    const t = tracks.filter((x) => moveOf(x.key!) === m.key).sort((a, b) => Number(!!a.doneAt) - Number(!!b.doneAt))[0];
    const whoId = t && !t.doneAt && t.to ? t.to : whose(m);
    return { ...m, whoId, who: people_.find((p) => p.id === whoId)?.name ?? null, given: t ? (t.doneAt ? ("done" as const) : t.dueOn && t.dueOn < D ? ("late" as const) : ("open" as const)) : null };
  });

  const part = monthPart(D);
  const others = (p: (typeof people_)[number]) => { const l = people_.filter((x) => x.id !== p.id && x.role === p.role); return l.length ? l.reduce((n, x) => n + x.list.length, 0) / l.length : null; };
  const people = people_.filter((p) => p.role !== "owner").map((p) => {
    const sale = selling.find((x) => x.id === p.id && (x.role === "salesperson" || x.targetAed || x.open));
    const late = p.list.filter((x) => x.late);
    const mine = (kind: string) => moves.filter((m) => m.to === p.id && m.key.startsWith(kind)).length;
    const work: Work = {
      open: p.list.length, late: late.length, first: late[0]?.title ?? null, now: p.now, before: p.before, dated: p.dated, onTime: p.onTime, others: others(p),
      sells: sale ? { targetAed: sale.targetAed, wonAed: sale.wonAed, quotes: sale.quotes, talks: sale.talks, openLeads: sale.open, uncalled: mine("call:"), silent: mine("quote:") } : null,
    };
    return { id: p.id, name: p.name, role: p.role, days: p.days, work, verdict: p.awayTill ? { state: "good" as const, label: "Away", why: `Until ${dayText(p.awayTill)}`, help: null, ask: null } : verdictOf(work, part), reported: reports.some((r) => r.userId === p.id), asked: tracks.some((t) => !t.doneAt && moveOf(t.key!) === `person:${p.id}`) };
  }).sort((a, b) => ["bad", "watch", "good"].indexOf(a.verdict.state) - ["bad", "watch", "good"].indexOf(b.verdict.state) || a.name.localeCompare(b.name));

  const market = marketOf(closed.map((l) => ({ group: segmentInfo(segmentOf(l)).label, won: l.stage === "won", valueAed: l.wonValueAed ?? 0, reason: l.lostReason, rival: l.lostCompetitor })));
  const sent = day.quotes.filter((q) => q.status === "sent");
  const wins = closed.filter((l) => l.stage === "won" && l.wonValueAed).map((l) => l.wonValueAed! * 100).sort((a, b) => a - b);
  const wonFils = closed.filter((l) => l.stage === "won" && today(l.closedAt!).slice(0, 7) === D.slice(0, 7)).reduce((n, l) => n + (l.wonValueAed ?? 0) * 100, 0);
  const targetFils = selling.reduce((n, p) => n + (p.targetAed ?? 0), 0) * 100;
  const pace = paceOf({ wonFils, targetFils, day: D, outFils: sent.reduce((n, q) => n + q.totals.netFils, 0), winRate: market.rate, usualFils: wins.length >= ENOUGH ? wins[Math.floor(wins.length / 2)] : null });
  const givenOut = { open: tracks.filter((t) => !t.doneAt).length, late: tracks.filter((t) => !t.doneAt && t.dueOn && t.dueOn < D).length, done: tracks.filter((t) => t.doneAt).length };
  const first = firstMoves(moves);
  return { people, all: moves, moves: first, market, pace, given: givenOut, settings: day.settings, lines: companyText({ people, moves: first, given: givenOut, pace }) };
}
export type Company = Awaited<ReturnType<typeof companyOf>>;
export type CompanyMove = Company["moves"][number];
export type Person = Company["people"][number];

/** Puts moves on the lists of the people whose job they are. Without keys: all that the owner sees first. */
export async function giveOut(ctx: StudioContext, keys: string[] | null, known?: Company) {
  const actor = actorOf(ctx);
  need(actor, "manage_team");
  const c = known ?? (await companyOf(ctx));
  const chosen = keys ? c.all.filter((m) => keys.includes(m.key)) : c.moves;
  if (keys && !chosen.length) fail("This is already settled");
  const D = today();
  const go = chosen.filter((m) => m.given !== "open" && m.given !== "late");
  await db.transaction(async (tx) => {
    // Two managers at once would give the same thing twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`track:${actor.studioId}`}))`);
    const have = new Set((await tx.select({ key: tasks.autoKey }).from(tasks).where(and(eq(tasks.studioId, actor.studioId), like(tasks.autoKey, "track:%"), isNull(tasks.doneAt)))).map((t) => moveOf(t.key!)));
    const now = go.filter((m) => !have.has(m.key));
    go.splice(0, go.length, ...now);
    for (const m of now) {
      const set = { title: m.task.slice(0, 200), note: m.area === "profit" ? "Ask suppliers again for what isn't ordered yet, and charge for changes." : m.why, assigneeId: m.whoId, createdById: actor.userId, dueOn: m.area === "profit" ? addDays(D, 2) : D, doneAt: null, chased: 0, chasedOn: null };
      await tx.insert(tasks).values({ ...set, studioId: actor.studioId, autoKey: trackKey(m.key), leadId: m.leadId, quotationId: /^(quote|price):/.test(m.key) ? m.key.split(":")[1] : null, kind: m.call ? "follow_up" : "task" }).onConflictDoUpdate({ target: [tasks.studioId, tasks.autoKey], set });
    }
    for (const [to, list] of Map.groupBy(now, (m) => m.whoId)) await notify(tx, actor.studioId, [to], actor.userId, { title: list.length === 1 ? list[0].task : `${plural(list.length, "thing")} to do first today`, detail: `From ${actor.name}${list.length > 1 ? `: ${list.map((m) => m.task).join(". ")}` : ""}`.slice(0, 400), href: "/dashboard" });
  });
  return { n: go.length, who: [...new Set(go.map((m) => m.who?.split(" ")[0] ?? "you"))] };
}
/** The task that puts someone back on track, from their review. */
export async function askPerson(ctx: StudioContext, userId: string) {
  const actor = actorOf(ctx);
  const p = (await companyOf(ctx)).people.find((x) => x.id === userId);
  if (!p) fail("Choose someone in your team");
  if (!p.verdict.ask) fail(`${p.name} has nothing to catch up on`);
  const set = { title: p.verdict.ask, note: p.verdict.why, assigneeId: p.id, createdById: actor.userId, dueOn: today(), doneAt: null };
  await db.transaction(async (tx) => {
    await tx.insert(tasks).values({ ...set, studioId: actor.studioId, autoKey: trackKey(`person:${p.id}`) }).onConflictDoUpdate({ target: [tasks.studioId, tasks.autoKey], set });
    await notify(tx, actor.studioId, [p.id], actor.userId, { title: p.verdict.ask!, detail: `From ${actor.name}, for today`, href: "/dashboard" });
  });
  return p.name;
}
/** What has been put right is ticked off, whoever did it. */
async function settle(studioId: string, c: Company) {
  const live = new Set(c.all.map((m) => m.key));
  const open = await db.select({ id: tasks.id, key: tasks.autoKey }).from(tasks).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), like(tasks.autoKey, "track:%")));
  const over = open.filter((t) => { const k = moveOf(t.key!); return !k.startsWith("person:") && !live.has(k); }).map((t) => t.id);
  if (over.length) await db.update(tasks).set({ doneAt: new Date() }).where(and(inArray(tasks.id, over), isNull(tasks.doneAt)));
}
export async function saveCoach(actor: Actor, set: { giveOut?: boolean; weeklyReports?: boolean }) {
  need(actor, "manage_team");
  await db.insert(studioSettings).values({ studioId: actor.studioId, ...set }).onConflictDoUpdate({ target: studioSettings.studioId, set });
}

/** Once each morning, for everyone. Managers hear how the company stands. An owner's own switch gives the day's moves out first. */
export async function morning(ctx: StudioContext, day: string): Promise<{ title: string; detail: string; href: string } | null> {
  const s = await getStudioSettings(ctx.studio.id);
  const boss = ctx.role === "owner" || ctx.role === "sales_manager";
  if (!boss) {
    if (s.weeklyReports && new Date(`${day}T00:00:00Z`).getUTCDay() === FRIDAY) await askFor(ctx.studio.id, null, [ctx.user.id], day);
    return null;
  }
  if (ctx.role === "sales_manager" && s.weeklyReports && new Date(`${day}T00:00:00Z`).getUTCDay() === FRIDAY) await askFor(ctx.studio.id, null, [ctx.user.id], day);
  let c = await companyOf(ctx);
  await settle(ctx.studio.id, c);
  const gave = s.giveOut && ctx.role === "owner" ? await giveOut(ctx, null, c) : null;
  if (gave?.n) c = await companyOf(ctx);
  if (!c.people.length && !c.moves.length) return null;
  const bad = c.people.filter((p) => p.verdict.state === "bad").length;
  return { title: bad ? `Your company today: ${plural(bad, "person", "people")} off track` : "Your company today", detail: `${c.lines.join(" ")}${gave?.n ? ` I gave out ${plural(gave.n, "task")} to put it right.` : ""}`, href: "/overview" };
}

// Weekly reports ----------------------------------------------------------------------

const weeklyKey = (userId: string, week: string) => `weekly:${week}:${userId}`;
async function askFor(studioId: string, byId: string | null, ids: string[], dueOn: string) {
  if (!ids.length) return [];
  const week = monday(dueOn);
  const sent = new Set((await db.select({ id: weeklyReports.userId }).from(weeklyReports).where(and(eq(weeklyReports.studioId, studioId), eq(weeklyReports.weekOn, week)))).map((r) => r.id));
  const away = await awayOn(db, studioId);
  const to = ids.filter((id) => !sent.has(id) && !away.has(id));
  if (!to.length) return [];
  const made = await db.insert(tasks).values(to.map((id) => ({ studioId, assigneeId: id, createdById: byId, title: "Check your weekly report and send it", note: "The numbers are filled in. Add what held you up, and what comes next.", dueOn, autoKey: weeklyKey(id, week) }))).onConflictDoNothing().returning({ to: tasks.assigneeId });
  return made.map((m) => m.to!);
}
/** Asks one person, or everyone, for this week's report. */
export async function askReports(actor: Actor, to: string | null) {
  need(actor, "manage_team");
  const team = await db.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.studioId, actor.studioId));
  const ids = team.filter((p) => p.id !== actor.userId && p.role !== "partner" && (to ? p.id === to : p.role !== "owner")).map((p) => p.id);
  if (!ids.length) fail(to ? "Choose someone in your team" : "There is nobody else in your team yet");
  if (to && (await awayOn(db, actor.studioId)).has(to)) fail("They are away today. Ask when they are back.");
  const asked = await askFor(actor.studioId, actor.userId, ids, today());
  await notify(db, actor.studioId, asked, actor.userId, { title: `${actor.name} asks for your weekly report`, detail: "It is filled in already. Check it, add a line, and send.", href: "/team/week" });
  return asked.length;
}

/** The numbers of someone's week, counted from the work itself. */
async function factsOf(studioId: string, userId: string, week: string, person?: Person) {
  const [from, to] = [new Date(`${week}T00:00:00+04:00`), new Date(`${addDays(week, 7)}T00:00:00+04:00`)];
  const [done, [n], open, won] = await Promise.all([
    db.select({ title: tasks.title }).from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.assigneeId, userId), gte(tasks.doneAt, from), lt(tasks.doneAt, to))).orderBy(desc(tasks.doneAt)).limit(200),
    db.select({ n: sql<number>`count(*)::int` }).from(activities).where(and(eq(activities.studioId, studioId), eq(activities.userId, userId), inArray(activities.type, [...CONTACT_ACTIVITIES]), gte(activities.createdAt, from), lt(activities.createdAt, to))),
    person ? null : db.select({ dueOn: tasks.dueOn }).from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.assigneeId, userId), isNull(tasks.doneAt), or(isNull(tasks.autoKey), sql`${tasks.autoKey} not like 'weekly:%'`))),
    db.select({ aed: leads.wonValueAed }).from(leads).where(and(eq(leads.studioId, studioId), eq(leads.ownerId, userId), eq(leads.stage, "won"), gte(leads.closedAt, from), lt(leads.closedAt, to))),
  ]);
  return {
    done: done.length + n.n, late: person ? person.work.late : open!.filter((t) => t.dueOn && t.dueOn < today()).length, open: person ? person.work.open : open!.length,
    wonAed: won.length ? won.reduce((s, l) => s + (l.aed ?? 0), 0) : null,
    list: [...(n.n ? [`${plural(n.n, "call, message or visit", "calls, messages and visits")} with clients`] : []), ...new Set(done.map((d) => d.title))].slice(0, 12),
  };
}
const okWeek = (week: string) => week === monday() || week === addDays(monday(), -7);
export async function sendReport(actor: Actor, input: { week: string; held: string | null; next: string | null }) {
  if (actor.role === "partner") fail("Your role can't do that");
  if (!okWeek(input.week)) fail("This week is closed. Send the current one.");
  const facts = await factsOf(actor.studioId, actor.userId, input.week);
  await db.transaction(async (tx) => {
    const set = { facts, held: input.held, next: input.next, sentAt: new Date() };
    await tx.insert(weeklyReports).values({ ...set, studioId: actor.studioId, userId: actor.userId, weekOn: input.week }).onConflictDoUpdate({ target: [weeklyReports.studioId, weeklyReports.userId, weeklyReports.weekOn], set });
    const asked = await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, actor.studioId), eq(tasks.autoKey, weeklyKey(actor.userId, input.week)), isNull(tasks.doneAt))).returning({ by: tasks.createdById });
    // A report without a problem can wait until someone looks. A problem can't.
    const bosses = input.held ? (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), inArray(memberships.role, ["owner", "sales_manager"])))).map((m) => m.id) : [];
    await notify(tx, actor.studioId, [...bosses, ...asked.map((a) => a.by)], actor.userId, { title: input.held ? `${actor.name} is held up` : `${actor.name} sent the weekly report`, detail: input.held?.slice(0, 300), href: "/team/week" });
  });
}
export async function replyReport(actor: Actor, id: string, body: string) {
  need(actor, "manage_team");
  await db.transaction(async (tx) => {
    const [r] = await tx.update(weeklyReports).set({ reply: body, repliedById: actor.userId }).where(and(eq(weeklyReports.id, id), eq(weeklyReports.studioId, actor.studioId))).returning();
    if (!r) fail("Report not found");
    await notify(tx, actor.studioId, [r.userId], actor.userId, { title: `${actor.name} answered your weekly report`, detail: body.slice(0, 300), href: "/team/week" });
  });
}
/** One week. Whoever manages the team sees everyone, and everyone else sees their own. */
export async function weekReports(ctx: StudioContext, week: string) {
  const actor = actorOf(ctx);
  const boss = ctx.role === "owner" || ctx.role === "sales_manager";
  const own = ctx.role !== "owner";
  const [rows, mine, asked] = await Promise.all([
    db.select({ r: weeklyReports, name: users.name, role: memberships.role }).from(weeklyReports).innerJoin(users, eq(users.id, weeklyReports.userId)).leftJoin(memberships, and(eq(memberships.userId, weeklyReports.userId), eq(memberships.studioId, weeklyReports.studioId))).where(and(eq(weeklyReports.studioId, actor.studioId), eq(weeklyReports.weekOn, week), boss ? undefined : eq(weeklyReports.userId, actor.userId))).orderBy(users.name),
    own && okWeek(week) ? factsOf(actor.studioId, actor.userId, week) : null,
    boss ? db.select({ to: tasks.assigneeId, name: users.name }).from(tasks).innerJoin(users, eq(users.id, tasks.assigneeId)).where(and(eq(tasks.studioId, actor.studioId), like(tasks.autoKey, `weekly:${week}:%`), isNull(tasks.doneAt))) : [],
  ]);
  return { boss, rows: rows.map(({ r, name, role }) => ({ ...r, name: name.replace(/ \(sample\)$/, ""), role })), mine, sent: rows.find((x) => x.r.userId === actor.userId)?.r ?? null, missing: asked.map((a) => a.name.replace(/ \(sample\)$/, "")) };
}
