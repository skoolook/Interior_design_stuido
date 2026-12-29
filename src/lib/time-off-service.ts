import "server-only";
import { and, desc, eq, gte, isNull, lte, ne, notLike, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { memberships, tasks, timeOff, users } from "@/db/schema";
import type { StudioContext } from "./auth";
import { awayOn } from "./cover";
import { first, type Sent } from "./once";
import { addDays, plural, today } from "./procurement";
import { fail, need, type Actor } from "./procurement-service";
import { can } from "./roles";
import { managersOf } from "./automation-service";
import { refreshPay } from "./pay-service";
import { notify } from "./studio-service";
import { overlaps, spanProblem, spanText, type Span } from "./time-off";

/**
 * Who isn't there, and who does their work. New work goes around people who are
 * away, nobody chases them, and their numbers aren't held against them.
 */
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const HREF = "/team/off";
const member = async (tx: Tx, studioId: string, userId: string) => {
  const [m] = await tx.select({ id: users.id, name: users.name, role: memberships.role }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, studioId), eq(memberships.userId, userId), ne(memberships.role, "partner")));
  return m ?? fail("Choose someone in your team");
};
const lock = (tx: Tx, studioId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`off:${studioId}`}))`);

async function coverOk(tx: Tx, studioId: string, coverId: string | null, off: Span & { userId: string }) {
  if (!coverId) return null;
  if (coverId === off.userId) fail("Someone else has to stand in");
  const c = await member(tx, studioId, coverId);
  const theirs = await tx.select().from(timeOff).where(and(eq(timeOff.studioId, studioId), eq(timeOff.userId, coverId), eq(timeOff.status, "approved")));
  if (theirs.some((x) => overlaps(x, off))) fail(`${c.name} is away too then. Choose someone else.`);
  return c;
}

/** Asks for days off. A manager can also enter them for a colleague who called in, and an owner needs nobody's yes. */
export async function askOff(actor: Actor, input: Span & { userId?: string | null; coverId: string | null; unpaid?: boolean }, sent?: Sent) {
  if (actor.role === "partner") fail("Your role can't do that");
  const userId = input.userId ?? actor.userId, other = userId !== actor.userId;
  if (other) need(actor, "manage_team");
  const wrong = spanProblem(input, today());
  if (wrong) fail(wrong);
  const span = { fromOn: input.fromOn, toOn: input.toOn };
  return db.transaction(async (tx) => {
    if (sent && !(await first(tx, actor, sent))) return null;
    await lock(tx, actor.studioId);
    const who = await member(tx, actor.studioId, userId);
    if (other && who.role === "owner" && actor.role !== "owner") fail("Only an owner can do that for an owner");
    const have = await tx.select().from(timeOff).where(and(eq(timeOff.studioId, actor.studioId), eq(timeOff.userId, userId), ne(timeOff.status, "declined")));
    const same = have.find((x) => overlaps(x, span));
    if (same) fail(`${other ? `${who.name} has` : "You have"} ${spanText(same)} already`);
    const cover = await coverOk(tx, actor.studioId, input.coverId, { ...span, userId });
    const done = other || actor.role === "owner";
    const [row] = await tx.insert(timeOff).values({ ...span, studioId: actor.studioId, userId, coverId: cover?.id ?? null, unpaid: input.unpaid ?? false, status: done ? "approved" : "asked", decidedById: done ? actor.userId : null }).returning();
    if (done) await settle(tx, actor, row, who.name);
    else await notify(tx, actor.studioId, await managersOf(tx, actor.studioId), actor.userId, { title: `${who.name} asks for time off`, detail: spanText(span), href: `${HREF}?at=${row.id}#${row.id}` });
    return row.id;
  });
}

/** Approved: the work due in those days goes to whoever stands in, and everyone concerned knows. */
async function settle(tx: Tx, actor: Actor, off: typeof timeOff.$inferSelect, name: string) {
  if (off.unpaid) await refreshPay(tx, off.studioId);
  let moved = 0;
  if (off.coverId && off.toOn >= today()) {
    moved = (await tx.update(tasks).set({ assigneeId: off.coverId })
      .where(and(eq(tasks.studioId, off.studioId), eq(tasks.assigneeId, off.userId), isNull(tasks.doneAt), isNull(tasks.remindAt), gte(tasks.dueOn, off.fromOn), lte(tasks.dueOn, off.toOn), or(isNull(tasks.autoKey), notLike(tasks.autoKey, "weekly:%"))))
      .returning({ id: tasks.id })).length;
    await notify(tx, off.studioId, [off.coverId], actor.userId, { title: `You stand in for ${name}`, detail: `${spanText(off)}.${moved ? ` ${plural(moved, "task")} moved to your list.` : ""}`, href: moved ? "/tasks" : HREF });
  }
  await notify(tx, off.studioId, [off.userId], actor.userId, { title: `Your time off is approved: ${spanText(off)}`, detail: off.coverId ? "Your work in those days is covered." : undefined, href: HREF });
}

export async function decideOff(actor: Actor, id: string, yes: boolean, input: { coverId?: string | null; reply?: string | null; unpaid?: boolean } = {}) {
  need(actor, "manage_team");
  await db.transaction(async (tx) => {
    await lock(tx, actor.studioId);
    const [off] = await tx.select().from(timeOff).where(and(eq(timeOff.id, id), eq(timeOff.studioId, actor.studioId))).for("update");
    if (!off) fail("This is no longer there");
    if (off.status !== "asked") fail("This has been decided already");
    if (off.userId === actor.userId) fail("Someone else has to approve your own time off");
    if (!yes && !input.reply) fail("Say why, so they can plan again");
    const who = await member(tx, actor.studioId, off.userId);
    // Left out keeps whom they asked for themselves.
    const coverId = yes ? ((await coverOk(tx, actor.studioId, input.coverId === undefined ? off.coverId : input.coverId, off))?.id ?? null) : off.coverId;
    const [row] = await tx.update(timeOff).set({ status: yes ? "approved" : "declined", decidedById: actor.userId, coverId, unpaid: input.unpaid ?? off.unpaid, reply: yes ? null : input.reply!.slice(0, 300) }).where(eq(timeOff.id, id)).returning();
    if (yes) await settle(tx, actor, row, who.name);
    else await notify(tx, actor.studioId, [off.userId], actor.userId, { title: `Your time off wasn't approved: ${spanText(off)}`, detail: row.reply!, href: HREF });
  });
}

/** Plans changed, or someone is back early. Days that have passed stay as they were. */
export async function endOff(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const [off] = await tx.select().from(timeOff).where(and(eq(timeOff.id, id), eq(timeOff.studioId, actor.studioId))).for("update");
    if (!off || (off.userId !== actor.userId && !can(actor.role, "manage_team"))) fail("This is no longer there");
    const D = today();
    if (off.status === "approved" && off.toOn < D) fail("These days are over");
    if (off.status === "approved" && off.fromOn < D) await tx.update(timeOff).set({ toOn: addDays(D, -1) }).where(eq(timeOff.id, id));
    else await tx.delete(timeOff).where(eq(timeOff.id, id));
    if (off.status !== "approved") return;
    if (off.unpaid) await refreshPay(tx, actor.studioId);
    await notify(tx, actor.studioId, [off.userId, off.coverId, ...(await managersOf(tx, actor.studioId))], actor.userId, { title: `Time off taken back: ${spanText(off)}`, detail: "Tasks that moved stay where they are. Check who has them.", href: HREF });
  });
}

/** Everyone sees who is away and when. What is still asked, or was refused, only the person and their managers. */
export async function listOff(ctx: StudioContext) {
  const manage = can(ctx.role, "manage_team"), D = today(), me = ctx.user.id;
  if (ctx.role === "partner") return [];
  // The newest win when there are too many: nobody may miss a request because the list is full.
  const rows = (await db.select({ off: timeOff, name: users.name, role: memberships.role }).from(timeOff)
    .innerJoin(users, eq(users.id, timeOff.userId)).innerJoin(memberships, and(eq(memberships.userId, timeOff.userId), eq(memberships.studioId, timeOff.studioId)))
    .where(and(eq(timeOff.studioId, ctx.studio.id), ne(memberships.role, "partner"), gte(timeOff.toOn, addDays(D, -60)), manage ? undefined : or(eq(timeOff.status, "approved"), eq(timeOff.userId, me))))
    .orderBy(desc(timeOff.fromOn), desc(users.name)).limit(3000)).reverse();
  const names = new Map((await db.select({ id: users.id, name: users.name }).from(users).innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.studioId, ctx.studio.id)))).map((u) => [u.id, u.name]));
  return rows.map(({ off, name, role }) => ({
    ...off, name, role, cover: off.coverId ? (names.get(off.coverId) ?? null) : null,
    /** Colleagues with the same job who are away in the same days. */
    also: off.status !== "asked" ? [] : rows.filter((r) => r.off.id !== off.id && r.off.userId !== off.userId && r.role === role && r.off.status === "approved" && overlaps(r.off, off)).map((r) => r.name),
  }));
}
export type OffRow = Awaited<ReturnType<typeof listOff>>[number];
export const isAway = async (studioId: string, userId: string, day = today()) => (await db.transaction((tx) => awayOn(tx, studioId, day))).has(userId);
