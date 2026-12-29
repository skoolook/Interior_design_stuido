import "server-only";
import { and, asc, eq, gte, isNull, lte, ne, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clients, habitsOff, leads, memberships, ownRules, repeats, tasks } from "@/db/schema";
import { make, managersOf } from "./automation-service";
import { after, everyText, findHabits, type Habit, type Reached } from "./habits";
import { SELLING_ROLES, STAGES } from "./leads";
import { sentenceIn } from "./own-rules";
import { today } from "./procurement";
import { fail, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { readable } from "./made";
import { ENGLISH, type Tongue } from "./say";
import { notify } from "./studio-service";

/**
 * Learns what a person keeps doing by hand and takes it over when they say so. It
 * works for that person alone. A task that wasn't needed twice in a row stops it.
 */
const LOOK_BACK = 120 * 86_400_000;
const STAGE_OF = new Map(STAGES.map((s) => [s.label, s.id]));

export async function habitsOf(actor: Actor): Promise<Habit[]> {
  const since = new Date(Date.now() - LOOK_BACK);
  const mine = await db
    .select({ title: tasks.title, client: clients.name, job: leads.title, leadId: tasks.leadId, at: tasks.createdAt, dueOn: tasks.dueOn, kind: tasks.kind, leadOwner: leads.ownerId })
    .from(tasks)
    .leftJoin(leads, eq(leads.id, tasks.leadId))
    .leftJoin(clients, eq(clients.id, leads.clientId))
    .where(and(eq(tasks.studioId, actor.studioId), eq(tasks.createdById, actor.userId), eq(tasks.assigneeId, actor.userId), isNull(tasks.autoKey), gte(tasks.createdAt, since)))
    .limit(1000);
  if (mine.length < 3) return [];
  const sells = SELLING_ROLES.includes(actor.role);
  const theirs = await db.select().from(leads).where(and(eq(leads.studioId, actor.studioId), sells ? eq(leads.ownerId, actor.userId) : undefined, or(gte(leads.updatedAt, since), gte(leads.createdAt, since))));
  const moves = theirs.length ? await db.select({ leadId: activities.leadId, body: activities.body, at: activities.createdAt }).from(activities).where(and(eq(activities.studioId, actor.studioId), eq(activities.type, "stage_change"), gte(activities.createdAt, since), inArray(activities.leadId, theirs.map((l) => l.id)))) : [];
  const reached: Reached[] = [
    ...theirs.map((l) => ({ leadId: l.id, stage: "new" as const, on: today(l.createdAt) })),
    ...theirs.filter((l) => l.stage !== "new" && l.stageAt).map((l) => ({ leadId: l.id, stage: l.stage, on: today(l.stageAt!) })),
    ...moves.flatMap((m) => { const stage = STAGE_OF.get(m.body.match(/→ ([^·]+)/)?.[1]?.trim() ?? ""); return stage ? [{ leadId: m.leadId, stage, on: today(m.at) }] : []; }),
  ];
  const [off, rules, again] = await Promise.all([
    db.select({ key: habitsOff.key }).from(habitsOff).where(and(eq(habitsOff.studioId, actor.studioId), eq(habitsOff.userId, actor.userId))),
    db.select({ key: ownRules.habit }).from(ownRules).where(and(eq(ownRules.studioId, actor.studioId), eq(ownRules.userId, actor.userId))),
    db.select({ key: repeats.habit, title: repeats.title }).from(repeats).where(and(eq(repeats.studioId, actor.studioId), eq(repeats.userId, actor.userId))),
  ]);
  const known = new Set([...off, ...rules, ...again].map((x) => x.key));
  const titles = new Set(again.map((r) => r.title.toLowerCase()));
  // On a colleague's lead it was a favour, not this person's routine.
  const made = mine.filter((t) => !sells || !t.leadId || t.leadOwner === actor.userId).map((t) => ({ ...t, on: today(t.at), call: t.kind === "follow_up" }));
  return findHabits(made, reached, today()).filter((h) => !known.has(h.key) && !(h.kind === "repeat" && titles.has(h.text.toLowerCase())));
}

/** Takes a habit over. It is looked up again here, so nobody can slip in anything else. */
export async function takeOver(actor: Actor, key: string) {
  const h = (await habitsOf(actor)).find((x) => x.key === key);
  if (!h) fail("This isn't offered any more. Reload the page.");
  if (h.kind === "repeat") return void (await db.insert(repeats).values({ studioId: actor.studioId, userId: actor.userId, title: h.text.slice(0, 200), every: h.every, nextOn: h.next, habit: h.key }));
  await db.insert(ownRules).values({
    studioId: actor.studioId, userId: actor.userId, habit: h.key, name: h.text.replace(/\{client\}|\{job\}/g, "…").slice(0, 80), only: {},
    trigger: h.stage === "new" ? { when: "lead_new" } : { when: "stage", stage: h.stage },
    steps: [{ do: h.call ? "call" : "task", who: actor.userId, text: h.text.slice(0, 160), days: Math.min(120, h.days) }],
  });
}
export async function leaveHabit(actor: Actor, key: string) {
  await db.insert(habitsOff).values({ studioId: actor.studioId, userId: actor.userId, key: key.slice(0, 400) }).onConflictDoNothing();
}

export async function addRepeat(actor: Actor, input: { title: string; every: "day" | "week" | "month"; from: string }) {
  if (actor.role === "partner") fail("Your role can't do that");
  const mine = await db.select({ title: repeats.title }).from(repeats).where(and(eq(repeats.studioId, actor.studioId), eq(repeats.userId, actor.userId)));
  if (mine.length >= 50) fail("You have 50 tasks that come back. Delete one first.");
  if (mine.some((r) => r.title.toLowerCase() === input.title.toLowerCase())) fail("This already comes back by itself");
  const [row] = await db.insert(repeats).values({ studioId: actor.studioId, userId: actor.userId, title: input.title, every: input.every, nextOn: input.from }).returning({ id: repeats.id });
  await db.transaction((tx) => sweepRepeats(tx, actor.studioId));
  return row.id;
}

/** Puts on the list what is due. After a quiet month it comes once, not thirty times. */
export async function sweepRepeats(tx: Tx, studioId: string) {
  const D = today();
  const due = await tx.select({ r: repeats, role: memberships.role }).from(repeats).innerJoin(memberships, and(eq(memberships.userId, repeats.userId), eq(memberships.studioId, repeats.studioId))).where(and(eq(repeats.studioId, studioId), eq(repeats.on, true), lte(repeats.nextOn, D), ne(memberships.role, "partner"))).for("update", { of: repeats });
  for (const { r } of due) {
    let next = r.nextOn;
    while (next <= D) next = after(next, r.every);
    // The last one is still open: another on top helps nobody.
    const [open] = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), sql`${tasks.autoKey} like ${`repeat:${r.id}:%`}`)).limit(1);
    if (!open) await make(tx, studioId, { key: `repeat:${r.id}:${r.nextOn}`, to: r.userId, title: r.title, note: null, due: D, leadId: null });
    await tx.update(repeats).set({ nextOn: next }).where(eq(repeats.id, r.id));
  }
}

const madeBy = (key: string | null) => { const [, kind, id] = key?.match(/^(own|repeat):([0-9a-f-]{36}):/) ?? []; return id ? { table: kind === "own" ? ownRules : repeats, id } : null; };
/** The task was done, so it was right to make it. */
export async function useful(tx: Tx, task: { autoKey: string | null }) {
  const by = madeBy(task.autoKey);
  if (by) await tx.update(by.table).set({ misses: 0 }).where(and(eq(by.table.id, by.id), ne(by.table.misses, 0)));
}
/** The task wasn't needed. Twice in a row, and what made it stops until someone switches it on again. */
export async function notNeeded(actor: Actor, taskId: string) {
  return db.transaction(async (tx) => {
    const [task] = await tx.select().from(tasks).where(and(eq(tasks.id, taskId), eq(tasks.studioId, actor.studioId))).for("update");
    if (!task || task.doneAt) fail("This task is already done");
    if (task.assigneeId !== actor.userId && !can(actor.role, "manage_team")) fail("This task belongs to someone else");
    const by = madeBy(task.autoKey);
    if (!by) fail("Only tasks that were made for you can be turned down");
    await tx.update(tasks).set({ doneAt: new Date() }).where(eq(tasks.id, taskId));
    const [r] = await tx.update(by.table).set({ misses: sql`${by.table.misses} + 1` }).where(and(eq(by.table.id, by.id), eq(by.table.studioId, actor.studioId))).returning();
    if (!r || r.misses < 2 || !r.on) return { stopped: false };
    await tx.update(by.table).set({ on: false }).where(eq(by.table.id, by.id));
    const name = "title" in r ? r.title : r.name;
    if (!r.userId) await notify(tx, actor.studioId, await managersOf(tx, actor.studioId), actor.userId, { title: `Switched off: ${name}`, detail: "Its tasks weren't needed twice in a row", href: "/automations/own" });
    return { stopped: true };
  });
}

export async function myHelpers(actor: Actor, speaks: Tongue = ENGLISH) {
  const [rules, again] = await Promise.all([
    db.select().from(ownRules).where(and(eq(ownRules.studioId, actor.studioId), eq(ownRules.userId, actor.userId))).orderBy(asc(ownRules.createdAt)),
    db.select().from(repeats).where(and(eq(repeats.studioId, actor.studioId), eq(repeats.userId, actor.userId))).orderBy(asc(repeats.nextOn)),
  ]);
  return [
    ...rules.map((r) => ({ id: r.id, kind: "rule" as const, on: r.on, stopped: !r.on && r.misses >= 2, name: r.name, text: sentenceIn(r, [{ id: actor.userId, name: speaks.t("you") }], speaks.t, speaks.lang) })),
    ...again.map((r) => ({ id: r.id, kind: "repeat" as const, on: r.on, stopped: !r.on && r.misses >= 2, name: r.title, text: readable(speaks, `On your list ${everyText(r.every, r.nextOn)}`) })),
  ];
}
export async function switchHelper(actor: Actor, kind: "rule" | "repeat", id: string, to: "on" | "off" | "delete") {
  const t = kind === "rule" ? ownRules : repeats;
  const mine = and(eq(t.id, id), eq(t.studioId, actor.studioId), eq(t.userId, actor.userId));
  if (to === "delete") {
    const [gone] = await db.delete(t).where(mine).returning({ habit: t.habit });
    // Deleted on purpose, so it isn't offered again tomorrow.
    if (gone?.habit) await leaveHabit(actor, gone.habit);
  } else {
    // Switched on after a rest, it starts from now.
    await db.update(t).set({ on: to === "on", misses: 0 }).where(mine);
    if (kind === "repeat" && to === "on") {
      const [r] = await db.select().from(repeats).where(mine);
      let next = r?.nextOn;
      if (r) { while (next < today()) next = after(next, r.every); await db.update(repeats).set({ nextOn: next }).where(mine); }
    }
  }
}
/** Takes back a task one just made. */
export async function takeBack(actor: Actor, taskId: string) {
  await db.delete(tasks).where(and(eq(tasks.id, taskId), eq(tasks.studioId, actor.studioId), eq(tasks.createdById, actor.userId), isNull(tasks.autoKey), isNull(tasks.doneAt), gte(tasks.createdAt, new Date(Date.now() - 3_600_000))));
}
