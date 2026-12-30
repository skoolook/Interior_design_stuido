import "server-only";
import { and, desc, eq, gte, isNotNull, isNull, like, not, notInArray, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, allies, approvals, autoRuns, contacts, deptRules, leads, memberships, procurementEvents, quotations, snags, tasks, users, type Role } from "@/db/schema";
import type { StudioContext } from "./auth";
import { coverOf, leastBusy } from "./cover";
import { dayOf } from "./day";
import { DEPTS, DEPT_KEYS, daysBack, deptOf, healthOf, isDept, placeOf, type DeptKey, type Pending } from "./depts";
import { pickAssignee } from "./lead-data";
import { addDays, plural, today } from "./procurement";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { listTasks, team } from "./studio-data";
import { notify } from "./studio-service";
import { tasksFor } from "./today";

const DAYS = 14;
const clean = (name: string) => name.replace(/ \(sample\)$/, "");

/** Every department: what waits, who has it, and how it is going. For the people who run the studio. */
export async function departments(ctx: StudioContext, given?: Awaited<ReturnType<typeof dayOf>>) {
  need({ studioId: ctx.studio.id, userId: ctx.user.id, name: ctx.user.name, role: ctx.role }, "manage_team");
  const s = ctx.studio.id;
  const D = today();
  const from = new Date(`${addDays(D, 1 - DAYS)}T00:00:00+04:00`);
  const day = given ?? (await dayOf(ctx));
  const dub = (c: unknown) => sql<string>`to_char(${c} at time zone 'Asia/Dubai', 'YYYY-MM-DD')`;
  const [people, todos, permits, rules, finished, a, b, runs] = await Promise.all([
    team(s),
    listTasks(ctx, { open: true }),
    db.select({ id: approvals.id, leadId: approvals.leadId, name: approvals.name, status: approvals.status, note: approvals.note, assigneeId: approvals.assigneeId, title: leads.title }).from(approvals).innerJoin(leads, eq(leads.id, approvals.leadId)).where(and(eq(approvals.studioId, s), eq(approvals.status, "changes"))),
    db.select().from(deptRules).where(eq(deptRules.studioId, s)),
    db.select({ who: tasks.assigneeId, day: dub(tasks.doneAt), n: sql`count(*)`.mapWith(Number), dated: sql`count(${tasks.dueOn})`.mapWith(Number), onTime: sql`count(*) filter (where (${tasks.doneAt} at time zone 'Asia/Dubai')::date <= ${tasks.dueOn})`.mapWith(Number) }).from(tasks).where(and(eq(tasks.studioId, s), gte(tasks.doneAt, new Date(Date.now() - 30 * 86_400_000)))).groupBy(sql`1, 2`),
    db.select({ who: activities.userId, day: dub(activities.createdAt), n: sql<string>`count(*)` }).from(activities).where(and(eq(activities.studioId, s), isNotNull(activities.userId), gte(activities.createdAt, from))).groupBy(sql`1, 2`),
    db.select({ who: procurementEvents.userId, day: dub(procurementEvents.createdAt), n: sql<string>`count(*)` }).from(procurementEvents).where(and(eq(procurementEvents.studioId, s), isNotNull(procurementEvents.userId), gte(procurementEvents.createdAt, from))).groupBy(sql`1, 2`),
    db.select().from(autoRuns).where(and(eq(autoRuns.studioId, s), isNull(autoRuns.byId), gte(autoRuns.createdAt, new Date(Date.now() - 30 * 86_400_000)))).orderBy(desc(autoRuns.createdAt)).limit(200),
  ]);
  const personOf = new Map(people.map((p) => [p.id, p])), leadOf = new Map(day.open.map((l) => [l.id, l])), quoteOf = new Map(day.quotes.map((q) => [q.id, q]));
  const roleOf = (id: string | null) => personOf.get(id ?? "")?.role ?? null;
  const nameOf = (id: string | null | undefined) => { const p = personOf.get(id ?? ""); return p ? clean(p.name) : null; };
  /** Work without a name on it: the one person who has that job, or everyone who does. */
  const fallsTo = (dept: DeptKey | null) => {
    if (!dept) return { name: "A manager", id: null };
    const rule = rules.find((r) => r.dept === dept && r.closed);
    const staff = rule ? people.filter((p) => p.id === rule.coverId) : people.filter((p) => DEPTS[dept].roles.includes(p.role));
    const lead = staff.filter((p) => p.role === DEPTS[dept].roles[0]);
    const one = staff.length === 1 ? staff[0] : lead.length === 1 ? lead[0] : null;
    return one ? { name: clean(one.name), id: one.id } : { name: staff.length ? "Whoever is free" : "A manager", id: null };
  };
  const open = todos.filter((t) => !t.doneAt), todoOf = new Map(open.map((t) => [t.id, t]));
  const lines = tasksFor({
    all: true, me: { id: ctx.user.id, role: "owner" }, minutes: day.settings.speedToLeadMinutes, leads: day.open, orders: day.orders, bills: day.bills, quotes: day.quotes,
    todos: open.map((t) => ({ ...t, sees: true })), jobs: day.jobs, payments: day.collect?.rows, permits, today: D,
  });
  const pending: Pending[] = lines.map((t) => {
    const id = t.key.slice(t.key.indexOf("-") + 1);
    const todo = todoOf.get(t.taskId ?? "");
    const who = todo ? todo.assigneeId : t.kind === "call" ? leadOf.get(id)?.ownerId : t.kind === "price" ? quoteOf.get(id)?.estimatorId : t.kind === "deliver" ? quoteOf.get(id)?.leadOwnerId : t.kind === "fix" ? permits.find((p) => p.id === id)?.assigneeId : null;
    const dept = placeOf(t, todo && { autoKey: todo.autoKey, role: roleOf(todo.assigneeId) });
    return { key: t.key, dept, title: t.title, detail: t.detail, href: t.href, late: t.late, ...(nameOf(who) ? { who: nameOf(who)!, whoId: who } : (({ name, id }) => ({ who: name, whoId: id }))(fallsTo(dept))) };
  });

  const week = addDays(D, -6), total = (list: typeof finished, k: "dated" | "onTime") => list.reduce((n, f) => n + f[k], 0);
  const rows = DEPT_KEYS.map((key) => {
    const d = DEPTS[key];
    const staff = people.filter((p) => d.roles.includes(p.role));
    const ids = new Set(staff.map((p) => p.id));
    const rule = rules.find((r) => r.dept === key);
    const list = pending.filter((p) => p.dept === key);
    const mine = finished.filter((f) => f.who && ids.has(f.who));
    const counts = new Map<string, number>();
    const add = (day: string, n: number) => counts.set(day, (counts.get(day) ?? 0) + n);
    for (const f of mine) add(f.day, f.n);
    for (const e of [...a, ...b]) if (e.who && ids.has(e.who)) add(e.day, Number(e.n));
    const days = daysBack(counts, D, DAYS);
    const sum = (test: (day: string) => boolean) => days.filter((x) => test(x.day)).reduce((n, x) => n + x.count, 0);
    const pace = { people: staff.length, closed: !!rule?.closed, open: list.length, late: list.filter((p) => p.late).length, dated: total(mine, "dated"), onTime: total(mine, "onTime"), now: sum((x) => x >= week), before: sum((x) => x < week) };
    return {
      key, label: d.label, what: d.what, routine: d.routine, closable: d.cover.length > 0, ...pace, days, list, health: healthOf(pace),
      staff: staff.map((p) => ({ id: p.id, name: clean(p.name), role: p.role, open: list.filter((x) => x.who === clean(p.name)).length })),
      closed: !!rule?.closed, auto: !!rule?.auto, coverId: rule?.closed ? rule.coverId : null, coverName: rule?.closed ? nameOf(rule.coverId) : null,
      could: people.filter((p) => d.cover.includes(p.role)).map((p) => ({ id: p.id, name: clean(p.name), role: p.role })),
      runs: runs.filter((r) => r.dept === key),
    };
  });
  /** The same, for each person: what they finished, and how much of it on time. */
  const team_ = people.filter((p) => p.role !== "partner").map((p) => {
    const mine = finished.filter((f) => f.who === p.id);
    const counts = new Map<string, number>();
    for (const f of mine) counts.set(f.day, (counts.get(f.day) ?? 0) + f.n);
    for (const e of [...a, ...b]) if (e.who === p.id) counts.set(e.day, (counts.get(e.day) ?? 0) + Number(e.n));
    const days = daysBack(counts, D, DAYS), list = pending.filter((x) => x.whoId === p.id);
    const sum = (test: (day: string) => boolean) => days.filter((x) => test(x.day)).reduce((n, x) => n + x.count, 0);
    return { id: p.id, name: clean(p.name), role: p.role, awayTill: p.awayTill, list, days, now: sum((x) => x >= week), before: sum((x) => x < week), dated: total(mine, "dated"), onTime: total(mine, "onTime") };
  });
  return { rows, yours: pending.filter((p) => !p.dept), runs, people: team_ };
}
export type DeptRow = Awaited<ReturnType<typeof departments>>["rows"][number];

type Rule = { closed: boolean; coverId: string | null; auto: boolean };
/** Changes who does a department's work. Closing it hands over what is open there, in the same moment. */
export async function saveDept(actor: Actor, dept: string, input: Rule) {
  need(actor, "manage_team");
  if (!isDept(dept)) fail("Department not found");
  const d = DEPTS[dept];
  if (input.closed && !d.cover.length) fail(`${d.label} can't be closed: every lead needs someone who sells`);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`dept:${actor.studioId}:${dept}`}))`);
    const people = await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.studioId, actor.studioId));
    const could = people.filter((p) => d.cover.includes(p.role));
    if (input.closed && !could.length) fail("Nobody else in your team may do this work");
    if (input.closed && input.coverId && !could.some((p) => p.id === input.coverId)) fail("This person's role doesn't allow this work. Choose someone else.");
    const [before] = await tx.select().from(deptRules).where(and(eq(deptRules.studioId, actor.studioId), eq(deptRules.dept, dept)));
    const set = { closed: input.closed, coverId: input.closed ? input.coverId : null, auto: input.auto, setById: actor.userId };
    await tx.insert(deptRules).values({ studioId: actor.studioId, dept, ...set }).onConflictDoUpdate({ target: [deptRules.studioId, deptRules.dept], set });
    if (!input.closed || (before?.closed && before.coverId === set.coverId)) return 0;
    const from = [...people.filter((p) => d.roles.includes(p.role)).map((p) => p.id)];
    const n = from.length ? await handOver(tx, actor, from, dept) : 0;
    await notify(tx, actor.studioId, from, actor.userId, { title: `${d.label} is done by others from now on`, detail: n ? `${plural(n, "open thing")} handed over` : "Nothing was open", href: "/tasks" });
    return n;
  });
}
export async function setAuto(actor: Actor, dept: DeptKey, auto: boolean) {
  need(actor, "manage_team");
  await db.insert(deptRules).values({ studioId: actor.studioId, dept, auto, setById: actor.userId }).onConflictDoUpdate({ target: [deptRules.studioId, deptRules.dept], set: { auto, setById: actor.userId } });
}
/** One switch for the whole studio: the routine steps of every department, by Fitwise or by a yes. */
export async function setAutoAll(actor: Actor, auto: boolean) {
  need(actor, "manage_team");
  await db.insert(deptRules).values(DEPT_KEYS.map((dept) => ({ studioId: actor.studioId, dept, auto, setById: actor.userId }))).onConflictDoUpdate({ target: [deptRules.studioId, deptRules.dept], set: { auto, setById: actor.userId } });
}

const PRICING = ["requested", "pricing"] as const;
/**
 * Passes on what these people have open, so nothing stays with someone who won't do it.
 * Each thing goes to whoever has room at that moment. With a department it is only that work.
 */
async function handOver(tx: Tx, actor: Actor, from: string[], dept: DeptKey | null, was?: Role) {
  const s = actor.studioId;
  const got = new Map<string, number>();
  const managers = (await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, s), inArray(memberships.role, ["owner", "sales_manager"])))).filter((m) => !from.includes(m.id));
  const next = async (key: DeptKey | null): Promise<string | null> => {
    const cover = await coverOf(tx, s, key);
    if (cover && !from.includes(cover)) return cover;
    const team = key ? await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, s), inArray(memberships.role, DEPTS[key].roles.filter((r) => r !== "sales_coordinator" || was === r)))) : [];
    const pool = team.map((p) => p.id).filter((id) => !from.includes(id));
    return leastBusy(tx, s, pool.length ? pool : managers.map((m) => m.id));
  };
  const give = (to: string | null) => { if (to) got.set(to, (got.get(to) ?? 0) + 1); return to; };

  if (!dept) {
    // Leads first: the tasks on them follow.
    for (const l of await tx.select({ id: leads.id }).from(leads).where(and(eq(leads.studioId, s), inArray(leads.ownerId, from), notInArray(leads.stage, ["won", "lost"])))) {
      const to = give(await pickAssignee(tx, s));
      await tx.update(leads).set({ ownerId: to, assignedAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, l.id));
      await tx.insert(activities).values({ studioId: s, leadId: l.id, userId: actor.userId, type: "assignment", body: "Passed on: the salesperson left the team" });
    }
    const seller = await pickAssignee(tx, s);
    for (const t of [contacts, allies]) await tx.update(t).set({ ownerId: seller }).where(and(eq(t.studioId, s), inArray(t.ownerId, from)));
  }
  const mine = await tx
    .select({ id: tasks.id, owner: leads.ownerId, who: tasks.assigneeId, kind: tasks.kind })
    .from(tasks)
    .leftJoin(leads, eq(leads.id, tasks.leadId))
    // What someone set up for themselves alone stays theirs, or ends with them.
    .where(and(eq(tasks.studioId, s), isNull(tasks.doneAt), inArray(tasks.assigneeId, from), or(isNull(tasks.autoKey), not(like(tasks.autoKey, "repeat:%")))))
    .orderBy(tasks.dueOn, tasks.id);
  for (const t of mine) {
    const calls = t.kind === "follow_up" && t.owner && !from.includes(t.owner) ? t.owner : null;
    const to = give(calls ?? (await next(dept ?? deptOf(was))));
    if (to) await tx.update(tasks).set({ assigneeId: to }).where(eq(tasks.id, t.id));
  }
  if (!dept) await tx.delete(tasks).where(and(eq(tasks.studioId, s), isNull(tasks.doneAt), inArray(tasks.assigneeId, from), like(tasks.autoKey, "repeat:%")));
  if (!dept || dept === "estimation")
    for (const q of await tx.select({ id: quotations.id }).from(quotations).where(and(eq(quotations.studioId, s), inArray(quotations.status, [...PRICING]), inArray(quotations.estimatorId, from)))) await tx.update(quotations).set({ estimatorId: give(await next("estimation")) }).where(eq(quotations.id, q.id));
  if (!dept || dept === "design" || dept === "site")
    for (const a of await tx.select({ id: approvals.id }).from(approvals).where(and(eq(approvals.studioId, s), inArray(approvals.assigneeId, from), notInArray(approvals.status, ["approved"])))) await tx.update(approvals).set({ assigneeId: give(await next(dept ?? deptOf(was) ?? "design")) }).where(eq(approvals.id, a.id));
  if (!dept || dept === "site")
    for (const x of await tx.select({ id: snags.id }).from(snags).where(and(eq(snags.studioId, s), inArray(snags.assigneeId, from), eq(snags.status, "open")))) await tx.update(snags).set({ assigneeId: give(await next("site")) }).where(eq(snags.id, x.id));
  for (const [to, n] of got) await notify(tx, s, [to], actor.userId, { title: `${plural(n, "thing")} handed to you`, detail: dept ? `From ${DEPTS[dept].label}` : "From someone who left the team", href: "/dashboard" });
  return [...got.values()].reduce((x, n) => x + n, 0);
}

/** Someone leaves the team. Their open work goes to colleagues first, so nothing is lost with them. */
export async function leaveTeam(actor: Actor, membershipId: string) {
  need(actor, "manage_team");
  return db.transaction(async (tx) => {
    const [m] = await tx.select({ id: memberships.id, userId: memberships.userId, role: memberships.role, name: users.name }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.id, membershipId), eq(memberships.studioId, actor.studioId))).for("update", { of: memberships });
    if (!m) fail("This person isn't in your team any more");
    await tx.delete(memberships).where(eq(memberships.id, m.id));
    return { name: clean(m.name), moved: m.role === "partner" ? 0 : await handOver(tx, actor, [m.userId], null, m.role) };
  });
}
