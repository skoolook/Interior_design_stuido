/** Survey, designs, quotation and the bargaining over it: one villa from tape measure to signature, with the usual trouble. */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, it } from "node:test";
import { and, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clientPayments, clients, designSets, leads, memberships, procurementProjects, quotationLines, quotations, quoteMessages, rooms, siteChanges, studios, surveyPhotos, tasks, users, type Role } from "@/db/schema";
import { shareFor } from "@/lib/design-options";
import { libraryMaterials, libraryProducts } from "@/lib/library-full";
import * as talk from "@/lib/negotiation-service";
import * as opt from "@/lib/options-service";
import { today } from "@/lib/procurement";
import type { Actor } from "@/lib/procurement-service";
import { intro, price, words } from "@/lib/proposal";
import { offFor, quoteTotals, worstMargin } from "@/lib/quotes";
import { importLibraryMaterials } from "@/lib/room-service";
import * as site from "@/lib/site-service";
import { roomFor } from "@/lib/storage";
import * as svc from "@/lib/studio-service";
import { allowed, areaOf, asksFor, readSize, reading, siteAsk, suggestRisk, sure, surveyGaps, wantsPhoto } from "@/lib/survey";
import * as survey from "@/lib/survey-service";

const tag = `survey-${Date.now()}`;
const jpg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
const A = {} as Record<Role, Actor>;
let other: Actor, stranger: Actor, lead: typeof leads.$inferSelect;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const room = (v: Partial<survey.RoomInput> = {}): survey.RoomInput => ({ name: "Living", kind: "living", w: 6_000, w2: 6_005, d: 4_500, d2: 4_500, h: 3_000, h2: 3_000, doors: 1, windows: 2, note: null, ...v });
const fresh = async () => (await db.select().from(leads).where(eq(leads.id, lead.id)))[0];
const setOf = async () => (await db.select().from(designSets).where(eq(designSets.leadId, lead.id)))[0];
const quoteOf = async () => (await db.select().from(quotations).where(and(eq(quotations.leadId, lead.id), isNull(quotations.decidedAt))).orderBy(quotations.version)).filter((q) => q.status !== "superseded").at(-1)!;
const linesOf = (id: string) => db.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(quotationLines.position);
const open = (key: string) => db.select().from(tasks).where(and(eq(tasks.leadId, lead.id), isNull(tasks.doneAt), like(tasks.autoKey, `${key}%`)));
const answers = () => Object.fromEntries(asksFor("villa").flatMap((k) => { const o = siteAsk(k).options; return o ? [[k, Object.keys(o)[0]]] : []; }));

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A`, minMarginPct: 20, trn: "100000000000003" }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "sales_manager", "salesperson", "surveyor", "estimator", "designer", "project_manager", "accountant", "partner"] as Role[]) A[role] = await person(role, s.id);
  other = await person("salesperson", s.id, "second");
  stranger = await person("owner", t.id, "stranger");
  await svc.importLibrary(A.estimator, libraryProducts(45));
  await importLibraryMaterials(A.estimator, libraryMaterials());
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  [lead] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Villa", projectType: "villa", scope: "full_fit_out", stage: "survey", ownerId: A.salesperson.userId, budgetMaxAed: 600_000 }).returning();
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(inArray(users.id, [...Object.values(A), other, stranger].map((a) => a.userId)));
  await db.$client.end();
});

it("reads sizes the way people write them on site", () => {
  assert.deepEqual(["4.25", "4,25", "4.25 m", "425cm", "4250", "4,250", "4250 mm"].map((t) => readSize(t, "w")), Array(7).fill(4_250));
  assert.equal(readSize("", "w"), null);
  for (const t of ["abc", "0", "-4", "900", "4.2.5"]) assert.equal(typeof readSize(t, "h"), "string", t);
  assert.deepEqual([reading(null, null), reading(4_000, null), reading(4_000, 4_020), reading(4_000, 4_021), reading(2_400, 2_413)], ["missing", "once", "ok", "differs", "differs"]);
  assert.equal(allowed(1_000), 10);
  assert.equal(sure(4_010, 4_000), 4_000);
  assert.equal(areaOf({ w: 4_000, w2: null, d: 3_000, d2: 3_000, h: null, h2: null }), null);
});

it("lists every gap, and asks for no picture of what isn't there", () => {
  const all = answers();
  assert.equal(surveyGaps("villa", {}, [], []).at(-1)!.what, "Add at least one room");
  assert.equal(wantsPhoto("access", { access: "ground" }), false);
  assert.ok(asksFor("f_and_b").includes("duct") && !asksFor("villa").includes("duct"));
  const r = { ...room({ d2: 4_600, windows: null }), id: "1" };
  const gaps = surveyGaps("villa", all, [r], [{ roomId: "1", slot: "door" }]).filter((g) => g.room).map((g) => g.what);
  assert.deepEqual(gaps, ["The two readings of the width differ by 100 mm", "Count the doors and windows", "Photo: from the far corner", "Photo: the ceiling"]);
  assert.equal(suggestRisk(null).pct, 8);
  assert.equal(suggestRisk({ answers: { access: "stairs", hours: "night" }, done: true }).pct, 7);
});

it("won't let a survey through until it is complete, whoever asks", async () => {
  await survey.saveAnswers(A.surveyor, lead.id, { state: "shell", hacked: "x", walls: "nonsense" });
  const s = (await survey.surveyOf(lead.id))!;
  assert.deepEqual(s.answers, { state: "shell" });
  const living = (await survey.saveSurveyRoom(A.surveyor, lead.id, null, room({ w2: 6_300 })))!;
  await assert.rejects(survey.saveSurveyRoom(A.surveyor, lead.id, null, room({ name: "living" })), /already a room/);
  await assert.rejects(survey.finishSurvey(A.owner, lead.id), /Not complete yet/);
  // Two people fill in different parts at the same moment, and neither loses anything.
  const all = Object.entries(answers());
  await Promise.all([survey.saveAnswers(A.surveyor, lead.id, Object.fromEntries(all.slice(0, 5))), survey.saveAnswers(A.salesperson, lead.id, Object.fromEntries(all.slice(5)))]);
  for (const k of asksFor("villa").filter((k) => siteAsk(k).photo)) await survey.savePhoto(A.surveyor, lead.id, null, k, jpg);
  for (const slot of ["door", "far", "up"]) await survey.savePhoto(A.surveyor, lead.id, living, slot, jpg);
  await assert.rejects(survey.finishSurvey(A.surveyor, lead.id), /Living: The two readings of the length differ by 300 mm/);
  assert.equal((await fresh()).stage, "survey");
  await survey.saveSurveyRoom(A.surveyor, lead.id, living, room());
  // The same photo sent twice, because the signal was weak: one is kept.
  await Promise.all([survey.savePhoto(A.surveyor, lead.id, living, "door", jpg), survey.savePhoto(A.surveyor, lead.id, living, "door", jpg)]);
  assert.equal((await db.select().from(surveyPhotos).where(and(eq(surveyPhotos.roomId, living), eq(surveyPhotos.slot, "door")))).length, 1);
  await assert.rejects(survey.savePhoto(A.surveyor, lead.id, living, "door", Buffer.from("%PDF-1.4")), /JPG, PNG or WebP/);
  await assert.rejects(survey.savePhoto(A.surveyor, lead.id, living, "roof", jpg), /went wrong/);
  // Pressed twice.
  const done = await Promise.allSettled([survey.finishSurvey(A.surveyor, lead.id), survey.finishSurvey(A.surveyor, lead.id)]);
  assert.equal(done.filter((d) => d.status === "fulfilled").length, 1);
  const now = await fresh();
  assert.deepEqual([now.stage, now.areaSqft], ["design", 291]);
  assert.equal((await open("stage:")).filter((t) => t.autoKey!.endsWith(":design")).length, 1);
  await assert.rejects(survey.saveSurveyRoom(A.surveyor, lead.id, living, room()), /finished/);
});

it("keeps surveys and their photos to the people of the job", async () => {
  const p = (await survey.surveyOf(lead.id))!.photos[0].id;
  assert.ok(await survey.surveyPhoto(p, A.surveyor.userId));
  for (const who of [stranger, other, A.partner]) assert.equal(await survey.surveyPhoto(p, who.userId), null);
  await assert.rejects(survey.reopenSurvey(stranger, lead.id), /not found/i);
  await assert.rejects(survey.saveAnswers(other, lead.id, {}), /not found/i);
  await assert.rejects(survey.saveAnswers(A.partner, lead.id, {}), /not found|can't/i);
});

it("makes designs from the measured rooms within the budget", async () => {
  await assert.rejects(opt.makeOptions(A.surveyor, lead.id), /can't/);
  await assert.rejects(opt.makeOptions(stranger, lead.id), /not found/i);
  const n = await opt.makeOptions(A.designer, lead.id);
  const set = await setOf();
  assert.ok(n >= 2 && n <= 3);
  assert.equal(set.targetFils, Math.round(600_000 * shareFor("full_fit_out")) * 100);
  for (const o of set.options) {
    assert.ok(o.within && o.priceFils <= set.targetFils! && o.priceFils > 0, o.name);
    assert.deepEqual([o.rooms[0].data.room.w, o.rooms[0].data.room.d], [6_000, 4_500]);
    for (const i of o.rooms[0].data.items) assert.ok(i.x >= 0 && i.x <= 6_000 && i.z >= 0 && i.z <= 4_500);
  }
  assert.deepEqual(set.options.map((o) => o.priceFils), set.options.map((o) => o.priceFils).sort((a, b) => a - b));
  // Far too little money still shows something honest.
  await opt.makeOptions(A.designer, lead.id, { targetFils: 2_000_00 });
  assert.ok((await setOf()).options.length === 2 && (await setOf()).options.every((o) => !o.within));
  await opt.makeOptions(A.designer, lead.id);
});

it("lets the client choose once, on the version they see", async () => {
  const set = await setOf();
  assert.equal(await opt.optionsByToken(set.token), null);
  await assert.rejects(opt.chooseOption(set.token, { key: "a", name: "Noor", comment: null, madeAt: set.madeAt.getTime() }), /no longer in use/);
  await opt.shareOptions(A.salesperson, lead.id, true);
  assert.ok(await opt.optionsByToken(set.token));
  const pick = { key: set.options[0].key, name: "Noor", comment: "A darker rug", madeAt: set.madeAt.getTime() };
  await assert.rejects(opt.chooseOption(set.token, { ...pick, madeAt: 1 }), /changed the designs/);
  await assert.rejects(opt.chooseOption(set.token, { ...pick, key: "z" }), /Choose one/);
  await opt.chooseOption(set.token, { ...pick, key: null, comment: "More seats please" });
  assert.equal((await setOf()).comment, "More seats please");
  const both = await Promise.allSettled([opt.chooseOption(set.token, pick), opt.chooseOption(set.token, { ...pick, key: set.options[1].key })]);
  assert.equal(both.filter((b) => b.status === "fulfilled").length, 1);
  assert.equal((await db.select().from(rooms).where(eq(rooms.leadId, lead.id))).length, 1);
  const q = await quoteOf();
  assert.ok((await linesOf(q.id)).length > 0);
});

it("counts the risk, the reductions and the worst extras into the margin", () => {
  const l = (priceFils: number, costFils: number, optional = false, chosen = false) => ({ quantity: 1, priceFils, costFils, optional, labour: false, chosen });
  const q = { discountPct: 10, vatPct: 5 };
  const t = quoteTotals({ ...q, offFils: 1_000, riskPct: 5 }, [l(100_000, 60_000), l(9_999, 1, true)]);
  assert.deepEqual([t.discountFils, t.netFils, t.riskFils, t.profitFils], [11_000, 89_000, 3_000, 26_000]);
  assert.equal(quoteTotals(q, [l(100_000, 60_000), l(10_000, 9_000, true, true)]).subtotalFils, 110_000);
  assert.ok(worstMargin(q, [l(100_000, 60_000), l(100_000, 95_000, true)], 20) < 20);
  assert.equal(worstMargin(q, [l(100_000, 60_000), l(100_000, 30_000, true)], 20), quoteTotals(q, [l(100_000, 60_000)]).marginPct);
  assert.deepEqual([offFor(q, [l(100_000, 1)], 80_000), offFor(q, [l(100_000, 1)], 95_000), offFor(q, [l(100_000, 1)], 0)], [10_000, null, null]);
});

let quoteId: string;
const price1 = { quantity: 1, spec: null, productId: null, room: null, trade: "joinery" as const, labour: false, unit: "job" };
it("bargains without ever giving the margin away unnoticed", async () => {
  const q = await quoteOf();
  quoteId = q.id;
  await svc.saveQuote(A.estimator, q.id, q.updatedAt.toISOString(), {
    discountPct: 0, riskPct: 5, offFils: 0, weeks: 10, lang: "ar", intro: null, exclusions: "Permit fees", validUntil: null, paymentTerms: "50% advance, 50% on handover", notes: null,
    lines: [{ ...price1, name: "Joinery", optional: false, costFils: 60_000_00, priceFils: 100_000_00 }, { ...price1, name: "Wine cooler", optional: true, costFils: 5_000_00, priceFils: 8_000_00 }, { ...price1, name: "Cheap lamp", optional: true, costFils: 900_00, priceFils: 1_000_00 }],
  });
  assert.equal(await svc.submitQuote(A.estimator, q.id), "ready");
  await svc.sendQuote(A.salesperson, q.id);
  const write = (m: Partial<Parameters<typeof talk.clientWrites>[1]>) => talk.clientWrites(q.token, { name: "Noor", body: null, about: null, offerFils: null, ...m });
  await assert.rejects(write({}), /Write something/);
  await assert.rejects(write({ body: "?", about: "Not a line" }), /changed this quotation/);
  await write({ body: "Which wood is it?", about: "Joinery" });
  assert.equal((await open("answer:")).length, 1);
  await assert.rejects(talk.teamWrites(A.surveyor, q.id, "Oak"), /can't/);
  await assert.rejects(talk.teamWrites(stranger, q.id, "Oak"), /not found/i);
  await talk.teamWrites(A.salesperson, q.id, "Oak");
  assert.equal((await open("answer:")).length, 0);
  // Offers: nonsense, then a real one that a salesperson may take.
  await assert.rejects(write({ offerFils: 100_000_00 }), /already/);
  await assert.rejects(write({ offerFils: 100_00 }), /check the amount/);
  await write({ offerFils: 90_000_00 });
  assert.equal((await fresh()).stage, "negotiation");
  const waiting = async () => (await db.select().from(quoteMessages).where(and(eq(quoteMessages.quotationId, q.id), inArray(quoteMessages.offer, ["open", "manager"]))));
  const [first] = await waiting();
  // Two colleagues answer at once. One answer counts.
  const both = await Promise.allSettled([talk.settleOffer(A.salesperson, first.id, true, null), talk.settleOffer(A.sales_manager, first.id, false, null)]);
  assert.equal(both.filter((b) => b.status === "fulfilled").length, 1);
  if ((await quoteOf()).offFils === 0) await talk.offerPrice(A.salesperson, q.id, 90_000_00, null);
  assert.equal((await quoteOf()).offFils, 10_000_00);
  // 70,000 leaves 10%: the salesperson's yes waits for a manager, and the client sees nothing of it.
  await write({ offerFils: 70_000_00 });
  const [low] = await waiting();
  assert.equal(await talk.settleOffer(A.salesperson, low.id, true, null), "manager");
  assert.equal((await quoteOf()).offFils, 10_000_00);
  await assert.rejects(talk.settleOffer(A.salesperson, low.id, true, null), /manager/);
  assert.equal(await talk.offerPrice(A.salesperson, q.id, 75_000_00, "Our best"), "manager");
  await assert.rejects(talk.offerPrice(A.sales_manager ?? A.owner, q.id, 9_000_00, null), /check the amount/);
  const seen = talk.forClient(await talk.talkOf(q));
  assert.ok(!seen.some((m) => m.offerFils === 75_000_00));
  const mine = (await waiting()).find((m) => !m.fromClient)!;
  assert.equal(await talk.settleOffer(A.sales_manager, mine.id, true, null), "agreed");
  assert.equal((await waiting()).length, 0);
  assert.ok(talk.forClient(await talk.talkOf(q)).some((m) => m.offerFils === 75_000_00));
  await assert.rejects(talk.offerPrice(A.salesperson, q.id, 80_000_00, null), /already/);
});

it("takes the approval only at the price on the client's screen, with their extras", async () => {
  const q = await quoteOf();
  const lines = await linesOf(q.id);
  const cooler = lines.find((l) => l.name === "Wine cooler")!;
  const total = quoteTotals(q, lines.map((l) => ({ ...l, chosen: l.id === cooler.id }))).totalFils;
  assert.equal(total, Math.round(83_000_00 * 1.05));
  const yes = { accept: true, name: "Noor", reason: null, extras: [cooler.id] };
  await assert.rejects(svc.answerQuote(q.token, { ...yes, seenFils: total + 1 }), /price has changed/);
  await assert.rejects(svc.answerQuote(q.token, { ...yes, extras: [lines[0].id], seenFils: total }), /changed this quotation/);
  const both = await Promise.allSettled([svc.answerQuote(q.token, { ...yes, seenFils: total }), svc.answerQuote(q.token, { ...yes, seenFils: total })]);
  assert.equal(both.filter((b) => b.status === "fulfilled").length, 1);
  assert.deepEqual([(await fresh()).stage, (await fresh()).wonValueAed], ["won", 83_000]);
  assert.deepEqual((await linesOf(q.id)).map((l) => l.chosen), [false, true, false]);
  await assert.rejects(talk.clientWrites(q.token, { name: "Noor", body: "One more thing", about: null, offerFils: null }), /./);
  assert.equal(quoteId, q.id);
});

it("lowers the contract when work comes off, and credits what is already invoiced", async () => {
  const pays = () => db.select().from(clientPayments).where(eq(clientPayments.leadId, lead.id)).orderBy(clientPayments.position);
  assert.deepEqual((await pays()).map((p) => p.netFils), [41_500_00, 41_500_00]);
  const cut = { title: "No feature wall", reason: null, netFils: -50_000_00, costFils: -20_000_00, extraDays: 0 };
  await assert.rejects(site.saveChange(A.project_manager, lead.id, null, { ...cut, costFils: 5_00_00 }), /not both/);
  await site.saveChange(A.project_manager, lead.id, null, cut);
  const [c] = await db.select().from(siteChanges).where(eq(siteChanges.leadId, lead.id));
  await assert.rejects(site.sendChange(A.project_manager, c.id), /Only a manager/);
  await site.sendChange(A.owner, c.id);
  await db.update(clientPayments).set({ invoicedOn: today() }).where(eq(clientPayments.id, (await pays())[0].id));
  const [sent] = await db.select().from(siteChanges).where(eq(siteChanges.id, c.id));
  assert.equal(sent.vatFils, -2_500_00);
  const token = (await fresh()).jobToken;
  await site.answerChange(token, c.id, { accept: true, name: "Noor", note: null, sentAt: sent.sentAt!.getTime() });
  assert.equal((await fresh()).wonValueAed, 33_000);
  assert.deepEqual((await pays()).map((p) => p.netFils), [41_500_00]);
  const [credit] = await open("credit:");
  assert.match(credit.title, /8,500/);
  assert.equal(credit.assigneeId, A.accountant.userId);
  const [plan] = await db.select().from(procurementProjects).where(eq(procurementProjects.leadId, lead.id));
  assert.ok(plan.budgetFils >= 0);
});

it("stops uploads when the studio's space is full, and says so", async () => {
  process.env.STUDIO_STORAGE_MB = "0.00005";
  await assert.rejects(db.transaction((tx) => roomFor(tx, A.owner.studioId, 100)), /has used its/);
  process.env.STUDIO_STORAGE_MB = "";
  process.env.TOTAL_STORAGE_MB = "0.001";
  await assert.rejects(db.transaction((tx) => roomFor(tx, A.owner.studioId, 100)), /storage is full/);
  // The library is the largest thing one tap adds: it needs room too. A studio that has it already is let through.
  const [{ id: small }] = await db.insert(studios).values({ name: `${tag} no room` }).returning();
  const one = [...libraryProducts(35)].slice(0, 1), newcomer = { ...A.owner, studioId: small };
  await assert.rejects(svc.importLibrary(newcomer, one), /storage is full/);
  await assert.rejects(svc.importProducts(newcomer, one), /storage is full/);
  process.env.TOTAL_STORAGE_MB = "";
  await db.transaction((tx) => roomFor(tx, A.owner.studioId, 100));
});

it("keeps what was written without a signal, once, and never over something newer", async () => {
  const [c] = await db.insert(clients).values({ studioId: A.owner.studioId, name: "Away" }).returning();
  const [far] = await db.insert(leads).values({ studioId: A.owner.studioId, clientId: c.id, title: "Away", projectType: "villa", stage: "survey", ownerId: A.surveyor.userId }).returning();
  const sent = (ago = 0) => ({ id: randomUUID(), at: new Date(Date.now() - ago) });
  const store = sent(60_000);
  for (let n = 0; n < 3; n++) await survey.saveSurveyRoom(A.owner, far.id, null, room({ name: "Store" }), store);
  const mine = async () => (await survey.surveyOf(far.id))!;
  assert.deepEqual((await mine()).rooms.map((r) => r.name), ["Store"]);
  const id = (await mine()).rooms[0].id;
  await assert.rejects(survey.saveSurveyRoom(A.owner, far.id, id, room({ name: "Older" }), sent(60_000)), /changed after you wrote/);
  await survey.saveSurveyRoom(A.owner, far.id, id, room({ name: "Newer" }), sent());
  assert.equal((await mine()).rooms[0].name, "Newer");
  const now = (await survey.savePhoto(A.owner, far.id, id, "door", jpg, sent()));
  assert.equal(await survey.savePhoto(A.owner, far.id, id, "door", jpg, sent(60_000)), now);
  assert.deepEqual((await mine()).photos.map((p) => p.id), [now]);
});
it("speaks both languages with the same numbers", () => {
  assert.equal(price("ar", 123_456_00), "123,456.00 درهم");
  assert.equal(words("en")("weeks", { n: 10 }), "About 10 weeks from your approval and the first payment.");
  for (const l of ["en", "ar"] as const) assert.ok(!intro(l, { studio: "S", client: "C", project: "villa", scope: "renovation" }).includes("undefined"));
});
