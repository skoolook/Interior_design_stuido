/** Deliveries that aren't what the client approved, from the check-in to the end. Against a real database. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, asc, desc, eq, inArray, isNull, like } from "drizzle-orm";
import { db } from "@/db";
import { clients, gatePasses, jobQuestions, leads, memberships, poLines, procurementItems, procurementProjects, purchaseOrders, receiptLines, receipts, sitePhotos, studios, suppliers, tasks, users, type Role } from "@/db/schema";
import { approvedForLines, asideNow, checkIn, sendBack } from "@/lib/instead-service";
import { heldGoods } from "@/lib/stock-service";
import { moves } from "@/lib/move-service";
import { addDays, today } from "@/lib/procurement";
import { acceptedByLine, addItems, createDirectPo, decidePo, markPoSent, recordReceipt, submitPo, updateDraftPo, updateItem, type Actor } from "@/lib/procurement-service";
import * as qs from "@/lib/question-service";

const D = today(), tag = `instead-${Date.now()}`, jpg = Buffer.from([0xff, 0xd8, 0xff, 1, 2, 3]);
const A = {} as Record<Role, Actor>;
let stranger: Actor, job: typeof leads.$inferSelect, supplier: string;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const last = async () => (await db.select().from(jobQuestions).where(eq(jobQuestions.leadId, job.id)).orderBy(desc(jobQuestions.no)).limit(1))[0];
const say = async (accept: boolean, q?: typeof jobQuestions.$inferSelect) => { const x = q ?? (await last()); await qs.answerQuestion(job.jobToken, x.id, { accept, name: "Noor", answer: null, sentAt: x.sentAt.getTime() }); };
const open = (key: string) => db.select().from(tasks).where(and(eq(tasks.leadId, job.id), isNull(tasks.doneAt), like(tasks.autoKey, `${key}:%`)));
const spec = { room: "Lobby", trade: "joinery" as const, spec: "Matt lacquer", unit: "sqm", quantity: 10, wastagePct: 0, budgetRateFils: 100_00, requiredOn: null, leadTimeDays: null };
/** An order for one material the client said yes to, on its way. */
async function ordered(name: string, change?: string) {
  await addItems(A.buyer, job.id, [{ ...spec, name }]);
  const [item] = await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, job.id), eq(procurementItems.name, name)));
  await qs.ask(A.project_manager, job.id, { kind: "material", title: `${name}, as the sample`, detail: null, itemId: item.id, dueOn: addDays(D, 2) }, [jpg]);
  await say(true);
  if (change) await updateItem(A.buyer, item.id, { ...spec, name: change });
  const po = await createDirectPo(A.buyer, job.id, supplier, [item.id]);
  const [line] = await db.select().from(poLines).where(eq(poLines.poId, po));
  await updateDraftPo(A.buyer, po, { lines: { [line.id]: { quantity: 10, rateFils: 50_00 } }, discountFils: 0, deliveryFils: 0, advancePct: 0, expectedOn: D, paymentTerms: null, deliveryAddress: "Site", notes: null });
  const auto = await submitPo(A.buyer, po);
  if (!auto) return { po, line, item, auto };
  await markPoSent(A.buyer, po);
  return { po, line, item, auto };
}
const came = (o: { line: { id: string } }, accepted: number, instead: string | null = null, photos: Buffer[] = []) => ({ receivedOn: D, deliveryNoteNo: null, note: null, photos, lines: { [o.line.id]: { accepted, rejected: 0, rejectReason: null, instead } } });
const goods = async (po: string) => (await db.select({ l: receiptLines, r: receipts }).from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).where(eq(receipts.poId, po)).orderBy(desc(receipts.createdAt)))[0].l;
const accepted = async (o: { po: string; line: { id: string } }) => (await acceptedByLine(db, [o.po])).get(o.line.id) ?? 0;

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A` }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "salesperson", "surveyor", "project_manager", "designer", "buyer"] as Role[]) A[role] = await person(role, s.id);
  stranger = await person("owner", t.id, "stranger");
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  [job] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "Villa", projectType: "villa", stage: "won", ownerId: A.salesperson.userId, wonValueAed: 100_000, closedAt: new Date() }).returning();
  await db.insert(procurementProjects).values({ studioId: s.id, leadId: job.id, budgetFils: 90_000_00, siteAddress: "Warehouse FZS1, Jebel Ali Free Zone, Dubai" });
  [{ id: supplier }] = await db.insert(suppliers).values({ studioId: s.id, name: "Panels", status: "active" }).returning();
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(like(users.email, `${tag}%`));
  await db.$client.end();
});

it("shows site what the client approved, and won't book it in unseen", async () => {
  const o = await ordered("Light oak panel");
  const yes = (await approvedForLines([{ id: o.line.id, itemId: o.item.id }]))[o.line.id];
  assert.equal(yes.title, "Light oak panel, as the sample");
  assert.ok(yes.photo);
  await assert.rejects(checkIn(A.surveyor, o.po, came(o, 10), []), /Compare Light oak panel/);
  await checkIn(A.surveyor, o.po, came(o, 10), [o.line.id]);
  assert.equal(await accepted(o), 10);
  assert.equal((await open("instead")).length, 0);
});

it("sets the wrong one aside: not counted, not on a truck, and the buyer decides today", async () => {
  const o = await ordered("Walnut panel");
  await checkIn(A.surveyor, o.po, came(o, 10, "Ash panel", [jpg]), [o.line.id]);
  assert.equal(await accepted(o), 0);
  const [t] = await open("instead");
  assert.equal(t.assigneeId, A.buyer.userId);
  assert.equal(t.dueOn, D);
  assert.equal((await asideNow(job.studioId)).length, 1);
  const passes = () => db.select().from(gatePasses).where(and(eq(gatePasses.poId, o.po), eq(gatePasses.direction, "out")));
  await moves(job.studioId);
  assert.equal((await passes()).length, 0, "nothing leaves while it isn't decided");

  const g = await goods(o.po);
  await assert.rejects(sendBack(stranger, g.receiptId, o.line.id), /not found/);
  await assert.rejects(sendBack(A.surveyor, g.receiptId, o.line.id), /role/);
  await assert.rejects(qs.askAboutGoods(A.salesperson, g.receiptId, o.line.id, { title: "x", detail: null, dueOn: D }, []), /role/);

  await qs.askAboutGoods(A.buyer, g.receiptId, o.line.id, { title: "Ash in place of walnut", detail: null, dueOn: addDays(D, 1) }, []);
  const q = await last();
  assert.equal((await db.select().from(sitePhotos).where(eq(sitePhotos.questionId, q.id))).length, 1, "the client sees the delivery's photo");
  assert.equal((await open("instead")).length, 0);
  await assert.rejects(sendBack(A.buyer, g.receiptId, o.line.id), /already decided/);

  await say(false);
  assert.equal((await goods(o.po)).outcome, "back");
  assert.equal(await accepted(o), 0);
  assert.equal((await open("again")).length, 0, "the first choice still stands, nobody has to choose again");
  await moves(job.studioId);
  assert.equal((await passes()).length, 1, "now it goes out");
  assert.equal((await approvedForLines([{ id: o.line.id, itemId: o.item.id }]))[o.line.id].title, "Walnut panel, as the sample");
  // The right one arrives after all.
  await checkIn(A.surveyor, o.po, came(o, 10), [o.line.id]);
  assert.equal(await accepted(o), 10);
});

it("books it in when the client takes it, never more than was ordered", async () => {
  const o = await ordered("Teak panel");
  await checkIn(A.surveyor, o.po, came(o, 4), [o.line.id]);
  await checkIn(A.surveyor, o.po, came(o, 9, "Iroko panel"), [o.line.id]);
  const g = await goods(o.po);
  await qs.askAboutGoods(A.buyer, g.receiptId, o.line.id, { title: "Iroko in place of teak", detail: null, dueOn: addDays(D, 1) }, []);
  const q = await last();
  // The rest of that delivery has left the store already. What they take now is in it.
  await db.update(receipts).set({ inStore: true, sentOn: D }).where(eq(receipts.id, g.receiptId));
  await say(true);
  await assert.rejects(say(true, q), /reload/);
  const now = await goods(o.po);
  assert.deepEqual([now.outcome, now.accepted, now.rejected, now.settledOn], ["taken", 6, 3, D]);
  assert.deepEqual((await heldGoods(job.studioId)).filter((h) => h.id === g.receiptId).map((h) => h.lines.map((l) => l.n)), [[6]]);
  assert.equal(await accepted(o), 10);
  assert.equal((await approvedForLines([{ id: o.line.id, itemId: o.item.id }]))[o.line.id].title, "Iroko in place of teak");
});

it("asks again who decides when the question is taken back", async () => {
  const o = await ordered("Beech panel");
  await checkIn(A.surveyor, o.po, came(o, 10, "Birch panel"), [o.line.id]);
  const g = await goods(o.po);
  await qs.askAboutGoods(A.buyer, g.receiptId, o.line.id, { title: "Birch", detail: null, dueOn: addDays(D, 1) }, []);
  await qs.takeBack(A.project_manager, (await last()).id);
  assert.equal((await goods(o.po)).outcome, null);
  assert.equal((await open("instead")).length, 1);
  await Promise.allSettled([sendBack(A.buyer, g.receiptId, o.line.id), sendBack(A.owner, g.receiptId, o.line.id)]).then((r) => assert.deepEqual(r.map((x) => x.status).sort(), ["fulfilled", "rejected"]));
  assert.equal((await open("instead")).length, 0);
});

it("only takes something else for what the client chose, and says so once", async () => {
  await addItems(A.buyer, job.id, [{ ...spec, name: "Screws" }]);
  const [item] = await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, job.id), eq(procurementItems.name, "Screws")));
  const po = await createDirectPo(A.buyer, job.id, supplier, [item.id]);
  const [line] = await db.select().from(poLines).where(eq(poLines.poId, po));
  await db.update(purchaseOrders).set({ status: "sent" }).where(eq(purchaseOrders.id, po));
  await assert.rejects(recordReceipt(A.surveyor, po, came({ line }, 10, "Nails")), /hasn't approved a choice/);
  await checkIn(A.surveyor, po, came({ line }, 10), []);
});

it("asks a manager when an item was changed after the client's yes", async () => {
  const o = await ordered("Cherry panel", "Cherry foil panel");
  assert.equal(o.auto, false);
  const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, o.po));
  assert.match(po.approvalReasons.join(), /changed after the client approved it.*Cherry panel\. Matt lacquer/);
  await decidePo(A.owner, o.po, true, null);
  assert.equal((await db.select().from(purchaseOrders).where(inArray(purchaseOrders.id, [o.po])).orderBy(asc(purchaseOrders.number)))[0].status, "approved");
});

it("lets a delivery and a client's answer happen at the same moment", async () => {
  const pairs = await Promise.all([1, 2, 3, 4].map(async (n) => n)).then(async (l) => { const out = []; for (const n of l) { const a = await ordered(`Elm ${n}`); await checkIn(A.surveyor, a.po, came(a, 5, `Pine ${n}`), [a.line.id]); await qs.askAboutGoods(A.buyer, (await goods(a.po)).receiptId, a.line.id, { title: `Pine ${n}`, detail: null, dueOn: addDays(D, 1) }, []); out.push({ a, q: await last() }); } return out; });
  await Promise.all(pairs.flatMap(({ a, q }) => [say(true, q), checkIn(A.surveyor, a.po, came(a, 5), [a.line.id])]));
  for (const { a } of pairs) assert.equal(await accepted(a), 10);
});
