/** Contract time and retention: notices, the client's answer, and money kept back, to the fils. Against a real database. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, asc, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, jobDelays, jobTerms, leads, memberships, milestones, procurementProjects, siteChanges, studios, tasks, users, type Role } from "@/db/schema";
import { onReduced, sweep } from "@/lib/automation-service";
import { invoicePayment, removePayment, savePayment } from "@/lib/client-money";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import * as site from "@/lib/site-service";
import { daysLost, exposure, halves, heldOf, lasted, monthsLater, noticeBy, USUAL } from "@/lib/terms";
import * as time from "@/lib/terms-service";

const D = today();
const tag = `terms-${Date.now()}`;
const A = {} as Record<Role, Actor>;
let stranger: Actor;
let job: typeof leads.$inferSelect;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const pays = () => db.select().from(clientPayments).where(eq(clientPayments.leadId, job.id)).orderBy(asc(clientPayments.position));
const delays = () => db.select().from(jobDelays).where(eq(jobDelays.leadId, job.id)).orderBy(asc(jobDelays.no));
const sum = (rows: { netFils: number }[]) => rows.reduce((n, r) => n + r.netFils, 0);
const end = async () => (await db.select().from(milestones).where(eq(milestones.leadId, job.id)).orderBy(asc(milestones.dueOn))).at(-1)!.dueOn;
const terms = async () => (await db.select().from(jobTerms).where(eq(jobTerms.leadId, job.id)))[0];
const access = { cause: "access" as const, what: "No lift for materials", startedOn: addDays(D, -25), endedOn: null };
const openTasks = (key: string) => db.select().from(tasks).where(and(eq(tasks.leadId, job.id), isNull(tasks.doneAt), like(tasks.autoKey, `${key}:%`)));

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A`, trn: "100000000000003" }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "sales_manager", "salesperson", "surveyor", "project_manager", "accountant", "partner"] as Role[]) A[role] = await person(role, s.id);
  stranger = await person("owner", t.id, "stranger");
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  [job] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", ownerId: A.salesperson.userId, wonValueAed: 100_001, closedAt: new Date() }).returning();
  await db.insert(procurementProjects).values({ studioId: s.id, leadId: job.id, budgetFils: 50_000_00 });
  await db.insert(milestones).values([
    { studioId: s.id, leadId: job.id, name: "Joinery", startOn: addDays(D, -4), dueOn: addDays(D, 10), progress: 20 },
    { studioId: s.id, leadId: job.id, name: "Handover", startOn: addDays(D, 11), dueOn: addDays(D, 30) },
  ]);
  for (const [name, aed] of [["Deposit", 40_000], ["Joinery", 40_000], ["Handover", 20_001]] as const) await savePayment(A.accountant, job.id, null, { name, netFils: aed * 100, vatPct: 5, dueOn: addDays(D, 5) });
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [...Object.values(A), stranger].map((a) => a.userId)));
  await db.$client.end();
});

it("counts days, months and penalties", () => {
  const s = (startedOn: string, endedOn: string | null) => ({ startedOn, endedOn });
  assert.equal(lasted(s("2026-01-01", "2026-01-01"), "2026-02-01"), 1);
  assert.equal(lasted(s("2026-01-01", null), "2026-01-01"), 1);
  assert.equal(lasted(s("2026-01-01", null), "2026-01-11"), 10);
  assert.equal(noticeBy({ startedOn: "2026-01-01" }, 28), "2026-01-29");
  // Two things on the same days, one inside the other, and one apart.
  assert.equal(daysLost([s("2026-01-01", "2026-01-10"), s("2026-01-03", "2026-01-05"), s("2026-01-08", "2026-01-12"), s("2026-01-20", "2026-01-21")], "2026-02-01"), 14);
  assert.equal(monthsLater("2026-01-31", 1), "2026-02-28");
  assert.equal(monthsLater("2027-03-15", 12), "2028-03-15");
  assert.equal(monthsLater("2028-02-29", 12), "2029-02-28");
  assert.equal(monthsLater("2026-11-30", 3), "2027-02-28");
  assert.equal(monthsLater("2026-05-05", 0), "2026-05-05");
  assert.equal(heldOf(20_001_00, 1000), 2_000_10);
  assert.deepEqual(halves(5), [2, 3]);
  const t = { ...USUAL, finishOn: "2026-03-01", penaltyFils: 500_00 };
  assert.deepEqual(exposure(t, "2026-02-20", 0, 100_000_00), { heading: "2026-02-20", late: 0, penaltyFils: 0 });
  assert.deepEqual(exposure(t, "2026-03-05", 2, 100_000_00), { heading: "2026-03-07", late: 6, penaltyFils: 3_000_00 });
  assert.equal(exposure(t, "2026-12-01", 0, 100_000_00)!.penaltyFils, 10_000_00);
  assert.equal(exposure(USUAL, "2026-12-01", 0, 1), null);
});

it("takes the retention out of what isn't invoiced yet, and nothing gets lost", async () => {
  await assert.rejects(time.saveRetention(A.project_manager, job.id, { retentionBps: 1000, defectsMonths: 12 }), /role/);
  await assert.rejects(time.saveRetention(stranger, job.id, { retentionBps: 1000, defectsMonths: 12 }), /not found/i);
  const [deposit] = await pays();
  await invoicePayment(A.accountant, deposit.id);
  await time.saveRetention(A.accountant, job.id, { retentionBps: 1000, defectsMonths: 12 });
  let p = await pays();
  assert.equal(sum(p), 100_001_00);
  assert.deepEqual(p.map((x) => [x.netFils, x.vatFils, x.heldFils, x.hold]), [[40_000_00, 2_000_00, 0, null], [36_000_00, 1_800_00, 4_000_00, null], [18_000_90, 900_05, 2_000_10, null], [3_000_05, 150_00, 0, 1], [3_000_05, 150_00, 0, 2]]);
  // Again, another share, and none: always the same whole.
  for (const bps of [1000, 500, 333, 0, 1000]) {
    await time.saveRetention(A.accountant, job.id, { retentionBps: bps, defectsMonths: 12 });
    p = await pays();
    assert.equal(sum(p), 100_001_00, `${bps}`);
    assert.equal(p.length, bps ? 5 : 3);
  }
  const [one, two] = p.filter((x) => x.hold);
  assert.equal(one.dueOn, addDays(D, 30));
  assert.equal(two.dueOn, monthsLater(addDays(D, 30), 12));
});

it("keeps the retention right when a stage or the contract changes", async () => {
  const [, joinery, , held] = await pays();
  await assert.rejects(savePayment(A.accountant, job.id, held.id, { name: "x", netFils: 1, vatPct: 5, dueOn: D }), /worked out/);
  await assert.rejects(removePayment(A.accountant, held.id), /worked out/);
  await savePayment(A.accountant, job.id, joinery.id, { name: "Joinery", netFils: 30_000_00, vatPct: 5, dueOn: joinery.dueOn });
  assert.equal(sum(await pays()), 90_001_00);
  await savePayment(A.accountant, job.id, joinery.id, { name: "Joinery", netFils: 40_000_00, vatPct: 5, dueOn: joinery.dueOn });
  assert.equal(sum(await pays()), 100_001_00);
  await savePayment(A.accountant, job.id, null, { name: "Extra", netFils: 1_000_00, vatPct: 5, dueOn: D });
  let p = await pays();
  assert.equal(sum(p), 101_001_00);
  assert.deepEqual(p.map((x) => x.hold), [null, null, null, null, 1, 2]);
  await db.transaction((tx) => onReduced(tx, job, 1_000_00, "Less"));
  p = await pays();
  assert.equal(sum(p), 100_001_00);
  assert.equal(p.length, 5);
  await db.transaction((tx) => onReduced(tx, job, 25_000_00, "Less"));
  p = await pays();
  assert.equal(sum(p), 75_001_00);
  await savePayment(A.accountant, job.id, null, { name: "Handover", netFils: 25_000_00, vatPct: 5, dueOn: D });
  assert.equal(sum(await pays()), 100_001_00);
  // The kept money can't be asked for while the job is running.
  await assert.rejects(invoicePayment(A.accountant, (await pays()).find((x) => x.hold === 1)!.id), /handover/);
});

it("records a delay from the site report once, however often it is written", async () => {
  await time.saveTime(A.project_manager, job.id, { finishOn: addDays(D, 30), noticeDays: 28, penaltyFils: 500_00, penaltyCapPct: 10 });
  assert.equal((await terms()).retentionBps, 1000, "the retention stays");
  const r = { crew: {}, done: "Little", heldUp: "No lift for materials", shared: false, photos: [], cause: "access" as const };
  await Promise.all([site.saveReport(A.surveyor, job.id, { ...r, day: addDays(D, -1) }), site.saveReport(A.surveyor, job.id, { ...r, day: D })]);
  await site.saveReport(A.surveyor, job.id, { ...r, day: addDays(D, -3) });
  const rows = await delays();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].startedOn, addDays(D, -3));
  await assert.rejects(time.saveDelay(A.surveyor, rows[0].id, { ...access, startedOn: addDays(D, 1) }), /have been/);
  await assert.rejects(time.saveDelay(A.surveyor, rows[0].id, { ...access, endedOn: addDays(D, -26) }), /before it started/);
  await assert.rejects(time.saveDelay(A.salesperson, rows[0].id, access), /role/);
  await assert.rejects(time.saveDelay(stranger, rows[0].id, access), /not found/i);
  await time.saveDelay(A.surveyor, rows[0].id, access);
});

it("warns before the time for a notice runs out, and only about what isn't ours", async () => {
  await time.addDelay(A.surveyor, job.id, { cause: "crew", what: "Two painters ill", startedOn: addDays(D, -27), endedOn: null });
  await sweep(job.studioId);
  await sweep(job.studioId);
  const list = await openTasks("notice");
  assert.equal(list.length, 1);
  assert.equal(list[0].assigneeId, A.project_manager.userId);
  assert.equal(list[0].dueOn, addDays(D, 3));
  assert.equal((await time.noticesDue(job.studioId)).length, 1);
});

it("shows the client only what was sent, and moves the contract when they agree", async () => {
  const [d, own] = await delays();
  assert.equal((await time.noticesByJob(job.id)).length, 0);
  assert.equal(await time.noticeByToken(job.jobToken, d.id), null);
  await assert.rejects(time.sendNotice(A.surveyor, d.id, 10), /role/);
  await assert.rejects(time.sendNotice(A.project_manager, own.id, 10), /ours/);
  await time.sendNotice(A.project_manager, d.id, 10);
  assert.equal((await openTasks("notice")).length, 0);
  const seen = await time.noticesByJob(job.id);
  assert.equal(seen.length, 1);
  assert.equal(JSON.stringify(seen).includes("painters"), false);
  const letter = await time.noticeByToken(job.jobToken, d.id);
  assert.equal(letter!.wanted, addDays(D, 40));
  const stale = seen[0].sentAt.getTime();
  await new Promise((r) => setTimeout(r, 5));
  await time.sendNotice(A.project_manager, d.id, 12);
  const answer = (sentAt: number, accept = true) => time.answerNotice(job.jobToken, d.id, { accept, name: "Noor", note: null, sentAt });
  await assert.rejects(answer(stale), /reload/);
  const now = (await time.noticesByJob(job.id))[0];
  await answer(now.sentAt.getTime(), false);
  assert.equal((await openTasks("discuss")).length, 1);
  await time.sendNotice(A.project_manager, d.id, 8);
  const before = await end();
  const last = (await time.noticesByJob(job.id))[0].sentAt.getTime();
  // Pressed twice: the days are given once.
  const twice = await Promise.allSettled([answer(last), answer(last)]);
  assert.equal(twice.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(await end(), before, "the plan stays, only the contract moves");
  assert.equal((await delays())[0].endedOn, D);
  assert.equal((await terms()).finishOn, addDays(D, 38));
  assert.equal((await pays()).find((x) => x.hold === 1)!.dueOn, before);
  assert.equal((await delays())[0].noticeOn, D);
  await assert.rejects(time.sendNotice(A.project_manager, d.id, 9), /agreed/);
  await assert.rejects(time.dropDelay(A.project_manager, d.id), /agreed/);
});

it("notes what waits too long by itself, and ends it when it is answered", async () => {
  await site.saveChange(A.project_manager, job.id, null, { title: "Sockets", reason: null, netFils: 0, costFils: 0, extraDays: 2 });
  const [c] = await db.select().from(siteChanges).where(eq(siteChanges.leadId, job.id));
  await site.sendChange(A.project_manager, c.id);
  await sweep(job.studioId);
  assert.equal((await delays()).length, 2);
  const sentAt = new Date(Date.now() - 10 * 86_400_000);
  await db.update(siteChanges).set({ sentAt }).where(eq(siteChanges.id, c.id));
  await sweep(job.studioId);
  await sweep(job.studioId);
  let auto = (await delays()).filter((d) => d.autoKey);
  assert.equal(auto.length, 1);
  assert.equal(auto[0].cause, "decision");
  assert.equal(auto[0].startedOn, addDays(today(sentAt), 7));
  assert.equal(auto[0].endedOn, null);
  const finish = (await terms()).finishOn!;
  await site.answerChange(job.jobToken, c.id, { accept: true, name: "Noor", note: null, sentAt: sentAt.getTime() });
  assert.equal((await terms()).finishOn, addDays(finish, 2));
  await sweep(job.studioId);
  auto = (await delays()).filter((d) => d.autoKey);
  assert.equal(auto[0].endedOn, D);
});

it("gives the retention back in two halves after the handover", async () => {
  await db.update(milestones).set({ progress: 100 }).where(eq(milestones.leadId, job.id));
  await site.acceptHandover(job.jobToken, "Noor");
  let [one, two] = (await pays()).filter((x) => x.hold);
  assert.deepEqual([one.dueOn, two.dueOn], [D, monthsLater(D, 12)]);
  await assert.rejects(invoicePayment(A.accountant, two.id), /defects period/);
  await invoicePayment(A.accountant, one.id);
  await assert.rejects(time.saveRetention(A.accountant, job.id, { retentionBps: 500, defectsMonths: 12 }), /already invoiced/);
  const open = (await pays()).find((x) => x.heldFils && !x.invoicedOn)!;
  await assert.rejects(removePayment(A.accountant, open.id), /already invoiced/);
  // A shorter period only moves the day of the second half.
  await time.saveRetention(A.accountant, job.id, { retentionBps: 1000, defectsMonths: 0 });
  [one, two] = (await pays()).filter((x) => x.hold);
  assert.equal(two.dueOn, D);
  await sweep(job.studioId);
  const walk = await db.select().from(tasks).where(and(eq(tasks.leadId, job.id), like(tasks.autoKey, `retention:${two.id}`)));
  assert.equal(walk.length, 1);
  await invoicePayment(A.accountant, two.id);
  assert.equal(sum(await pays()), 100_001_00);
  assert.ok((await site.jobByToken(job.jobToken))!.careUntil === null);
});
