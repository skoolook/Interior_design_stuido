import "server-only";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { leads, notes, notifications } from "@/db/schema";
import type { StudioContext } from "./auth";
import { visibleLeads } from "./lead-data";
import { today } from "./procurement";
import { fail, type Actor } from "./procurement-service";
import { createTask, notify } from "./studio-service";
import { team } from "./studio-data";

/** Short messages between people in a studio. Two people see each: who wrote it and who gets it. */
export async function sendNote(actor: Actor, input: { to: string; body: string; leadId: string | null }) {
  if (actor.role === "partner") fail("Your role can't do that");
  const people = (await team(actor.studioId)).filter((p) => p.id !== actor.userId);
  const to = input.to === "all" ? people : people.filter((p) => p.id === input.to);
  if (!to.length) fail("Choose someone in your team");
  await db.transaction(async (tx) => {
    // Somebody typing the same thing all day would bury the rest.
    const [{ n }] = await tx.select({ n: sql<string>`count(*)` }).from(notes).where(and(eq(notes.fromId, actor.userId), sql`${notes.createdAt} > now() - interval '1 minute'`));
    if (Number(n) + to.length > 60) fail("That is a lot of messages. Wait a minute.");
    if (input.leadId) {
      const [lead] = await tx.select({ id: leads.id }).from(leads).where(and(eq(leads.id, input.leadId), eq(leads.studioId, actor.studioId)));
      if (!lead) fail("Lead not found");
    }
    await tx.insert(notes).values(to.map((p) => ({ studioId: actor.studioId, fromId: actor.userId, toId: p.id, leadId: input.leadId, body: input.body })));
    for (const p of to) await notify(tx, actor.studioId, [p.id], actor.userId, { title: actor.name, detail: input.body.slice(0, 160), href: `/messages?with=${actor.userId}` });
  });
}

/** Everyone in the studio, with the last thing said. Whoever wrote last comes first. */
export async function talks(ctx: StudioContext) {
  const me = ctx.user.id;
  const pair = [sql`least(${notes.fromId}, ${notes.toId})`, sql`greatest(${notes.fromId}, ${notes.toId})`];
  const [people, last, unread] = await Promise.all([
    team(ctx.studio.id),
    db.selectDistinctOn(pair, { fromId: notes.fromId, toId: notes.toId, body: notes.body, at: notes.createdAt }).from(notes).where(and(eq(notes.studioId, ctx.studio.id), or(eq(notes.fromId, me), eq(notes.toId, me)))).orderBy(...pair, desc(notes.createdAt)),
    db.select({ id: notes.fromId, n: sql<string>`count(*)` }).from(notes).where(and(eq(notes.studioId, ctx.studio.id), eq(notes.toId, me), isNull(notes.readAt))).groupBy(notes.fromId),
  ]);
  const lastWith = (id: string) => { const l = last.find((x) => x.fromId === id || x.toId === id); return l ? { body: l.body, at: l.at, mine: l.fromId === me } : null; };
  return people
    .filter((p) => p.id !== me)
    .map((p) => ({ ...p, last: lastWith(p.id), unread: Number(unread.find((u) => u.id === p.id)?.n ?? 0) }))
    .sort((a, b) => (b.last?.at.getTime() ?? 0) - (a.last?.at.getTime() ?? 0) || a.name.localeCompare(b.name));
}
export async function talkWith(ctx: StudioContext, withId: string) {
  const me = ctx.user.id;
  const rows = await db
    .select({ id: notes.id, fromId: notes.fromId, body: notes.body, at: notes.createdAt, readAt: notes.readAt, leadId: leads.id, lead: leads.title, stage: leads.stage })
    .from(notes)
    // The name of a client only shows to those who may see that client.
    .leftJoin(leads, and(eq(leads.id, notes.leadId), visibleLeads(ctx)))
    .where(and(eq(notes.studioId, ctx.studio.id), or(and(eq(notes.fromId, me), eq(notes.toId, withId)), and(eq(notes.fromId, withId), eq(notes.toId, me)))))
    .orderBy(desc(notes.createdAt))
    .limit(200);
  if (rows.some((r) => r.fromId === withId && !r.readAt)) {
    await db.update(notes).set({ readAt: new Date() }).where(and(eq(notes.studioId, ctx.studio.id), eq(notes.fromId, withId), eq(notes.toId, me), isNull(notes.readAt)));
    await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.studioId, ctx.studio.id), eq(notifications.userId, me), eq(notifications.href, `/messages?with=${withId}`), isNull(notifications.readAt)));
  }
  return rows.reverse();
}
export async function taskFromNote(actor: Actor, id: string) {
  const [n] = await db.select().from(notes).where(and(eq(notes.id, id), eq(notes.studioId, actor.studioId), eq(notes.toId, actor.userId)));
  if (!n) fail("Message not found");
  await createTask(actor, { title: n.body.split("\n")[0].slice(0, 200), note: null, assigneeId: actor.userId, leadId: null, dueOn: today(), kind: "task" });
}
