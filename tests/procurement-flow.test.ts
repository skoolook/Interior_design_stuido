/**
 * Runs the whole buying chain against a real database. Needs DATABASE_URL to
 * point at a migrated database; everything it creates sits in its own studios,
 * which are deleted at the end.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { receipts,
  clients,
  leads,
  memberships,
  poFiles,
  poLines,
  procurementEvents,
  procurementItems,
  purchaseOrders,
  rfqItems,
  rfqQuotes,
  studioSettings,
  studios,
  supplierInvoices,
  users,
  type Role,
} from "@/db/schema";
import { addDays, today } from "@/lib/procurement";
import * as svc from "@/lib/procurement-service";
import * as store from "@/lib/stock-service";

const D = today();
const tag = `test-${Date.now()}`;
const studioIds: string[] = [];
const userIds: string[] = [];

async function makeStudio(name: string, roles: Role[]) {
  const [studio] = await db.insert(studios).values({ name: `${tag} ${name}` }).returning();
  studioIds.push(studio.id);
  const actors = {} as Record<Role, svc.Actor>;
  for (const role of roles) {
    const [u] = await db
      .insert(users)
      .values({ email: `${tag}-${name}-${role}@example.test`, name: `${name} ${role}`, passwordHash: "x" })
      .returning();
    userIds.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: studio.id, role });
    actors[role] = { studioId: studio.id, userId: u.id, name: u.name, role };
  }
  const [client] = await db.insert(clients).values({ studioId: studio.id, name: "Client" }).returning();
  const [lead] = await db
    .insert(leads)
    .values({ studioId: studio.id, clientId: client.id, title: "Villa", projectType: "villa", stage: "won", wonValueAed: 500_000 })
    .returning();
  return { studio, lead, actors };
}

const project = (budgetFils: number) => ({
  budgetFils,
  siteAddress: "Villa 1, Al Barari",
  siteContact: null,
  siteContactPhone: null,
  deliveryNotes: null,
  handoverDate: null,
});
const supplier = (name: string, extra: Partial<svc.SupplierInput> = {}): svc.SupplierInput => ({
  name,
  trn: "100000000000003",
  leadTimeDays: 14,
  ...extra,
});
const item = (name: string, quantity: number, rateAed: number, wastagePct = 0): svc.ItemInput => ({
  name,
  quantity,
  unit: "sqm",
  trade: "flooring",
  room: null,
  // Everything that decides what arrives is written down, so only the spending rules speak up.
  spec: "60 x 60 cm, 10 mm, matt, R10",
  budgetRateFils: rateAed * 100,
  requiredOn: null,
  leadTimeDays: null,
  wastagePct,
});
const quote = (rates: Record<string, number>): svc.QuoteInput => ({
  rates,
  lineNotes: {},
  deliveryFils: 0,
  leadTimeDays: 10,
  validUntil: addDays(D, 30),
  paymentTerms: null,
  note: null,
});
const says = (re: RegExp) => (e: unknown) => {
  assert.ok(e instanceof svc.ProcurementError, `expected a ProcurementError, got ${e}`);
  assert.match(e.message, re);
  return true;
};
const poOf = async (id: string) => (await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)))[0];
const linesOf = (id: string) => db.select().from(poLines).where(eq(poLines.poId, id)).orderBy(poLines.position);
const itemsOf = (leadId: string) => db.select().from(procurementItems).where(eq(procurementItems.leadId, leadId));

/** A sent order for one item, ready to receive against. */
async function sentPo(a: svc.Actor, approver: svc.Actor, leadId: string, supplierId: string, i: svc.ItemInput) {
  await svc.addItems(a, leadId, [i]);
  const row = (await itemsOf(leadId)).find((x) => x.name === i.name)!;
  const poId = await svc.createDirectPo(a, leadId, supplierId, [row.id]);
  if (!(await svc.submitPo(a, poId))) await svc.decidePo(approver, poId, true, null);
  await svc.markPoSent(a, poId);
  return { poId, itemId: row.id, line: (await linesOf(poId))[0] };
}
const receive = (lineId: string, accepted: number, rejected = 0) => ({
  receivedOn: D,
  deliveryNoteNo: null,
  note: null,
  lines: { [lineId]: { accepted, rejected, rejectReason: rejected ? "Damaged" : null } },
});
const invoice = (invoiceNo: string, netAed: number) => ({
  invoiceNo,
  invoicedOn: D,
  dueOn: null,
  netFils: netAed * 100,
  vatFils: netAed * 5,
});

let A: Awaited<ReturnType<typeof makeStudio>>;
let B: Awaited<ReturnType<typeof makeStudio>>;

before(async () => {
  A = await makeStudio("A", ["owner", "sales_manager", "project_manager", "estimator", "designer", "surveyor", "salesperson"]);
  B = await makeStudio("B", ["owner"]);
});
after(async () => {
  try {
    if (studioIds.length) await db.delete(studios).where(inArray(studios.id, studioIds));
    if (userIds.length) await db.delete(users).where(inArray(users.id, userIds));
  } finally {
    await db.$client.end();
  }
});

describe("buying chain", () => {
  let s1: string, s2: string, rfqId: string, poIds: string[];
  let items: (typeof procurementItems.$inferSelect)[];

  it("sets up a project, suppliers and a schedule", async () => {
    const pm = A.actors.project_manager;
    await svc.saveProject(pm, A.lead.id, project(5_000_000));
    s1 = await svc.saveSupplier(pm, null, supplier("Tile Co"));
    s2 = await svc.saveSupplier(pm, null, supplier("Stone LLC", { advancePct: 50 }));
    await assert.rejects(svc.saveSupplier(pm, null, supplier("TILE CO")), says(/already have a supplier/));
    await svc.addItems(pm, A.lead.id, [item("Tile", 100, 90, 10), item("Marble", 20, 700)]);
    items = await itemsOf(A.lead.id);
    assert.equal(items.length, 2);
  });

  it("collects quotes by link and by hand", async () => {
    const pm = A.actors.project_manager;
    rfqId = await svc.createRfq(pm, A.lead.id, {
      title: "Floors",
      dueOn: addDays(D, 5),
      notes: null,
      itemIds: items.map((i) => i.id),
      supplierIds: [s1, s2],
    });
    const lines = await db.select().from(rfqItems).where(eq(rfqItems.rfqId, rfqId));
    const tile = lines.find((l) => l.name === "Tile")!;
    const marble = lines.find((l) => l.name === "Marble")!;
    assert.equal(tile.quantity, 110, "wastage is included");
    const quotes = await db.select().from(rfqQuotes).where(eq(rfqQuotes.rfqId, rfqId));
    const q1 = quotes.find((q) => q.supplierId === s1)!;
    const q2 = quotes.find((q) => q.supplierId === s2)!;
    await assert.rejects(svc.submitQuoteByToken("nope", quote({})), says(/not valid/));
    await assert.rejects(svc.submitQuoteByToken(q1.token, quote({})), says(/at least one/));
    await svc.submitQuoteByToken(q1.token, quote({ [tile.id]: 8_000 }));
    await svc.enterQuote(pm, q2.id, quote({ [tile.id]: 7_500, [marble.id]: 65_000 }));

    // Only two of three quotes, so a reason is required.
    const picks = { [tile.id]: q2.id, [marble.id]: q2.id };
    await assert.rejects(svc.awardRfq(pm, rfqId, picks, null), says(/only 2 of the 3/));
    await assert.rejects(svc.awardRfq(pm, rfqId, { [marble.id]: q1.id }, "x"), says(/didn't price/));
    poIds = await svc.awardRfq(pm, rfqId, { [tile.id]: q1.id, [marble.id]: q2.id }, "Tile Co stock is in Dubai");
    assert.equal(poIds.length, 2);
    await assert.rejects(svc.awardRfq(pm, rfqId, picks, "x"), says(/already closed/));
    await assert.rejects(svc.submitQuoteByToken(q1.token, quote({ [tile.id]: 1 })), says(/closed/));
  });

  it("won't put the same item on two orders", async () => {
    await assert.rejects(
      svc.createDirectPo(A.actors.project_manager, A.lead.id, s1, [items[0].id]),
      says(/already fully ordered/),
    );
  });

  it("approves small orders and holds large ones for someone else", async () => {
    const pos = await Promise.all(poIds.map(poOf));
    const tilePo = pos.find((p) => p.supplierId === s1)!; // 110 × 80 = 8,800
    const marblePo = pos.find((p) => p.supplierId === s2)!; // 20 × 650 = 13,000
    assert.equal(tilePo.netFils, 880_000);
    assert.equal(tilePo.totalFils, 924_000);
    const owner = A.actors.owner;
    assert.equal(await svc.submitPo(A.actors.project_manager, tilePo.id), true);
    assert.equal(await svc.submitPo(owner, marblePo.id), false);
    await assert.rejects(svc.markPoSent(owner, marblePo.id), says(/approved order/));
    await assert.rejects(svc.decidePo(A.actors.project_manager, marblePo.id, true, null), says(/role/));
    await assert.rejects(svc.decidePo(owner, marblePo.id, true, null), says(/another manager/));
    await svc.decidePo(A.actors.sales_manager, marblePo.id, true, null);
    assert.equal((await poOf(marblePo.id)).status, "approved");
  });

  it("takes confirmation, part deliveries and rejects, and guards quantities", async () => {
    const pm = A.actors.project_manager;
    const po = (await Promise.all(poIds.map(poOf))).find((p) => p.supplierId === s2)!;
    const [line] = await linesOf(po.id);
    await assert.rejects(svc.recordReceipt(pm, po.id, receive(line.id, 1)), says(/with the supplier/));
    await svc.markPoSent(pm, po.id);
    await svc.acknowledgeByToken(po.token, { name: "Ravi", promisedOn: addDays(D, 9) });
    await assert.rejects(svc.acknowledgeByToken(po.token, { name: "Ravi", promisedOn: addDays(D, 9) }), says(/can't be confirmed/));
    await svc.progressByToken(po.token, { progress: "customs", promisedOn: addDays(D, 12), note: null });
    assert.equal((await poOf(po.id)).promisedOn, addDays(D, 12));

    await svc.recordReceipt(A.actors.surveyor, po.id, receive(line.id, 8, 2));
    await assert.rejects(svc.recordReceipt(pm, po.id, receive(line.id, 13)), says(/Only 12/));
    await assert.rejects(svc.cancelPo(A.actors.owner, po.id, "x"), says(/Close it instead/));
  });

  it("matches invoices to the order and to goods accepted", async () => {
    const pm = A.actors.project_manager;
    const owner = A.actors.owner;
    const po = (await Promise.all(poIds.map(poOf))).find((p) => p.supplierId === s2)!;
    // 13,000 net, 50% advance, 8 of 20 accepted: 6,500 + 6,500 × 40% = 9,100 billable.
    await svc.addInvoice(pm, po.id, invoice("INV-1", 9_100));
    await assert.rejects(svc.addInvoice(pm, po.id, invoice("inv-1", 10)), says(/already entered/));
    await svc.addInvoice(pm, po.id, invoice("INV-2", 1_000));
    const rows = await db.select().from(supplierInvoices).where(eq(supplierInvoices.poId, po.id));
    const one = rows.find((r) => r.invoiceNo === "INV-1")!;
    const two = rows.find((r) => r.invoiceNo === "INV-2")!;
    await assert.rejects(svc.payInvoice(owner, one.id, { paidOn: D, paymentRef: "TT1" }), says(/approved invoice/));
    await svc.decideInvoice(owner, one.id, true, null);
    await assert.rejects(svc.decideInvoice(owner, two.id, true, null), says(/ahead of goods/));
    await svc.decideInvoice(owner, two.id, false, "Billed too early");
    await svc.payInvoice(owner, one.id, { paidOn: D, paymentRef: "TT1" });
    await assert.rejects(svc.decideInvoice(owner, one.id, false, "x"), says(/already paid/));
    await svc.addInvoice(pm, po.id, invoice("INV-2", 500)); // a rejected number can be re-entered
  });

  it("frees the undelivered balance when an order is closed", async () => {
    const pm = A.actors.project_manager;
    const po = (await Promise.all(poIds.map(poOf))).find((p) => p.supplierId === s2)!;
    const [line] = await linesOf(po.id);
    await svc.closePo(pm, po.id, "Supplier out of stock");
    const p = (await svc.itemProgress(db, [line.itemId])).get(line.itemId);
    assert.deepEqual(p, { ordered: 8, committed: 8, placed: 8, delivered: 8, stock: 0, made: 0 });
    const again = await svc.createDirectPo(pm, A.lead.id, s1, [line.itemId]);
    assert.equal((await linesOf(again))[0].quantity, 12);
    // Tile order 8,800 + what was billed on the closed one, 9,100 (more than the 5,200 that arrived).
    assert.equal(await svc.committedNet(db, A.lead.id), 880_000 + 910_000);
  });

  it("keeps an audit trail", async () => {
    const events = await db.select().from(procurementEvents).where(eq(procurementEvents.leadId, A.lead.id));
    assert.ok(events.some((e) => /Reason: Tile Co stock/.test(e.body)));
    assert.ok(events.some((e) => e.userId === null && e.actor === "Stone LLC"));
  });
});

describe("controls", () => {
  it("refuses roles without permission", async () => {
    for (const role of ["designer", "salesperson", "surveyor"] as const) {
      await assert.rejects(svc.addItems(A.actors[role], A.lead.id, [item("X", 1, 1)]), says(/role/));
    }
    await assert.rejects(
      svc.saveProject(A.actors.project_manager, A.lead.id, project(99_000_000)),
      says(/Only an owner/),
    );
  });

  it("keeps studios apart", async () => {
    const other = B.actors.owner;
    const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.leadId, A.lead.id));
    const [it1] = await itemsOf(A.lead.id);
    const [inv] = await db.select().from(supplierInvoices).where(eq(supplierInvoices.studioId, A.studio.id));
    await assert.rejects(svc.saveProject(other, A.lead.id, project(1)), says(/not found/));
    await assert.rejects(svc.addItems(other, A.lead.id, [item("X", 1, 1)]), says(/not found/));
    await assert.rejects(svc.deleteItem(other, it1.id), says(/not found/));
    await assert.rejects(svc.submitPo(other, po.id), says(/not found/));
    await assert.rejects(svc.cancelPo(other, po.id, "x"), says(/not found/));
    await assert.rejects(svc.decideInvoice(other, inv.id, false, "x"), says(/not found/));
    await assert.rejects(svc.saveSupplier(other, po.supplierId, supplier("Hijack")), says(/not found/));
    // Another studio's supplier can't be used on your own job.
    await svc.saveProject(other, B.lead.id, project(0));
    await svc.addItems(other, B.lead.id, [item("X", 1, 1)]);
    const [mine] = await itemsOf(B.lead.id);
    await assert.rejects(svc.createDirectPo(other, B.lead.id, po.supplierId, [mine.id]), says(/Supplier not found/));
    const own = await svc.saveSupplier(other, null, supplier("Own"));
    await assert.rejects(svc.createDirectPo(other, B.lead.id, own, [it1.id]), says(/no longer on the schedule/));
  });

  it("lets a one-person studio approve its own order", async () => {
    const o = B.actors.owner;
    const s = await svc.saveSupplier(o, null, supplier("Solo supplier", { trn: null }));
    const { poId } = await sentPo(o, o, B.lead.id, s, item("Big", 100, 500));
    const po = await poOf(poId);
    assert.equal(po.approvedById, o.userId);
    assert.equal(po.vatFils, 0, "no VAT without a TRN");
  });

  it("won't use a blocked supplier, and only an approver can unblock one", async () => {
    const pm = A.actors.project_manager;
    const id = await svc.saveSupplier(pm, null, supplier("Bad Co", { status: "blocked" }));
    const [it1] = await itemsOf(A.lead.id);
    await assert.rejects(svc.createDirectPo(pm, A.lead.id, id, [it1.id]), says(/blocked/));
    await assert.rejects(svc.saveSupplier(pm, id, supplier("Bad Co", { status: "active" })), says(/role/));
    await svc.saveSupplier(A.actors.owner, id, supplier("Bad Co", { status: "active" }));
  });
});

describe("gaps people might use", () => {
  it("adds up split orders to one supplier", async () => {
    const pm = A.actors.project_manager;
    const s = await svc.saveSupplier(pm, null, supplier("Split Co"));
    const submit = async (name: string) => {
      await svc.addItems(pm, A.lead.id, [item(name, 1, 6_000)]);
      const row = (await itemsOf(A.lead.id)).find((i) => i.name === name)!;
      const poId = await svc.createDirectPo(pm, A.lead.id, s, [row.id]);
      await db.update(purchaseOrders).set({ singleReason: "The only maker" }).where(eq(purchaseOrders.id, poId));
      return { poId, auto: await svc.submitPo(pm, poId) };
    };
    assert.equal((await submit("Split 1")).auto, true);
    const second = await submit("Split 2");
    assert.equal(second.auto, false);
    assert.match((await poOf(second.poId)).approvalReasons.join(), /other orders to this supplier/);
    assert.equal(await svc.hasOpenOrders(A.lead.id), true);
  });

  it("checks files by content, role and studio", async () => {
    const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.leadId, A.lead.id));
    const pdf = Buffer.from("%PDF-1.7 test");
    const site = A.actors.surveyor;
    await svc.addFile(site, po.id, { kind: "photo", name: "note.pdf", data: pdf });
    await assert.rejects(svc.addFile(site, po.id, { kind: "invoice", name: "a.pdf", data: pdf }), says(/role/));
    await assert.rejects(svc.addFile(A.actors.designer, po.id, { kind: "photo", name: "a.pdf", data: pdf }), says(/role/));
    await assert.rejects(svc.addFile(site, po.id, { kind: "photo", name: "a.jpg", data: Buffer.from("<html>") }), says(/PDF, JPG/));
    await assert.rejects(svc.addFile(B.actors.owner, po.id, { kind: "photo", name: "a.pdf", data: pdf }), says(/not found/));
    const [file] = await db.select().from(poFiles).where(eq(poFiles.poId, po.id));
    assert.ok(file.data.equals(pdf), "bytes survive the round trip");
    await assert.rejects(svc.deleteFile(B.actors.owner, file.id), says(/not found/));
    await assert.rejects(svc.deleteFile(A.actors.project_manager, file.id), says(/role/));
    await svc.deleteFile(site, file.id);
  });
});

describe("bill audit", () => {
  const net = 500_000;
  async function delivered(name: string) {
    const pm = A.actors.project_manager;
    const s = await svc.saveSupplier(pm, null, supplier(name));
    const { poId, line } = await sentPo(pm, A.actors.owner, A.lead.id, s, item(name, 10, 500));
    await svc.recordReceipt(A.actors.surveyor, poId, receive(line.id, 10));
    return poId;
  }
  const bill = (invoiceNo: string, vatFils = net * 0.05) => ({ invoiceNo, invoicedOn: D, dueOn: null, netFils: net, vatFils });
  const billOf = async (poId: string, no: string) => (await svc.auditBills(db, A.studio.id)).find((b) => b.poId === poId && b.invoiceNo === no)!;

  it("takes a supplier's own bill: checked, filed, and approved once the goods are in", async () => {
    const pdf = { name: "bill.pdf", data: Buffer.from("%PDF-1.4 bill") };
    const send = (token: string, invoiceNo: string, x: object = {}) => svc.billByToken(token, { invoiceNo, invoicedOn: D, netFils: net, vatFils: net * 0.05, ...x }, pdf);
    const po = async (id: string) => (await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id)))[0];
    const pm = A.actors.project_manager;
    const sent = await sentPo(pm, A.actors.owner, A.lead.id, await svc.saveSupplier(pm, null, supplier("Sends bills")), item("Sends bills", 10, 500));
    const first = await po(sent.poId);
    await db.update(purchaseOrders).set({ paymentTerms: "Net 30 days" }).where(eq(purchaseOrders.id, first.id));
    await assert.rejects(send("x".repeat(30), "S1"), says(/not valid/));
    await assert.rejects(send(first.token, "S1", { vatFils: 0 }), says(/VAT should be/));
    await assert.rejects(send(first.token, "S1", { netFils: net * 2, vatFils: net * 0.1 }), says(/more than the order/));
    await assert.rejects(send(first.token, "S1", { invoicedOn: "2099-01-01" }), says(/future/));
    await assert.rejects(svc.billByToken(first.token, { invoiceNo: "S1", invoicedOn: D, netFils: net, vatFils: net * 0.05 }, { name: "a.pdf", data: Buffer.from("<html>") }), says(/PDF/));
    assert.equal((await db.select().from(supplierInvoices).where(eq(supplierInvoices.poId, first.id))).length, 0, "nothing half saved");
    assert.equal((await send(first.token, "S1")).passed, false, "off by default");
    const b = await billOf(first.id, "S1");
    assert.deepEqual([b.status, b.createdById, b.findings.some((f) => f.code === "no_scan")], ["pending", null, false]);
    assert.equal(Math.round((Date.parse(b.dueOn!) - Date.parse(D)) / 864e5), 30);
    await assert.rejects(send(first.token, "S2"), says(/more than the order/), "waiting bills count too");
    // Nobody else's switch: approving starts with the studio's own limit, also for a bill that waited.
    assert.equal(await svc.recheckBills(A.studio.id), 0);
    await db.insert(studioSettings).values({ studioId: A.studio.id, autoApproveBillsAed: 100_000 }).onConflictDoUpdate({ target: studioSettings.studioId, set: { autoApproveBillsAed: 100_000 } });
    await svc.recheckBills(A.studio.id);
    assert.equal((await billOf(first.id, "S1")).status, "pending", "nothing has arrived yet");
    await svc.recordReceipt(A.actors.surveyor, first.id, receive(sent.line.id, 10));
    assert.deepEqual((await billOf(first.id, "S1")).findings, []);
    assert.equal(await svc.recheckBills(A.studio.id), 1);
    assert.equal((await billOf(first.id, "S1")).status, "approved");
    assert.equal(await svc.recheckBills(A.studio.id), 0);
    const { billsFor } = await import("@/lib/bill-service");
    const seen = await billsFor(await po(first.id));
    assert.match(seen.rows[0].says, /to be paid by/);
    assert.equal(seen.left, 0);
    assert.ok(!JSON.stringify(seen).includes("automatically"), "reasons stay with the studio");
    await db.update(studioSettings).set({ autoApproveBillsAed: 0 }).where(eq(studioSettings.studioId, A.studio.id));
  });

  it("approves clean bills by itself only when that is switched on", async () => {
    const pm = A.actors.project_manager;
    const first = await delivered("Audit One");
    await svc.addInvoice(pm, first, bill("A1"));
    assert.equal((await billOf(first, "A1")).status, "pending", "off by default");

    const set = { autoApproveBillsAed: 5_250 };
    await db.insert(studioSettings).values({ studioId: A.studio.id, ...set }).onConflictDoUpdate({ target: studioSettings.studioId, set });
    const second = await delivered("Audit Two");
    await svc.addInvoice(pm, second, bill("A2"));
    assert.equal((await billOf(second, "A2")).status, "approved");
    const third = await delivered("Audit Three");
    await svc.addInvoice(pm, third, bill("A3", 30_000));
    assert.equal((await billOf(third, "A3")).status, "pending", "wrong VAT needs a person");
    await db.update(studioSettings).set({ autoApproveBillsAed: 5_249 }).where(eq(studioSettings.studioId, A.studio.id));
    const fourth = await delivered("Audit Four");
    await svc.addInvoice(pm, fourth, bill("A4"));
    assert.equal((await billOf(fourth, "A4")).status, "pending", "over the limit needs a person");
  });

  it("signs off findings, which come back if they change", async () => {
    const pm = A.actors.project_manager;
    const poId = await delivered("Audit Five");
    await svc.addInvoice(pm, poId, bill("B1", 30_000));
    const b = await billOf(poId, "B1");
    assert.ok(b.findings.some((f) => f.code === "vat"));
    await assert.rejects(svc.clearFindings(pm, b.id, "ok"), says(/role/));
    await assert.rejects(svc.clearFindings(B.actors.owner, b.id, "ok"), says(/not found/));
    await svc.clearFindings(A.actors.owner, b.id, "Supplier will credit the difference");
    assert.deepEqual((await billOf(poId, "B1")).findings, []);
    await db.update(supplierInvoices).set({ vatFils: 40_000 }).where(eq(supplierInvoices.id, b.id));
    assert.deepEqual((await billOf(poId, "B1")).findings.map((f) => f.code), ["vat"]);
    assert.equal((await svc.auditBills(db, B.studio.id)).some((x) => x.id === b.id), false, "other studios see nothing");
  });
});

describe("two people at once", () => {
  it("orders an item once, receives it once and numbers without gaps", async () => {
    const pm = A.actors.project_manager;
    const s = await svc.saveSupplier(pm, null, supplier("Race Co"));
    await svc.addItems(pm, A.lead.id, [item("Race item", 10, 10)]);
    const row = (await itemsOf(A.lead.id)).find((i) => i.name === "Race item")!;
    const tries = await Promise.allSettled(Array.from({ length: 5 }, () => svc.createDirectPo(pm, A.lead.id, s, [row.id])));
    const won = tries.filter((t) => t.status === "fulfilled");
    assert.equal(won.length, 1);
    const poId = won[0].value;
    if (!(await svc.submitPo(pm, poId))) await svc.decidePo(A.actors.owner, poId, true, null);
    await svc.markPoSent(pm, poId);
    const [line] = await linesOf(poId);
    // The same form, sent again because its answer got lost, counts once and isn't an error.
    const form = { id: randomUUID(), at: new Date() };
    await Promise.all([1, 2, 3].map(() => svc.recordReceipt(pm, poId, receive(line.id, 4), form)));
    assert.equal((await db.select().from(receipts).where(eq(receipts.poId, poId))).length, 1);
    const got = await Promise.allSettled([1, 2, 3].map(() => svc.recordReceipt(pm, poId, receive(line.id, 6))));
    assert.equal(got.filter((t) => t.status === "fulfilled").length, 1);
    const pos = await db
      .select({ number: purchaseOrders.number })
      .from(purchaseOrders)
      .where(and(eq(purchaseOrders.studioId, A.studio.id)));
    const numbers = pos.map((p) => Number(p.number.slice(3))).sort((x, y) => x - y);
    assert.deepEqual(numbers, numbers.map((_, i) => i + 1));
  });
});

describe("goods that wait in the store", () => {
  it("keeps them for their job until they go to site", async () => {
    const pm = A.actors.project_manager, guard = A.actors.surveyor;
    const s = await svc.saveSupplier(pm, null, supplier("Store Co"));
    await svc.addItems(pm, A.lead.id, [item("Kept item", 10, 10)]);
    const row = (await itemsOf(A.lead.id)).find((i) => i.name === "Kept item")!;
    const poId = await svc.createDirectPo(pm, A.lead.id, s, [row.id]);
    if (!(await svc.submitPo(pm, poId))) await svc.decidePo(A.actors.owner, poId, true, null);
    await svc.markPoSent(pm, poId);
    const [line] = await linesOf(poId);
    await svc.recordReceipt(guard, poId, { ...receive(line.id, 6), inStore: true });
    await svc.recordReceipt(guard, poId, receive(line.id, 3));
    // Nothing was kept, so nothing waits.
    await svc.recordReceipt(guard, poId, { ...receive(line.id, 0, 1), inStore: true });
    const held = await store.heldGoods(A.studio.id);
    assert.deepEqual(held.map((h) => [h.poId, h.lines.map((l) => [l.name, l.n])]), [[poId, [["Kept item", 6]]]]);
    assert.deepEqual(await store.heldGoods(B.studio.id), []);
    await assert.rejects(store.sendHeld(B.actors.owner, held[0].id), /isn't in the store/);
    await assert.rejects(store.sendHeld({ ...pm, role: "accountant" }, held[0].id), /role/);
    // A part goes, and the rest waits. Two people at once can't send more than is there.
    await assert.rejects(store.sendHeld(guard, held[0].id, { [line.id]: 7 }), /Kept item: only 6/);
    const parts = await Promise.allSettled([1, 2].map(() => store.sendHeld(guard, held[0].id, { [line.id]: 4 })));
    assert.deepEqual(parts.map((p) => p.status).sort(), ["fulfilled", "rejected"]);
    assert.deepEqual((await store.heldGoods(A.studio.id)).map((h) => h.lines.map((l) => [l.n, l.of])), [[[2, 6]]]);
    const tries = await Promise.allSettled([1, 2].map(() => store.sendHeld(guard, held[0].id)));
    assert.equal(tries.filter((t) => t.status === "fulfilled").length, 1, "it leaves once");
    assert.deepEqual(await store.heldGoods(A.studio.id), []);
  });
});
