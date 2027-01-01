import "server-only";
import { and, asc, desc, eq, gt, isNotNull, isNull, like, lt, lte, ne, notInArray, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { memberships, notifications, pushDevices, studios, tasks, users } from "@/db/schema";
import { CHASE, briefText, clockOf, isTime, restDay, type Brief } from "./assistant";
import type { StudioContext } from "./auth";
import { ARABIC } from "./arabic";
import { readable } from "./made";
import { ENGLISH, tongueOf, type Lang } from "./say";
import { coversFor } from "./cover";
import { dayOf } from "./day";
import { morning } from "./coach-service";
import { ideasOf } from "./idea-service";
import { addDays, dayText, plural, today } from "./procurement";
import { fail, type Actor } from "./procurement-service";
import { realEndpoint, realKeys, send, type Device } from "./push";
import { hourNow } from "./today";
import { notify } from "./studio-service";
import { isAway } from "./time-off-service";

/**
 * A personal assistant for everyone in the team. It rings at the minute someone asked for,
 * says what the day holds, asks colleagues for what they promised, and looks back in the evening.
 * It only reminds: nothing here changes money, a client or anyone's work.
 */
/** What a person gave someone, by hand or as one of the day's moves. An automation's own tasks aren't chased. */
const given = or(isNull(tasks.autoKey), like(tasks.autoKey, "track:%"), like(tasks.autoKey, "weekly:%"));
const plain = (s: string) => s.replace(/ \(sample\)$/, "");

/** What someone gave to others and hasn't come back. */
export async function waitingFor(actor: Pick<Actor, "studioId" | "userId">) {
  const rows = await db
    .select({ id: tasks.id, title: tasks.title, dueOn: tasks.dueOn, chased: tasks.chased, chasedOn: tasks.chasedOn, who: users.name, to: users.id })
    .from(tasks).innerJoin(users, eq(users.id, tasks.assigneeId))
    .where(and(eq(tasks.studioId, actor.studioId), eq(tasks.createdById, actor.userId), ne(tasks.assigneeId, actor.userId), isNull(tasks.doneAt), given))
    .orderBy(sql`${tasks.dueOn} asc nulls last`).limit(100);
  return rows.map((r) => ({ ...r, who: plain(r.who), late: !!r.dueOn && r.dueOn < today() }));
}
const ringing = (actor: Pick<Actor, "studioId" | "userId">) =>
  db.select({ id: tasks.id, title: tasks.title, at: tasks.remindAt }).from(tasks)
    .where(and(eq(tasks.studioId, actor.studioId), eq(tasks.assigneeId, actor.userId), isNull(tasks.doneAt), gt(tasks.remindAt, new Date()))).orderBy(asc(tasks.remindAt)).limit(20);

type Known = { tasks: Brief["tasks"]; ready: number };
export async function briefOf(ctx: StudioContext, known?: Known) {
  const me = { studioId: ctx.studio.id, userId: ctx.user.id };
  const [day, ready, rings, waiting] = await Promise.all([known ? null : dayOf(ctx), known ? known.ready : ideasOf(ctx).then((x) => x.length), ringing(me), waitingFor(me)]);
  return { tasks: known?.tasks ?? day!.tasks, ready, waiting, reminders: rings.filter((r) => today(r.at!) === today()).map((r) => ({ title: r.title, at: clockOf(r.at!) })) };
}
/** What the first page shows of it. */
export async function deskOf(ctx: StudioContext, known: Known) {
  const me = { studioId: ctx.studio.id, userId: ctx.user.id };
  const [b, [{ left }]] = await Promise.all([
    briefOf(ctx, known),
    db.select({ left: sql<number>`count(*)::int` }).from(tasks).where(leftToday(me)),
  ]);
  return { ...b, lines: briefText(b), left, evening: hourNow() >= 16 };
}

const leftToday = (a: Pick<Actor, "studioId" | "userId">) => and(eq(tasks.studioId, a.studioId), eq(tasks.assigneeId, a.userId), isNull(tasks.doneAt), lte(tasks.dueOn, today()), or(isNull(tasks.remindAt), lt(tasks.remindAt, new Date())));
export async function shiftToday(actor: Actor) {
  return (await db.update(tasks).set({ dueOn: addDays(today(), 1), remindAt: null }).where(leftToday(actor)).returning({ id: tasks.id })).length;
}
/** Asked for by hand: everyone who has something open hears it once, and not twice on one day. */
export async function chaseNow(actor: Actor) {
  const rows = (await waitingFor(actor)).filter((r) => r.chasedOn !== today());
  return chase(rows.map((r) => ({ ...r, studioId: actor.studioId, makerId: actor.userId, maker: actor.name })));
}
type Owed = { id: string; title: string; dueOn: string | null; chased: number; to: string; who: string; studioId: string; makerId: string; maker: string };
/** One message a person, however many things they owe. */
async function chase(rows: Owed[]) {
  let told = 0;
  for (const mine of Map.groupBy(rows, (r) => `${r.studioId}:${r.to}:${r.makerId}`).values())
    await db.transaction(async (tx) => {
      const [{ studioId, to, who, maker, makerId }] = mine;
      // Whoever marks it first sends it. A second server finds nothing left.
      const won = new Set((await tx.update(tasks).set({ chased: sql`${tasks.chased} + 1`, chasedOn: today() }).where(and(inArray(tasks.id, mine.map((m) => m.id)), isNull(tasks.doneAt), or(isNull(tasks.chasedOn), lt(tasks.chasedOn, today())))).returning({ id: tasks.id })).map((x) => x.id));
      const due = mine.filter((m) => won.has(m.id));
      if (!due.length) return;
      told++;
      const line = (d: Owed) => `${d.title}${d.dueOn ? `, due ${dayText(d.dueOn)}` : ""}`;
      await notify(tx, studioId, [to], makerId, { title: due.length === 1 ? `${plain(maker)} is waiting for: ${due[0].title}` : `${plain(maker)} is waiting for ${plural(due.length, "thing")}`, detail: due.length === 1 ? (due[0].dueOn ? `It was due ${due[0].dueOn < today() ? "" : "by "}${dayText(due[0].dueOn)}. Done already? Tick it off.` : "Done already? Tick it off.") : due.slice(0, 3).map(line).join(". "), href: "/tasks" });
      for (const d of due.filter((x) => x.chased + 1 === CHASE.tell)) await notify(tx, studioId, [makerId], null, { title: `${plain(who)} hasn't finished: ${d.title}`, detail: "I reminded them twice. A call may help.", href: "/tasks" });
    });
  return told;
}

/** Nobody is asked for work on a day off. */
const notAway = (studio: AnyPgColumn, user: AnyPgColumn, day: string) => sql`not exists (select 1 from time_off o where o.studio_id = ${studio} and o.user_id = ${user} and o.status = 'approved' and ${day} between o.from_on and o.to_on)`;

/** Every few seconds: what has to ring, rings. */
export async function assist(now = new Date(), call: typeof fetch = fetch, /** One studio instead of all. */ only?: string) {
  const day = today(now), hour = hourNow(now);
  await db.transaction(async (tx) => {
  const due = await tx.update(tasks).set({ remindedAt: now }).where(and(only ? eq(tasks.studioId, only) : undefined, lte(tasks.remindAt, now), gt(tasks.remindAt, new Date(now.getTime() - 86_400_000)), isNull(tasks.remindedAt), isNull(tasks.doneAt), isNotNull(tasks.assigneeId))).returning();
  for (const t of due) await notify(tx, t.studioId, [t.assigneeId], null, { title: t.title, detail: `You asked for ${clockOf(t.remindAt!)}`, href: "/tasks", urgent: true });
  });

  if (!restDay(day) && isTime("chase", hour)) {
    const makers = db.select({ id: users.id, name: users.name }).from(users).as("makers");
    const late = await db
      .select({ id: tasks.id, title: tasks.title, dueOn: tasks.dueOn, chased: tasks.chased, to: users.id, who: users.name, studioId: tasks.studioId, makerId: makers.id, maker: makers.name })
      .from(tasks).innerJoin(users, eq(users.id, tasks.assigneeId)).innerJoin(makers, eq(makers.id, tasks.createdById))
      .where(and(only ? eq(tasks.studioId, only) : undefined, isNull(tasks.doneAt), given, ne(tasks.assigneeId, tasks.createdById), lt(tasks.dueOn, day), gt(tasks.dueOn, addDays(day, -30)), notAway(tasks.studioId, users.id, day), lt(tasks.chased, CHASE.most), or(isNull(tasks.chasedOn), lte(tasks.chasedOn, addDays(day, -CHASE.every)))))
      .limit(500);
    await chase(late);
  }
  if (!restDay(day) && isTime("brief", hour)) await everyone("briefedOn", day, only, async (ctx) => {
    // First the company: what it gives out belongs in everyone's day.
    const company = await morning(ctx, day);
    if (await isAway(ctx.studio.id, ctx.user.id, day)) return null;
    const b = await briefOf(ctx);
    if (company) await notify(db, ctx.studio.id, [ctx.user.id], null, company);
    if (!b.tasks.length && !b.ready && !b.reminders.length && !b.waiting.length) return null;
    const [first, ...rest] = briefText(b);
    return { title: b.tasks.length ? `Your day: ${plural(b.tasks.length, "thing")}` : "Your day", detail: [first, ...rest].join(" "), href: "/dashboard" };
  });
  if (!restDay(day) && isTime("wrap", hour)) await everyone("wrappedOn", day, only, async (ctx) => {
    if (await isAway(ctx.studio.id, ctx.user.id, day)) return null;
    const me = { studioId: ctx.studio.id, userId: ctx.user.id };
    const [[{ left }], [{ done }]] = await Promise.all([
      db.select({ left: sql<number>`count(*)::int` }).from(tasks).where(leftToday(me)),
      db.select({ done: sql<number>`count(*)::int` }).from(tasks).where(and(eq(tasks.studioId, me.studioId), eq(tasks.assigneeId, me.userId), gt(tasks.doneAt, new Date(`${day}T00:00:00+04:00`)))),
    ]);
    return left ? { title: `${done ? `${plural(done, "thing")} done, ` : ""}${left} left today`, detail: "Open it to move them to tomorrow with one tap.", href: "/dashboard#assistant" } : null;
  });
  await ring(now, call, only);
}

/** Once a day for each person. The day is marked first, so nobody hears it twice. */
async function everyone(mark: "briefedOn" | "wrappedOn", day: string, only: string | undefined, say: (ctx: StudioContext) => Promise<{ title: string; detail: string; href: string } | null>) {
  const col = memberships[mark];
  // A few at a time, for some seconds. The rest is done in the next round, so that the pages people open don't wait.
  const until = Date.now() + 8_000;
  let more = true;
  while (more && Date.now() < until) {
    const some = db.select({ id: memberships.id }).from(memberships).where(and(only ? eq(memberships.studioId, only) : undefined, or(isNull(col), lt(col, day)), notInArray(memberships.role, ["partner"]))).limit(20).for("update", { skipLocked: true });
    const rows = await db.update(memberships).set({ [mark]: day }).where(inArray(memberships.id, some)).returning();
    for (const m of rows) {
      try {
        const [[user], [studio]] = await Promise.all([db.select().from(users).where(eq(users.id, m.userId)), db.select().from(studios).where(eq(studios.id, m.studioId))]);
        const n = await say({ user, studio, role: m.role, studios: [], covers: await coversFor(m.studioId, m.userId) } as StudioContext);
        if (n) await notify(db, m.studioId, [m.userId], null, n);
      } catch (e) {
        console.error("A brief failed:", e instanceof Error ? e.message : e);
      }
    }
    more = rows.length === 20;
  }
}

// Devices -----------------------------------------------------------------------------

const MOST_DEVICES = 10;
export async function addDevice(userId: string, d: Device, lang: Lang = "en") {
  if (!realEndpoint(d.endpoint) || !realKeys(d)) fail("This browser can't receive reminders.");
  await db.insert(pushDevices).values({ userId, ...d, lang }).onConflictDoUpdate({ target: pushDevices.endpoint, set: { userId, p256dh: d.p256dh, auth: d.auth, lang, createdAt: new Date() } });
  const old = await db.select({ id: pushDevices.id }).from(pushDevices).where(eq(pushDevices.userId, userId)).orderBy(desc(pushDevices.createdAt)).offset(MOST_DEVICES);
  if (old.length) await db.delete(pushDevices).where(inArray(pushDevices.id, old.map((o) => o.id)));
}
export async function forgetDevice(endpoint?: string) {
  if (endpoint) await db.delete(pushDevices).where(eq(pushDevices.endpoint, endpoint));
}
/** The phone was switched to the other language: from now on it rings in that one. */
export async function deviceSpeaks(endpoint: string | undefined, userId: string | undefined, lang: Lang) {
  if (endpoint && userId) await db.update(pushDevices).set({ lang }).where(and(eq(pushDevices.endpoint, endpoint), eq(pushDevices.userId, userId)));
}
const inArabic = tongueOf("ar", ARABIC);
const speaks = (d: { lang: Lang }) => (d.lang === "ar" ? inArabic : ENGLISH);
/** Hands new notifications to the devices of whoever has one. Read ones, and old ones, stay silent. */
async function ring(now: Date, call: typeof fetch, only?: string) {
  const awake = isTime("ring", hourNow(now));
  const has = db.select({ id: pushDevices.userId }).from(pushDevices);
  const out = await db.update(notifications).set({ pushedAt: now })
    .where(and(only ? eq(notifications.studioId, only) : undefined, isNull(notifications.pushedAt), isNull(notifications.readAt), gt(notifications.createdAt, new Date(now.getTime() - 12 * 3_600_000)), inArray(notifications.userId, has), awake ? undefined : eq(notifications.urgent, true))).returning();
  if (!out.length) return;
  const devices = await db.select().from(pushDevices).where(inArray(pushDevices.userId, [...new Set(out.map((n) => n.userId))]));
  const jobs = [...Map.groupBy(out, (n) => n.userId)].flatMap(([userId, list]) => {
    // Many at once become one: a phone that rings ten times gets switched off.
    const calm = list.filter((n) => !n.urgent), loud = list.filter((n) => n.urgent);
    return devices.filter((d) => d.userId === userId).flatMap((d) => {
      const say = speaks(d), one = (n: (typeof list)[number]) => ({ d, id: n.id, href: n.href, title: readable(say, n.title), body: readable(say, n.detail) });
      return calm.length > 3
        ? [...loud.map(one), { d, id: "many", href: "/dashboard", title: say.t("{n} new things in Fitwise", { n: calm.length }), body: calm.slice(0, 3).map((n) => readable(say, n.title)).join(". ") }]
        : [...loud, ...calm].map(one);
    });
  });
  // Every one of them is marked as sent already, so none may be left out.
  for (let n = 0; n < jobs.length; n += 100)
    await Promise.all(jobs.slice(n, n + 100).map(async ({ d, id, title, body, href }) => { if ((await send(d, { title, body: body ?? undefined, href, tag: id }, call)) === "gone") await db.delete(pushDevices).where(eq(pushDevices.id, d.id)); }));
}
