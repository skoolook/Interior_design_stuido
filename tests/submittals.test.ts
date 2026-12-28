/** Material approval requests, and product codes from the library to the box on site. Against a real database. */
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, desc, eq, isNull, like } from "drizzle-orm";
import { PDFDocument } from "pdf-lib";
import { db } from "@/db";
import { clients, designFiles, leads, memberships, paperAsks, poLines, procurementItems, procurementProjects, products, purchaseOrders, receiptLines, studios, submittals, suppliers, tasks, users, type Role } from "@/db/schema";
import { sweep } from "@/lib/automation-service";
import * as lib from "@/lib/library-service";
import { addDays, today } from "@/lib/procurement";
import { addItems, codesOn, createDirectPo, decidePo, markPoSent, recordReceipt, submitPo, updateDraftPo, type Actor } from "@/lib/procurement-service";
import * as mar from "@/lib/submittal-service";

const D = today(), tag = `mar-${Date.now()}`;
const A = {} as Record<Role, Actor>;
let stranger: Actor, job: typeof leads.$inferSelect, ours: string, theirs: string, door: typeof products.$inferSelect;
const person = async (role: Role, studioId: string, name: string = role): Promise<Actor> => {
  const [u] = await db.insert(users).values({ email: `${tag}-${name}@example.test`, name, passwordHash: "x" }).returning();
  await db.insert(memberships).values({ userId: u.id, studioId, role });
  return { studioId, userId: u.id, name, role };
};
const rows = () => db.select().from(submittals).where(eq(submittals.leadId, job.id)).orderBy(submittals.number);
const spec = { room: "Lobby", trade: "joinery" as const, spec: "FD60", unit: "pcs", quantity: 4, wastagePct: 0, budgetRateFils: 1_000_00, requiredOn: null, leadTimeDays: null };
const fields = { name: "Steel door", spec: null, maker: null, place: null, sentTo: "Consultant", reference: null, differs: null, sample: false };

before(async () => {
  const [s, t] = await db.insert(studios).values([{ name: `${tag} A` }, { name: `${tag} B` }]).returning();
  for (const role of ["owner", "salesperson", "surveyor", "project_manager", "designer", "buyer", "accountant"] as Role[]) A[role] = await person(role, s.id);
  stranger = await person("owner", t.id, "stranger");
  const [c] = await db.insert(clients).values({ studioId: s.id, name: "Noor" }).returning();
  [job] = await db.insert(leads).values({ studioId: s.id, clientId: c.id, title: "برج Tower", projectType: "office", stage: "won", ownerId: A.salesperson.userId, wonValueAed: 100_000, closedAt: new Date() }).returning();
  await db.insert(procurementProjects).values({ studioId: s.id, leadId: job.id, budgetFils: 90_000_00, siteAddress: "Dubai" });
  [{ id: ours }, { id: theirs }] = await db.insert(suppliers).values([{ studioId: s.id, name: "Doors", status: "active" as const, token: `${tag}-doors-0000000000000` }, { studioId: s.id, name: "Rival", status: "active" as const }]).returning();
  [door] = await db.insert(products).values({ studioId: s.id, code: "SD-60/A", name: "Steel door, FD60, 900 × 2100", unit: "pcs", trade: "joinery", costFils: 900_00, priceFils: 1_500_00, supplierId: ours, brand: "Dorma" }).returning();
});
after(async () => {
  await db.delete(studios).where(like(studios.name, `${tag}%`));
  await db.delete(users).where(like(users.email, `${tag}%`));
  await db.$client.end();
});

it("takes an item from the library, only from their own", async () => {
  const found = await lib.toBuy(job.studioId, "steel door");
  assert.deepEqual([found[0].id, found[0].fils, found[0].word], [door.id, 900_00, "ask"]);
  assert.deepEqual(await lib.toBuy(stranger.studioId, "steel door"), []);
  await addItems(A.buyer, job.id, [{ ...spec, name: door.name, productId: door.id }, { ...spec, name: "Skirting, own design", productId: "00000000-0000-4000-8000-000000000000" }]);
  const items = await db.select().from(procurementItems).where(eq(procurementItems.leadId, job.id));
  assert.equal(items.find((i) => i.name === door.name)!.productId, door.id);
  assert.equal(items.find((i) => i.name !== door.name)!.productId, null);
});

it("prepares every request at once and asks for the papers", async () => {
  await assert.rejects(mar.startAll(A.surveyor, job.id), /role/);
  await assert.rejects(mar.startAll(stranger, job.id), /not found/i);
  assert.equal((await mar.listSubmittals(A.designer, job.id)).left, 2);
  assert.deepEqual(await mar.startAll(A.project_manager, job.id), { made: 2, papers: 3 });
  assert.equal((await db.select().from(paperAsks).where(eq(paperAsks.productId, door.id))).length, 3);
  await assert.rejects(mar.startAll(A.project_manager, job.id), /already/);
  const { rows: list, left } = await mar.listSubmittals(A.surveyor, job.id);
  assert.deepEqual([list.length, left, list.find((r) => r.productId)!.maker, list.find((r) => r.productId)!.papers!.missing.length], [2, 0, "Dorma", 3]);
  assert.deepEqual((await mar.listSubmittals(stranger, job.id)).rows, []);
});

it("puts the form and the papers in one file", async () => {
  const [r] = (await rows()).filter((x) => x.productId);
  const doc = await PDFDocument.create(); doc.addPage(); doc.addPage();
  await lib.sendPaper(`${tag}-doors-0000000000000`, door.id, "fire_certificate", { name: "fire.pdf", data: Buffer.from(await doc.save()) }, addDays(D, 100));
  const f = await mar.pack(A.project_manager, r.id);
  assert.equal(f.name, "MAR-001.pdf".replace("001", String(r.number).padStart(3, "0")));
  assert.equal((await PDFDocument.load(f.data)).getPageCount(), 3);
  await db.update(designFiles).set({ expiresOn: addDays(D, -1) }).where(eq(designFiles.productId, door.id));
  assert.equal((await PDFDocument.load((await mar.pack(A.project_manager, r.id)).data)).getPageCount(), 1, "a certificate that ran out isn't sent");
  await assert.rejects(mar.pack(stranger, r.id), /not found/i);
  await assert.rejects(mar.pack(A.surveyor, r.id), /role/);
});

it("follows a request to the stamp, chases it and keeps what was sent", async () => {
  const [r] = (await rows()).filter((x) => x.productId);
  await assert.rejects(mar.answerOne(A.project_manager, r.id, "approved", D, null), /isn't with them/);
  await assert.rejects(mar.sendOne(A.project_manager, r.id, "Consultant", addDays(D, 1)), /future/);
  await mar.sendOne(A.project_manager, r.id, "Consultant", addDays(D, -9));
  await assert.rejects(mar.saveOne(A.project_manager, r.id, fields), /revision/);
  await assert.rejects(mar.dropOne(A.project_manager, r.id), /kept/);
  const open = () => db.select().from(tasks).where(and(eq(tasks.studioId, job.studioId), isNull(tasks.doneAt), like(tasks.autoKey, "mar:%")));
  await sweep(job.studioId); await sweep(job.studioId);
  assert.deepEqual((await open()).map((t) => t.assigneeId), [A.project_manager.userId], "chased once");
  await assert.rejects(mar.answerOne(A.project_manager, r.id, "resubmit", D, null), /what they said/);
  await mar.answerOne(A.project_manager, r.id, "resubmit", D, "Show the hinge");
  assert.equal((await open()).length, 0);
  await sweep(job.studioId);
  assert.match((await open())[0].title, /again/);
  await mar.reviseOne(A.project_manager, r.id);
  const [x] = (await rows()).filter((y) => y.id === r.id);
  assert.deepEqual([x.status, x.revision, x.number], ["draft", 1, r.number]);
});

it("won't let unapproved materials through without a manager, and reads the code on the box", async () => {
  const [item] = await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, job.id), eq(procurementItems.productId, door.id)));
  const order = async (supplier: string, quantity: number) => {
    const po = await createDirectPo(A.buyer, job.id, supplier, [item.id]);
    const [line] = await db.select().from(poLines).where(eq(poLines.poId, po));
    await updateDraftPo(A.buyer, po, { lines: { [line.id]: { quantity, rateFils: 900_00 } }, discountFils: 0, deliveryFils: 0, advancePct: 0, expectedOn: D, paymentTerms: null, deliveryAddress: "Site", notes: null });
    return { po, line, auto: await submitPo(A.buyer, po) };
  };
  const o = await order(ours, 2);
  assert.equal(o.auto, false);
  assert.match((await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, o.po)))[0].approvalReasons.join(), /isn't approved yet: MAR-\d+ Rev 1 hasn't been sent/);
  await decidePo(A.owner, o.po, true, null);
  await markPoSent(A.buyer, o.po);
  const [r] = (await rows()).filter((x) => x.productId);
  await mar.sendOne(A.project_manager, r.id, "Consultant", D);
  await mar.answerOne(A.project_manager, r.id, "noted", D, "Colour to match");
  const other = await order(theirs, 2);
  assert.ok(!(await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, other.po)))[0].approvalReasons.some((x) => /MAR/.test(x)), "approved as noted is approved");
  // The material on the schedule becomes another one: the approval was for something else.
  await db.update(procurementItems).set({ spec: "FD30" }).where(eq(procurementItems.id, item.id));
  await db.delete(purchaseOrders).where(eq(purchaseOrders.id, other.po));
  const changed = await order(theirs, 1);
  assert.match((await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, changed.po)))[0].approvalReasons.join(), /was changed after MAR-\d+ Rev 1 was approved/);
  assert.equal((await codesOn(db, o.po)).get(o.line.id), "SD-60/A");
  assert.equal((await codesOn(db, changed.po)).size, 0, "another supplier's code says nothing about theirs");
  const came = (accepted: number, rejected: number, code: string | null) => ({ receivedOn: D, deliveryNoteNo: null, note: null, lines: { [o.line.id]: { accepted, rejected, rejectReason: rejected ? "Wrong item" : null, code } } });
  await assert.rejects(recordReceipt(A.surveyor, o.po, came(2, 0, "SD-60/B")), /the box says SD-60\/B, but SD-60\/A was ordered/);
  await recordReceipt(A.surveyor, o.po, came(0, 1, "SD-60/B"));
  await recordReceipt(A.surveyor, o.po, came(1, 0, "ref sd 60 a"));
  await recordReceipt(A.surveyor, o.po, came(1, 0, null));
  const got = await db.select().from(receiptLines).where(eq(receiptLines.poLineId, o.line.id)).orderBy(desc(receiptLines.accepted));
  assert.deepEqual(got.map((g) => g.code).sort(), ["SD-60/B", "ref sd 60 a", null].sort());
});
