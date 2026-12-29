/** What is looked at before something is bought: details, packs, samples, changes and who said that the list is right. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { clients, itemChanges, leads, memberships, notifications, poLines, procurementItems, products, purchaseOrders, rfqItems, rfqQuotes, stockMoves, studios, tasks, users, type Role } from "@/db/schema";
import { KINDS, gapsOf, kindOf, missingOf, packed, papersOf, withAnswers, type Facts } from "@/lib/buy-check";
import { ARABIC } from "@/lib/arabic";
import { readDone, readMore } from "@/lib/made";
import { tongueOf } from "@/lib/say";
import * as checks from "@/lib/order-check-service";
import { addDays, today } from "@/lib/procurement";
import * as svc from "@/lib/procurement-service";

const D = today(), tag = `check-${Date.now()}`;
const thing = (name: string, spec: string | null = null) => ({ name, spec, trade: "other" });
const facts = (f: Partial<Facts> = {}): Facts => ({ toOrder: 10, unit: "pcs", requiredOn: D, budgetRateFils: 100, product: null, ...f });

describe("what has to be written down", () => {
  it("knows what a thing is and what is missing", () => {
    assert.deepEqual(missingOf(thing("Porcelain floor tile")), ["size", "slip", "finish"]);
    assert.deepEqual(missingOf(thing("Porcelain floor tile", "60 x 60 cm, matt, R10")), []);
    assert.deepEqual(missingOf(thing("MS plate", "10 mm")), ["standard", "size"]);
    assert.deepEqual(missingOf(thing("MS plate", "10 mm, 1200 x 2400, S275")), [], "a grade names the standard");
    assert.deepEqual(missingOf(thing("Emulsion paint", "matt, RAL 9010")), []);
    assert.equal(kindOf(thing("Tile adhesive"))?.key, "adhesive");
    assert.equal(kindOf(thing("Ceiling tile"))?.key, "ceiling");
    assert.equal(kindOf(thing("Door handle"))?.key, "hardware");
    assert.equal(kindOf(thing("Marble look dining table"))?.key, "furniture");
    assert.equal(kindOf(thing("Wooden door"))?.key, "door");
    assert.equal(kindOf(thing("Tile installation")), null, "work isn't goods");
  });
  it("finds the answers again that were written down, and leaves out what doesn't matter", () => {
    for (const k of KINDS) {
      const name = ({ fixing: "Screws", steel: "MS plate", ceiling: "Ceiling tile", textile: "Curtain", sanitary: "Basin", electrical: "Socket", hardware: "Hinge", floor: "Skirting", furniture: "Sofa", plasterboard: "Gypsum board", board: "MDF", light: "Downlight", stone: "Marble", door: "Door", insulation: "Rock wool", cable: "Cable", glass: "Mirror", laminate: "HPL", tile: "Tile", paint: "Paint", adhesive: "Glue" } as Record<string, string>)[k.key];
      assert.equal(kindOf(thing(name))?.key, k.key, name);
      const spec = withAnswers(null, Object.fromEntries(k.needs.map((p) => [p, "as drawn"])));
      assert.deepEqual(missingOf(thing(name, spec)), [], name);
    }
    assert.deepEqual(missingOf(thing("Porcelain floor tile"), ["slip"]), ["size", "finish"]);
    assert.deepEqual(papersOf(thing("Tile"), { tile: [] }), []);
  });
  it("asks for whole packs and the least they sell", () => {
    assert.equal(packed(25, { packSize: 10, minQty: null }), 30);
    assert.equal(packed(30, { packSize: 10, minQty: null }), 30);
    assert.equal(packed(3, { packSize: null, minQty: 12 }), 12);
    assert.equal(packed(2.5, { packSize: 1.44, minQty: 4 }), 4.32);
    const p = { packSize: 10, minQty: null, onHand: 0, status: null, known: true, confirmedDays: 1 };
    assert.deepEqual(gapsOf(thing("Tile"), facts({ toOrder: 25, product: p })).map((g) => [g.key, g.make]), [["pack", 30]], "a product from their own list says the rest");
    assert.deepEqual(gapsOf(thing("Tile"), facts({ product: { ...p, onHand: 40, status: "none", confirmedDays: 99 } })).map((g) => g.key), ["gone", "stock"]);
    assert.deepEqual(gapsOf(thing("Brass knob", "ref K-120"), facts({ idle: [{ name: "Brass knob, round", onHand: 5, unit: "pcs" }] })).map((g) => g.key), ["idle"]);
    assert.deepEqual(gapsOf(thing("Tile"), facts({ toOrder: 0 })), []);
  });
});

it("says all of it in Arabic", () => {
  const ar = tongueOf("ar", ARABIC), left: string[] = [];
  const latin = (s: string) => readMore(ar, s).replace(/\u2068[^\u2069]*\u2069/g, "").match(/[A-Za-z]{2,}/) && left.push(`${s} => ${readMore(ar, s)}`);
  for (const f of ["src/lib/order-check-service.ts", "src/lib/buy-check.ts"]) for (const m of readFileSync(f, "utf8").matchAll(/(?:fail\(|say: t\(|label: |asks: |out\.push\()"([^"]+)"/g)) if (!Object.hasOwn(ARABIC, m[1])) left.push(m[1]);
  for (const s of ["Oak door, still open: Fire rating isn't written down; Sold in packs of 10 pcs: ask for 30 pcs, not 25 pcs; 40 pcs in your store already", "Oak door costs 12% more than last time: AED 70.00 instead of AED 50.00", "Hasn't looked at the list since it last changed: Design, Procurement",
    "Changed after it was ordered: Oak door", "Villa. It was: Oak door, 2 pcs. Now: Oak door, 3 pcs. Why: Whole packs", "The sample of Oak door isn't finished. Write down what came out of it first.", "Look at the list before it is bought: Villa", "Complete 2 items before ordering: Villa", "Tiles: something isn't right on PO-0001", "No approval asked for yet: Oak door"]) latin(s);
  assert.deepEqual(left, []);
  assert.match(readDone(ar, "Design looked at the list: it is right"), /التصميم/);
});

describe("on a job", () => {
  let studioId = "", leadId = "", supplierId = "", other = "";
  const actors = {} as Record<Role, svc.Actor>, userIds: string[] = [];
  before(async () => {
    studioId = (await db.insert(studios).values({ name: tag }).returning())[0].id;
    for (const role of ["owner", "buyer", "designer", "estimator", "surveyor"] as Role[]) {
      const [u] = await db.insert(users).values({ email: `${tag}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
      userIds.push(u.id);
      await db.insert(memberships).values({ userId: u.id, studioId, role });
      actors[role] = { studioId, userId: u.id, name: role, role };
    }
    const [c] = await db.insert(clients).values({ studioId, name: "Client" }).returning();
    leadId = (await db.insert(leads).values({ studioId, clientId: c.id, title: "Villa", projectType: "villa", stage: "won" }).returning())[0].id;
    await svc.saveProject(actors.buyer, leadId, { budgetFils: 50_000_000, siteAddress: "Site", siteContact: null, siteContactPhone: null, deliveryNotes: null, handoverDate: null });
    const s = (name: string) => svc.saveSupplier(actors.buyer, null, { name, trn: "100000000000003", leadTimeDays: 5 });
    [supplierId, other] = [await s("Tiles one"), await s("Tiles two")];
  });
  after(async () => {
    await db.delete(studios).where(eq(studios.id, studioId));
    await db.delete(users).where(inArray(users.id, userIds));
    await db.$client.end();
  });
  const add = async (name: string, spec: string | null, quantity = 10, extra: Partial<svc.ItemInput> = {}) => {
    await svc.addItems(actors.buyer, leadId, [{ name, spec, trade: "stone_tile", quantity, unit: "pcs", room: null, budgetRateFils: 5_000, requiredOn: addDays(D, 20), leadTimeDays: 5, wastagePct: 0, ...extra }]);
    return (await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, leadId), eq(procurementItems.name, name))))[0];
  };
  const order = async (itemId: string) => {
    const id = await svc.createDirectPo(actors.buyer, leadId, supplierId, [itemId]);
    await db.update(purchaseOrders).set({ expectedOn: addDays(D, 9) }).where(eq(purchaseOrders.id, id));
    return id;
  };
  const poOf = async (id: string) => (await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)))[0];

  it("asks each supplier for what the list doesn't say, and keeps their words on the order", async () => {
    const i = await add("Porcelain tile", "60 x 60 cm, matt");
    const rfqId = await svc.createRfq(actors.buyer, leadId, { title: "Tiles", dueOn: addDays(D, 3), notes: null, itemIds: [i.id], supplierIds: [supplierId, other] });
    const [line] = await db.select().from(rfqItems).where(eq(rfqItems.rfqId, rfqId));
    assert.deepEqual(line.asks, ["slip"]);
    const quotes = await db.select().from(rfqQuotes).where(eq(rfqQuotes.rfqId, rfqId)), q = quotes.find((x) => x.supplierId === supplierId)!;
    await svc.enterQuote(actors.buyer, q.id, { rates: { [line.id]: 4_000 }, lineNotes: { [line.id]: "R10, made in Oman" }, deliveryFils: 0, leadTimeDays: 5, validUntil: null, paymentTerms: null, note: null });
    const [poId] = await svc.awardRfq(actors.buyer, rfqId, { [line.id]: q.id }, "Only one priced it");
    const [l] = await db.select().from(poLines).where(eq(poLines.poId, poId));
    assert.equal(l.confirmed, "R10, made in Oman");
    assert.equal(await svc.submitPo(actors.buyer, poId), true, "nothing is missing any more");

    // A change now is told to everyone, and somebody has to tell the supplier.
    await assert.rejects(svc.updateItem(actors.buyer, i.id, { ...i, spec: "60 x 60 cm, gloss" }, null), /Say why it changes/);
    await svc.updateItem(actors.buyer, i.id, { ...i, spec: "60 x 60 cm, gloss" }, "The client saw it in the light");
    const [c] = await db.select().from(itemChanges).where(eq(itemChanges.itemId, i.id));
    assert.equal(c.stage, "ordered"); assert.match(c.was, /matt/); assert.match(c.now, /gloss/); assert.equal(c.why, "The client saw it in the light");
    const told = await db.select({ id: notifications.userId }).from(notifications).where(and(eq(notifications.studioId, studioId), eq(notifications.title, "Changed after it was ordered: Porcelain tile")));
    assert.deepEqual(told.map((x) => x.id).sort(), [actors.designer.userId, actors.estimator.userId].sort());
    assert.equal((await db.select().from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.autoKey, `changed:${i.id}`)))).length, 1);
    assert.equal((await checks.changesOf(studioId, { days: 90 })).length, 1);

    // The supplier looks at the lines and finds something.
    await svc.markPoSent(actors.buyer, poId);
    const po = await poOf(poId);
    await checks.queryByToken(po.token, { name: "Ravi", text: "We only have it in R9" });
    assert.equal((await checks.openQueries(studioId)).length, 1);
    await assert.rejects(checks.answerQuery(actors.designer, poId, "ok"), /can't/);
    await checks.answerQuery(actors.buyer, poId, "R9 is fine for the bedrooms");
    assert.equal((await poOf(poId)).queryAnswer, "R9 is fine for the bedrooms");
    await svc.acknowledgeByToken(po.token, { name: "Ravi", promisedOn: addDays(D, 9) });
    assert.equal((await checks.openQueries(studioId)).length, 0);
  });

  it("has a manager look when something is missing, dearer or from one supplier without a word why", async () => {
    const bad = await add("Ceramic wall tile", null, 30);
    const po = await order(bad.id);
    assert.equal(await svc.submitPo(actors.buyer, po), false);
    const reasons = (await poOf(po)).approvalReasons;
    assert.match(reasons.join("\n"), /Ceramic wall tile, still open: Size isn't written down; Slip rating isn't written down; Surface finish isn't written down/);
    assert.match(reasons.join("\n"), /Only one supplier was asked/);
    await svc.decidePo(actors.owner, po, false, "Complete it");
    await svc.cancelPo(actors.buyer, po, "again");
    await assert.rejects(checks.fillDetails(actors.buyer, bad.id, {}, []), /Write at least one/);
    await checks.fillDetails(actors.buyer, bad.id, { size: "300 x 600 mm", finish: "matt" }, ["slip"]);
    const again = await order(bad.id);
    await db.update(purchaseOrders).set({ singleReason: "Same as on site" }).where(eq(purchaseOrders.id, again));
    assert.equal(await svc.submitPo(actors.buyer, again), true);

    const more = await add("Ceramic wall tile ", "300 x 600 mm, matt, R9", 5, { budgetRateFils: 7_000 });
    const dear = await order(more.id);
    assert.equal(await svc.submitPo(actors.buyer, dear), false);
    assert.match((await poOf(dear)).approvalReasons.join(), /costs 40% more than last time/);
  });

  it("fits the packs, and sees what is on the shelf", async () => {
    const [p] = await db.insert(products).values({ studioId, code: "GR", name: "Grout grey", unit: "pcs", costFils: 1_000, priceFils: 2_000, reorderAt: 0, packSize: 12, supplierId }).returning();
    const i = await add("Grout grey", "cementitious, 5 kg", 10, { wastagePct: 10 });
    assert.equal(i.productId, p.id);
    const gaps = async () => (await checks.openChecks(db, studioId)).find((r) => r.id === i.id)!.gaps.map((g) => g.key);
    assert.deepEqual(await gaps(), ["pack"]);
    await checks.fitPacks(actors.buyer, i.id);
    assert.equal((await db.select().from(procurementItems).where(eq(procurementItems.id, i.id)))[0].quantity, 12);
    await assert.rejects(checks.fitPacks(actors.buyer, i.id), /fits already/);
    await db.insert(stockMoves).values({ studioId, productId: p.id, quantity: 20, createdAt: new Date(Date.now() - 200 * 86_400_000) });
    assert.deepEqual(await gaps(), ["stock"]);
    assert.deepEqual((await checks.idleStock(db, studioId)).map((x) => [x.name, x.onHand, x.worthFils]), [["Grout grey", 20, 20_000]]);
  });

  it("makes one first, for nothing, and only then all of it", async () => {
    const i = await add("Feature wall tile", "300 x 300 mm, gloss, R9");
    const sample = await checks.askSample(actors.buyer, i.id);
    await assert.rejects(checks.askSample(actors.buyer, i.id), /already/);
    const po = await order(sample);
    await svc.submitPo(actors.buyer, po);
    assert.notEqual((await poOf(po)).status, "draft", "an order for nothing goes out");
    const all = await order(i.id);
    await assert.rejects(svc.submitPo(actors.buyer, all), /The sample of Feature wall tile isn't finished/);
    await assert.rejects(checks.finishSample(actors.buyer, sample, { note: " ", spec: null }), /Write what was changed/);
    await checks.finishSample(actors.buyer, sample, { note: "Edge polished", spec: "300 x 300 mm, gloss, R9, polished edge" });
    assert.match((await db.select().from(procurementItems).where(eq(procurementItems.id, i.id)))[0].spec!, /polished edge/);
    await svc.submitPo(actors.buyer, all);
    assert.notEqual((await poOf(all)).status, "draft");
  });

  it("knows who looked at the list, and that a change needs another look", async () => {
    await assert.rejects(checks.signSchedule(actors.estimator, leadId, "design"), /can't/);
    for (const [who, side] of [["designer", "design"], ["estimator", "estimation"], ["buyer", "buying"]] as const) await checks.signSchedule(actors[who], leadId, side);
    assert.ok((await checks.signsOf(db, leadId)).every((s) => s.state === "ok"));
    await add("Late tile", "100 x 100 mm, matt, R11");
    assert.deepEqual((await checks.signsOf(db, leadId)).map((s) => [s.state, s.since]), [["changed", 1], ["changed", 1], ["changed", 1]]);
  });

  it("gives whoever buys one task a job, and takes it back", async () => {
    await add("Marble slab", null, 3);
    const mine = () => db.select().from(tasks).where(and(eq(tasks.studioId, studioId), eq(tasks.autoKey, `check:${leadId}`)));
    await db.transaction((tx) => checks.sweepChecks(tx, studioId, { check: true, signs: false }, 30));
    await db.transaction((tx) => checks.sweepChecks(tx, studioId, { check: true, signs: true }, 30));
    const [t] = await mine();
    assert.match(t.note!, /Marble slab, still open: Thickness isn't written down/); assert.equal(t.assigneeId, actors.buyer.userId); assert.equal(t.doneAt, null);
    await db.transaction((tx) => checks.sweepChecks(tx, studioId, { check: false, signs: false }, 30));
    assert.ok((await mine())[0].doneAt);
  });

  it("lets design sign which papers each kind needs", async () => {
    await assert.rejects(checks.savePapers(actors.buyer, {}), /can't/);
    await checks.savePapers(actors.designer, { tile: ["test"] });
    const l = await checks.paperList(studioId);
    assert.equal(l.by, "designer"); assert.deepEqual(l.kinds.find((k) => k.key === "tile")!.papers, ["test"]); assert.deepEqual(l.kinds.find((k) => k.key === "door")!.papers, []);
  });
});
