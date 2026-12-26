/** The box on the first page, and habits that are taken over. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { activities, clientPayments, leads, memberships, notifications, ownRules, repeats, studioSettings, studios, tasks, users, type LeadStage, type Role } from "@/db/schema";
import { cashWeeks } from "@/lib/cash";
import { findLeads, understand, type Who } from "@/lib/ask";
import { answer, carryOut } from "@/lib/ask-service";
import type { StudioContext } from "@/lib/auth";
import * as auto from "@/lib/automation-service";
import { addRepeat, habitsOf, leaveHabit, myHelpers, notNeeded, switchHelper, takeBack, takeOver } from "@/lib/habit-service";
import { after as next, findHabits, habitText, pattern, type Handmade, type Reached } from "@/lib/habits";
import { doIdea, ideasOf } from "@/lib/idea-service";
import { addLead } from "@/lib/lead-service";
import { sendNote, talkWith, talks, taskFromNote } from "@/lib/note-service";
import { listOwnRules } from "@/lib/own-rule-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { setTaskDone } from "@/lib/studio-service";

const T = "2026-12-24"; // a Thursday
const lead = (id: string, client: string, title = `${client} job`, stage: LeadStage = "new") => ({ id, client, title, stage });
const who: Who = { me: "me", sells: true, people: [{ id: "me", name: "Sara" }, { id: "omar", name: "Omar Aziz" }, { id: "lina", name: "Lina" }], leads: [lead("1", "Noor Haddad", "Palm Apartment", "qualified"), lead("2", "Design House", "Showroom"), lead("3", "Sample client 1", "Marina Villa"), lead("4", "Sample client 11", "Creek Villa"), lead("5", "Noor Saleh", "JVC Studio")] };
const u = (s: string, w: Partial<Who> = {}, chosen?: string) => understand(s, T, { ...who, ...w }, chosen);

it("finds who is meant, and only asks when more than one fits", () => {
  const f = (s: string) => findLeads(s, who.leads).map((l) => l.id).join();
  assert.equal(f("call Noor Haddad"), "1");
  assert.equal(f("call Noor"), "1,5");
  assert.equal(f("call Sample client 11"), "4");
  assert.equal(f("call Sample client 1 tomorrow"), "3");
  assert.equal(f("the palm apartment"), "1");
  assert.equal(f("fix the villa door"), "", "a word in many names means nobody");
  assert.equal(f("Noora called"), "", "part of a word is not a name");
});

it("understands what people type, and does nothing when unsure", () => {
  const is = (s: string, want: object, w?: Partial<Who>, c?: string) => assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, (u(s, w, c) as never)[k]])), want, s);
  const noor = { leadId: "1", name: "Noor Haddad" };
  is("Call Noor Haddad tomorrow", { do: "task", dueOn: "2026-12-25", lead: noor, call: true, to: null });
  is("call Noor tomorrow", { do: "which" });
  is("call Noor tomorrow", { do: "task", lead: noor }, {}, "1");
  is("Order handles by Monday", { do: "task", title: "Order handles", dueOn: "2026-12-28", lead: null });
  is("Ask Omar to send the samples to Noor Haddad tomorrow", { do: "task", to: { id: "omar", name: "Omar Aziz" }, lead: noor, dueOn: "2026-12-25" });
  is("Ask Omar to send samples", { do: "task", to: { id: "omar", name: "Omar Aziz" }, lead: null });
  is("move Palm Apartment to design", { do: "move", lead: noor, from: "qualified", stage: "design" });
  is("Move Design House to quoted", { do: "move", stage: "quoted", lead: { leadId: "2", name: "Design House" } });
  is("move the sofa to the bedroom", { do: "none" });
  is("Talked to Noor Haddad: wants oak floors", { do: "said", talked: true, note: "wants oak floors", again: null });
  is("no answer from Noor Haddad", { do: "said", talked: false, again: 1 });
  is("Noor Haddad didn't pick up, call again in 3 days", { do: "said", talked: false, again: 3 });
  is("Note for Noor Haddad: has two cats", { do: "note", note: "has two cats" });
  is("Check the samples every Monday", { do: "repeat", title: "Check the samples", every: "week", from: "2026-12-28" });
  is("Send the VAT papers every month", { do: "repeat", every: "month", from: T });
  is("Noor Haddad", { do: "open", lead: noor });
  for (const [s, what] of [["What is late?", "late"], ["who hasn't paid?", "unpaid"], ["This month", "month"], ["Open quotations", "quotes"], ["New leads", "new"], ["What's next?", "today"], ["today", "today"], ["Jobs", "jobs"]]) is(s, { do: "show", what });
  is("Hi, villa in Dubai Hills, 6000 sq ft, budget 1.5 million, 050 777 1234", { do: "lead" });
  is("Tell Omar the client wants oak", { do: "tell", to: { id: "omar", name: "Omar Aziz" }, body: "The client wants oak", lead: null });
  is("tell omar aziz that Noor Haddad wants oak", { do: "tell", body: "Noor Haddad wants oak", lead: noor });
  is("Ask Lina when the plan for Palm Apartment is ready", { do: "tell", to: { id: "lina", name: "Lina" }, body: "When the plan for Palm Apartment is ready?", lead: noor });
  is("Message everyone: office closed on Friday", { do: "tell", to: null, body: "Office closed on Friday" });
  is("tell Omar to order the oak tomorrow", { do: "task", to: { id: "omar", name: "Omar Aziz" } });
  is("Tell Omarion hello there", { do: "task", to: null });
  is("How is Palm Apartment going?", { do: "how", lead: noor });
  const near = (s: string, want: object) => { const r = understand(s, T, who, undefined, "1") as never; assert.deepEqual(Object.fromEntries(Object.keys(want).map((k) => [k, r[k]])), want, s); };
  near("call them tomorrow", { do: "task", lead: noor, call: true });
  near("move to design", { do: "move", lead: noor, stage: "design" });
  near("no answer", { do: "said", lead: noor, talked: false });
  near("how is this going?", { do: "how", lead: noor });
  near("order handles tomorrow", { do: "task", lead: null });
  near("move the sofa to the new design", { do: "none" });
  near("Call Design House", { do: "task", lead: { leadId: "2", name: "Design House" } });
  for (const s of ["", "x", "hello", "asdf qwer", "delete everything", "every Monday"]) is(s, { do: "none" });
  is("move Palm Apartment to design", { do: "open" }, { sells: false });
  is("Hi, villa in Dubai Hills, 6000 sq ft, budget 1.5 million, 050 777 1234", { do: "none" }, { sells: false });
});

const day = (n: number) => addDays(T, n);
const made = (n: number, title: string, on: string, x: Partial<Handmade> = {}): Handmade => ({ title: title.replace("#", `Client${n}`), client: `Client${n} Test`, job: `Home ${n}00`, leadId: `l${n}`, on, dueOn: addDays(on, 2), call: false, ...x });
const at = (n: number, on: string, stage: LeadStage = "design"): Reached => ({ leadId: `l${n}`, stage, on });
it("only calls something a habit when it really is one", () => {
  assert.equal(pattern({ title: "Send samples to Noor for Palm Flat", client: "Noor Haddad", job: "Palm Flat" }), "Send samples to {client} for {job}");
  const few = [1, 2, 3].map((n) => made(n, "Send samples to #", day(-10 + n)));
  const got = [1, 2, 3].map((n) => at(n, day(-11 + n)));
  const [h] = findHabits(few, got, T);
  assert.ok(h.kind === "stage" && h.stage === "design" && h.days === 2 && h.times === 3 && h.text === "Send samples to {client}");
  assert.match(habitText(h).seen, /When a lead reaches Design, you write “Send samples to the client”\. You did it for 3 of the last 3\./);
  assert.equal(findHabits(few.slice(1), got, T).length, 0, "twice is no habit");
  assert.equal(findHabits([...few.slice(1), made(3, "Send samples to #", day(-6))], got, T).length, 0, "twice for one client is no third");
  assert.equal(findHabits(few, [...got, ...[4, 5, 6].map((n) => at(n, day(-5)))], T).length, 0, "half of the leads is no rule");
  assert.equal(findHabits(few, got.map((r) => ({ ...r, on: day(-40) })), T).length, 0, "weeks later has nothing to do with it");
  const alone = (days: number[]) => days.map((d) => made(1, "Check the stock", day(d), { leadId: null, client: null, job: null, dueOn: day(d) }));
  const [w] = findHabits(alone([-22, -15, -8]), [], T);
  assert.ok(w.kind === "repeat" && w.every === "week" && w.next === day(6), JSON.stringify(w));
  assert.equal(findHabits(alone([-20, -14, -2]), [], T).length, 0, "uneven");
  assert.equal(findHabits(alone([-62, -55, -48]), [], T).length, 0, "given up long ago");
  assert.equal(next("2027-01-31", "month"), "2027-02-28");
});

it("puts money due into the right week", () => {
  const c = cashWeeks([{ dueOn: day(-3), fils: 5 }, { dueOn: T, fils: 10 }, { dueOn: day(6), fils: 1 }, { dueOn: day(7), fils: 20 }, { dueOn: day(55), fils: 2 }, { dueOn: day(56), fils: 99 }], [{ dueOn: day(8), fils: 7 }, { dueOn: null, fils: 50 }], T);
  assert.deepEqual(c.rows.map((r) => r.in), [5, 11, 20, 0, 0, 0, 0, 0, 2]);
  assert.equal(c.rows[2].out, 7);
  assert.deepEqual([c.in, c.out, c.beyond], [38, 7, 2]);
});

const tag = `habit-${Date.now()}`;
const ids: { studios: string[]; users: string[] } = { studios: [], users: [] };
const A = {} as Record<Role, Actor>;
let S: typeof studios.$inferSelect;
let other: Actor, sales2: Actor;
const D = today();
async function person(studioId: string, role: Role): Promise<Actor> {
  const [x] = await db.insert(users).values({ email: `${tag}-${ids.users.length}@example.test`, name: `${role} ${ids.users.length}`, passwordHash: "x" }).returning();
  ids.users.push(x.id);
  await db.insert(memberships).values({ userId: x.id, studioId, role });
  return { studioId, userId: x.id, name: x.name, role };
}
async function studio() {
  const [s] = await db.insert(studios).values({ name: `${tag} ${ids.studios.length}` }).returning();
  ids.studios.push(s.id);
  await db.insert(studioSettings).values({ studioId: s.id });
  return s;
}
before(async () => {
  S = await studio();
  for (const r of ["owner", "salesperson", "designer", "surveyor", "accountant", "partner"] as Role[]) A[r] = await person(S.id, r);
  sales2 = await person(S.id, "salesperson");
  other = await person((await studio()).id, "owner");
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, ids.studios));
  await db.delete(users).where(inArray(users.id, ids.users));
  await db.$client.end();
});
const ctx = (a: Actor) => ({ studio: S, role: a.role, user: { id: a.userId, name: a.name }, studios: [] }) as unknown as StudioContext;
const add = (name: string, owner = A.salesperson) =>
  db.transaction((tx) => addLead(tx, S.id, { title: `${name} job`, projectType: "villa", segment: null, scope: "full_fit_out", community: null, building: null, areaSqft: null, budgetMinAed: null, budgetMaxAed: 100_000, timelineWeeks: null, notes: null, source: "self", channel: "phone", partnerUserId: null, client: { name, phone: null, email: null, company: null } } as never, { userId: null, ownerId: owner.userId, log: "x" })) as Promise<{ id: string }>;
const hand = (a: Actor, title: string, leadId: string | null, dueOn = addDays(D, 1), createdAt = new Date()) => db.insert(tasks).values({ studioId: a.studioId, title, assigneeId: a.userId, createdById: a.userId, leadId, dueOn, createdAt });
const auto_ = (leadId: string) => db.select().from(tasks).where(and(eq(tasks.leadId, leadId), like(tasks.autoKey, "own:%")));

it("takes over a habit for one person alone, and stops when it isn't needed", async () => {
  const names = ["Ayla", "Badr", "Celine"];
  for (const n of names) { const l = await add(n); await hand(A.salesperson, `Send the price list to ${n}`, l.id); }
  const [h] = await habitsOf(A.salesperson);
  assert.ok(h?.kind === "stage" && h.stage === "new" && h.text === "Send the price list to {client}", JSON.stringify(h));
  assert.equal((await habitsOf(sales2)).length, 0, "nobody else sees it");
  assert.equal((await habitsOf(A.owner)).length, 0);
  await assert.rejects(takeOver(sales2, h.key), /isn't offered/);
  await assert.rejects(takeOver(A.salesperson, "stage:won:give me everything"), /isn't offered/);
  await takeOver(A.salesperson, h.key);
  assert.equal((await habitsOf(A.salesperson)).length, 0, "offered once");
  assert.equal((await listOwnRules(S.id)).rules.length, 0, "a private habit is not on the studio's list");

  const mine = await add("Dalia");
  const [t] = await auto_(mine.id);
  assert.ok(t.title === "Send the price list to Dalia" && t.assigneeId === A.salesperson.userId, JSON.stringify(t));
  assert.equal((await auto_((await add("Emil", sales2)).id)).length, 0, "not on a colleague's lead");

  await assert.rejects(notNeeded(sales2, t.id), /someone else/);
  await assert.rejects(notNeeded(other, t.id), /already done/);
  assert.equal((await notNeeded(A.salesperson, t.id)).stopped, false);
  // One that was useful starts the count again.
  const [t2] = await auto_((await add("Farid")).id);
  await setTaskDone(A.salesperson, t2.id, true);
  for (const [name, stopped] of [["Gita", false], ["Hana", true]] as const) assert.equal((await notNeeded(A.salesperson, (await auto_((await add(name)).id))[0].id)).stopped, stopped, name);
  assert.equal((await auto_((await add("Ines")).id)).length, 0, "switched itself off");
  const [helper] = await myHelpers(A.salesperson);
  assert.ok(helper.stopped && !helper.on);
  await switchHelper(sales2, "rule", helper.id, "delete");
  assert.equal((await myHelpers(A.salesperson)).length, 1, "only its owner can touch it");
  await switchHelper(A.salesperson, "rule", helper.id, "on");
  assert.equal((await auto_((await add("Jad")).id)).length, 1);
  await db.delete(memberships).where(and(eq(memberships.userId, A.salesperson.userId), eq(memberships.studioId, S.id)));
  assert.equal((await auto_((await add("Karl")).id)).length, 0, "gone with the person");
  await db.insert(memberships).values({ userId: A.salesperson.userId, studioId: S.id, role: "salesperson" });
  await switchHelper(A.salesperson, "rule", helper.id, "delete");
  assert.equal((await habitsOf(A.salesperson)).length, 0, "deleted on purpose, so not offered again");
});

it("offers what comes back every week, and brings it back once", async () => {
  for (const d of [22, 15, 8]) await hand(A.designer, "Tidy the sample shelf", null, addDays(D, -d), new Date(Date.now() - d * 86_400_000));
  const [h] = await habitsOf(A.designer);
  assert.ok(h?.kind === "repeat" && h.next === addDays(D, 6), JSON.stringify(h));
  await takeOver(A.designer, h.key);
  await db.update(repeats).set({ nextOn: addDays(D, -21) }).where(eq(repeats.userId, A.designer.userId));
  const made = () => db.select().from(tasks).where(and(eq(tasks.assigneeId, A.designer.userId), like(tasks.autoKey, "repeat:%")));
  await auto.sweep(S.id); await auto.sweep(S.id);
  assert.equal((await made()).length, 1, "three missed weeks are one task");
  const [r] = await db.select().from(repeats).where(eq(repeats.userId, A.designer.userId));
  assert.equal(r.nextOn, addDays(D, 7));
  await db.update(repeats).set({ nextOn: D }).where(eq(repeats.id, r.id));
  await auto.sweep(S.id);
  assert.equal((await made()).length, 1, "the last one is still open");
  for (const d of [22, 15, 8]) await hand(A.accountant, "Count the cash box", null, addDays(D, -d), new Date(Date.now() - d * 86_400_000));
  const [no] = await habitsOf(A.accountant);
  await leaveHabit(A.accountant, no.key);
  assert.equal((await habitsOf(A.accountant)).length, 0, "no means no");
});

it("answers within a person's rights and does only what was agreed", async () => {
  await add("Zain");
  await add("Yara", sales2);
  const before = (await db.select().from(tasks).where(eq(tasks.studioId, S.id))).length;
  const r = await answer(ctx(A.salesperson), "Call Zain tomorrow");
  assert.ok(r.plan?.do === "task" && r.yes, JSON.stringify(r));
  assert.equal((await db.select().from(tasks).where(eq(tasks.studioId, S.id))).length, before, "asking changes nothing");
  assert.equal((await answer(ctx(A.salesperson), "Yara")).say, "I didn't catch that.", "a colleague's client stays theirs");
  assert.match((await answer(ctx(A.salesperson), "Who hasn't paid?")).say, /accountant/);
  assert.match((await answer(ctx(A.surveyor), "This month")).say, /sales team/);
  await assert.rejects(answer(ctx(A.partner), "What is late?"), /role/);
  for (const q of ["What is late?", "Who hasn't paid?", "This month", "Open quotations", "New leads", "What's next?", "Jobs"]) for (const role of ["owner", "salesperson", "designer", "surveyor", "accountant"] as Role[]) assert.ok((await answer(ctx(A[role]), q)).say, `${role} ${q}`);

  const done = await carryOut(ctx(A.salesperson), r.plan as never);
  await takeBack(sales2, done.taskId!);
  assert.equal((await db.select().from(tasks).where(eq(tasks.id, done.taskId!))).length, 1, "not someone else's to take back");
  await takeBack(A.salesperson, done.taskId!);
  assert.equal((await db.select().from(tasks).where(eq(tasks.id, done.taskId!))).length, 0);

  const note = await answer(ctx(A.salesperson), "Note for Zain: has two cats");
  await carryOut(ctx(A.salesperson), note.plan as never);
  const [l] = await db.select().from(leads).where(eq(leads.title, "Zain job"));
  const log = await db.select().from(activities).where(and(eq(activities.leadId, l.id), eq(activities.type, "note")));
  assert.ok(log.some((a) => a.body === "has two cats") && !l.firstContactAt, "a note is not a call");
  // A made-up plan for a colleague's lead is refused.
  const [y] = await db.select().from(leads).where(eq(leads.title, "Yara job"));
  for (const plan of [{ do: "note", lead: { leadId: y.id, name: "x" }, note: "hi" }, { do: "said", lead: { leadId: y.id, name: "x" }, talked: true, note: null, again: null }, { do: "task", title: "Peek", dueOn: D, lead: { leadId: y.id, name: "x" }, to: null, call: true }]) await assert.rejects(carryOut(ctx(A.salesperson), plan as never), plan.do);
  await assert.rejects(carryOut(ctx(A.owner), { do: "task", title: "Hello", dueOn: D, lead: null, to: { id: other.userId, name: "x" }, call: false }));

  await addRepeat(A.owner, { title: "Look at the numbers", every: "week", from: D });
  await assert.rejects(addRepeat(A.owner, { title: "look at the numbers", every: "week", from: D }), /already/);
  assert.equal((await db.select().from(tasks).where(and(eq(tasks.assigneeId, A.owner.userId), eq(tasks.title, "Look at the numbers"), isNull(tasks.doneAt)))).length, 1, "starts today");
});

it("lets people write to each other, and shows it to nobody else", async () => {
  await sendNote(A.owner, { to: A.designer.userId, body: "Is the plan ready?", leadId: null });
  const [y] = await db.select().from(leads).where(eq(leads.title, "Yara job"));
  await sendNote(sales2, { to: A.salesperson.userId, body: "Can you help here?", leadId: y.id });
  assert.equal((await talks(ctx(A.designer))).find((p) => p.id === A.owner.userId)?.unread, 1);
  assert.equal((await talkWith(ctx(A.designer), A.owner.userId)).length, 1);
  assert.equal((await talks(ctx(A.designer))).find((p) => p.id === A.owner.userId)?.unread, 0, "reading marks it read");
  assert.equal((await db.select().from(notifications).where(and(eq(notifications.userId, A.designer.userId), like(notifications.href, "/messages%"), isNull(notifications.readAt)))).length, 0, "and settles the bell");
  assert.equal((await talkWith(ctx(A.surveyor), A.owner.userId)).length, 0);
  const [m] = await talkWith(ctx(A.salesperson), sales2.userId);
  assert.ok(m.body === "Can you help here?" && !m.lead, "a client they may not see stays unnamed");
  await assert.rejects(taskFromNote(A.surveyor, m.id), /not found/);
  await taskFromNote(A.salesperson, m.id);
  for (const to of [other.userId, A.partner.userId, A.owner.userId]) await assert.rejects(sendNote(A.owner, { to, body: "x", leadId: null }), /team/);
  await assert.rejects(sendNote(A.partner, { to: "all", body: "x", leadId: null }), /role/);
  await sendNote(A.owner, { to: "all", body: "Office closed", leadId: null });
  assert.ok((await talkWith(ctx(A.accountant), A.owner.userId)).some((x) => x.body === "Office closed"));
});

it("prepares work, and does exactly what got the yes", async () => {
  const l = await add("Rami");
  await db.update(leads).set({ ownerId: null }).where(eq(leads.id, l.id));
  const give = (await ideasOf(ctx(A.owner))).find((i) => i.key.startsWith(`idea:give:${l.id}`))!;
  assert.match(give.say, /^Give Rami to /);
  assert.ok(!(await ideasOf(ctx(A.salesperson))).some((i) => i.key.startsWith("idea:give")), "not theirs to decide");
  await assert.rejects(doIdea(ctx(A.salesperson), give.key), /has changed/);
  await doIdea(ctx(A.owner), give.key);
  assert.ok((await db.select().from(leads).where(eq(leads.id, l.id)))[0].ownerId);
  await assert.rejects(doIdea(ctx(A.owner), give.key), /has changed/, "once");

  const l2 = await add("Salma");
  await db.update(leads).set({ ownerId: null }).where(eq(leads.id, l2.id));
  const again = (await ideasOf(ctx(A.owner))).find((i) => i.key.startsWith(`idea:give:${l2.id}`))!;
  await leaveHabit(A.owner, again.key);
  assert.ok(!(await ideasOf(ctx(A.owner))).some((i) => i.key === again.key), "no means no");

  // A payment whose amount changed after it was shown isn't invoiced by an old yes.
  const [won] = await db.update(leads).set({ stage: "won", closedAt: new Date(), wonValueAed: 1000 }).where(eq(leads.id, l.id)).returning();
  const [pay] = await db.insert(clientPayments).values({ studioId: S.id, leadId: won.id, name: "Advance", netFils: 100_000, vatFils: 5_000, dueOn: D, token: `${tag}-pay` }).returning();
  const bill = (await ideasOf(ctx(A.accountant))).find((i) => i.key.startsWith(`idea:invoice:${pay.id}`))!;
  assert.ok(bill.must && bill.say.includes("1,050"), bill.say);
  await db.update(clientPayments).set({ netFils: 200_000 }).where(eq(clientPayments.id, pay.id));
  await assert.rejects(doIdea(ctx(A.accountant), bill.key), /has changed/);
  await leaveHabit(A.accountant, bill.key);
  const fresh = (await ideasOf(ctx(A.accountant))).find((i) => i.key.startsWith(`idea:invoice:${pay.id}`))!;
  await doIdea(ctx(A.accountant), fresh.key);
  assert.ok((await db.select().from(clientPayments).where(eq(clientPayments.id, pay.id)))[0].invoiceNo);
  assert.equal((await ideasOf(ctx(A.partner))).length, 0);
});

it("a studio automation that isn't needed twice stops too, and the managers hear it", async () => {
  await db.insert(ownRules).values({ studioId: S.id, name: "Extra step", trigger: { when: "lead_new" }, only: {}, steps: [{ do: "task", who: "sales", text: "Extra {client}", days: 1 }] as never });
  for (const n of ["Omnia", "Petra"]) {
    const made = await auto_((await add(n)).id);
    if (!made.length) return assert.fail("no task");
    await notNeeded(A.salesperson, made[0].id).catch(() => notNeeded(A.owner, made[0].id));
  }
  const [r] = (await listOwnRules(S.id)).rules;
  assert.equal(r.on, false);
  assert.ok((await db.select().from(notifications).where(and(eq(notifications.studioId, S.id), eq(notifications.title, "Switched off: Extra step")))).length > 0);
});

it("offers ready work when asked for it by name", () => {
  const want = (s: string) => { const r = u(s); return r.do === "offer" ? `${r.kind}:${r.about?.leadId ?? "-"}` : r.do === "show" ? r.what : r.do; };
  const some = who.leads[0];
  assert.equal(want("What needs my yes?"), "yes");
  assert.equal(want("what is waiting for me"), "yes");
  assert.equal(want("What can you do for me?"), "yes");
  assert.equal(want("Draft my prices"), "price:-");
  assert.equal(want(`Draft the price for ${some.client}`), `price:${some.id}`);
  assert.equal(want("approve the bills"), "bill:-");
  assert.equal(want("Make the invoices"), "invoice:-");
  assert.equal(want("make the design options"), "design:-");
  assert.equal(want("do it all"), "any:-");
  assert.equal(want("prepare the quotation tomorrow"), "task", "a day makes it a reminder");
  assert.equal(want("make a cake for the team"), "task");
});
