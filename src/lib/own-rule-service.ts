import "server-only";
import { and, asc, count, desc, eq, gt, isNull, lte, max, notInArray, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clients, leads, memberships, milestones, ownRules, ownRuns, users, type Role } from "@/db/schema";
import { clientOf, make, managersOf, pick } from "./automation-service";
import { SALES_DESK, SELLING_ROLES } from "./leads";
import { MAX_RULES, fits, say, sentence, type OwnRule, type When } from "./own-rules";
import { addDays, today } from "./procurement";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { ROLE_LABELS } from "./roles";
import { notify } from "./studio-service";

/**
 * Runs the automations a studio made itself. Tasks, calls and notices never set
 * off another automation, and nothing runs twice for the same thing on the same
 * lead, so a rule can't go round in circles.
 */
type Lead = typeof leads.$inferSelect;
type Row = typeof ownRules.$inferSelect;
/** Never flood a team because a rule fits many old leads. The rest follow at the next look. */
const PER_LOOK = 25;

async function run(tx: Tx, rule: Row, lead: Lead, occasion: string): Promise<string | null> {
  if (!fits(rule.only, lead)) return lead.ownerId;
  if (rule.userId) {
    // Someone's own habit stays with them: not on a colleague's lead, and not after they have left.
    const [m] = await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, lead.studioId), eq(memberships.userId, rule.userId)));
    if (!m || (SELLING_ROLES.includes(m.role) && lead.ownerId !== rule.userId)) return lead.ownerId;
  }
  const { studioId } = lead;
  const first = await tx.insert(ownRuns).values({ studioId, ruleId: rule.id, leadId: lead.id, occasion }).onConflictDoNothing().returning({ id: ownRuns.ruleId });
  if (!first.length) return lead.ownerId;
  let ownerId = lead.ownerId;
  const words = { client: (await clientOf(tx, lead)).name, job: lead.title };
  const team = await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.studioId, studioId));
  const roleOf = (id: string | null) => team.find((m) => m.id === id)?.role;
  // A new owner comes first, so the steps for "the salesperson" reach the right one.
  const steps = rule.steps.map((s, n) => ({ ...s, n })).sort((a, b) => Number(b.do === "give") - Number(a.do === "give"));
  for (const s of steps) {
    if (s.do === "give") {
      const role = roleOf(s.who);
      if (!role || !SELLING_ROLES.includes(role) || s.who === ownerId) continue;
      ownerId = s.who;
      await tx.update(leads).set({ ownerId, assignedAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, lead.id));
      await tx.insert(activities).values({ studioId, leadId: lead.id, type: "assignment", body: `Handed over by your automation "${rule.name}"` });
      await notify(tx, studioId, [ownerId], null, { title: `A lead for you: ${lead.title}`, detail: rule.name, href: `/leads/${lead.id}` });
      continue;
    }
    // Someone who left, or a role nobody has: a manager gets it, so nothing is lost.
    const to = (s.who === "sales" ? ownerId : s.who in ROLE_LABELS ? await pick(tx, studioId, [s.who as Role]) : roleOf(s.who) ? s.who : null) ?? (await managersOf(tx, studioId))[0] ?? null;
    if (!to) continue;
    const title = say(s.text, words);
    if (s.do === "tell") {
      const role = roleOf(to)!;
      const href = SALES_DESK.includes(role) && (role !== "salesperson" || to === ownerId) ? `/leads/${lead.id}` : lead.stage === "won" ? `/projects/${lead.id}` : "/dashboard";
      await notify(tx, studioId, [to], null, { title, detail: rule.name, href });
    } else await make(tx, studioId, { key: `own:${rule.id}:${lead.id}:${occasion}:${s.n}`, to, title, note: rule.userId ? "Put here for you, because you always do this" : rule.name, due: addDays(today(), s.days), leadId: lead.id, call: s.do === "call" });
  }
  return ownerId;
}

/** Something happened to a lead. Returns who has the lead now. */
export async function fire(tx: Tx, lead: Lead, when: When, occasion: string): Promise<string | null> {
  const rules = await tx.select().from(ownRules).where(and(eq(ownRules.studioId, lead.studioId), eq(ownRules.on, true), sql`${ownRules.trigger}->>'when' = ${when}`)).orderBy(asc(ownRules.createdAt));
  let ownerId = lead.ownerId;
  for (const r of rules) if (when !== "stage" || r.trigger.stage === lead.stage) ownerId = await run(tx, r, { ...lead, ownerId }, occasion);
  return ownerId;
}

/** The leads a rule about time is due for. */
async function due(tx: Tx | typeof db, studioId: string, { trigger: t }: Pick<OwnRule, "trigger">): Promise<{ lead: Lead; occasion: string }[]> {
  if (t.when === "stuck") {
    const since = sql<Date>`coalesce(${leads.stageAt}, ${leads.createdAt})`;
    const rows = await tx.select().from(leads).where(and(eq(leads.studioId, studioId), eq(leads.stage, t.stage!), lte(since, sql`now() - make_interval(days => ${t.days!})`))).orderBy(asc(since));
    return rows.map((lead) => ({ lead, occasion: `stuck:${(lead.stageAt ?? lead.createdAt).getTime()}` }));
  }
  if (t.when === "ending") {
    const D = today();
    const last = max(milestones.dueOn);
    const rows = await tx.select({ lead: leads }).from(leads).innerJoin(milestones, eq(milestones.leadId, leads.id)).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"), isNull(leads.handedOverAt))).groupBy(leads.id).having(and(sql`${last} >= ${D}`, sql`${last} <= ${addDays(D, t.days!)}`));
    return rows.map(({ lead }) => ({ lead, occasion: "ending" }));
  }
  return [];
}

export async function sweepOwn(tx: Tx, studioId: string) {
  const rules = await tx.select().from(ownRules).where(and(eq(ownRules.studioId, studioId), eq(ownRules.on, true), inArray(sql`${ownRules.trigger}->>'when'`, ["stuck", "ending"])));
  for (const r of rules) {
    const found = (await due(tx, studioId, r)).filter((x) => fits(r.only, x.lead));
    if (!found.length) continue;
    const ran = new Set((await tx.select({ l: ownRuns.leadId, o: ownRuns.occasion }).from(ownRuns).where(eq(ownRuns.ruleId, r.id))).map((x) => `${x.l} ${x.o}`));
    for (const { lead, occasion } of found.filter((x) => !ran.has(`${x.lead.id} ${x.occasion}`)).slice(0, PER_LOOK)) await run(tx, r, lead, occasion);
  }
}

async function checked(tx: Tx | typeof db, actor: Actor, input: OwnRule) {
  need(actor, "manage_team");
  const people = await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.studioId, actor.studioId));
  for (const s of input.steps) {
    const who = people.find((p) => p.id === s.who);
    if (s.do === "give" && !(who && SELLING_ROLES.includes(who.role))) fail("Choose a person who sells to hand the lead to");
    if (s.do !== "give" && s.who !== "sales" && (!(s.who in ROLE_LABELS) || s.who === "partner") && !(who && who.role !== "partner")) fail("Choose who does each step");
  }
}

export async function saveOwnRule(actor: Actor, id: string | null, input: OwnRule) {
  await db.transaction(async (tx) => {
    await checked(tx, actor, input);
    if (id) {
      const done = await tx.update(ownRules).set(input).where(and(eq(ownRules.id, id), eq(ownRules.studioId, actor.studioId), isNull(ownRules.userId))).returning({ id: ownRules.id });
      if (!done.length) fail("This automation is gone. Make it again.");
      return;
    }
    const [{ n }] = await tx.select({ n: count() }).from(ownRules).where(and(eq(ownRules.studioId, actor.studioId), isNull(ownRules.userId)));
    if (n >= MAX_RULES) fail(`You have ${MAX_RULES} automations of your own. Delete one first.`);
    await tx.insert(ownRules).values({ ...input, studioId: actor.studioId });
  });
}
export async function switchOwnRule(actor: Actor, id: string, on: boolean) {
  need(actor, "manage_team");
  await db.update(ownRules).set({ on, misses: 0 }).where(and(eq(ownRules.id, id), eq(ownRules.studioId, actor.studioId), isNull(ownRules.userId)));
}
export async function deleteOwnRule(actor: Actor, id: string) {
  need(actor, "manage_team");
  await db.delete(ownRules).where(and(eq(ownRules.id, id), eq(ownRules.studioId, actor.studioId), isNull(ownRules.userId)));
}

/** What a rule would do with the leads as they are now. Changes nothing. */
export async function tryOwnRule(actor: Actor, input: OwnRule) {
  await checked(db, actor, input);
  const w = input.trigger.when;
  const timed = w === "stuck" || w === "ending";
  const rows = timed ? (await due(db, actor.studioId, input)).map((x) => x.lead)
    : await db.select().from(leads).where(and(eq(leads.studioId, actor.studioId), ["paid", "job_done", "happy"].includes(w) ? eq(leads.stage, "won") : notInArray(leads.stage, ["won", "lost"]))).orderBy(desc(leads.createdAt));
  const match = rows.filter((l) => fits(input.only, l));
  const names = match.length ? await db.select({ id: leads.id, client: clients.name }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(inArray(leads.id, match.slice(0, 4).map((l) => l.id))) : [];
  return { timed, count: match.length, of: rows.length, leads: match.slice(0, 4).map((l) => ({ title: l.title, says: input.steps.filter((s) => s.do !== "give").map((s) => say(s.text, { client: names.find((n) => n.id === l.id)!.client, job: l.title })) })) };
}

export async function listOwnRules(studioId: string) {
  const [rules, people, runs, recent] = await Promise.all([
    db.select().from(ownRules).where(and(eq(ownRules.studioId, studioId), isNull(ownRules.userId))).orderBy(asc(ownRules.createdAt)),
    db.select({ id: users.id, name: users.name, role: memberships.role }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.studioId, studioId)).orderBy(asc(users.name)),
    db.select({ ruleId: ownRuns.ruleId, n: count(), last: max(ownRuns.at) }).from(ownRuns).where(and(eq(ownRuns.studioId, studioId), gt(ownRuns.at, new Date(Date.now() - 30 * 86_400_000)))).groupBy(ownRuns.ruleId),
    db.select({ ruleId: ownRuns.ruleId, name: ownRules.name, leadId: leads.id, title: leads.title, at: ownRuns.at }).from(ownRuns).innerJoin(ownRules, eq(ownRules.id, ownRuns.ruleId)).innerJoin(leads, eq(leads.id, ownRuns.leadId)).where(and(eq(ownRuns.studioId, studioId), isNull(ownRules.userId))).orderBy(desc(ownRuns.at)).limit(8),
  ]);
  const team = people.filter((p) => p.role !== "partner");
  return { people: team, recent, rules: rules.map((r) => ({ ...r, text: sentence(r, team), runs: runs.find((x) => x.ruleId === r.id)?.n ?? 0, last: runs.find((x) => x.ruleId === r.id)?.last ?? null })) };
}
