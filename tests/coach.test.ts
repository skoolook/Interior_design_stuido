/** The owner's view: fair verdicts, moves in the right hands, weekly reports, and questions asked the way people ask them. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import { activities, clientPayments, clients, leads, memberships, notifications, studioSettings, studios, tasks, users, weeklyReports } from "@/db/schema";
import { understand, type Who } from "@/lib/ask";
import { answer, carryOut } from "@/lib/ask-service";
import { waitingFor } from "@/lib/assistant-service";
import type { StudioContext } from "@/lib/auth";
import { adviceOf, companyText, firstMoves, marketOf, monthPart, movesFrom, paceOf, verdictOf, type Closed, type Work } from "@/lib/coach";
import { askReports, companyOf, giveOut, morning, replyReport, saveCoach, sendReport, weekReports } from "@/lib/coach-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { weekOf } from "@/lib/today";
import { pauseAfter } from "@/lib/voice";

const D = today();
const work = (w: Partial<Work> = {}): Work => ({ open: 5, late: 0, first: null, now: 5, before: 5, dated: 10, onTime: 9, others: null, sells: null, ...w });
const sells = { targetAed: 1_000_000, wonAed: 0, quotes: 0, talks: 3, openLeads: 8, uncalled: 0, silent: 0 };

it("judges the work and not the person, always with the reason", () => {
  const is = (w: Partial<Work>, state: string, label: string, part = 0.5) => { const v = verdictOf(work(w), part); assert.deepEqual([v.state, v.label], [state, label], JSON.stringify(w)); assert.ok(v.why.length > 5); return v; };
  is({}, "good", "On track");
  is({ late: 1, first: "Send the plan" }, "watch", "Needs a push");
  assert.match(is({ late: 4, first: "Send the plan" }, "bad", "Off track").ask!, /Send the plan/);
  // Twice the work of the others and late: that is about sharing, so nobody is told to work faster.
  assert.equal(is({ open: 14, late: 4, others: 5 }, "bad", "Too much on one desk").ask, null);
  is({ open: 14, others: 5 }, "good", "On track");
  is({ now: 0, before: 0 }, "watch", "Quiet");
  is({ now: 2, before: 9 }, "watch", "Slowing down");
  // The first days of a month say nothing about a target.
  is({ sells }, "good", "On track", 0.2);
  is({ sells: { ...sells, wonAed: 400_000 } }, "good", "On track", 0.6);
  assert.match(is({ sells: { ...sells, silent: 3 } }, "bad", "Behind the target").ask!, /3 quotations/);
  is({ sells: { ...sells, targetAed: null, uncalled: 3 } }, "bad", "Leads are waiting");
  assert.equal(monthPart("2026-02-14"), 0.5);
});

const now = new Date("2026-03-20T08:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
const none = { today: "2026-03-20", minutes: 15, minMarginPct: 25, leads: [], quotes: [], payments: [], jobs: [], margins: [], now };
it("finds the moves that matter and leaves out what is in hand", () => {
  const lead = (id: string, o: object = {}) => ({ id, name: id, ownerId: "s", stage: "design", budgetMaxAed: 100_000, since: ago(30), called: true, last: ago(2), planned: false, ...o });
  const quote = (id: string, o: object = {}) => ({ id, leadId: "a", number: id, client: "A", status: "sent", sentAt: ago(9), at: ago(12), netFils: 50_000_00, ownerId: "s", estimatorId: "e", budgetMaxAed: null, ...o });
  const keys = (i: object) => movesFrom({ ...none, ...i } as never).map((m) => m.key);
  assert.deepEqual(keys({ leads: [lead("a"), lead("b", { stage: "new", called: false, since: ago(1) }), lead("c", { stage: "new", called: false, since: new Date(now.getTime() - 60_000) })] }), ["call:b"]);
  assert.deepEqual(keys({ leads: [lead("a", { last: ago(12) }), lead("b", { last: ago(12), planned: true })] }), ["quiet:a"]);
  assert.deepEqual(keys({ leads: [lead("a", { last: ago(12) })], quotes: [quote("q")] }), ["quote:q"], "one call, not two");
  assert.deepEqual(keys({ leads: [lead("a", { last: ago(1) })], quotes: [quote("q")] }), [], "they talked yesterday");
  assert.deepEqual(keys({ quotes: [quote("q", { status: "pricing", sentAt: null, at: ago(4) }), quote("r", { status: "pricing", sentAt: null, at: ago(1) })] }), ["price:q"]);
  const pay = (id: string, dueOn: string, invoiceNo: string | null) => ({ id, leadId: "a", client: "A", name: "Start", grossFils: 1_000_00, dueOn, invoiceNo });
  assert.deepEqual(movesFrom({ ...none, payments: [pay("p", "2026-03-10", "INV-1"), pay("r", "2026-03-20", "INV-2"), pay("s", "2026-03-12", null)] }).map((m) => m.task).sort(), ["Collect INV-1 from A", "Send A the invoice for Start"]);
  const [thin] = movesFrom({ ...none, margins: [{ leadId: "a", title: "Villa", contractFils: 100_000_00, profitFils: 20_000_00, marginPct: 20, low: true }] });
  assert.equal(thin.worthFils, 5_000_00);
  assert.doesNotMatch(thin.task, /%|profit|margin/i, "the title can reach people who see no margins");
  assert.equal(thin.leadId, null);
  // Money that is already earned beats a budget of the same size.
  assert.equal(keys({ leads: [lead("b", { stage: "new", called: false, budgetMaxAed: 1_000 })], payments: [pay("p", "2026-03-10", "INV-1")] })[0], "pay:p");
  assert.equal(firstMoves(Array.from({ length: 9 }, () => ({ who: "Sara" }))).length, 3);
});
it("says where the studio wins, and never from too little", () => {
  const c = (group: string, won: boolean, reason: string | null = null, rival: string | null = null): Closed => ({ group, won, valueAed: won ? 100_000 : 0, reason, rival });
  assert.equal(marketOf([c("Villas", true)]).best, null);
  const m = marketOf([c("Villas", true), c("Villas", true), c("Villas", false, "Price too high", "Other LLC"), c("Shops", false, "Price too high", "Other LLC"), c("Shops", false, "No answer"), c("Shops", false)]);
  assert.deepEqual([m.rate, m.best?.group, m.worst?.group, m.reasons[0], m.rivals[0]], [33, "Villas", "Shops", { name: "Price too high", n: 2 }, { name: "Other LLC", n: 2 }]);
  const pace = paceOf({ wonFils: 100, targetFils: 1_000, day: "2026-03-20", outFils: 600, winRate: 50, usualFils: 200 });
  assert.deepEqual([pace.daysLeft, pace.likelyFils, pace.gapFils, pace.need], [11, 300, 900, 6]);
  assert.match(adviceOf(m, pace).map((a) => a.say).join("|"), /6 more quotations.*different prices.*villas.*shops.*Other LLC/);
  assert.deepEqual(adviceOf(marketOf([]), null), []);
  assert.equal(companyText({ people: [], moves: [], given: { open: 0, late: 0, done: 0 }, pace: null }).length, 1);
});

const who: Who = { me: "me", sells: true, clock: "10:00", people: [{ id: "me", name: "Boss" }, { id: "omar", name: "Omar Aziz" }, { id: "sara", name: "Sara" }], leads: [{ id: "1", client: "Noor Haddad", title: "Palm", stage: "design" }, { id: "2", client: "Sara Villas", title: "Cove", stage: "new" }] };
it("understands what an owner says out loud", () => {
  const show = (what: string, ...list: string[]) => { for (const s of list) assert.deepEqual(understand(s, D, who), { do: "show", what }, s); };
  show("company", "How is my company?", "how is the business doing", "Give me the daily report", "what is lacking", "Where are they getting out of track?", "audit my company", "what's going on in my company", "What should I worry about today?");
  show("people", "Who is off track?", "who is lagging", "how is my team doing", "How are the salespeople performing?", "analyze all salespeople", "How productive is everyone", "team performance", "show me individual performance");
  show("grow", "How can I increase my profit?", "how do we earn more", "increase the revenue", "How can we increase the market share?", "I want more clients", "are we making money");
  show("lost", "Why are we losing clients?", "why do we lose", "lost leads");
  show("teams", "How are the departments?", "who is busy");
  show("unpaid", "is there any invoice not collected?");
  show("week", "show the weekly reports");
  const is = (s: string, want: object) => { const r = understand(s, D, who) as never; assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, r[k]])), want, s); };
  for (const s of ["Get the team on track", "bring everyone back on track", "assign the tasks to the team", "fix it"]) is(s, { do: "track" });
  is("How is Omar doing?", { do: "review", who: { id: "omar", name: "Omar Aziz" } });
  is("how am I doing", { do: "review", who: { id: "me", name: "Boss" } });
  is("How is Noor doing?", { do: "how", lead: { leadId: "1", name: "Noor Haddad" } });
  is("Ask Omar for a weekly report", { do: "report", to: { id: "omar", name: "Omar Aziz" }, every: false });
  is("ask everyone for the weekly report every week", { do: "report", to: null, every: true });
  is("Assign the tile order to Omar by tomorrow", { do: "task", title: "The tile order", dueOn: addDays(D, 1), to: { id: "omar", name: "Omar Aziz" } });
  // Things that only sound like it stay what they are.
  is("Send the sales report to Noor Haddad", { do: "task" });
  is("Buy more business cards", { do: "task" });
  is("Tell Omar the team is on track", { do: "tell" });
  is("Move Noor Haddad to negotiation", { do: "move" });
});
it("waits less for a finished sentence than for one that isn't", () => {
  assert.ok(pauseAfter("yes") < pauseAfter("How is my team doing") && pauseAfter("How is my team doing") < pauseAfter("Assign the order to"));
});

const tag = `co-${Date.now()}`;
let S: typeof studios.$inferSelect, C: typeof studios.$inferSelect;
const U: Record<string, Actor> = {};
let late: typeof leads.$inferSelect, pay: string;
const ctx = (a: Actor) => ({ studio: S, role: a.role, user: { id: a.userId, name: a.name }, studios: [] }) as unknown as StudioContext;
before(async () => {
  [S, C] = await db.insert(studios).values([{ name: tag, slug: tag }, { name: `${tag}b`, slug: `${tag}b` }] as never).returning();
  for (const [name, role] of [["Olga", "owner"], ["Nadia", "sales_manager"], ["Sam", "salesperson"], ["Acc", "accountant"], ["Dina", "designer"], ["Pat", "partner"]] as const) {
    const [u] = await db.insert(users).values({ name, email: `${tag}-${name}@example.test`, passwordHash: "x" } as never).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: S.id, role, briefedOn: "2999-01-01", wrappedOn: "2999-01-01" });
    U[name] = { studioId: S.id, userId: u.id, name, role };
  }
  const [c] = await db.insert(clients).values({ studioId: S.id, name: "Late client", phone: "+971500000001" } as never).returning();
  [late] = await db.insert(leads).values({ studioId: S.id, clientId: c.id, title: "Late lead", projectType: "villa", budgetMaxAed: 900_000, ownerId: U.Sam.userId, assignedAt: new Date(Date.now() - 86_400_000) } as never).returning();
  const [w] = await db.insert(leads).values({ studioId: S.id, clientId: c.id, title: "Won job", projectType: "villa", stage: "won", wonValueAed: 200_000, closedAt: new Date(), ownerId: U.Sam.userId } as never).returning();
  [{ id: pay }] = await db.insert(clientPayments).values({ studioId: S.id, leadId: w.id, name: "Start", netFils: 10_000_00, vatFils: 500_00, dueOn: addDays(D, -5), token: tag, invoiceNo: "INV-9", invoicedOn: addDays(D, -9) } as never).returning();
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, [S.id, C.id]));
  await db.delete(users).where(inArray(users.id, Object.values(U).map((u) => u.userId)));
  await db.$client.end();
});
const tracks = () => db.select().from(tasks).where(and(eq(tasks.studioId, S.id), like(tasks.autoKey, "track:%")));
const told = (a: Actor) => db.select().from(notifications).where(and(eq(notifications.studioId, S.id), eq(notifications.userId, a.userId)));

it("shows the company to whoever leads it, and to nobody else", async () => {
  const c = await companyOf(ctx(U.Olga));
  assert.deepEqual(new Set(c.moves.map((m) => m.key)), new Set([`call:${late.id}`, `pay:${pay}`]));
  assert.deepEqual(c.moves.map((m) => [m.key.split(":")[0], m.who]).sort(), [["call", "Sam"], ["pay", "Acc"]]);
  assert.deepEqual(c.people.map((p) => p.name).sort(), ["Acc", "Dina", "Nadia", "Sam"], "no owner, no partner");
  for (const a of [U.Sam, U.Acc, U.Dina]) {
    await assert.rejects(companyOf(ctx(a)), /role/);
    await assert.rejects(giveOut(ctx(a), null), /role/);
    for (const q of ["How is my company?", "How can we increase profit?", "Get the team on track", "Why are we losing clients?"]) { const r = await answer(ctx(a), q); assert.match(r.say, /Only a manager/); assert.ok(!r.rows && !r.plan); }
    assert.match((await answer(ctx(a), "How is Nadia doing?")).say, /Only a manager/);
  }
  assert.match((await answer(ctx(U.Sam), "How am I doing?")).say, /late|on track/);
});
it("gives each move to the right person once, and follows it up", async () => {
  const r = await answer(ctx(U.Olga), "Get the team on track");
  assert.deepEqual(r.plan, { do: "track" });
  assert.equal((await tracks()).length, 0, "nothing happens before the yes");
  await Promise.all([carryOut(ctx(U.Olga), { do: "track" }), carryOut(ctx(U.Nadia), { do: "track" }), giveOut(ctx(U.Olga), null)]);
  const list = await tracks();
  assert.deepEqual(list.map((t) => t.assigneeId).sort(), [U.Sam.userId, U.Acc.userId].sort());
  assert.equal((await told(U.Sam)).filter((n) => /Late client/.test(n.title)).length, 1);
  assert.equal((await giveOut(ctx(U.Olga), null)).n, 0);
  assert.ok((await companyOf(ctx(U.Olga))).moves.every((m) => m.given === "open"));
  const boss = Object.values(U).find((u) => u.userId === list[0].createdById)!;
  assert.equal((await waitingFor(boss)).length, 2, "whoever gave it is told when it doesn't come");
  await assert.rejects(giveOut(ctx(U.Olga), ["call:nothing"]), /already settled/);
});
it("ticks off what has been put right, whoever did it", async () => {
  await db.update(clientPayments).set({ paidOn: D } as never).where(eq(clientPayments.id, pay));
  await db.insert(activities).values({ studioId: S.id, leadId: late.id, userId: U.Nadia.userId, type: "call", body: "We talked" });
  await db.update(leads).set({ firstContactAt: new Date() }).where(eq(leads.id, late.id));
  const n = await morning(ctx(U.Olga), D);
  assert.equal(n?.href, "/overview");
  assert.ok((await tracks()).every((t) => t.doneAt));
  assert.equal(await morning(ctx(U.Acc), "2026-12-23"), null, "only whoever leads hears about the company");
});
it("gives out by itself only when the owner switched it on", async () => {
  await db.update(leads).set({ firstContactAt: null }).where(eq(leads.id, late.id));
  await morning(ctx(U.Olga), D);
  assert.equal((await tracks()).filter((t) => !t.doneAt).length, 0);
  await assert.rejects(saveCoach(U.Sam, { giveOut: true }), /role/);
  await saveCoach(U.Olga, { giveOut: true });
  assert.match((await morning(ctx(U.Olga), D))!.detail, /I gave out 1 task/);
  assert.deepEqual((await tracks()).filter((t) => !t.doneAt).map((t) => t.assigneeId), [U.Sam.userId]);
});
it("collects weekly reports that fill themselves in", async () => {
  const week = weekOf(D)[0], FRIDAY = weekOf(D)[4];
  await assert.rejects(askReports(U.Sam, null), /role/);
  assert.equal(await askReports(U.Olga, U.Sam.userId), 1);
  assert.equal(await askReports(U.Olga, null), 3, "Sam was asked already");
  assert.equal(await askReports(U.Olga, null), 0);
  await assert.rejects(askReports(U.Olga, U.Pat.userId), /in your team/);
  await assert.rejects(sendReport(U.Pat, { week, held: null, next: null }), /role/);
  await assert.rejects(sendReport(U.Sam, { week: addDays(week, -21), held: null, next: null }), /closed/);
  await sendReport(U.Sam, { week, held: "No drawings", next: "Two visits" });
  await sendReport(U.Sam, { week, held: "No drawings yet", next: null });
  const rows = await db.select().from(weeklyReports).where(eq(weeklyReports.studioId, S.id));
  assert.deepEqual(rows.map((r) => [r.held, r.facts.wonAed]), [["No drawings yet", 200_000]]);
  assert.ok((await told(U.Nadia)).some((n) => /Sam is held up/.test(n.title)));
  assert.equal((await db.select().from(tasks).where(and(eq(tasks.studioId, S.id), eq(tasks.assigneeId, U.Sam.userId), like(tasks.autoKey, "weekly:%"))))[0].doneAt instanceof Date, true);
  assert.equal((await weekReports(ctx(U.Olga), week)).rows.length, 1);
  assert.equal((await weekReports(ctx(U.Dina), week)).rows.length, 0, "colleagues don't read each other's");
  assert.deepEqual((await weekReports(ctx(U.Dina), week)).missing, []);
  await assert.rejects(replyReport(U.Dina, rows[0].id, "x"), /role/);
  await assert.rejects(replyReport({ ...U.Olga, studioId: C.id }, rows[0].id, "x"), /not found/);
  await replyReport(U.Olga, rows[0].id, "They come tomorrow");
  assert.ok((await told(U.Sam)).some((n) => /answered your weekly report/.test(n.title)));
  // Every Friday, once the owner said so by voice.
  await db.delete(tasks).where(and(eq(tasks.studioId, S.id), like(tasks.autoKey, "weekly:%")));
  await morning(ctx(U.Dina), FRIDAY);
  const asked = () => db.select().from(tasks).where(and(eq(tasks.studioId, S.id), eq(tasks.assigneeId, U.Dina.userId), like(tasks.autoKey, "weekly:%")));
  assert.equal((await asked()).length, 0);
  const r = await answer(ctx(U.Olga), "Ask everyone for a weekly report every week");
  await carryOut(ctx(U.Olga), r.plan as never);
  assert.equal((await db.select().from(studioSettings).where(eq(studioSettings.studioId, S.id)))[0].weeklyReports, true);
  await db.delete(tasks).where(and(eq(tasks.studioId, S.id), like(tasks.autoKey, "weekly:%")));
  await morning(ctx(U.Dina), addDays(FRIDAY, -1));
  assert.equal((await asked()).length, 0, "only on Fridays");
  await Promise.all([morning(ctx(U.Dina), FRIDAY), morning(ctx(U.Dina), FRIDAY)]);
  assert.equal((await asked()).length, 1);
});
