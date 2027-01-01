/** Questions to the client with a day to answer by, orders that wait for an approval, and snags on a plan. Against a real database. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
import { and, asc, eq, inArray, isNotNull, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clients, designFiles, jobDelays, jobQuestions, leads, memberships, milestones, poLines, procurementItems, procurementProjects, rooms, sitePhotos, siteReports, snags, studios, suppliers, tasks, users, type Role } from "@/db/schema";
import { sweep } from "@/lib/automation-service";
import { DEFAULT_RATES } from "@/lib/cabinet";
import { briefFor, planSpace } from "@/lib/planner";
import { addDays, today } from "@/lib/procurement";
import { createDirectPo, submitPo, updateDraftPo, type Actor } from "@/lib/procurement-service";
import { statusFor, toPin } from "@/lib/questions";
import * as qs from "@/lib/question-service";
import { giveLead } from "@/lib/lead-service";
import { priceStory } from "@/lib/site";
import * as site from "@/lib/site-service";

const D = today();
const tag = `ask-${Date.now()}`;
const jpg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
const A = {} as Record<Role, Actor>;
let stranger: Actor;
let job: typeof leads.$inferSelect;
let item: string;
let plan: string;
let drawing: string;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const ask = (v: Partial<qs.QuestionInput> = {}, photos: Buffer[] = [], who = A.project_manager) => qs.ask(who, job.id, { kind: "question", title: "Which side?", detail: null, itemId: null, dueOn: addDays(D, 2), ...v }, photos);
const rows = () => db.select().from(jobQuestions).where(eq(jobQuestions.leadId, job.id)).orderBy(asc(jobQuestions.no));
const openTasks = (key: string) => db.select().from(tasks).where(and(eq(tasks.leadId, job.id), isNull(tasks.doneAt), like(tasks.autoKey, `${key}:%`)));
const say = (q: { id: string; sentAt: Date }, accept: boolean, answer: string | null = null) => qs.answerQuestion(job.jobToken, q.id, { accept, name: "Noor", answer, sentAt: q.sentAt.getTime() });

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A` }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "salesperson", "surveyor", "project_manager", "designer"] as Role[]) A[role] = await person(role, s.id);
  stranger = await person("owner", t.id, "stranger");
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  [job] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", ownerId: A.salesperson.userId, wonValueAed: 100_000, closedAt: new Date() }).returning();
  await db.insert(procurementProjects).values({ studioId: s.id, leadId: job.id, budgetFils: 50_000_00 });
  await db.insert(milestones).values({ studioId: s.id, leadId: job.id, name: "Joinery", startOn: D, dueOn: addDays(D, 10) });
  [{ id: item }] = await db.insert(procurementItems).values({ studioId: s.id, leadId: job.id, name: "Oak veneer", unit: "m²", quantity: 10 }).returning();
  [{ id: plan }] = await db.insert(rooms).values({ studioId: s.id, leadId: job.id, name: "Ground floor", data: planSpace(briefFor("luxury_villa", 150), []).data, rates: DEFAULT_RATES, token: `${tag}-room` }).returning();
  [{ id: drawing }] = await db.insert(designFiles).values({ studioId: s.id, leadId: job.id, kind: "drawing", name: "plan.jpg", contentType: "image/jpeg", size: 6, data: jpg }).returning();
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [...Object.values(A), stranger].map((a) => a.userId)));
  await db.$client.end();
});

it("turns a tap into a place on the floor", () => {
  const box = { x: 0.1, y: 0.2, w: 0.8, h: 0.5 };
  assert.deepEqual(toPin({ x: 0.5, y: 0.45 }, box), { x: 5_000, y: 5_000 });
  assert.deepEqual(toPin({ x: 0, y: 1 }, box), { x: 0, y: 10_000 });
  assert.deepEqual([statusFor("material", true, null), statusFor("material", false, null), statusFor("question", true, "Left"), statusFor("question", true, null)], ["approved", "declined", "answered", "Please write your answer"]);
});

it("lets the right people ask, about this job only", async () => {
  await assert.rejects(ask({}, [], A.surveyor), /role/);
  await assert.rejects(ask({}, [], stranger), /not found/i);
  await assert.rejects(ask({ dueOn: addDays(D, -1) }), /still to come/);
  await assert.rejects(ask({ itemId: item }), /Only a material/);
  await assert.rejects(ask({ kind: "material", itemId: plan }), /this job's list/);
  await ask({}, [jpg], A.designer);
  const [q] = await rows();
  const [photo] = await db.select({ id: sitePhotos.id }).from(sitePhotos).where(eq(sitePhotos.questionId, q.id));
  assert.ok(await site.sitePhoto(photo.id, { token: job.jobToken }), "the client sees its photo");
  assert.equal(await site.sitePhoto(photo.id, { token: plan }), null);
  assert.equal(JSON.stringify(await qs.questionsForClient(job.id)).includes(A.designer.userId), false);
  await assert.rejects(say(q, true), /write your answer/);
  await assert.rejects(say({ id: q.id, sentAt: new Date(1) }, true, "Left"), /reload/);
  const twice = await Promise.allSettled([say(q, true, "Left"), say(q, true, "Right")]);
  assert.equal(twice.filter((x) => x.status === "fulfilled").length, 1);
  await assert.rejects(qs.takeBack(A.designer, q.id), /answered already/);
});

it("holds the order back until the client says yes", async () => {
  const [s] = await db.insert(suppliers).values({ studioId: job.studioId, name: "Veneers", status: "active" }).returning();
  const po = await createDirectPo(A.project_manager, job.id, s.id, [item]);
  const [line] = await db.select().from(poLines).where(eq(poLines.poId, po));
  await updateDraftPo(A.project_manager, po, { lines: { [line.id]: { quantity: 10, rateFils: 100_00 } }, discountFils: 0, deliveryFils: 0, advancePct: 0, expectedOn: addDays(D, 9), paymentTerms: null, deliveryAddress: "Site", notes: null });
  await ask({ kind: "material", title: "Dark oak", itemId: item });
  await assert.rejects(submitPo(A.project_manager, po), /hasn't approved "Dark oak"/);
  await say((await rows()).at(-1)!, false, "Too dark");
  await assert.rejects(submitPo(A.project_manager, po), /said no to "Dark oak"/);
  assert.equal((await openTasks("again")).length, 1);
  await ask({ kind: "material", title: "Light oak", itemId: item });
  assert.equal((await openTasks("again")).length, 0, "a new choice settles the task");
  await say((await rows()).at(-1)!, true);
  await submitPo(A.project_manager, po);
});

it("calls on the day, and notes a late answer as a delay", async () => {
  await ask({ title: "Handles", dueOn: D });
  const q = (await rows()).at(-1)!;
  await sweep(job.studioId);
  await sweep(job.studioId);
  const [t, more] = await openTasks("asked");
  assert.equal(t.assigneeId, A.salesperson.userId);
  assert.equal(more, undefined);
  const late = () => db.select().from(jobDelays).where(and(eq(jobDelays.leadId, job.id), eq(jobDelays.autoKey, `ask:${q.id}`)));
  assert.equal((await late()).length, 0, "today is still in time");
  await db.update(jobQuestions).set({ dueOn: addDays(D, -5) }).where(eq(jobQuestions.id, q.id));
  await sweep(job.studioId);
  assert.equal((await late())[0].startedOn, addDays(D, -4));
  await say(q, true, "Brass");
  assert.equal((await openTasks("asked")).length, 0);
  await sweep(job.studioId);
  assert.equal((await late())[0].endedOn, D);
});

it("pins snags on this job's own plans only", async () => {
  const mine = await qs.plansOf(A.surveyor, job.id);
  assert.deepEqual(mine.map((p) => p.id), [plan, drawing]);
  assert.equal(JSON.stringify(mine).includes('"brief"'), false);
  assert.deepEqual(await qs.plansOf(stranger, job.id), []);
  assert.deepEqual(await qs.plansOf(job, job.id, true), [], "nothing is shared yet");
  const snag = { place: "Kitchen", title: "Chip", trade: null, assigneeId: null, dueOn: null };
  await site.addSnag(A.surveyor, job.id, { ...snag, pin: { kind: "room", id: plan, x: 5_000, y: 10_000 } }, []);
  await site.addSnag(A.surveyor, job.id, { ...snag, pin: { kind: "file", id: drawing, x: 0, y: 1 } }, []);
  await site.addSnag(A.surveyor, job.id, snag, []);
  for (const pin of [{ kind: "room", id: drawing, x: 1, y: 1 }, { kind: "file", id: plan, x: 1, y: 1 }, { kind: "room", id: plan, x: 10_001, y: 1 }, { kind: "room", id: plan, x: NaN, y: 1 }, { kind: "room", id: "nope", x: 1, y: 1 }] as const)
    await assert.rejects(site.addSnag(A.surveyor, job.id, { ...snag, pin }, []), /plan/i);
  const theirs = { name: "Noor", place: "Kitchen", title: "Scratch", pin: { kind: "room" as const, id: plan, x: 1, y: 2 } };
  await assert.rejects(site.clientSnag(job.jobToken, theirs, []), /plan/, "not shared with the client");
  await db.update(rooms).set({ sharedAt: new Date() }).where(eq(rooms.id, plan));
  await site.clientSnag(job.jobToken, theirs, []);
  assert.equal((await qs.plansOf(job, job.id, true)).length, 1);
  const list = await db.select().from(snags).where(eq(snags.leadId, job.id)).orderBy(asc(snags.no));
  assert.deepEqual(list.map((s) => [s.roomId, s.fileId, s.pinX, s.pinY]), [[plan, null, 5_000, 10_000], [null, drawing, 0, 1], [null, null, null, null], [plan, null, 1, 2]]);
});

it("saves a form once, however often the phone sends it", async () => {
  const report = (done: string, more: Partial<site.ReportInput> = {}): site.ReportInput => ({ day: D, crew: {}, done, heldUp: null, shared: false, photos: [], ...more });
  const said = async () => (await db.select().from(siteReports).where(eq(siteReports.leadId, job.id)))[0]?.done;
  const now = { id: randomUUID(), at: new Date() };
  await Promise.all([1, 2, 3].map(() => site.saveReport(A.surveyor, job.id, report("Paint", { photos: [jpg] }), now)));
  assert.equal((await db.select({ id: sitePhotos.id }).from(sitePhotos).where(and(eq(sitePhotos.leadId, job.id), isNotNull(sitePhotos.reportId)))).length, 1);
  await assert.rejects(site.saveReport(A.surveyor, job.id, report("Older"), { id: randomUUID(), at: new Date(Date.now() - 60_000) }), /changed after you wrote/);
  assert.equal(await said(), "Paint");
  // One that failed can be sent again under the same number.
  const again = { id: randomUUID(), at: new Date() };
  await assert.rejects(site.saveReport(A.surveyor, job.id, report("Tiles", { day: addDays(D, -9) }), again), /seven days/);
  await site.saveReport(A.surveyor, job.id, report("Tiles"), again);
  assert.equal(await said(), "Tiles");
  const snag = { place: "Hall", title: "Once", trade: null, assigneeId: null, dueOn: null };
  const twice = { ...now, id: randomUUID() };
  await Promise.all([1, 2].map(() => site.addSnag(A.surveyor, job.id, snag, [], twice)));
  assert.equal((await db.select().from(snags).where(and(eq(snags.leadId, job.id), eq(snags.title, "Once")))).length, 1);
});

it("tells the client the price they agreed to, and who looks after them", async () => {
  const stage = (net: number, dueOn: string, paidOn: string | null = null) => ({ net, vat: net / 20, dueOn, paidOn });
  const stages = [stage(60_000_00, D, D), stage(50_000_00, addDays(D, 9)), stage(0, addDays(D, 20))];
  const change = (netFils: number) => ({ title: "Sockets", netFils, vatFils: netFils / 20 });
  assert.deepEqual(priceStory(stages, [change(10_000_00), change(0)], 110_000_00), { signedFils: 105_000_00, changes: [{ title: "Sockets", fils: 10_500_00 }], totalFils: 115_500_00, paidFils: 63_000_00, leftFils: 52_500_00, next: { fils: 52_500_00, dueOn: addDays(D, 9) } });
  assert.equal(priceStory(stages, [change(-10_000_00)], 110_000_00)!.signedFils, 126_000_00);
  assert.equal(priceStory(stages, [], 100_000_00), null, "never a price that isn't the contract");
  assert.equal(priceStory([], [], 0), null);

  assert.equal((await site.jobByToken(job.jobToken))!.contact, "salesperson");
  const other = await person("salesperson", job.studioId, "Lina");
  A.partner = other;
  await giveLead(A.owner, job.id, other.userId);
  assert.equal((await site.jobByToken(job.jobToken))!.contact, "Lina");
  const [hello, more] = await openTasks("intro");
  assert.equal(hello.assigneeId, other.userId);
  assert.equal(more, undefined);
});
