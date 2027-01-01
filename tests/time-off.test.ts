/** Time off: who may ask, see and decide, and how work goes around someone who is away. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clients, leads, memberships, notifications, studios, tasks, timeOff, users } from "@/db/schema";
import { understand, type Who } from "@/lib/ask";
import { assist } from "@/lib/assistant-service";
import type { StudioContext } from "@/lib/auth";
import { make, pick } from "@/lib/automation-service";
import { companyOf } from "@/lib/coach-service";
import { coversFor } from "@/lib/cover";
import { factOf } from "@/lib/facts";
import { ideasOf } from "@/lib/idea-service";
import { pickAssignee, visibleLeads } from "@/lib/lead-data";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { leadFor, ownLead } from "@/lib/studio-service";
import { lengthOf, readOff, spanProblem } from "@/lib/time-off";
import * as svc from "@/lib/time-off-service";

const tag = `off-${Date.now()}`, D = today(), U: Record<string, Actor> = {};
let S: typeof studios.$inferSelect, B: typeof studios.$inferSelect, lead = "";
const ctx = (n: string, covers?: string[]) => ({ studio: S, role: U[n].role, user: { id: U[n].userId, name: n, email: `${tag}-${n}@example.test` }, studios: [], covers }) as unknown as StudioContext;
const wipe = () => db.delete(timeOff).where(eq(timeOff.studioId, S.id));
const off = (from: number, to = from, coverId: string | null = null) => ({ fromOn: addDays(D, from), toOn: addDays(D, to), coverId });
const row = async (id: string) => (await db.select().from(timeOff).where(eq(timeOff.id, id)))[0];
before(async () => {
  [S, B] = await db.insert(studios).values([{ name: tag }, { name: `${tag}b` }]).returning();
  for (const [n, role] of [["olga", "owner"], ["max", "sales_manager"], ["amy", "salesperson"], ["sam", "salesperson"], ["des1", "designer"], ["des2", "designer"], ["part", "partner"]] as const) {
    const [u] = await db.insert(users).values({ name: n, email: `${tag}-${n}@example.test`, passwordHash: "x" }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role });
    U[n] = { studioId: S.id, userId: u.id, name: n, role };
  }
  const [c] = await db.insert(clients).values({ studioId: S.id, name: "Zebra" }).returning();
  [{ id: lead }] = await db.insert(leads).values({ studioId: S.id, clientId: c.id, title: "Zebra", projectType: "office", ownerId: U.amy.userId } as never).returning();
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, B.id]));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});

it("understands days off in words, and leaves the rest alone", () => {
  const now = "2027-01-06"; // a Wednesday
  for (const [s, from, to] of [
    ["I need Monday off", "2027-01-11", "2027-01-11"], ["I'm sick today", now, now], ["I'm sick", now, now], ["I am off tomorrow", "2027-01-07", "2027-01-07"],
    ["I'm on leave from Monday to Thursday", "2027-01-11", "2027-01-14"], ["I want leave from 3 February to 10 February", "2027-02-03", "2027-02-10"],
    ["Can I take next week off?", "2027-01-11", "2027-01-15"], ["I'm on holiday 1 March until 5 March", "2027-03-01", "2027-03-05"],
  ]) assert.deepEqual(readOff(s, now), { fromOn: from, toOn: to }, s);
  for (const s of ["I need Monday's drawings", "I'm off to the site tomorrow", "Take 10% off the quote", "Who is off tomorrow?", "I sent the offer today", "I need a day off", "Call the client tomorrow", "I will leave the samples on Monday"]) assert.equal(readOff(s, now), null, s);
  const who: Who = { me: "me", sells: true, clock: "10:00", people: [{ id: "me", name: "Sara" }], leads: [] };
  assert.equal(understand("I need Monday off", now, who).do, "off");
  assert.equal(understand("Leave everything for tomorrow", now, who).do, "shift");
  assert.equal(lengthOf({ fromOn: "2027-02-27", toOn: "2027-03-02" }), 4);
  assert.match(spanProblem({ fromOn: now, toOn: "2027-01-05" }, now)!, /before/);
  assert.match(spanProblem({ fromOn: now, toOn: "2027-06-05" }, now)!, /120/);
  void factOf;
});
it("checks what is asked, and who may see and decide it", async () => {
  await assert.rejects(svc.askOff(U.part, off(1)), /role/);
  await assert.rejects(svc.askOff(U.amy, { ...off(1), userId: U.sam.userId }), /role/, "for a colleague");
  await assert.rejects(svc.askOff(U.max, { ...off(1), userId: U.olga.userId }), /owner/);
  await assert.rejects(svc.askOff(U.amy, off(1, 1, U.amy.userId)), /Someone else/);
  await assert.rejects(svc.askOff(U.amy, off(1, 1, U.part.userId)), /in your team/);
  const id = (await svc.askOff(U.amy, off(2, 4)))!;
  await assert.rejects(svc.askOff(U.amy, off(4, 6)), /already/);
  const told = await db.select().from(notifications).where(eq(notifications.href, `/team/off?at=${id}#${id}`));
  assert.deepEqual(new Set(told.map((n) => n.userId)), new Set([U.olga.userId, U.max.userId]));
  const sees = async (n: string) => (await svc.listOff(ctx(n))).some((r) => r.id === id);
  for (const [n, yes] of [["amy", true], ["max", true], ["olga", true], ["sam", false], ["part", false]] as const) assert.equal(await sees(n), yes, n);
  await assert.rejects(svc.decideOff(U.amy, id, true), /role/);
  await assert.rejects(svc.decideOff({ ...U.olga, studioId: B.id }, id, true), /no longer/);
  await assert.rejects(svc.decideOff(U.max, id, false), /Say why/);
  assert.equal((await svc.askOff(U.sam, off(2, 4)))! && (await svc.listOff(ctx("max"))).filter((r) => r.also.length).length, 0, "asked is not away yet");
  await (await ideasOf(ctx("max"))).find((i) => i.key === `idea:off:${id}`)!.run(U.max);
  assert.equal((await row(id)).status, "approved");
  assert.ok(await sees("sam"), "approved days are for everyone to plan with");
  assert.deepEqual((await svc.listOff(ctx("max"))).find((r) => r.userId === U.sam.userId)!.also, ["amy"]);
  await assert.rejects(svc.decideOff(U.olga, id, false, { reply: "no" }), /decided/);
  await assert.rejects(svc.endOff(U.sam, id), /no longer/);
  const own = (await svc.askOff(U.max, off(2)))!;
  await assert.rejects(svc.decideOff(U.max, own, true), /Someone else/);
  await svc.decideOff(U.olga, own, false, { reply: "The handover is that day" });
  assert.equal((await row(own)).reply, "The handover is that day");
  assert.ok(!(await svc.listOff(ctx("amy"))).some((r) => r.id === own), "a refusal stays between them");
  await svc.endOff(U.amy, id);
  assert.equal(await row(id), undefined);
  await wipe();
});
it("sends new work to those who are there", async () => {
  const [amy, sam] = [U.amy.userId, U.sam.userId];
  const next = (n: number) => db.transaction(async (tx) => { const r: (string | null)[] = []; for (let i = 0; i < n; i++) r.push(await pickAssignee(tx, S.id)); return new Set(r); });
  assert.deepEqual(await next(4), new Set([amy, sam]));
  await svc.askOff(U.olga, { ...off(0, 2), userId: amy });
  assert.deepEqual(await next(4), new Set([sam]));
  await svc.askOff(U.olga, { ...off(0, 2), userId: sam });
  assert.deepEqual(await next(2), new Set([U.max.userId]), "then a manager");
  await svc.askOff(U.olga, { ...off(-1, 0), userId: U.des1.userId });
  assert.equal(await db.transaction((tx) => pick(tx, S.id, ["designer"])), U.des2.userId);
  await svc.askOff(U.olga, { ...off(0, 0), userId: U.des2.userId });
  assert.ok([U.des1.userId, U.des2.userId].includes((await db.transaction((tx) => pick(tx, S.id, ["designer"])))!), "everyone away: still somebody's");
  await wipe();
});
it("gives the stand-in the work and the leads, for those days only", async () => {
  const [amy, sam] = [U.amy.userId, U.sam.userId];
  const add = async (title: string, due: number, more = {}) => (await db.insert(tasks).values({ studioId: S.id, title, assigneeId: amy, createdById: U.max.userId, dueOn: addDays(D, due), leadId: lead, ...more }).returning())[0].id;
  const inside = await add("In those days", 1), later = await add("Afterwards", 9), mine = await add("Weekly", 1, { autoKey: `weekly:x:${amy}` });
  const holder = async (id: string) => (await db.select().from(tasks).where(eq(tasks.id, id)))[0].assigneeId;
  await assert.rejects(db.transaction((tx) => leadFor(tx, U.sam, lead)).then((l) => { if (!ownLead(U.sam, l)) throw new Error("not theirs"); }), /not theirs/);
  const id = (await svc.askOff(U.amy, off(0, 3)))!;
  assert.deepEqual(await coversFor(S.id, sam), []);
  await svc.decideOff(U.max, id, true, { coverId: sam });
  assert.deepEqual([await holder(inside), await holder(later), await holder(mine)], [sam, amy, amy]);
  const covers = await coversFor(S.id, sam);
  assert.deepEqual(covers, [amy]);
  const seen = async (c?: string[]) => (await db.select({ id: leads.id }).from(leads).where(visibleLeads(ctx("sam", c)))).length;
  assert.deepEqual([await seen(), await seen(covers)], [0, 1]);
  assert.ok(ownLead({ ...U.sam, covers }, { ownerId: amy, createdById: null }));
  assert.ok(!ownLead({ ...U.sam, covers }, { ownerId: null, createdById: null }));
  // What an automation makes for one of those days goes to the stand-in too. Later work doesn't.
  await db.transaction(async (tx) => { await make(tx, S.id, { key: "t:in", to: amy, title: "Auto in", due: D, leadId: lead }); await make(tx, S.id, { key: "t:out", to: amy, title: "Auto out", due: addDays(D, 5), leadId: lead }); });
  const auto = await db.select().from(tasks).where(and(eq(tasks.studioId, S.id), inArray(tasks.autoKey, ["t:in", "t:out"])));
  assert.deepEqual(auto.sort((a, b) => a.autoKey!.localeCompare(b.autoKey!)).map((t) => t.assigneeId), [sam, amy]);
  await assert.rejects(svc.askOff(U.olga, { ...off(1, 1, amy), userId: U.des1.userId }), /away too/);
  // The review doesn't judge someone who isn't there.
  assert.equal((await companyOf(ctx("olga"))).people.find((p) => p.id === amy)!.verdict.label, "Away");
  // Back early: today is a working day again, and yesterday stays as it was.
  await db.update(timeOff).set({ fromOn: addDays(D, -1) }).where(eq(timeOff.id, id));
  await svc.endOff(U.amy, id);
  assert.equal((await row(id)).toOn, addDays(D, -1));
  assert.deepEqual(await coversFor(S.id, sam), []);
  await wipe();
  await db.delete(tasks).where(eq(tasks.studioId, S.id));
});
it("doesn't chase or brief anyone on a day off", async () => {
  // A Wednesday that is still to come, at 11 in the morning in Dubai.
  let wed = addDays(D, 1);
  while (new Date(`${wed}T00:00:00Z`).getUTCDay() !== 3) wed = addDays(wed, 1);
  for (const n of ["amy", "sam"]) await db.insert(tasks).values({ studioId: S.id, title: `Late ${n}`, assigneeId: U[n].userId, createdById: U.max.userId, dueOn: addDays(wed, -2) });
  await svc.askOff(U.olga, { userId: U.amy.userId, fromOn: wed, toOn: wed, coverId: null });
  await db.delete(notifications).where(eq(notifications.studioId, S.id));
  for (const h of ["08:30", "11:00"]) await assist(new Date(`${wed}T${h}:00+04:00`), (async () => new Response()) as typeof fetch, S.id);
  const got = await db.select().from(notifications).where(eq(notifications.studioId, S.id));
  assert.ok(got.some((n) => n.userId === U.sam.userId), "a colleague at work hears it");
  assert.deepEqual(got.filter((n) => n.userId === U.amy.userId).map((n) => n.title), []);
});
