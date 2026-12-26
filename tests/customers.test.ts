/** The customer database, call lists, campaigns, follow-up plans, targets and the funnel, with what goes wrong on a real sales floor. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { campaigns, clients, contacts, leads, memberships, studios, tasks, users, type Role } from "@/db/schema";
import * as auto from "@/lib/automation-service";
import * as svc from "@/lib/contact-service";
import { mayCallNow, nextTry, phoneKey, readContacts, type ContactInput } from "@/lib/contacts";
import { FLOW, PLANS, QUESTIONS, TYPE_OF, cleanAnswers, funnelOf, needFor, reached, shareTarget, type FunnelLead } from "@/lib/funnel";
import { enquire, enquiryStudio } from "@/lib/lead-service";
import { addDays, parseDelimited, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { SEGMENT_KEYS } from "@/lib/segments";

const tag = `customers-${Date.now()}`;
const A = {} as Record<Role, Actor>;
let second: Actor, stranger: Actor;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const c = (name: string, phone: string | null, v: Partial<ContactInput> = {}): ContactInput => ({ name, company: null, phone, email: null, segment: "family_home", community: null, agreed: false, note: null, ...v });
const all = () => db.select().from(contacts).where(eq(contacts.studioId, A.owner.studioId));
const byName = async (n: string) => (await all()).find((x) => x.name === n)!;
const plan = (leadId: string) => db.select().from(tasks).where(and(eq(tasks.leadId, leadId), like(tasks.autoKey, "plan:%"), isNull(tasks.doneAt)));
const L = (v: Partial<FunnelLead> = {}): FunnelLead => ({ segment: "shop", channel: "website", campaignId: null, stage: "new", lostStage: null, lostReason: null, wonValueAed: null, budgetMaxAed: null, createdAt: new Date("2026-01-01"), closedAt: null, firstContactAt: null, ...v });

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A` }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "sales_manager", "salesperson", "sales_coordinator", "estimator", "surveyor", "partner"] as Role[]) A[role] = await person(role, s.id);
  second = await person("salesperson", s.id, "second");
  stranger = await person("owner", t.id, "stranger");
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [...Object.values(A), second, stranger].map((a) => a.userId)));
  await db.$client.end();
});

it("reads the lists people really have", () => {
  const read = (t: string) => readContacts(parseDelimited(t), { segment: null, agreed: false });
  const r = read('Full Name,Mobile Number,E-mail,Category,Agreed,Company\n"Noor, A.",+971 50 123 4567,,Villa,yes,\nNoor again,0501234567,,villa,,\n,,,,,\nNo way,,,cafe,,\nBad,12,not-an-email,,,\n,04 555 1234,INFO@Example.com,Restaurant,no,Blue Café\nZ,\'0501112222,,something odd,,');
  assert.deepEqual(r.items.map((i) => [i.name, i.segment, i.agreed, i.email]), [["Noor, A.", "family_home", true, null], ["Blue Café", "restaurant", false, "info@example.com"], ["Z", null, false, null]]);
  assert.equal(r.items[2].phone, "0501112222");
  assert.deepEqual(r.skipped, [{ who: "Noor again", why: "already in this file" }, { who: "No way", why: "no phone or email" }, { who: "Bad", why: "the phone or email can't be read" }]);
  assert.deepEqual(read("First name,Last name,Phone\nA,B,0501234567").items.map((i) => i.name), ["A B"]);
  for (const bad of ["", "0501234567", "Name,City\nA,Dubai"]) assert.ok(read(bad).error, bad);
  assert.equal(phoneKey("+971501234567"), phoneKey("050 123 4567"));
  assert.equal(phoneKey("00971 50 123 4567"), phoneKey("050-1234567"));
});

it("keeps one record per person, and leaves clients alone", async () => {
  const [cl] = await db.insert(clients).values({ studioId: A.owner.studioId, name: "Old", phone: "055 111 2222" }).returning();
  await db.insert(leads).values({ studioId: A.owner.studioId, clientId: cl.id, title: "Old", projectType: "villa", ownerId: A.salesperson.userId });
  const list = [c("One", "0501000001", { agreed: true }), c("Two", "0501000002"), c("Client", "+971 55 111 2222"), c("One twice", "+971501000001"), c("Three", null, { email: "three@example.test" })];
  assert.deepEqual(await svc.addContacts(A.owner, list, "exhibition", null), { added: 3, double: 1, client: 1 });
  // Two managers press the button at the same moment with the same file.
  const more = Array.from({ length: 30 }, (_, n) => c(`Bulk ${n}`, `05020000${String(n).padStart(2, "0")}`, { segment: "restaurant" }));
  const both = await Promise.all([svc.addContacts(A.owner, more, "list", null), svc.addContacts(A.sales_manager, more, "list", null)]);
  assert.equal(both[0].added + both[1].added, 30);
  await assert.rejects(svc.addContacts(A.salesperson, more, "list", A.salesperson.userId), /manager/);
  await assert.rejects(svc.addContacts(A.estimator, [list[0]], "list", null), /role/);
  await assert.rejects(svc.addContacts(A.partner, [list[0]], "list", null), /role/);
  assert.equal((await svc.addContacts(stranger, list, "list", null)).added, 4, "another studio has its own people");
});

it("shares a list out evenly, once", async () => {
  const [a, b] = await Promise.all([svc.shareOut(A.owner, { segment: "restaurant", people: [A.salesperson.userId, second.userId], each: 10 }), svc.shareOut(A.sales_manager, { segment: "restaurant", people: [A.salesperson.userId, second.userId], each: 10 }).catch(() => 0)]);
  const rows = (await all()).filter((x) => x.segment === "restaurant" && x.ownerId);
  assert.equal(rows.length, a + b);
  const n = rows.filter((x) => x.ownerId === second.userId).length;
  assert.ok(Math.abs(n - (rows.length - n)) <= 2, "fair");
  await assert.rejects(svc.shareOut(A.owner, { segment: "hotel", people: [second.userId], each: 5 }), /already has/);
  await assert.rejects(svc.shareOut(A.owner, { segment: null, people: [A.estimator.userId], each: 5 }), /sell/);
  await assert.rejects(svc.shareOut(A.owner, { segment: null, people: [stranger.userId], each: 5 }), /sell/);
  await assert.rejects(svc.shareOut(A.salesperson, { segment: null, people: [A.salesperson.userId], each: 5 }), /role/);
  await svc.shareOut(A.owner, { segment: "family_home", people: [A.salesperson.userId], each: 50 });
  assert.equal((await svc.callList(A.salesperson)).rows[0].agreed, true, "those who agreed come first");
});

it("follows a call through to a lead, a later day, or never again", async () => {
  const [one, two, three] = [await byName("One"), await byName("Two"), await byName("Three")];
  await assert.rejects(svc.logCall(second, one.id, { result: "no_answer", note: null, nextOn: null }), /isn't on your list/);
  await assert.rejects(svc.logCall(stranger, one.id, { result: "no", note: null, nextOn: null }), /isn't on your list/);
  await svc.logCall(A.salesperson, two.id, { result: "no_answer", note: null, nextOn: null });
  assert.equal((await byName("Two")).nextOn, addDays(today(), 1));
  await svc.logCall(A.salesperson, two.id, { result: "no_answer", note: null, nextOn: null });
  assert.equal((await byName("Two")).nextOn, addDays(today(), 3));
  assert.ok(!(await svc.callList(A.salesperson)).rows.some((r) => r.id === two.id), "not twice on a day");
  for (const nextOn of [null, today(), "2020-01-01"]) await assert.rejects(svc.logCall(A.salesperson, two.id, { result: "later", note: null, nextOn }), /Choose the day/);
  await svc.logCall(A.salesperson, two.id, { result: "later", note: "After Eid", nextOn: addDays(today(), 40) });
  await svc.logCall(A.salesperson, three.id, { result: "no", note: null, nextOn: null });
  await assert.rejects(svc.logCall(A.salesperson, three.id, { result: "lead", note: null, nextOn: null }), /not to be contacted/);
  assert.equal((await svc.addContacts(A.owner, [c("Three back", null, { email: "three@example.test" })], "list", null)).double, 1, "a new list doesn't bring back someone who said no");
  // A double tap makes one lead.
  const tries = await Promise.allSettled([1, 2].map(() => svc.logCall(A.salesperson, one.id, { result: "lead", note: "Wants a kitchen", nextOn: null })));
  assert.equal(tries.filter((t) => t.status === "fulfilled").length, 1);
  const [lead] = await db.select().from(leads).where(eq(leads.id, (await byName("One")).leadId!));
  assert.deepEqual([lead.ownerId, lead.segment, lead.projectType, lead.firstContactAt != null], [A.salesperson.userId, "family_home", "villa", true]);
  assert.deepEqual([nextTry(1), nextTry(4), nextTry(5), nextTry(50)], [1, 14, 90, 90]);
  assert.deepEqual(["04:59", "05:00", "13:59", "14:00"].map((t) => mayCallNow(new Date(`2026-12-24T${t}:00Z`))), [false, true, true, false]);
});

it("shows salespeople only their own people", async () => {
  const mine = await svc.listContacts(A.salesperson, {});
  assert.ok(mine.total && mine.rows.every((r) => r.ownerId === A.salesperson.userId));
  assert.equal((await svc.listContacts(A.salesperson, { owner: second.userId })).total, 0);
  assert.equal((await svc.listContacts(A.owner, { q: "50 100 0002" })).rows[0].name, "Two");
  assert.equal((await svc.listContacts(A.owner, { q: "%" })).total, 0, "a sign is a sign, not a wildcard");
  await assert.rejects(svc.listContacts(A.surveyor, {}), /role/);
  const id = (await byName("Two")).id;
  await svc.changeContact(stranger, id, { remove: true });
  assert.ok(await byName("Two"));
  await assert.rejects(svc.changeContact(A.salesperson, id, { status: "no" }), /role/);
});

it("brings a campaign's client in with their answers, and off the call lists", async () => {
  await svc.saveCampaign(A.owner, null, { name: "Cafés", segment: "restaurant", channel: "instagram", costAed: 1_000 });
  await assert.rejects(svc.saveCampaign(A.salesperson, null, { name: "x", segment: "shop", channel: "other", costAed: 0 }), /role/);
  const [ad] = await db.select().from(campaigns).where(eq(campaigns.studioId, A.owner.studioId));
  const found = await enquiryStudio(ad.token);
  assert.equal(found?.campaign?.segment, "restaurant");
  const answers = cleanAnswers("restaurant", { duct: "Yes", lease: "<script>", keys: "Up to 30" });
  assert.deepEqual(answers, { duct: "Yes" });
  await enquire(ad.token, { title: "Bulk 3, café", projectType: "f_and_b", scope: "full_fit_out", community: null, areaSqft: null, budgetMaxAed: null, timelineWeeks: null, notes: null, segment: "restaurant", answers, client: { name: "Bulk 3", phone: "0502000003", email: null, company: null } });
  const [lead] = await db.select().from(leads).where(eq(leads.campaignId, ad.id));
  assert.deepEqual([lead.channel, lead.answers], ["instagram", { duct: "Yes" }]);
  assert.equal((await byName("Bulk 3")).status, "lead");
  assert.equal((await svc.listCampaigns(A.owner))[0].perLead, 1_000);
  await svc.switchCampaign(stranger, ad.id, false);
  assert.ok(await enquiryStudio(ad.token));
  await svc.switchCampaign(A.owner, ad.id, false);
  assert.equal(await enquiryStudio(ad.token), null);
});

it("runs the follow-up plan one step at a time, and stops in time", async () => {
  const [cl] = await db.insert(clients).values({ studioId: A.owner.studioId, name: "Plan" }).returning();
  const [lead] = await db.insert(leads).values({ studioId: A.owner.studioId, clientId: cl.id, title: "Plan", projectType: "retail", segment: "shop", ownerId: A.salesperson.userId, stage: "qualified" }).returning();
  const talk = () => db.transaction(async (tx) => { await auto.onContact(tx, lead, A.salesperson.userId); });
  await talk(); await talk();
  let open = await plan(lead.id);
  assert.equal(open.length, 1, "two calls start one plan");
  assert.equal(open[0].dueOn, addDays(today(), PLANS.shop[0].day));
  await db.transaction(async (tx) => { await tx.update(tasks).set({ doneAt: new Date() }).where(eq(tasks.id, open[0].id)); await auto.onTaskDone(tx, open[0]); });
  open = await plan(lead.id);
  assert.deepEqual([open.length, open[0].autoKey, open[0].dueOn], [1, `plan:${lead.id}:1`, addDays(today(), PLANS.shop[1].day - PLANS.shop[0].day)]);
  await db.transaction((tx) => auto.onStage(tx, lead, "survey"));
  assert.equal((await plan(lead.id)).length, 0, "it moved on");
  await svc.savePlan(A.owner, "shop", [{ day: 9, how: "email", say: "B" }, { day: 2, how: "call", say: "A" }]);
  assert.deepEqual((await svc.ownPlans(A.owner.studioId))[0].steps.map((x) => x.say), ["A", "B"]);
  await assert.rejects(svc.savePlan(A.owner, "shop", [{ day: 2, how: "call", say: "A" }, { day: 2, how: "call", say: "B" }]), /same day/);
  await assert.rejects(svc.savePlan(A.salesperson, "shop", null), /role/);
  await svc.savePlan(A.owner, "shop", null);
  assert.equal((await svc.ownPlans(A.owner.studioId)).length, 0);
});

it("sets targets by person, month and kind of customer", async () => {
  const month = today().slice(0, 7);
  const id = A.salesperson.userId;
  await assert.rejects(svc.saveTargets(A.owner, id, month, { wonAed: 100, talks: null, quotes: null }, { shop: 80, restaurant: 30 }), /more than the total/);
  await assert.rejects(svc.saveTargets(A.owner, stranger.userId, month, { wonAed: 1, talks: null, quotes: null }, {}), /sell/);
  await assert.rejects(svc.saveTargets(A.salesperson, id, month, { wonAed: 1, talks: null, quotes: null }, {}), /role/);
  for (const m of ["2026-13", "x", ""]) await assert.rejects(svc.saveTargets(A.owner, id, m, { wonAed: 1, talks: null, quotes: null }, {}), /month/);
  await svc.saveTargets(A.owner, id, month, { wonAed: 500_000, talks: 40, quotes: 5 }, { shop: 200_000, restaurant: 100_000 });
  await db.update(leads).set({ stage: "won", ownerId: id, wonValueAed: 150_000, closedAt: new Date() }).where(eq(leads.title, "Plan"));
  const t = (await svc.targetsOf(A.owner.studioId, month, [id])).get(id)!;
  assert.deepEqual([t.total, t.parts.map((p) => [p.segment, p.doneAed]), t.calls], [{ wonAed: 500_000, talks: 40, quotes: 5 }, [["shop", 150_000], ["restaurant", 0]], 5]);
  assert.equal(await svc.shareTeamTarget(A.owner, month, 1_000_001, "won"), 2);
  const after = await svc.targetsOf(A.owner.studioId, month, [id, second.userId]);
  assert.equal([...after.values()].reduce((s, x) => s + x.total!.wonAed!, 0), 1_000_001, "nothing is lost to rounding");
  assert.ok(after.get(second.userId)!.total!.wonAed! > 0, "someone new gets a share too");
  assert.deepEqual([shareTarget(10_000, [0, 0]), shareTarget(100, [1, 1, 1]).reduce((a, b) => a + b, 0), shareTarget(5, [])], [[5_000, 5_000], 100, []]);
});

it("adds past clients only after their job has rested", async () => {
  const mk = async (name: string, v: Partial<typeof leads.$inferInsert>) => { const [cl] = await db.insert(clients).values({ studioId: A.owner.studioId, name, email: `${name}@example.test` }).returning(); await db.insert(leads).values({ studioId: A.owner.studioId, clientId: cl.id, title: name, projectType: "villa", ownerId: second.userId, ...v }); };
  const old = new Date(Date.now() - 200 * 86_400_000);
  await mk("rested", { stage: "won", closedAt: old, handedOverAt: old, wonValueAed: 5 });
  await mk("fresh", { stage: "lost", closedAt: new Date() });
  await mk("running", { stage: "won", closedAt: old, wonValueAed: 5, handedOverAt: new Date() });
  await mk("open", { stage: "quoted" });
  assert.equal(await svc.addPast(A.owner), 1);
  assert.equal(await svc.addPast(A.owner), 0);
  assert.deepEqual([(await byName("rested")).source, (await byName("rested")).ownerId], ["past", second.userId]);
});

it("counts the funnel honestly", () => {
  const f = funnelOf([L({ stage: "won", wonValueAed: 300_000, closedAt: new Date("2026-01-31") }), L({ stage: "lost", lostStage: "quoted", lostReason: "Price too high" }), L({ stage: "lost", lostStage: "quoted" }), L({ stage: "lost" }), L({ stage: "design", budgetMaxAed: 10 })]);
  assert.deepEqual(f.steps.map((s) => s.n), [5, 4, 4, 4, 3, 1, 1]);
  assert.deepEqual([f.winRate, f.leak, f.days, f.open, f.openAed, f.reasons[0].n], [25, { stage: "quoted", lost: 2 }, 30, 1, 10, 2]);
  assert.equal(funnelOf([]).winRate, null);
  assert.equal(reached({ stage: "lost", lostStage: null }), 0);
  const guess = needFor(1_000_000, funnelOf([]));
  assert.deepEqual([guess.guess, guess.wins, guess.leads], [true, 4, 20]);
  const known = needFor(900_000, funnelOf([...Array(4)].map(() => L({ stage: "won", wonValueAed: 300_000 })).concat([...Array(6)].map(() => L({ stage: "lost", lostStage: "quoted" })))));
  assert.deepEqual([known.guess, known.wins, known.quotes, known.leads], [false, 3, 8, 8]);
  assert.equal(needFor(0, f).leads, 0);
});

it("has questions, a plan and a kind of space for every kind of customer", () => {
  for (const k of SEGMENT_KEYS) {
    assert.ok(QUESTIONS[k].length >= 2 && TYPE_OF[k] && PLANS[k].length >= 3, k);
    assert.equal(new Set(QUESTIONS[k].map((q) => q.key)).size, QUESTIONS[k].length, k);
    assert.ok(PLANS[k].every((s, n) => s.day > (PLANS[k][n - 1]?.day ?? 0)), k);
  }
  assert.equal(FLOW.at(-1), "won");
});
