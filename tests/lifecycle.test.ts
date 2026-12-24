/** The whole life of a customer: steps, decision day, handover to the team, reviews, friends, partners, rewards, commission and forecast. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { allies, clientPayments, clientReviews, leads, memberships, rewards, studioSettings, studios, tasks, users, type Role } from "@/db/schema";
import { looksAfter, rewardFor } from "@/lib/allies";
import * as ally from "@/lib/ally-service";
import * as auto from "@/lib/automation-service";
import { addLead, enquire, enquiryStudio } from "@/lib/lead-service";
import { checksFor, closesOn, commission, forecast, leftBehind, phaseOf, type Deal, type Facts } from "@/lib/lifecycle";
import * as life from "@/lib/lifecycle-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { sellers } from "@/lib/team-data";

const tag = `lifecycle-${Date.now()}`;
const A = {} as Record<Role, Actor>;
let second: Actor, stranger: Actor, page: string;
const D = today();
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const ask = (name: string, phone: string) => ({ projectType: "villa" as const, segment: null, scope: "full_fit_out" as const, community: "Dubai Marina", areaSqft: 1000, budgetMaxAed: 100_000, timelineWeeks: null, notes: null, title: `${name}, Marina`, client: { name, phone, email: null, company: null } });
const make = (name: string, phone: string, ownerId = A.salesperson.userId) => db.transaction((tx) => addLead(tx, A.owner.studioId, { ...ask(name, phone), building: null, budgetMinAed: null, source: "self", channel: "website", partnerUserId: null }, { userId: null, ownerId, log: "x" }));
const leadBy = async (visitToken: string) => (await db.select().from(leads).where(eq(leads.visitToken, visitToken)))[0];
const row = async (id: string) => (await db.select().from(leads).where(eq(leads.id, id)))[0];
const win = async (id: string, netFils: number) => { await db.update(leads).set({ stage: "won", closedAt: new Date(), wonValueAed: netFils / 100 }).where(eq(leads.id, id)); await db.transaction(async (tx) => auto.onWon(tx, (await tx.select().from(leads).where(eq(leads.id, id)))[0], { netFils, vatPct: 5, terms: null, extra: null })); };
const open = (key: string) => db.select().from(tasks).where(and(eq(tasks.studioId, A.owner.studioId), like(tasks.autoKey, key), isNull(tasks.doneAt)));
const partner = (v: Partial<ally.AllyInput> = {}): ally.AllyInput => ({ kind: "building", name: "Tower Co", person: null, phone: null, email: null, places: ["Dubai Marina"], status: "active", rewardBps: 0, rewardAed: 0, listedUntil: null, ownerId: A.salesperson.userId, nextOn: null, note: null, ...v });

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A` }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "sales_manager", "salesperson", "designer", "project_manager", "accountant", "surveyor"] as Role[]) A[role] = await person(role, s.id);
  second = await person("salesperson", s.id, "second");
  stranger = await person("owner", t.id, "stranger");
  page = `page-${tag}-abcdefgh`;
  await db.insert(studioSettings).values({ studioId: s.id, enquiryToken: page });
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [...Object.values(A), second, stranger].map((a) => a.userId)));
  await db.$client.end();
});

const F: Facts = { stage: "new", phone: true, email: false, called: false, budget: false, size: false, answered: 0, questions: 3, visitAt: null, closeOn: null, survey: null, design: null, quote: null, waiting: false, handover: false, payments: { all: 0, paid: 0 }, steps: 0, handedOver: false, review: null, friends: 0 };
it("knows the step and what is missing, without blocking anyone", () => {
  assert.equal(phaseOf(F), 0);
  assert.deepEqual(checksFor(0, F).map((c) => c.done), [false, false]);
  assert.equal(phaseOf({ stage: "won", handedOver: false }), 6);
  assert.equal(phaseOf({ stage: "won", handedOver: true }), 7);
  assert.deepEqual(leftBehind({ ...F, stage: "quoted" }).map((c) => c.text), ["Know the budget", "Finish the survey"]);
  assert.deepEqual(leftBehind({ ...F, stage: "lost" }), []);
  assert.equal(checksFor(7, F)[1].done, false, "no payments is not the same as all paid");
});
it("forecasts by the client's day, and doesn't pretend that a missed day is still ahead", () => {
  const d = (v: Partial<Deal>): Deal => ({ id: "x", title: "x", ownerId: null, stage: "quoted", stageAt: new Date("2026-03-01"), valueAed: 1000, chance: 50, closeOn: null, ...v });
  assert.deepEqual(closesOn(d({ closeOn: "2026-03-02" }), "2026-03-10"), { day: "2026-03-10", known: true, late: true });
  assert.equal(closesOn(d({ stageAt: new Date("2025-01-01") }), "2026-03-20").day, "2026-04-03");
  const f = forecast([d({ closeOn: "2026-12-31", chance: 80 }), d({ closeOn: "2027-01-01" }), d({ closeOn: "2027-06-01" }), d({ closeOn: "2026-12-01" })], "2026-12-15");
  assert.deepEqual(f.months.map((m) => [m.month, m.best, m.likely, m.sure]), [["2026-12", 2000, 1300, 1000], ["2027-01", 1000, 500, 0], ["2027-02", 0, 0, 0]]);
  assert.equal(f.later.best, 1000);
  assert.equal(f.late.length, 1);
});
it("recognises buildings by whole words, in any spelling of case and dashes", () => {
  assert.ok(looksAfter(["dubai marina"], null, "Dubai-Marina"));
  assert.ok(looksAfter(["Marina"], "Marina Gate 2", null));
  assert.ok(!looksAfter(["Marina"], "Marinara House", "JLT"));
  assert.ok(!looksAfter(["", "JV"], "JV", null), "too short to mean anything");
  assert.ok(looksAfter(["مرسى دبي"], "مرسى دبي", null));
  assert.equal(rewardFor({ rewardBps: 150, rewardAed: 500 }, 10_000_01), 15_000 + 50_000);
});

it("keeps the decision day, its reminder and the lead together", async () => {
  const l = await make("Dana", "0501000001");
  await assert.rejects(life.setCloseOn(second, l.id, addDays(D, 5)), /can't change/);
  await assert.rejects(life.setCloseOn(stranger, l.id, addDays(D, 5)), /not found/);
  await assert.rejects(life.setCloseOn(A.salesperson, l.id, addDays(D, -1)), /from today/);
  await life.setCloseOn(A.salesperson, l.id, addDays(D, 5));
  await life.setCloseOn(A.salesperson, l.id, addDays(D, 9));
  const t = await open(`decides:${l.id}`);
  assert.deepEqual(t.map((x) => x.dueOn), [addDays(D, 9)]);
  await life.setCloseOn(A.salesperson, l.id, null);
  assert.equal((await open(`decides:${l.id}`)).length, 0);
  await life.setCloseOn(A.salesperson, l.id, addDays(D, 3));
  await db.transaction(async (tx) => auto.onStage(tx, l, "lost"));
  assert.equal((await open(`decides:${l.id}`)).length, 0, "a lost lead has no decision day");
  const f = await life.forecastOf(second);
  assert.ok(![...f.months.flatMap((m) => m.deals), ...f.later.deals].some((d) => d.id === l.id), "a salesperson sees only their own");
  await assert.rejects(life.forecastOf(A.designer), /can't do that/);
});

it("hands a won job to the team once, in the salesperson's words", async () => {
  const l = await make("Hana", "0501000002");
  await assert.rejects(life.saveHandover(A.salesperson, l.id, { promised: "x" }), /won/);
  await win(l.id, 5_000_000);
  assert.equal((await open(`won:${l.id}:handover`))[0].assigneeId, A.salesperson.userId);
  await assert.rejects(life.saveHandover(A.salesperson, l.id, { matters: "Quiet" }), /promised/);
  await life.saveHandover(A.salesperson, l.id, { promised: "Ready before Eid", worry: "  " });
  assert.equal((await open(`won:${l.id}:handover`)).length, 0);
  const said = (await row(l.id)).handover!;
  assert.deepEqual([said.promised, said.worry, said.by], ["Ready before Eid", undefined, "salesperson"]);
});

it("takes one review after the handover, and calls unhappy clients the same day", async () => {
  const l = await make("Rami", "0501000003");
  const say = (stars: number) => life.review(l.jobToken, { stars, body: "Late and noisy", name: "Rami", mayShow: false });
  await assert.rejects(say(2), /no longer/);
  await win(l.id, 1_000_000);
  await assert.rejects(say(2), /after the handover/);
  await db.update(leads).set({ handedOverAt: new Date() }).where(eq(leads.id, l.id));
  const both = await Promise.allSettled([say(2), say(5)]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1, "two taps are one review");
  await db.update(clientReviews).set({ stars: 2 }).where(eq(clientReviews.leadId, l.id));
  if (both[0].status === "fulfilled") {
    const [t] = await open(`unhappy:${l.id}`);
    assert.equal(t.dueOn, D);
    assert.ok([A.owner.userId, A.sales_manager.userId].includes(t.assigneeId!));
  }
  await assert.rejects(life.reviewsOf(A.salesperson), /can't do that/);
  assert.equal((await life.reviewsOf(stranger)).length, 0);
});

it("follows a friend from the link to the reward, and pays nobody for themselves", async () => {
  await ally.saveProgramme(A.owner, { rewardAed: 1_000, gift: "A free picture" });
  await assert.rejects(ally.saveProgramme(A.sales_manager.role === "sales_manager" ? A.salesperson : A.owner, { rewardAed: 9, gift: null }), /can't do that/);
  const happy = await make("Lina", "0501000004", second.userId);
  await win(happy.id, 2_000_000);
  await db.update(leads).set({ handedOverAt: new Date() }).where(eq(leads.id, happy.id));
  await life.review(happy.jobToken, { stars: 5, body: null, name: "Lina", mayShow: true });
  const said = (await life.reviewOf(happy.id))!;
  assert.match(said.friendPath!, /^\/enquire\/.+\?from=/);
  const friend = await leadBy(await enquire(page, { ...ask("Friend", "0501000005"), friend: said.token }));
  assert.deepEqual([friend.referredById, friend.channel, friend.ownerId], [happy.id, "referral", second.userId]);
  const self = await leadBy(await enquire(page, { ...ask("Lina again", "+971 50 100 0004"), friend: said.token }));
  assert.equal(self.referredById, null, "using your own link isn't a referral");
  const junk = await leadBy(await enquire(page, { ...ask("Junk", "0501000006"), friend: "not-a-token" }));
  assert.equal(junk.referredById, null);
  await win(friend.id, 3_000_000);
  await win(friend.id, 3_000_000);
  const [r] = await db.select().from(rewards).where(eq(rewards.leadId, friend.id));
  assert.deepEqual([r.toName, r.amountFils, r.friendId], ["Lina", 100_000, happy.id]);
  const [listed] = (await ally.listRewards(A.accountant)).filter((x) => x.r.leadId === friend.id);
  assert.equal(listed.ready, false, "the friend hasn't paid yet");
  const [pay] = await db.select().from(clientPayments).where(eq(clientPayments.leadId, friend.id)).limit(1);
  await db.update(clientPayments).set({ paidOn: D }).where(eq(clientPayments.id, pay.id));
  assert.equal((await ally.listRewards(A.accountant)).find((x) => x.r.leadId === friend.id)!.ready, true);
  await assert.rejects(ally.payReward(A.sales_manager, friend.id, { paidOn: D, ref: "" }), /accountant/);
  await assert.rejects(ally.payReward(stranger, friend.id, { paidOn: D, ref: "" }), /gone/);
  await assert.rejects(ally.payReward(A.accountant, friend.id, { paidOn: addDays(D, 1), ref: "" }), /future/);
  await ally.payReward(A.accountant, friend.id, { paidOn: D, ref: "T1" });
  await assert.rejects(ally.payReward(A.accountant, friend.id, { paidOn: D, ref: "T2" }), /paid already/);
});

it("runs partners: their page, their diary, their reward, and who may change it", async () => {
  await assert.rejects(ally.saveAlly(A.salesperson, null, partner({ rewardAed: 100 })), /manager/);
  await assert.rejects(ally.saveAlly(A.designer, null, partner()), /can't do that/);
  await assert.rejects(ally.saveAlly(A.owner, null, partner({ ownerId: stranger.userId })), /from sales/);
  const id = await ally.saveAlly(A.owner, null, partner({ rewardBps: 200, nextOn: D, listedUntil: addDays(D, 30) }));
  await assert.rejects(ally.saveAlly(second, id, partner()), /not found/);
  await assert.rejects(ally.saveAlly(stranger, id, partner({ ownerId: null })), /not found/);
  await ally.saveAlly(A.salesperson, id, partner({ rewardBps: 0, nextOn: D, listedUntil: addDays(D, 30), person: "Omar" }));
  const [a] = await db.select().from(allies).where(eq(allies.id, id));
  assert.deepEqual([a.rewardBps, a.person], [200, "Omar"], "the salesperson can't change the reward");

  assert.equal(await ally.startPlay(A.salesperson, id), 4);
  await assert.rejects(ally.startPlay(A.salesperson, id), /already/);
  await auto.sweep(A.owner.studioId);
  await auto.sweep(A.owner.studioId);
  assert.equal((await open(`ally:${id}:%`)).length, 2, "one call and one renewal, however often it runs");

  const l = await leadBy(await enquire(a.token, ask("Tenant", "0501000007")));
  assert.deepEqual([l.allyId, l.building, l.channel], [id, "Dubai Marina", "referral"]);
  await win(l.id, 10_000_000);
  const [r] = await db.select().from(rewards).where(eq(rewards.leadId, l.id));
  assert.deepEqual([r.toName, r.amountFils], ["Tower Co", 200_000]);
  const mine = (await ally.listAllies(A.salesperson)).find((x) => x.id === id)!;
  assert.deepEqual([mine.leads, mine.won, mine.wonAed, mine.begun], [1, 1, 100_000, true]);
  assert.equal((await ally.listAllies(second)).length, 0);
  // Cancelled before anything was paid: nothing is owed.
  await db.transaction(async (tx) => auto.onStage(tx, l, "lost"));
  assert.equal((await db.select().from(rewards).where(eq(rewards.leadId, l.id))).length, 0);

  const by = await make("Walk in", "0501000008");
  assert.equal((await ally.alliesFor(A.owner.studioId, by)).length, 1, "the building is recognised");
  await ally.setSender(A.salesperson, by.id, id);
  await assert.rejects(ally.setSender(second, by.id, null), /can't change/);
  await win(by.id, 1_000_000);
  await assert.rejects(ally.setSender(A.salesperson, by.id, null), /closed/);

  await ally.saveAlly(A.owner, id, partner({ status: "paused" }));
  assert.equal(await enquiryStudio(a.token), null, "a paused partner's page is closed");
  assert.equal((await open(`ally:${id}:%`)).length, 0);
});

it("counts commission on what clients paid, not on what they signed", async () => {
  await assert.rejects(life.setCommission(A.salesperson, A.salesperson.userId, 100), /can't do that/);
  await assert.rejects(life.setCommission(A.owner, A.salesperson.userId, 2_001), /20%/);
  await assert.rejects(life.setCommission(stranger, second.userId, 100), /not found/);
  await life.setCommission(A.owner, second.userId, 250);
  const [me] = await sellers(A.owner.studioId, second.userId);
  const paid = await db.select({ net: clientPayments.netFils }).from(clientPayments).innerJoin(leads, eq(leads.id, clientPayments.leadId)).where(and(eq(leads.ownerId, second.userId), eq(clientPayments.paidOn, D)));
  assert.ok(paid.length > 0);
  assert.equal(me.earnedFils, commission(paid.reduce((s, p) => s + p.net, 0), 250));
  assert.ok(me.comingFils > me.earnedFils);
});

it("calls past clients at the right time, once, and not for old ground", async () => {
  const l = await make("Old friend", "0501000009");
  await win(l.id, 1_000_000);
  const at = async (days: number) => { await db.update(leads).set({ handedOverAt: new Date(Date.now() - days * 86_400_000) }).where(eq(leads.id, l.id)); await auto.sweep(A.owner.studioId); return (await open(`care:${l.id}:%`)).map((t) => t.autoKey!.split(":")[2]); };
  assert.deepEqual(await at(5), []);
  assert.deepEqual(await at(100), [], "moving in was long ago");
  assert.deepEqual(await at(31), ["0"]);
  assert.deepEqual(await at(33), ["0"]);
  assert.deepEqual((await at(185)).sort(), ["0", "1"]);
});
