import "server-only";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, asc, eq, inArray, like, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  activities,
  approvals,
  clients,
  leads,
  memberships,
  milestones,
  poLines,
  procurementItems,
  products,
  purchaseOrders,
  quotations,
  rfqItems,
  rfqQuotes,
  studios,
  supplierInvoices,
  users,
  type LeadStage,
  type ProjectType,
  type Role,
} from "@/db/schema";
import { scoreLead, type Channel } from "./leads";
import { addDays, today, type ImportedItem } from "./procurement";
import { DEMO_EMAIL } from "./demo-account";
import { defaultPlan } from "./execution";
import type { ApprovalStatus, Place } from "./approvals";
import * as files from "./design-service";
import { starterProducts } from "./library";
import { libraryMaterials, libraryProducts } from "./library-full";
import { shapeObj } from "./obj";
import * as design from "./room-service";
import * as flow from "./studio-service";
import * as svc from "./procurement-service";


const HOUR = 3_600_000;
const ago = (days: number) => new Date(Date.now() - days * 24 * HOUR);

async function seed(ownerId: string) {
  const D = today();
  const [studio] = await db
    .insert(studios)
    .values({ name: "Demo Studio", trn: "100000000000003", address: "Sample address, Dubai" })
    .returning();
  // Sample colleagues can't sign in: nobody knows these passwords.
  const locked = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
  const person = async (name: string, email: string, role: Role): Promise<svc.Actor> => {
    const [u] = await db.insert(users).values({ name, email, passwordHash: locked }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: studio.id, role });
    return { studioId: studio.id, userId: u.id, name, role };
  };
  try {
    await db.insert(memberships).values({ userId: ownerId, studioId: studio.id, role: "owner" });
    const owner: svc.Actor = { studioId: studio.id, userId: ownerId, name: "Demo Owner", role: "owner" };
    const sales = await person("Sara (sample)", "sara@demo.fitwise.example", "salesperson");
    const pm = await person("Omar (sample)", "omar@demo.fitwise.example", "project_manager");
    const site = await person("Imran (sample)", "imran@demo.fitwise.example", "surveyor");

    const addLead = async (
      client: string,
      type: ProjectType,
      community: string,
      budget: number,
      stage: LeadStage,
      days: number,
      extra: { won?: number; channel?: Channel; lost?: string; area?: number } = {},
    ) => {
      const channel = extra.channel ?? "website";
      const area = extra.area ?? 2500;
      const [c] = await db.insert(clients).values({ studioId: studio.id, name: client, email: "client@example.com" }).returning();
      const { score } = scoreLead({
        budgetMaxAed: budget, areaSqft: area, projectType: type, scope: "full_fit_out", source: "self", channel,
        timelineWeeks: 12, hasPhone: false, hasEmail: true,
      });
      const closed = stage === "won" || stage === "lost";
      const [lead] = await db
        .insert(leads)
        .values({
          studioId: studio.id, clientId: c.id, title: `${client}, ${community}`, projectType: type, community, channel,
          areaSqft: area, budgetMaxAed: budget, timelineWeeks: 12, stage, score, ownerId: sales.userId, createdById: owner.userId,
          createdAt: ago(days), assignedAt: ago(days), firstContactAt: stage === "new" ? null : ago(days - 0.01),
          wonValueAed: extra.won, lostReason: extra.lost, closedAt: closed ? ago(1) : null,
        })
        .returning();
      if (stage !== "new")
        await db.insert(activities).values({
          studioId: studio.id, leadId: lead.id, userId: sales.userId, type: "call", createdAt: ago(days - 0.01),
          body: "Introductory call. Client wants a calm, natural palette and a fixed handover date.",
        });
      return lead.id;
    };
    await addLead("Noor Residence", "villa", "Al Barari", 1_400_000, "new", 0.2, { channel: "referral", area: 6200 });
    await addLead("Atlas Offices", "office", "Business Bay", 850_000, "qualified", 3, { area: 5400 });
    await addLead("Palm Apartment", "apartment", "Palm Jumeirah", 320_000, "survey", 8, { channel: "instagram", area: 1700 });
    await addLead("Cove Café", "f_and_b", "Jumeirah", 640_000, "design", 14, { channel: "walk_in", area: 1900 });
    await addLead("Hills Villa", "villa", "Dubai Hills", 980_000, "quoted", 21, { area: 4800 });
    await addLead("Studio Retail", "retail", "City Walk", 450_000, "negotiation", 28, { area: 1500 });
    await addLead("Creek Apartment", "apartment", "Creek Harbour", 210_000, "lost", 30, { lost: "Price too high", area: 1100 });
    const villa = await addLead("Meadow Villa", "villa", "The Meadows", 950_000, "won", 45, { won: 900_000, channel: "repeat_client", area: 5200 });
    const office = await addLead("Harbour Office", "office", "Dubai Marina", 420_000, "won", 40, { won: 380_000, area: 2600 });

    const start = (leadId: string, budget: number, other: number) =>
      svc.saveProject(owner, leadId, {
        budgetFils: budget * 100, otherCostsFils: other * 100, siteAddress: "Sample site address", siteContact: "Imran (sample)",
        siteContactPhone: null, deliveryNotes: "Deliver 9am to 4pm. Gate pass needed.", handoverDate: addDays(D, 75),
      });
    await start(villa, 420_000, 210_000);
    await start(office, 190_000, 140_000);

    const suppliers: Record<string, string> = {};
    for (const [name, trades, days] of [
      ["Sample Tiles Co", ["stone_tile", "flooring"], 14],
      ["Sample Stone Works", ["stone_tile"], 21],
      ["Sample Lighting", ["lighting"], 28],
      ["Sample Joinery", ["joinery"], 35],
    ] as const)
      suppliers[name] = await svc.saveSupplier(owner, null, {
        name, trades: [...trades], leadTimeDays: days, trn: "100000000000003", licenceExpiry: addDays(D, 300), advancePct: 0,
      });
    const tiles = suppliers["Sample Tiles Co"], stone = suppliers["Sample Stone Works"];

    const item = (name: string, trade: ImportedItem["trade"], quantity: number, unit: string, rate: number, needIn: number, room: string): svc.ItemInput => ({
      name, trade, quantity, unit, room, spec: null, budgetRateFils: rate * 100, requiredOn: addDays(D, needIn), leadTimeDays: null, wastagePct: 0,
    });
    await svc.addItems(pm, villa, [
      item("Porcelain tile 60x60", "stone_tile", 220, "sqm", 95, 30, "Majlis"),
      item("Marble slab", "stone_tile", 40, "sqm", 850, 40, "Entrance"),
      item("Pendant light", "lighting", 12, "pcs", 1_200, 45, "Dining"),
      item("Oak wardrobe", "joinery", 4, "pcs", 9_500, 50, "Bedrooms"),
      item("Floor adhesive", "flooring", 60, "bags", 45, 20, "All"),
    ]);
    await svc.addItems(pm, office, [
      item("Porcelain tile 60x60", "stone_tile", 90, "sqm", 95, 35, "Reception"),
      item("Pendant light", "lighting", 20, "pcs", 1_200, 50, "Open office"),
      item("Reception desk", "joinery", 1, "pcs", 28_000, 45, "Reception"),
    ]);
    const idOf = async (leadId: string, name: string) => {
      const [row] = await db.select({ id: procurementItems.id }).from(procurementItems)
        .where(and(eq(procurementItems.leadId, leadId), eq(procurementItems.name, name)));
      return row.id;
    };

    const request = async (title: string, itemIds: string[], quotes: [supplierId: string, aed: number[]][]) => {
      const rfqId = await svc.createRfq(pm, villa, { title, dueOn: addDays(D, 5), notes: null, itemIds, supplierIds: quotes.map((q) => q[0]) });
      const lines = await db.select().from(rfqItems).where(eq(rfqItems.rfqId, rfqId));
      const asked = await db.select().from(rfqQuotes).where(eq(rfqQuotes.rfqId, rfqId));
      for (const [supplierId, aed] of quotes)
        await svc.enterQuote(pm, asked.find((q) => q.supplierId === supplierId)!.id, {
          rates: Object.fromEntries(itemIds.map((id, n) => [lines.find((l) => l.itemId === id)!.id, aed[n] * 100])),
          lineNotes: {}, deliveryFils: 50_000, leadTimeDays: 14, validUntil: addDays(D, 30), paymentTerms: "30 days", note: null,
        });
      return { rfqId, lines, asked };
    };
    // Awarded: tiles and marble. The tile order goes all the way to an invoice.
    const tileItem = await idOf(villa, "Porcelain tile 60x60"), marbleItem = await idOf(villa, "Marble slab");
    const first = await request("Tiles and marble", [tileItem, marbleItem], [[tiles, [88, 870]], [stone, [97, 810]], [suppliers["Sample Joinery"], [102, 905]]]);
    const quoteOf = (s: string) => first.asked.find((q) => q.supplierId === s)!.id;
    const lineOf = (i: string) => first.lines.find((l) => l.itemId === i)!.id;
    await svc.awardRfq(pm, first.rfqId, { [lineOf(tileItem)]: quoteOf(tiles), [lineOf(marbleItem)]: quoteOf(stone) }, "Lowest rate for each item");
    // Open, with every answer in: ready for someone to award.
    await request("Pendant lights", [await idOf(villa, "Pendant light")], [[suppliers["Sample Lighting"], [1_150]], [tiles, [1_290]], [stone, [1_240]]]);

    const orderFor = async (supplierId: string) =>
      (await db.select().from(purchaseOrders).where(and(eq(purchaseOrders.leadId, villa), eq(purchaseOrders.supplierId, supplierId))))[0];
    const place = async (poId: string) => {
      if (!(await svc.submitPo(pm, poId))) await svc.decidePo(owner, poId, true, null);
      await svc.markPoSent(pm, poId);
    };
    const tileOrder = await orderFor(tiles);
    await place(tileOrder.id);
    await svc.acknowledgeByToken(tileOrder.token, { name: "Ravi (sample)", promisedOn: addDays(D, 12) });
    const [tileLine] = await db.select().from(poLines).where(eq(poLines.poId, tileOrder.id));
    await svc.recordReceipt(site, tileOrder.id, {
      receivedOn: D, deliveryNoteNo: "DN-1042", note: null,
      lines: { [tileLine.id]: { accepted: 140, rejected: 6, rejectReason: "Damaged" } },
    });
    await svc.addInvoice(pm, tileOrder.id, { invoiceNo: "INV-2207", invoicedOn: D, dueOn: addDays(D, 30), netFils: 1_936_000, vatFils: 96_800 });
    const marble = await orderFor(stone);
    await place(marble.id);
    // Delivered in full, billed exactly and paid: what a clean bill looks like.
    const [marbleLine] = await db.select().from(poLines).where(eq(poLines.poId, marble.id));
    await svc.recordReceipt(site, marble.id, {
      receivedOn: D, deliveryNoteNo: "DN-310", note: null, lines: { [marbleLine.id]: { accepted: 40, rejected: 0, rejectReason: null } },
    });
    await svc.addInvoice(pm, marble.id, { invoiceNo: "SW-884", invoicedOn: D, dueOn: addDays(D, 14), netFils: marble.netFils, vatFils: Math.round(marble.netFils * 0.05) });
    const [clean] = await db.select().from(supplierInvoices).where(eq(supplierInvoices.poId, marble.id));
    await svc.decideInvoice(owner, clean.id, true, null);
    await svc.payInvoice(owner, clean.id, { paidOn: D, paymentRef: "TRF-5521" });
    // The same tile bill typed in again with a different number format.
    await svc.addInvoice(pm, tileOrder.id, { invoiceNo: "INV 2207", invoicedOn: D, dueOn: addDays(D, 30), netFils: 1_936_000, vatFils: 96_800 });

    // Waiting for the demo owner: over the limit, dearer than last time, and stuck for three days.
    const pending = await svc.createDirectPo(pm, office, tiles, [await idOf(office, "Porcelain tile 60x60")]);
    const [line] = await db.select().from(poLines).where(eq(poLines.poId, pending));
    await svc.updateDraftPo(pm, pending, {
      lines: { [line.id]: { quantity: 90, rateFils: 11_800 } }, discountFils: 0, deliveryFils: 0, advancePct: 0,
      expectedOn: addDays(D, 25), paymentTerms: "30 days", deliveryAddress: "Sample site address", notes: null,
    });
    await svc.submitPo(pm, pending);
    await db.update(purchaseOrders).set({ submittedAt: ago(3) }).where(eq(purchaseOrders.id, pending));
    await db.update(supplierInvoices).set({ createdAt: ago(4) }).where(eq(supplierInvoices.poId, tileOrder.id));
    await seedFlow(owner, sales, pm, site, villa, office);
  } catch (err) {
    // Leave nothing half made, so the next try can start clean.
    await db.delete(studios).where(eq(studios.id, studio.id));
    await removeSamplePeople();
    throw err;
  }
}

/** Quotations at every stage, the catalogue, stock, programmes and tasks. */
async function seedFlow(owner: svc.Actor, sales: svc.Actor, pm: svc.Actor, site: svc.Actor, villa: string, office: string) {
  const D = today();
  const { studioId } = owner;
  const [{ id: estimatorId }] = await db
    .insert(users)
    .values({ name: "Lena (sample)", email: "lena@demo.fitwise.example", passwordHash: "!" })
    .returning({ id: users.id });
  await db.insert(memberships).values({ userId: estimatorId, studioId, role: "estimator" });
  const estimator: svc.Actor = { studioId, userId: estimatorId, name: "Lena (sample)", role: "estimator" };

  await flow.importLibrary(estimator, libraryProducts(45));
  await design.importLibraryMaterials(estimator, libraryMaterials());
  const all = await db.select().from(products).where(and(eq(products.studioId, studioId), inArray(products.code, starterProducts(45).map((p) => p.code))));
  const find = (code: string) => all.find((p) => p.code === code)!;
  for (const [code, quantity, reorder] of [["TIL-6060", 180, 50], ["LGT-DWN", 24, 40], ["HRD-HNG", 320, 100], ["HRD-HDL", 65, 30], ["PNT-EMU", 90, 40]] as const) {
    await db.update(products).set({ reorderAt: reorder }).where(eq(products.id, find(code).id));
    await flow.moveStock(estimator, find(code).id, { kind: "in", quantity, leadId: null, note: "Opening stock" });
  }
  // A believable warehouse: a third of the finishes and one in twelve products are on the shelf.
  const shelf = sql`studio_id = ${studioId} and reorder_at is null and not labour and (abs(hashtext(code)) % 12 = 0 or (abs(hashtext(code)) % 3 = 0 and code in (select code from materials where studio_id = ${studioId})))`;
  await db.execute(sql`with s as (update products set reorder_at = case when unit = 'pcs' then 2 else 40 end where ${shelf} returning id, code, unit)
    insert into stock_moves (studio_id, product_id, quantity, user_id, note) select ${studioId}, id, case when unit = 'pcs' then 3 + abs(hashtext(code)) % 14 else 60 + abs(hashtext(code)) % 240 end, ${estimator.userId}, 'Opening stock' from s`);
  await flow.moveStock(pm, find("LGT-DWN").id, { kind: "out", quantity: 6, leadId: villa, note: null });

  const line = (code: string, room: string, quantity: number, extra: Partial<flow.QuoteLineInput> = {}): flow.QuoteLineInput => {
    const { id, name, spec, trade, labour, unit, costFils, priceFils } = find(code);
    return { productId: id, room, name, spec, trade, labour, unit, costFils, priceFils, quantity, optional: false, ...extra };
  };
  const rooms = (size: number) => [
    line("SOF-3-2500", "Living room", 2), line("ARM-LNG", "Living room", 2), line("COF-REC-1300", "Living room", 1),
    line("DIN-REC-2400", "Dining", 1), line("DCH-UPH", "Dining", 8), line("LGT-DOM-400", "Dining", 3),
    line("BDR-WRD-2000", "Main bedroom", 1), line("BED-KG-2100", "Main bedroom", 1), line("BDR-SID", "Main bedroom", 2),
    line("FLR-OAK", "Whole home", size), line("PNT-EMU", "Whole home", size * 3), line("LAB-JOI", "Whole home", 12), line("LAB-SUP", "Whole home", 25),
    line("TVU-DRW-2200", "Living room", 1, { optional: true }),
  ];
  const leadOf = async (name: string) => (await db.select().from(leads).where(and(eq(leads.studioId, studioId), like(leads.title, `${name}%`))))[0].id;
  const quote = async (name: string, brief: string, needed: number, size: number | null, discountPct = 0) => {
    const id = await flow.requestQuote(sales, await leadOf(name), { brief, neededOn: addDays(D, needed) });
    if (size) {
      const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
      await flow.saveQuote(estimator, id, q.updatedAt.toISOString(), { discountPct, validUntil: addDays(D, 30), paymentTerms: q.paymentTerms, notes: null, lines: rooms(size) });
    }
    return id;
  };
  await quote("Atlas Offices", "12 workstations, meeting room for 8, warm wood finishes.", 3, null);
  await quote("Cove Café", "40 covers, banquette along the window, terrazzo counter.", 2, 90);
  await flow.submitQuote(estimator, await quote("Palm Apartment", "Two bedrooms. Client asked for a better price.", 1, 70, 18));
  await flow.submitQuote(estimator, await quote("Studio Retail", "Display walls and cash desk.", 1, 110));
  const sent = await quote("Hills Villa", "Ground floor only. Loves bouclé and walnut.", 1, 160);
  await flow.submitQuote(estimator, sent);
  await flow.sendQuote(owner, sent);
  const [{ token }] = await db.select({ token: quotations.token }).from(quotations).where(eq(quotations.id, sent));
  await flow.quoteViewed(token);

  const reception = await design.createRoom(sales, { name: "Reception", leadId: await leadOf("Atlas Offices"), scene: "reception" });
  await design.shareRoom(sales, reception, true);
  await design.createRoom(sales, { name: "Living room", leadId: await leadOf("Hills Villa"), scene: "living", look: "luxe", level: "premium" });
  await design.createRoom(sales, { name: "Family majlis", leadId: null, scene: "majlis" });
  await design.createRoom(sales, { name: "Show kitchen", leadId: null, scene: "kitchen" });

  // The permits of three jobs, at different stages.
  const permits = async (leadId: string, place: Place, states: ApprovalStatus[]) => {
    await files.startApprovals(pm, leadId, place);
    const rows = await db.select().from(approvals).where(eq(approvals.leadId, leadId)).orderBy(asc(approvals.position));
    for (const [n, status] of states.entries()) {
      const { name, authority, stage, docs, assigneeId } = rows[n];
      const sent = status === "submitted" || status === "approved" || status === "changes";
      await files.saveApproval(pm, rows[n].id, null, {
        name, authority, stage, assigneeId: assigneeId ?? pm.userId, status, docs: docs.map((d, i) => ({ ...d, done: sent || (status === "preparing" && i % 2 === 0) })), reference: sent ? `SAMPLE-${1040 + n}` : null,
        submittedOn: sent ? addDays(D, -20 + n) : null, approvedOn: status === "approved" ? addDays(D, -12 + n) : null, expiresOn: status === "approved" ? addDays(D, 170) : null, note: status === "changes" ? "Move the exit sign so it can be seen from the corridor." : null,
      });
    }
  };
  await permits(villa, "dubai", ["approved", "not_needed", "approved", "submitted"]);
  await permits(office, "dubai_dda", ["approved", "changes", "preparing", "approved", "submitted"]);
  await permits(await leadOf("Cove Café"), "dubai", ["preparing"]);
  const counter = find("REC-CUR-2400");
  await files.addDesignFile(pm, { leadId: office }, { kind: "model", name: "Reception counter.obj", data: Buffer.from(shapeObj(counter.name, counter.shape!, counter.widthMm!, counter.depthMm!, counter.heightMm!)) });

  const plan = async (leadId: string, from: number, weeks: number, done: number[], blocker?: string) => {
    const steps = defaultPlan(addDays(D, -from), weeks);
    const rows = await db.insert(milestones).values(steps.map((s) => ({ ...s, studioId, leadId }))).returning();
    for (const [n, progress] of done.entries()) await flow.reportStep(site, rows[n].id, { progress, blocker: progress < 100 ? (blocker ?? null) : null });
  };
  await plan(villa, 38, 15, [100, 100, 80], "Waiting for the building's gate pass");
  await plan(office, 20, 12, [100, 60]);

  const task = (title: string, assignee: svc.Actor, due: number, leadId: string | null, kind: "task" | "follow_up" = "task") =>
    flow.createTask(owner, { title, note: null, assigneeId: assignee.userId, leadId, dueOn: addDays(D, due), kind });
  await task("Get the gate pass renewed", pm, 0, villa);
  await task("Photograph the finished ceiling", site, 1, villa);
  await task("Confirm paint colours with the client", sales, 2, villa);
  await flow.createTask(pm, { title: "Choose the wardrobe handles", note: "Samples are on your desk", assigneeId: owner.userId, leadId: villa, dueOn: D, kind: "task" });
}

const removeSamplePeople = () => db.delete(users).where(like(users.email, "%@demo.fitwise.example"));

let building: Promise<string> | null = null;

/**
 * The demo account, with a studio no older than a day. However many people press
 * the button, there is one rebuild at a time and the rest wait for it.
 */
export function freshDemoUser(rebuild = false): Promise<string> {
  building ??= prepare(rebuild).finally(() => {
    building = null;
  });
  return building;
}

async function prepare(rebuild: boolean): Promise<string> {
  const password = process.env.DEMO_PASSWORD;
  if (!password || password.length < 12) throw new Error("DEMO_PASSWORD needs at least 12 characters");
  let [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, DEMO_EMAIL));
  if (!user)
    [user] = await db
      .insert(users)
      .values({ name: "Demo Owner", email: DEMO_EMAIL, passwordHash: await bcrypt.hash(password, 12) })
      .returning({ id: users.id });
  const mine = await db
    .select({ id: studios.id, createdAt: studios.createdAt })
    .from(memberships)
    .innerJoin(studios, eq(studios.id, memberships.studioId))
    .where(eq(memberships.userId, user.id));
  if (!rebuild && mine.some((s) => s.createdAt > ago(1))) return user.id;
  if (mine.length) await db.delete(studios).where(inArray(studios.id, mine.map((s) => s.id)));
  await removeSamplePeople();
  await seed(user.id);
  return user.id;
}

export async function setDemoPassword(userId: string) {
  await db.update(users).set({ passwordHash: await bcrypt.hash(process.env.DEMO_PASSWORD!, 12) }).where(eq(users.id, userId));
}
