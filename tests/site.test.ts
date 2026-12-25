/** One job on site from the first report to the handover, with the usual trouble on the way. Against a real database. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, leads, memberships, milestones, notifications, procurementProjects, siteChanges, sitePhotos, siteReports, snags, studios, tasks, users, type Role } from "@/db/schema";
import { sweep } from "@/lib/automation-service";
import { addDays, today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { canWrite, changeMargin, crewText, headcount } from "@/lib/site";
import * as site from "@/lib/site-service";

const D = today();
const tag = `site-${Date.now()}`;
const jpg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
const A = {} as Record<Role, Actor>;
let stranger: Actor;
let other: Actor;
let job: typeof leads.$inferSelect;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const report = (v: Partial<site.ReportInput> = {}): site.ReportInput => ({ day: D, crew: { painting: 3 }, done: "First coat", heldUp: null, shared: true, photos: [], ...v });
const change = (v: Partial<site.ChangeInput> = {}): site.ChangeInput => ({ title: "Two sockets", reason: null, netFils: 1_500_00, costFils: 900_00, extraDays: 0, ...v });
const fresh = async () => (await db.select().from(leads).where(eq(leads.id, job.id)))[0];
const changes = () => db.select().from(siteChanges).where(eq(siteChanges.leadId, job.id)).orderBy(siteChanges.no);
const list = () => db.select().from(snags).where(eq(snags.leadId, job.id)).orderBy(snags.no);
const openTasks = (key: string) => db.select().from(tasks).where(and(eq(tasks.leadId, job.id), isNull(tasks.doneAt), like(tasks.autoKey, `${key}:%`)));
const told = async (who: Actor, title: RegExp) => (await db.select().from(notifications).where(eq(notifications.userId, who.userId))).some((n) => title.test(n.title));
const snag = { place: "Kitchen", title: "Loose handle", trade: null, assigneeId: null, dueOn: null };

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A`, minMarginPct: 20, trn: "100000000000003" }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "sales_manager", "salesperson", "surveyor", "project_manager", "accountant", "designer", "partner"] as Role[]) A[role] = await person(role, s.id);
  other = await person("salesperson", s.id, "second");
  stranger = await person("owner", t.id, "stranger");
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  [job] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", ownerId: A.salesperson.userId, wonValueAed: 100_000, closedAt: new Date() }).returning();
  await db.insert(procurementProjects).values({ studioId: s.id, leadId: job.id, budgetFils: 50_000_00, handoverDate: addDays(D, 30) });
  await db.insert(milestones).values([
    { studioId: s.id, leadId: job.id, name: "Drawings and approvals", startOn: addDays(D, -20), dueOn: addDays(D, -10), progress: 90 },
    { studioId: s.id, leadId: job.id, name: "Joinery", startOn: addDays(D, -4), dueOn: addDays(D, 10), progress: 20 },
    { studioId: s.id, leadId: job.id, name: "Handover", startOn: addDays(D, 11), dueOn: addDays(D, 30) },
  ]);
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [...Object.values(A), other, stranger].map((a) => a.userId)));
  await db.$client.end();
});

it("counts people and margins", () => {
  assert.equal(headcount({ painting: 3, helpers: 2 }), 5);
  assert.equal(crewText({ helpers: 2, painting: 3 }), "Painting 3, Helpers 2");
  assert.deepEqual([changeMargin(100, 75), changeMargin(0, 10), changeMargin(100, 150)], [25, null, -50]);
  assert.deepEqual([canWrite(D, D), canWrite(addDays(D, 1), D), canWrite(addDays(D, -7), D), canWrite(addDays(D, -8), D)], [true, false, true, false]);
});

it("asks for a report when the site has gone quiet, and stops asking once it is written", async () => {
  await sweep(job.studioId);
  await sweep(job.studioId);
  const [t, more] = await openTasks("report");
  assert.equal(t.assigneeId, A.project_manager.userId);
  assert.equal(more, undefined);
  await site.saveReport(A.surveyor, job.id, report({ heldUp: "No gate pass", photos: [jpg, jpg] }));
  assert.equal((await openTasks("report")).length, 0);
  assert.ok(await told(A.owner, /Held up on site/));
  await sweep(job.studioId);
  assert.equal((await openTasks("report")).length, 0);
});

it("keeps one report a day, whoever saves it, even at the same moment", async () => {
  await Promise.all([site.saveReport(A.surveyor, job.id, report({ done: "One" })), site.saveReport(A.project_manager, job.id, report({ done: "Two", photos: [jpg] })), site.saveReport(A.surveyor, job.id, report({ done: "Three" }))]);
  assert.equal((await db.select().from(siteReports).where(eq(siteReports.leadId, job.id))).length, 1);
  assert.equal((await db.select({ id: sitePhotos.id }).from(sitePhotos).where(eq(sitePhotos.leadId, job.id))).length, 3, "photos add up");
});

it("refuses reports and photos that make no sense", async () => {
  await assert.rejects(site.saveReport(A.surveyor, job.id, report({ day: addDays(D, 1) })), /today and the seven days/);
  await assert.rejects(site.saveReport(A.surveyor, job.id, report({ day: addDays(D, -8) })), /today and the seven days/);
  await assert.rejects(site.saveReport(A.surveyor, job.id, report({ day: addDays(D, -1), photos: [Buffer.from("<svg/>")] })), /JPG, PNG or WebP/);
  await assert.rejects(site.saveReport(A.surveyor, job.id, report({ day: addDays(D, -1), photos: Array(7).fill(jpg) })), /up to 6/);
  assert.equal((await db.select().from(siteReports).where(eq(siteReports.leadId, job.id))).length, 1, "a refused photo leaves no half report");
  await assert.rejects(site.saveReport(A.salesperson, job.id, report()), /role can't/);
  await assert.rejects(site.saveReport(stranger, job.id, report()), /not found/);
});

it("takes a snag from found, to fixed, sent back, fixed and closed", async () => {
  await site.addSnag(A.designer, job.id, { ...snag, assigneeId: A.surveyor.userId, dueOn: addDays(D, -1) }, [jpg]);
  assert.ok(await told(A.surveyor, /To fix: Loose handle/));
  await sweep(job.studioId);
  assert.equal((await openTasks("snag"))[0].assigneeId, A.surveyor.userId);
  const [s] = await list();
  const say = (note: string | null = null) => ({ note, photos: [] });
  await assert.rejects(site.moveSnag(A.project_manager, s.id, "closed", say()), /already changed/, "not before it is fixed");
  const form = { id: randomUUID(), at: new Date() };
  for (let n = 0; n < 2; n++) await site.moveSnag(A.surveyor, s.id, "fixed", { note: null, photos: [jpg] }, form);
  assert.equal((await openTasks("snag")).length, 0);
  await assert.rejects(site.moveSnag(A.surveyor, s.id, "closed", say()), /role can't/, "nobody checks their own work");
  await assert.rejects(site.moveSnag(A.project_manager, s.id, "open", say()), /what still has to be done/);
  await site.moveSnag(A.project_manager, s.id, "open", say("Still loose"));
  assert.ok(await told(A.surveyor, /Not finished yet/));
  await site.moveSnag(A.surveyor, s.id, "fixed", say());
  const both = await Promise.allSettled([site.moveSnag(A.project_manager, s.id, "closed", say()), site.moveSnag(A.owner, s.id, "open", say("No"))]);
  assert.equal(both.filter((r) => r.status === "fulfilled").length, 1, "two people deciding at once: one wins");
  if ((await list())[0].status !== "closed") {
    await site.moveSnag(A.surveyor, s.id, "fixed", say());
    await site.moveSnag(A.project_manager, s.id, "closed", say());
  }
  const [p] = await db.select({ id: sitePhotos.id }).from(sitePhotos).where(eq(sitePhotos.snagId, s.id));
  await assert.rejects(site.removePhoto(A.surveyor, p.id), /closed/);
});

it("numbers snags without gaps or doubles when many arrive together", async () => {
  await Promise.all(Array.from({ length: 8 }, (_, n) => (n % 2 ? site.clientSnag(job.jobToken, { name: "Noor", place: "Hall", title: `Mark ${n}` }, []) : site.addSnag(A.surveyor, job.id, snag, []))));
  assert.deepEqual((await list()).map((s) => s.no), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.ok(await told(A.project_manager, /The client reported/));
});

it("keeps jobs and photos to the people on them", async () => {
  await assert.rejects(site.addSnag(other, job.id, snag, []), /not found/, "another salesperson");
  await assert.rejects(site.addSnag(A.partner, job.id, snag, []), /not found/);
  await assert.rejects(site.addSnag(A.surveyor, job.id, { ...snag, assigneeId: stranger.userId }, []), /from the team/);
  await assert.rejects(site.addSnag(A.surveyor, job.id, { ...snag, assigneeId: A.partner.userId }, []), /from the team/);
  const photos = await db.select().from(sitePhotos).where(eq(sitePhotos.leadId, job.id));
  const [shared, ofSnag] = [photos.find((p) => p.reportId)!, photos.find((p) => p.snagId)!];
  const yes = async (id: string, who: Parameters<typeof site.sitePhoto>[1]) => !!(await site.sitePhoto(id, who));
  assert.deepEqual([await yes(shared.id, { userId: A.surveyor.userId }), await yes(shared.id, { userId: other.userId }), await yes(shared.id, { userId: stranger.userId }), await yes(shared.id, { userId: A.partner.userId })], [true, false, false, false]);
  assert.deepEqual([await yes(shared.id, { token: job.jobToken }), await yes(shared.id, { token: crypto.randomUUID() }), await yes(ofSnag.id, { token: job.jobToken })], [true, false, false]);
  await site.saveReport(A.surveyor, job.id, report({ shared: false }));
  assert.equal(await yes(shared.id, { token: job.jobToken }), false, "taken off the client's page, its photos go too");
});

it("moves the whole contract when the client approves a change", async () => {
  await site.saveChange(A.project_manager, job.id, null, change({ extraDays: 3 }));
  let [c] = await changes();
  await assert.rejects(site.answerChange(job.jobToken, c.id, { accept: true, name: "Noor", note: null, sentAt: 0 }), /reload/, "a draft can't be answered");
  await site.sendChange(A.project_manager, c.id);
  [c] = await changes();
  assert.equal(c.vatFils, 75_00);
  await assert.rejects(site.saveChange(A.project_manager, job.id, c.id, change({ netFils: 9_000_00 })), /Take it back/);
  const said = { accept: true, name: "Noor", note: null, sentAt: c.sentAt!.getTime() };
  // Pressed three times on a slow phone.
  const all = await Promise.allSettled([1, 2, 3].map(() => site.answerChange(job.jobToken, c.id, said)));
  assert.equal(all.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await fresh()).wonValueAed, 101_500);
  const pays = await db.select().from(clientPayments).where(eq(clientPayments.leadId, job.id));
  assert.deepEqual(pays.map((p) => [p.netFils, p.vatFils]), [[1_500_00, 75_00]]);
  assert.match(pays[0].name, /change 1: Two sockets/);
  const [p] = await db.select().from(procurementProjects).where(eq(procurementProjects.leadId, job.id));
  assert.deepEqual([p.budgetFils, p.handoverDate], [50_900_00, addDays(D, 33)]);
  const last = (await db.select().from(milestones).where(eq(milestones.leadId, job.id))).find((m) => m.name === "Handover")!;
  assert.equal(last.dueOn, addDays(D, 33));
  assert.ok(await told(A.accountant, /Change approved/));
});

it("never lets a client approve a price that changed under them", async () => {
  await site.saveChange(A.project_manager, job.id, null, change({ title: "Marble" }));
  let c = (await changes())[1];
  await site.sendChange(A.project_manager, c.id);
  const seen = (await changes())[1].sentAt!.getTime();
  await site.withdrawChange(A.project_manager, c.id);
  await assert.rejects(site.answerChange(job.jobToken, c.id, { accept: true, name: "Noor", note: null, sentAt: seen }), /reload/);
  await site.saveChange(A.project_manager, job.id, c.id, change({ title: "Marble", netFils: 9_000_00 }));
  await site.sendChange(A.project_manager, c.id);
  await assert.rejects(site.answerChange(job.jobToken, c.id, { accept: true, name: "Noor", note: null, sentAt: seen }), /reload/);
  await assert.rejects(site.removeChange(A.project_manager, c.id), /stays on record/);
  c = (await changes())[1];
  await site.answerChange(job.jobToken, c.id, { accept: false, name: "Noor", note: "Too much", sentAt: c.sentAt!.getTime() });
  assert.equal((await fresh()).wonValueAed, 101_500, "a no changes nothing");
});

it("stops cheap changes at a manager, and chases silent clients", async () => {
  await site.saveChange(A.project_manager, job.id, null, change({ title: "Cheap", costFils: 1_400_00 }));
  await site.saveChange(A.project_manager, job.id, null, change({ title: "Free, but it costs us", netFils: 0, costFils: 100_00 }));
  const [, , cheap, free] = await changes();
  await assert.rejects(site.sendChange(A.project_manager, cheap.id), /minimum margin/);
  await assert.rejects(site.sendChange(A.project_manager, free.id), /minimum margin/);
  await assert.rejects(site.sendChange(A.surveyor, cheap.id), /role can't/);
  await assert.rejects(site.saveChange(A.project_manager, job.id, null, change({ netFils: 10_50 })), /whole dirhams/);
  await site.sendChange(A.owner, free.id);
  await db.update(siteChanges).set({ sentAt: new Date(Date.now() - 4 * 86_400_000) }).where(eq(siteChanges.id, free.id));
  await sweep(job.studioId);
  await sweep(job.studioId);
  assert.deepEqual((await openTasks("change")).map((t) => t.assigneeId), [A.salesperson.userId]);
  const at = (await changes())[3].sentAt!.getTime();
  await site.answerChange(job.jobToken, free.id, { accept: true, name: "Noor", note: null, sentAt: at });
  assert.equal((await openTasks("change")).length, 0);
  assert.equal((await db.select().from(clientPayments).where(eq(clientPayments.leadId, job.id))).length, 1, "nothing to pay for a free change");
});

it("shows the client progress, never costs, crews or trouble", async () => {
  await site.saveReport(A.surveyor, job.id, report({ day: addDays(D, -1), done: "Shared work", heldUp: "Secret trouble" }));
  const page = (await site.jobByToken(job.jobToken))!;
  const text = JSON.stringify([page.reports, page.changes, page.snags]);
  assert.match(text, /Shared work/);
  assert.doesNotMatch(text, /Secret trouble|costFils|painting|First coat|Cheap/);
  assert.equal(await site.jobByToken("nope"), null);
  await db.update(leads).set({ stage: "design" }).where(eq(leads.id, job.id));
  assert.equal(await site.jobByToken(job.jobToken), null, "no page for a job that isn't won");
  await db.update(leads).set({ stage: "won" }).where(eq(leads.id, job.id));
});

it("hands over only when the work and the list are done, and still takes reports afterwards", async () => {
  await assert.rejects(site.acceptHandover(job.jobToken, "Noor"), /isn't finished/);
  await db.update(milestones).set({ progress: 100 }).where(eq(milestones.leadId, job.id));
  await assert.rejects(site.acceptHandover(job.jobToken, "Noor"), /8 points are still open/);
  for (const s of await list())
    if (s.status !== "closed") {
      await site.moveSnag(A.surveyor, s.id, "fixed", { note: null, photos: [] });
      await site.moveSnag(A.project_manager, s.id, "closed", { note: null, photos: [] });
    }
  assert.ok(await told(A.salesperson, /Every snag is closed/));
  const twice = await Promise.allSettled([site.acceptHandover(job.jobToken, "Noor"), site.acceptHandover(job.jobToken, "Noor")]);
  assert.equal(twice.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await fresh()).handedOverBy, "Noor");
  await site.clientSnag(job.jobToken, { name: "Noor", place: "Bath", title: "Dripping tap" }, [jpg]);
  assert.equal((await list()).at(-1)!.title, "Dripping tap");
});
