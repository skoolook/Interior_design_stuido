import { addStatement } from "./bank-service";
import { saveBillTo } from "./billing-service";
import * as safety from "./safety-service";
import "server-only";
import { addHours, moveBuild, setRate, startBuilds, takeFor } from "./workshop-service";
import { askOff } from "./time-off-service";
import { addExpense, decideExpense } from "./expense-service";
import { hourNow } from "./today";
import { momentOf } from "./assistant";
import { saveOwnRule } from "./own-rule-service";
import { RECIPES } from "./own-rules";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, gt, asc, desc, eq, getTableColumns, like, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import {
  listings,
  activities,
  approvals,
  campaigns,
  clientReviews,
  clients,
  contacts,
  leads,
  clientPayments,
  materials,
  memberships,
  notes,
  milestones,
  siteChanges,
  jobDelays, jobQuestions,
  invitations,
  notifications,
  snags,
  poLines,
  procurementItems,
  procurementProjects,
  products,
  purchaseOrders,
  quotations,
  rewards,
  rfqItems,
  rfqQuotes,
  rooms as roomsTable,
  studios,
  supplierInvoices,
  supplierMessages,
  suppliers as suppliersTable,
  users,
  type LeadStage,
  type ProjectType,
  type Role, studioSettings, tasks } from "@/db/schema";
import { scoreLead, type Channel } from "./leads";
import { addDays, dayText, today, type ImportedItem } from "./procurement";
import { addReply, followUp, savePerson } from "./supply-service";
import { saveAlly, saveProgramme } from "./ally-service";
import { saveHandover, setCloseOn, setCommission } from "./lifecycle-service";
import { drainLogs } from "./db-room";
import { DEMO_EMAIL, demoOn, UNFINISHED } from "./demo-account";
import { defaultPlan } from "./execution";
import type { ApprovalStatus, Place } from "./approvals";
import * as files from "./design-service";
import { starterProducts } from "./library";
import { libraryMaterials, libraryProducts } from "./library-full";
import { shapeObj } from "./obj";
import * as design from "./room-service";
import * as auto from "./automation-service";
import { PDFDocument } from "pdf-lib";
import { saveMoveRules, saveTruck } from "./move-service";
import * as passes from "./pass-service";
import { autopilot } from "./autopilot";
import * as coach from "./coach-service";
import { weekOf } from "./today";
import { setAuto } from "./department-service";
import * as collect from "./client-money";
import * as flow from "./studio-service";
import * as mar from "./submittal-service";
import { setEnquiryPage } from "./lead-service";
import type { Crew, CrewKey } from "./site";
import { addContacts, logCall, saveCampaign, saveTargets, shareOut } from "./contact-service";
import type { ContactInput } from "./contacts";
import { clientWrites } from "./negotiation-service";
import { answerAsks, askSuppliers } from "./bargain-service";
import { makeOptions, shareOptions } from "./options-service";
import type { Segment } from "./segments";
import { saveAnswers, saveSurveyRoom } from "./survey-service";
import { backupTables } from "./backup-service";
import { sendAccount } from "./closing-service";
import { checkIn } from "./instead-service";
import * as questions from "./question-service";
import { briefFor } from "./planner";
import * as works from "./site-service";
import * as time from "./terms-service";
import * as pay from "./pay-service";
import * as checks from "./order-check-service";
import * as svc from "./procurement-service";
import { removeSampleShops, seedMarket } from "./demo-market";
import * as link from "./supplier-link";
import { usedMaterials, usedProducts } from "./cabinet";

const HOUR = 3_600_000;
const ago = (days: number) => new Date(Date.now() - days * 24 * HOUR);

async function seed(ownerId: string, again?: string) {
  const D = today();
  const card = { name: "Demo Studio", trn: "100000000000003", address: "Sample address, Dubai" };
  const [studio] = again ? await db.select().from(studios).where(eq(studios.id, again)) : await db.insert(studios).values({ ...card, createdAt: UNFINISHED }).returning();
  if (again) {
    const others = Object.entries(getTableColumns(studios)).filter(([k]) => k !== "id" && !(k in card)).map(([k]) => [k, sql`default`]);
    await db.update(studios).set({ ...card, ...Object.fromEntries(others), createdAt: UNFINISHED }).where(eq(studios.id, again));
  }
  // Sample colleagues can't sign in: nobody knows these passwords.
  const locked = await bcrypt.hash(randomBytes(32).toString("hex"), 10);
  const person = async (name: string, email: string, role: Role): Promise<svc.Actor> => {
    const [u] = await db.insert(users).values({ name, email, passwordHash: locked }).returning();
    await db.insert(memberships).values({ userId: u.id, studioId: studio.id, role });
    return { studioId: studio.id, userId: u.id, name, role };
  };
  try {
    await db.insert(memberships).values({ userId: ownerId, studioId: studio.id, role: "owner" }).onConflictDoNothing();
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
          wonValueAed: extra.won, lostReason: extra.lost, closedAt: closed ? ago(1) : null, stageAt: ago(closed ? 1 : days / 3),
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
    const atlas = await addLead("Atlas Offices", "office", "Business Bay", 850_000, "qualified", 3, { area: 5400 });
    await addLead("Palm Apartment", "apartment", "Palm Jumeirah", 320_000, "survey", 8, { channel: "instagram", area: 1700 });
    await addLead("Cove Café", "f_and_b", "Jumeirah", 640_000, "design", 14, { channel: "walk_in", area: 1900 });
    await addLead("Hills Villa", "villa", "Dubai Hills", 980_000, "quoted", 21, { area: 4800 });
    await addLead("Studio Retail", "retail", "City Walk", 450_000, "negotiation", 28, { area: 1500 });
    await addLead("Creek Apartment", "apartment", "Creek Harbour", 210_000, "lost", 30, { lost: "Price too high", area: 1100 });
    const villa = await addLead("Meadow Villa", "villa", "The Meadows", 950_000, "won", 45, { won: 900_000, channel: "repeat_client", area: 5200 });
    const office = await addLead("Harbour Office", "office", "Dubai Marina", 420_000, "won", 40, { won: 380_000, area: 2600 });

    // The rest of the team, so every desk has someone at it.
    await person("Nadia (sample)", "nadia@demo.fitwise.example", "sales_manager");
    const coordinator = await person("Rana (sample)", "rana@demo.fitwise.example", "sales_coordinator");
    const seller = await person("Khalid (sample)", "khalid@demo.fitwise.example", "salesperson");
    const designer = await person("Mira (sample)", "mira@demo.fitwise.example", "designer");
    const buyer = await person("Yusuf (sample)", "yusuf@demo.fitwise.example", "buyer");
    const accountant = await person("Asha (sample)", "asha@demo.fitwise.example", "accountant");
    const garden = await addLead("Garden Majlis", "villa", "Arabian Ranches", 380_000, "design", 9, { channel: "referral", area: 1400 });
    const bistro = await addLead("Marina Bistro", "f_and_b", "Dubai Marina", 720_000, "qualified", 2, { channel: "instagram", area: 2100 });
    const tower = await addLead("Tower Pantry", "office", "DIFC", 160_000, "won", 25, { won: 145_000, area: 600 });
    await db.update(leads).set({ ownerId: seller.userId }).where(inArray(leads.id, [garden, bistro, tower]));
    await db.update(activities).set({ userId: seller.userId }).where(and(inArray(activities.leadId, [garden, bistro, tower]), eq(activities.userId, sales.userId)));
    // Site visits in the diary, and the enquiry page switched on.
    const at = (days: number, hour: number) => new Date(`${addDays(today(), days)}T${String(hour).padStart(2, "0")}:00:00+04:00`);
    await db.update(leads).set({ visitAt: at(1, 11) }).where(eq(leads.id, atlas));
    await db.update(leads).set({ visitAt: at(2, 16) }).where(eq(leads.id, bistro));
    await setEnquiryPage(owner, true);
    for (const [who, aed] of [[sales, 1_500_000], [seller, 500_000]] as const) await db.update(memberships).set({ monthlyTargetAed: aed }).where(and(eq(memberships.studioId, studio.id), eq(memberships.userId, who.userId)));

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
      ["Sample Woodworks", ["joinery"], 30],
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
    const first = await request("Tiles and marble", [tileItem, marbleItem], [[tiles, [94, 870]], [stone, [97, 860]], [suppliers["Sample Joinery"], [102, 905]]]);
    const quoteOf = (s: string) => first.asked.find((q) => q.supplierId === s)!.id;
    const lineOf = (i: string) => first.lines.find((l) => l.itemId === i)!.id;
    // Both came down when asked, line by line.
    await askSuppliers(pm, first.rfqId, [{ quoteId: quoteOf(tiles), itemId: lineOf(tileItem), targetFils: 8_800 }, { quoteId: quoteOf(stone), itemId: lineOf(marbleItem), targetFils: 81_000 }]);
    for (const s of [tiles, stone]) await answerAsks(first.asked.find((q) => q.supplierId === s)!.token, { all: true });
    await svc.awardRfq(pm, first.rfqId, { [lineOf(tileItem)]: quoteOf(tiles), [lineOf(marbleItem)]: quoteOf(stone) }, "Lowest rate for each item");
    // Open, with every answer in: ready for someone to award.
    await request("Pendant lights", [await idOf(villa, "Pendant light")], [[suppliers["Sample Lighting"], [1_150]], [tiles, [1_290]], [stone, [1_240]]]);

    // More of what was bought above, at today's higher prices: worth a word with the suppliers.
    await svc.addItems(pm, villa, [item("Porcelain tile 60x60", "stone_tile", 180, "sqm", 95, 45, "Bedrooms"), item("Marble slab", "stone_tile", 26, "sqm", 850, 55, "Bathrooms")]);
    const later = async (room: string) => (await db.select({ id: procurementItems.id }).from(procurementItems).where(and(eq(procurementItems.leadId, villa), eq(procurementItems.room, room), eq(procurementItems.trade, "stone_tile"))))[0].id;
    const bedrooms = await request("Bedroom tiles and bath marble", [await later("Bedrooms"), await later("Bathrooms")], [[tiles, [96, 895]], [stone, [99, 880]], [suppliers["Sample Joinery"], [104, 930]]]);
    await db.update(rfqQuotes).set({ paymentTerms: "Cash on delivery" }).where(and(eq(rfqQuotes.rfqId, bedrooms.rfqId), eq(rfqQuotes.supplierId, suppliers["Sample Joinery"])));

    // Sent out this morning, and no price is in yet.
    await svc.addItems(pm, villa, [item("Tile spacers", "flooring", 30, "boxes", 14, 20, "All")]);
    await svc.createRfq(pm, villa, { title: "Adhesive and spacers", dueOn: addDays(D, 4), notes: null, itemIds: [await idOf(villa, "Floor adhesive"), await idOf(villa, "Tile spacers")], supplierIds: [tiles, stone] });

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
      receivedOn: D, deliveryNoteNo: "DN-310", note: null, inStore: true, lines: { [marbleLine.id]: { accepted: 40, rejected: 0, rejectReason: null } },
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
    // What the client approved against what the truck brought: one is right on its way, one is something else and waits for a decision.
    for (const [name, spec, title, price, instead] of [
      ["Oak veneer panel", "Light oak, matt lacquer", "Light oak wall panels for the study, matt", 310, "White ash veneer, box says ASH-07"],
      ["Brushed brass handle", "160 mm, brushed", "Brushed brass handles for the study cabinets, 160 mm", 68, null],
    ] as const) {
      await svc.addItems(pm, villa, [{ ...item(name, "joinery", name.startsWith("Oak") ? 24 : 18, name.startsWith("Oak") ? "sqm" : "pcs", price + 25, 6, "Study"), spec }]);
      const itemId = await idOf(villa, name);
      await questions.ask(pm, villa, { kind: "material", title, detail: spec, itemId, dueOn: addDays(D, 2) }, []);
      const [q] = await db.select().from(jobQuestions).where(eq(jobQuestions.itemId, itemId));
      const [{ token }] = await db.select({ token: leads.jobToken }).from(leads).where(eq(leads.id, villa));
      await questions.answerQuestion(token, q.id, { accept: true, name: "Sample client", answer: null, sentAt: q.sentAt.getTime() });
      const poId = await svc.createDirectPo(pm, villa, suppliers["Sample Joinery"], [itemId]);
      const [l] = await db.select().from(poLines).where(eq(poLines.poId, poId));
      await svc.updateDraftPo(pm, poId, { lines: { [l.id]: { quantity: l.quantity, rateFils: price * 100 } }, discountFils: 0, deliveryFils: 0, advancePct: 0, expectedOn: D, paymentTerms: "30 days", deliveryAddress: null, notes: null });
      await place(poId);
      if (instead) await checkIn(site, poId, { receivedOn: D, deliveryNoteNo: "DN-77", note: null, lines: { [l.id]: { accepted: l.quantity, rejected: 0, rejectReason: null, instead } } }, [l.id]);
    }
    await seedDay({ owner, sales, seller, coordinator, designer, buyer, accountant }, { villa, office, tower });
    await seedSelling(owner, sales, seller, site, designer);
    await seedWorkshop(owner, pm, site, villa);
    await seedMoves(owner, pm, suppliers, { villa, office, tower });
    // Someone away next week, and someone asking.
    await askOff(site, { fromOn: addDays(today(), 6), toOn: addDays(today(), 9), coverId: pm.userId });
    await askOff(owner, { userId: designer.userId, fromOn: addDays(today(), 12), toOn: addDays(today(), 18), coverId: null });
    // Small money: one waits for a yes, one waits to be paid back, one lost its receipt.
    const spent = { paidTo: null, taxInvoice: false, ownPocket: true, receipt: null };
    const men = await addExpense(pm, { ...spent, leadId: tower, kind: "labour", what: "Two extra men to carry the marble up", spentOn: addDays(today(), -3), grossFils: 48_000 });
    await decideExpense(owner, men!, true, null);
    await addExpense(site, { ...spent, leadId: villa, kind: "materials", what: "Screws, glue and masking tape", paidTo: "Sample hardware shop", spentOn: addDays(today(), -1), grossFils: 18_650 });
    await addExpense(owner, { ...spent, leadId: null, kind: "food", what: "Lunch with the owner of Cove Café", spentOn: addDays(today(), -4), grossFils: 31_000, ownPocket: false });
    // The orders and deliveries above took two weeks, not one busy minute. Their order stays.
    await db.execute(sql`update procurement_events e set created_at = e.created_at - make_interval(days => (13 * (o.n - 1) / o.total)::int) from (select id, row_number() over (order by created_at desc, id) n, count(*) over () total from procurement_events where studio_id = ${studio.id}) o where o.id = e.id`);
    await seedLibrary(pm, studio.id, office);
    await seedDesk(pm, suppliers);
    await seedChecks(owner, pm, { villa, office });
    return studio.id;
  } catch (err) {
    // It stays marked as unfinished, and the next try empties it first.
    throw new Error("The demo studio could not be filled", { cause: err });
  }
}

/** What suppliers said about their lists, what they want to sell now, and materials waiting for the consultant. */
async function seedLibrary(pm: svc.Actor, studioId: string, office: string) {
  const D = today();
  for (const [name, days] of [["Sample Tiles Co", 2], ["Sample Joinery", 9], ["Sample Furniture House", 48]] as const) {
    await db.update(suppliersTable).set({ answeredAt: new Date(Date.now() - days * 86_400_000) }).where(and(eq(suppliersTable.studioId, studioId), eq(suppliersTable.name, name)));
    await db.execute(sql`update products p set confirmed_at = now() - make_interval(days => ${days}::int), supplier_status = case n % 9 when 0 then 'order' when 5 then case when n > 40 then 'unavailable' else 'available' end else 'available' end, supplier_days = case when n % 9 = 0 then 14 end, price_until = case when n % 4 = 1 and ${days}::int < 30 then ${addDays(D, 24)}::date end
      from (select x.id, row_number() over (order by x.code collate "C") n from products x join suppliers s on s.id = x.supplier_id where x.studio_id = ${studioId} and s.name = ${name} and x.active and not x.labour) o where o.id = p.id and o.n <= 120 and p.confirmed_at is null`);
  }
  const can = await db.select({ id: products.id, cost: products.costFils, category: products.category }).from(products).innerJoin(suppliersTable, eq(suppliersTable.id, products.supplierId)).where(and(eq(products.studioId, studioId), inArray(suppliersTable.name, ["Sample Tiles Co", "Sample Joinery"]), eq(products.supplierStatus, "available"), gt(products.costFils, 20_00))).orderBy(sql`${products.code} collate "C"`);
  const offers = [...new Map(can.map((p) => [p.category, p])).values()].slice(0, 4);
  for (const [n, p] of offers.entries()) await db.update(products).set({ offerFils: Math.round((p.cost * (88 - n * 4)) / 10_000) * 100, offerUntil: addDays(D, 12 + n * 5) }).where(eq(products.id, p.id));
  await mar.startAll(pm, office);
  const { rows } = await mar.listSubmittals(pm, office);
  const to = "Sample Consultants";
  for (const [n, r] of rows.slice(0, 3).entries()) {
    await mar.sendOne(pm, r.id, to, addDays(D, -4 - n * 4));
    if (n === 1) await mar.answerOne(pm, r.id, "approved", addDays(D, -3), null);
    if (n === 2) await mar.answerOne(pm, r.id, "resubmit", addDays(D, -2), "Add the fire certificate and a sample.");
  }
}

/** What the supplier desk said in the last days: one supplier stays quiet, another has answered. */
async function seedDesk(pm: svc.Actor, suppliers: Record<string, string>) {
  await db.update(suppliersTable).set({ lang: "ar" }).where(eq(suppliersTable.id, suppliers["Sample Lighting"]));
  await db.update(suppliersTable).set({ whatsapp: true }).where(inArray(suppliersTable.id, [suppliers["Sample Tiles Co"], suppliers["Sample Woodworks"]]));
  // Two more people sell for the tile company, each their own things.
  await savePerson(pm, suppliers["Sample Tiles Co"], null, { name: "Hana (sample)", phone: "+971500000011", trades: ["stone_tile"], lang: "en", whatsapp: true, awayUntil: null });
  await savePerson(pm, suppliers["Sample Tiles Co"], null, { name: "Yusuf (sample)", phone: "+971500000012", trades: ["flooring"], lang: "ar", whatsapp: true, awayUntil: null });
  await followUp(pm.studioId);
  const asked = await db.select().from(supplierMessages).where(and(eq(supplierMessages.studioId, pm.studioId), eq(supplierMessages.state, "ready"), eq(supplierMessages.way, "write"), eq(supplierMessages.kind, "ready")));
  const past = (days: number) => ({ state: "sent" as const, sentById: pm.userId, sentAt: new Date(Date.now() - days * 86_400_000) });
  const quiet = asked.find((m) => m.supplierId === suppliers["Sample Woodworks"]), answered = asked.find((m) => m.supplierId === suppliers["Sample Joinery"]);
  if (quiet) {
    await db.update(supplierMessages).set(past(2)).where(eq(supplierMessages.id, quiet.id));
    await db.insert(supplierMessages).values({ ...quiet, id: undefined, key: quiet.key.replace(/0$/, "1"), ...past(1) });
  }
  if (answered) {
    await db.update(supplierMessages).set(past(0)).where(eq(supplierMessages.id, answered.id));
    await addReply(pm, answered.id, `Yes, everything is ready and packed. We deliver on ${dayText(addDays(today(), 3))} in the morning.`);
  }
  const price = (await db.select().from(supplierMessages).where(and(eq(supplierMessages.studioId, pm.studioId), eq(supplierMessages.state, "ready"), eq(supplierMessages.kind, "price"), eq(supplierMessages.supplierId, suppliers["Sample Tiles Co"]))))[0];
  if (price) {
    await db.update(supplierMessages).set(past(0)).where(eq(supplierMessages.id, price.id));
    await addReply(pm, price.id, "Good morning, floor adhesive AED 41 per bag, tile spacers AED 12 per box. Delivery 150, 3 days, 30 days credit.");
  }
  await followUp(pm.studioId);
}

/** What goes wrong before and after an order: a change too late, a question from a supplier, packs, a sample first, things nobody uses. */
async function seedChecks(owner: svc.Actor, pm: svc.Actor, jobs: { villa: string; office: string }) {
  const { studioId } = pm, D = today();
  const item = async (leadId: string, name: string) => (await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, leadId), eq(procurementItems.name, name))))[0];
  const panel = await item(jobs.villa, "Oak veneer panel");
  await svc.updateItem(pm, panel.id, { ...panel, spec: "Light oak, satin lacquer" }, "The client chose satin after seeing both in daylight");
  const [handles] = await db.select({ token: purchaseOrders.token }).from(purchaseOrders).innerJoin(poLines, eq(poLines.poId, purchaseOrders.id)).where(and(eq(purchaseOrders.leadId, jobs.villa), eq(purchaseOrders.status, "sent"), eq(poLines.name, "Brushed brass handle"))).limit(1);
  if (handles) await checks.queryByToken(handles.token, { name: "Sales desk (sample)", text: "This handle comes 128 mm or 192 mm long, not 160 mm. Which one shall we send?" });
  await db.update(products).set({ packSize: 1.44 }).where(and(eq(products.studioId, studioId), eq(products.code, "TIL-1260")));
  await svc.addItems(pm, jobs.villa, [{ name: "Porcelain tile 1200 × 600", spec: "Light grey, matt, R10", trade: "stone_tile", quantity: 25, unit: "sqm", room: "Terrace", budgetRateFils: 9_500, requiredOn: addDays(D, 24), leadTimeDays: 6, wastagePct: 0 }]);
  // Some of the list is written down already.
  for (const [name, said] of [["Tile spacers", { size: "3 mm" }], ["Emulsion paint, two coats", { finish: "matt", colour: "RAL 9010" }]] as const) {
    const i = await item(jobs.villa, name);
    if (i) await checks.fillDetails(pm, i.id, said, []);
  }
  const desk = await item(jobs.office, "Reception desk");
  if (desk) await checks.askSample(pm, desk.id);
  await checks.signSchedule(owner, jobs.office, "design");
  // A few things from an old job that nobody took since.
  await db.execute(sql`update stock_moves set created_at = created_at - interval '150 days' where id in (select m.id from stock_moves m join products p on p.id = m.product_id where m.studio_id = ${studioId} and m.note = 'Opening stock' and p.trade in ('stone_tile', 'flooring', 'lighting') and p.code not in ('TIL-6060', 'LGT-DWN') and not exists (select 1 from stock_moves o where o.product_id = p.id and o.id <> m.id) order by p.code collate "C" limit 4)`);
}

/** What the studio makes itself: one on the bench, one waiting, one finished. */
async function seedWorkshop(owner: svc.Actor, pm: svc.Actor, site: svc.Actor, villa: string) {
  const D = today();
  await setRate(owner, 95_00);
  const things = [["Entrance console, oak veneer, 1800 x 400 x 850 mm", "Entrance", 6_500, 12, 26, 1_900, 5], ["Shoe cabinet, matt white, 1200 x 350 x 1100 mm", "Entrance", 4_200, 20, 18, 1_100, 13], ["Open shelves, walnut, 2400 x 300 x 40 mm", "Study", 2_400, 9, 9, 700, 6]] as const;
  await svc.addItems(pm, villa, things.map(([name, room, aed, needIn]) => ({ name, trade: "joinery" as const, quantity: 1, unit: "pcs", room, spec: null, budgetRateFils: aed * 100, requiredOn: addDays(D, needIn), leadTimeDays: 7, wastagePct: 0 })));
  const items = await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, villa), inArray(procurementItems.name, things.map((x) => x[0]))));
  const ids: string[] = [];
  for (const [name, , , , hours, boards, inDays] of things) ids.push(...(await startBuilds(pm, villa, [{ itemId: items.find((i) => i.name === name)!.id, minutes: hours * 60, materialsFils: boards * 100 }], addDays(D, inDays), site.userId)));
  const [desk, , shelves] = ids;
  await addHours(site, desk, { who: "Rafiq (sample)", day: addDays(D, -1), minutes: 8 * 60 });
  await addHours(site, desk, { who: "Joseph (sample)", day: addDays(D, -1), minutes: 6.5 * 60 });
  await addHours(site, shelves, { who: "Joseph (sample)", day: addDays(D, -2), minutes: 8 * 60 });
  await takeFor(pm, desk, "HRD-HNG", 6);
  await moveBuild(pm, shelves, "made", null);
}

/** Orders to fetch, boards for the workshop, one truck, and a job behind the gate of a free zone. */
async function seedMoves(owner: svc.Actor, pm: svc.Actor, suppliers: Record<string, string>, jobs: Record<"villa" | "office" | "tower", string>) {
  const D = today();
  const where: [string, string, boolean][] = [["Sample Tiles Co", "Sample street, Al Quoz Industrial 3, Dubai", false], ["Sample Stone Works", "Sample yard, Ras Al Khor, Dubai", false], ["Sample Lighting", "Sample shop, Deira, Dubai", true], ["Sample Joinery", "Sample store, Al Quoz Industrial 2, Dubai", true], ["Sample Woodworks", "Sample hall, Dubai Investment Park", true]];
  for (const [name, address, collect] of where) await db.update(suppliersTable).set({ address, collect, phone: "+971500000001" }).where(eq(suppliersTable.id, suppliers[name]));
  await db.update(procurementProjects).set({ siteAddress: "Sample warehouse office, Jebel Ali Free Zone, Dubai", siteContact: pm.name }).where(eq(procurementProjects.leadId, jobs.office));
  await db.update(leads).set({ community: "Jebel Ali Free Zone", title: "Harbour Office, Jebel Ali Free Zone" }).where(eq(leads.id, jobs.office));
  await saveMoveRules(owner, { yard: "Sample yard, Al Quoz, Dubai", factory: "Sample workshop, Al Quoz Industrial 2, Dubai", autoPass: false });
  await saveTruck(pm, null, { kind: "three", plate: "Dubai S 10001 (sample)", driverName: "Bilal (sample)", driverPhone: "+971500000002", driverIdNo: "784-0000-0000000-0" });
  const order = async (leadId: string, supplier: string, ready: number, lines: [name: string, trade: ImportedItem["trade"], quantity: number, unit: string, rate: number][]) => {
    await svc.addItems(pm, leadId, lines.map(([name, trade, quantity, unit, rate]) => ({ name, trade, quantity, unit, room: null, spec: null, budgetRateFils: rate * 100, requiredOn: addDays(D, ready + 6), leadTimeDays: null, wastagePct: 0 })));
    const items = await db.select().from(procurementItems).where(and(eq(procurementItems.leadId, leadId), inArray(procurementItems.name, lines.map((l) => l[0]))));
    const id = await svc.createDirectPo(pm, leadId, suppliers[supplier], items.map((i) => i.id));
    const have = await db.select().from(poLines).where(eq(poLines.poId, id));
    await svc.updateDraftPo(pm, id, { lines: Object.fromEntries(have.map((h) => [h.id, { quantity: h.quantity, rateFils: lines.find((l) => l[0] === h.name)![4] * 100 }])), discountFils: 0, deliveryFils: 0, advancePct: 0, expectedOn: addDays(D, ready + 4), paymentTerms: "30 days", deliveryAddress: null, notes: null });
    if (!(await svc.submitPo(pm, id))) await svc.decidePo(owner, id, true, null);
    await svc.markPoSent(pm, id);
    const [po] = await db.select().from(purchaseOrders).where(eq(purchaseOrders.id, id));
    await svc.acknowledgeByToken(po.token, { name: "Sales desk (sample)", promisedOn: addDays(D, ready) });
    return po;
  };
  await order(jobs.villa, "Sample Woodworks", 3, [["Melamine MDF board, oak, 18 mm", "joinery", 24, "sheets", 145], ["Edge band, oak", "joinery", 60, "m", 4]]);
  await order(jobs.office, "Sample Lighting", 3, [["LED panel light 60x60", "lighting", 24, "pcs", 85]]);
  await order(jobs.office, "Sample Joinery", 3, [["Meeting table, 240 cm", "furniture", 1, "pcs", 2_600]]);
  await order(jobs.office, "Sample Tiles Co", 4, [["Vinyl floor, grey", "flooring", 70, "sqm", 42]]);
  // The free zone's own form and the company's licence, both made up here.
  const paper = async (title: string, boxes: string[]) => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([595, 842]);
    page.drawText(title, { x: 50, y: 780, size: 18 });
    boxes.forEach((b, n) => { page.drawText(b, { x: 50, y: 735 - n * 34, size: 10 }); const f = doc.getForm().createTextField(b); f.addToPage(page, { x: 200, y: 727 - n * 34, width: 330, height: 22 }); });
    return Buffer.from(await doc.save());
  };
  await passes.saveGate(pm, jobs.office, { on: true, kind: "jafza", host: "Sample Trading FZE", hostEmail: "gate@example.com", unit: "Sample unit 12", hours: "Gate 1, 7 am to 4 pm" });
  await passes.addPaper(pm, { kind: "company", name: "Trade licence (sample)", leadId: null, expiresOn: addDays(D, 210), data: await paper("Sample trade licence. Not a real document.", []) });
  await passes.addPaper(pm, { kind: "form", name: "Sample gate form.pdf", leadId: jobs.office, expiresOn: null, data: await paper("Sample gate pass form", ["Contractor name", "Host company", "Unit No", "Date of entry", "Driver name", "Driver mobile", "Vehicle plate no", "Emirates ID", "Purpose of visit", "Item 1", "Qty 1", "Security signature"]) });
  await passes.addPass(pm, { leadId: jobs.office, direction: "in", reason: "Tools for the flooring team", day: addDays(D, 3), backOn: addDays(D, 10), items: [{ name: "Floor cutter", quantity: 1, unit: "pcs" }, { name: "Tool box", quantity: 3, unit: "pcs" }], driverName: "Bilal (sample)", driverPhone: "+971500000002", driverIdNo: "784-0000-0000000-0", plate: "Dubai S 10001 (sample)" });
}

/** What the automations, the accountant and a normal morning would have left behind. */
async function seedDay(p: Record<"owner" | "sales" | "seller" | "coordinator" | "designer" | "buyer" | "accountant", svc.Actor>, jobs: Record<"villa" | "office" | "tower", string>) {
  const D = today();
  const { studioId } = p.owner;
  const all = await db.select().from(leads).where(eq(leads.studioId, studioId));
  // Two automations the owner put together, already at work.
  const idea = (key: string) => RECIPES.find((r) => r.key === key)!.rule;
  await saveOwnRule(p.owner, null, idea("samples"));
  await saveOwnRule(p.owner, null, { ...idea("stuck"), trigger: { when: "stuck", stage: "design", days: 3 }, steps: [{ do: "tell", who: "sales_manager", text: "{job} is still in design", days: 0 }, idea("stuck").steps[1]] });
  await db.transaction(async (tx) => {
    for (const l of all) if (["qualified", "survey", "design"].includes(l.stage)) await auto.onStage(tx, l, l.stage);
    for (const l of all) if (l.stage === "won") await auto.planPayments(tx, l, { netFils: l.wonValueAed! * 100, vatPct: 5, terms: null, extra: null });
  });
  // Each stage: due in this many days, invoiced or not, and paid how many days ago.
  const history: Record<string, [due: number, invoiced: boolean, paidAgo: number | null][]> = {
    [jobs.villa]: [[-38, true, 36], [-6, true, null], [62, false, null]],
    [jobs.office]: [[-30, true, 27], [3, false, null], [60, false, null]],
    [jobs.tower]: [[-4, true, 2], [20, false, null], [45, false, null]],
  };
  await saveBillTo(p.accountant, jobs.villa, { kind: "person", name: "Meadow Villa client", address: "Villa 12, The Meadows", emirate: "Dubai", trn: null, noTrn: true });
  await saveBillTo(p.accountant, jobs.office, { kind: "company", name: "Harbour Office Trading LLC", address: "Sample Tower, Dubai Marina", emirate: "Dubai", trn: "100000000000003", noTrn: false });
  for (const [leadId, stages] of Object.entries(history)) {
    const rows = await db.select().from(clientPayments).where(eq(clientPayments.leadId, leadId)).orderBy(asc(clientPayments.position));
    for (const [n, [due, invoiced, paidAgo]] of stages.entries()) {
      await db.update(clientPayments).set({ dueOn: addDays(D, due) }).where(eq(clientPayments.id, rows[n].id));
      if (invoiced) await collect.invoicePayment(p.accountant, rows[n].id);
      if (invoiced) await db.update(clientPayments).set({ invoicedOn: addDays(D, due - 7) }).where(eq(clientPayments.id, rows[n].id));
      if (paidAgo != null) await collect.receivePayment(p.accountant, rows[n].id, { paidOn: addDays(D, -paidAgo), paymentRef: `SAMPLE-TT-${200 + n}` });
    }
  }
  // The bank statement of the last weeks: one payment in it is still open here, and two lines need a name.
  const cash = await db.select().from(clientPayments).where(eq(clientPayments.studioId, studioId));
  const came = (id: string, n: number, on: number, text: string) => { const p = cash.filter((x) => x.leadId === id).sort((a, b) => a.position - b.position)[n]; return { day: addDays(D, on), fils: p.netFils + p.vatFils, text }; };
  await addStatement(p.accountant, [
    came(jobs.villa, 0, -36, "INWARD TRANSFER SAMPLE-TT-200"), came(jobs.office, 0, -27, "INWARD TRANSFER SAMPLE-TT-200 HARBOUR"), came(jobs.villa, 1, -1, "INWARD TRANSFER MEADOW VILLA CLIENT"),
    { day: addDays(D, -30), fils: -2_625, text: "MONTHLY ACCOUNT CHARGE" }, { day: addDays(D, -2), fils: -480_000, text: "CHEQUE 000112" },
  ]);
  const lead = (title: string) => all.find((l) => l.title.startsWith(title))!.id;
  const said = (who: svc.Actor, title: string, type: "call" | "whatsapp" | "meeting" | "note", body: string, hours: number) => ({ studioId, leadId: lead(title), userId: who.userId, type, body, createdAt: new Date(Date.now() - hours * 3_600_000) });
  await db.insert(activities).values([
    said(p.sales, "Hills Villa", "call", "Went through the quotation. Wants to compare two sofa fabrics.", 1.5),
    said(p.sales, "Palm Apartment", "whatsapp", "Sent three times for the survey.", 2.2),
    said(p.seller, "Marina Bistro", "meeting", "Walked the unit with the owner. 60 covers, open kitchen.", 3),
    said(p.seller, "Garden Majlis", "call", "Prefers low seating and a lighter carpet.", 0.8),
    said(p.coordinator, "Atlas Offices", "note", "Asked estimation for a price by Thursday.", 1.1),
    said(p.designer, "Garden Majlis", "note", "First layout is ready for the 3D room.", 0.5),
  ]);
  await flow.createTask(p.owner, { title: "Compare two suppliers for the office chairs", note: null, assigneeId: p.buyer.userId, leadId: jobs.office, dueOn: addDays(D, 1), kind: "task" });
  // Written by hand every week: the kind of thing the app offers to take over.
  for (const [who, title] of [[p.owner, "Look through the week's numbers"], [p.sales, "Refill the sample boxes"], [p.designer, "Put new samples on the shelf"]] as const)
    await db.insert(tasks).values([22, 15, 8].map((d) => ({ studioId, title, assigneeId: who.userId, createdById: who.userId, dueOn: addDays(D, -d), doneAt: new Date(Date.now() - d * 86_400_000), createdAt: new Date(Date.now() - d * 86_400_000 - 3_600_000) })));
  // Three weeks of finished work, so each department has a past to be judged on.
  const crew = await db.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(eq(memberships.studioId, studioId));
  const did: Partial<Record<Role, string[]>> = {
    salesperson: ["Send the proposal again", "Call back about the budget", "Bring the fabric samples", "Confirm the visit"], designer: ["Correct the lighting plan", "Pick the wall colours", "Draw the counter", "Update the mood board"],
    estimator: ["Check the joinery rates", "Price the extra partition", "Compare the tile quotes", "Update the paint rate"], buyer: ["Chase the glass delivery", "Order the skirting", "Check the hinges", "Return the wrong handles"],
    project_manager: ["Book the lift", "Walk the site with the client", "Renew the permit", "Plan the painters"], accountant: ["File the supplier bills", "Send the statement", "Match the bank transfers", "Pay the courier"],
  };
  await db.insert(tasks).values(crew.flatMap(({ id, role }, n) => (did[role] ?? []).flatMap((title, k) => [2, 9].map((back, w) => {
      const d = back + k + (n % 2);
      return { studioId, title: w ? `${title}, first round` : title, assigneeId: id, createdById: p.owner.userId, dueOn: addDays(D, -d - ((k + n + w) % 4 === 0 ? 2 : -1)), doneAt: new Date(Date.now() - d * 86_400_000), createdAt: new Date(Date.now() - (d + 4) * 86_400_000) };
    }))));
  const [bistro] = await db.select({ id: leads.id }).from(leads).where(and(eq(leads.studioId, studioId), like(leads.title, "Cove Café%")));
  await db.insert(notes).values(([
    [p.designer, p.owner, "The three options for Cove Café are ready. The middle one fits their budget best.", 95],
    [p.owner, p.designer, "Good. Show them the terrazzo too.", 80],
    [p.sales, p.owner, "Hills Villa opened the quotation twice today. I'll call them this afternoon.", 30],
    [p.designer, p.sales, "Samples for Cove Café are on your desk.", 50],
  ] as const).map(([from, to, body, min]) => ({ studioId, fromId: from.userId, toId: to.userId, leadId: body.includes("Cove") ? (bistro?.id ?? null) : null, body, createdAt: new Date(Date.now() - min * 60_000), readAt: from === p.owner ? new Date() : null })));
  await auto.sweep(studioId);
  // Design and Estimation already run by themselves, so the owner sees what that looks like.
  await setAuto(p.owner, "design", true);
  await setAuto(p.owner, "estimation", true);
  await salaries(studioId);
  await autopilot(studioId);
  // Two weekly reports are in, one with a problem. The others were asked and still have to send theirs.
  await coach.askReports(p.owner, null);
  await db.update(studioSettings).set({ useClaude: true, ownerOrderAed: 250_000, ownerQuoteAed: 1_000_000 }).where(eq(studioSettings.studioId, studioId));
  const week = weekOf(today())[0];
  await coach.sendReport(p.designer, { week, held: "The client of Cove Café hasn't chosen between the options, so the drawings can't start.", next: "Finish the drawings for Cove Café." });
  await coach.sendReport(p.sales, { week, held: null, next: "Two site visits, and an answer on the quotation for Hills Villa." });
}

/** A year of leads for the funnel, a customer database, campaigns, targets, a half-done survey, design options and a client who bargains. */
async function seedSelling(owner: svc.Actor, sales: svc.Actor, seller: svc.Actor, site: svc.Actor, designer: svc.Actor) {
  const { studioId } = owner;
  const D = today();
  const month = D.slice(0, 7);
  for (const c of [{ name: "Villa owners, Instagram", segment: "family_home", channel: "instagram", costAed: 9_000 }, { name: "New cafés and restaurants", segment: "restaurant", channel: "instagram", costAed: 6_500 }, { name: "Office stand, design week", segment: "small_office", channel: "walk_in", costAed: 14_000 }] as const) await saveCampaign(owner, null, c);
  const ads = await db.select({ id: campaigns.id, segment: campaigns.segment }).from(campaigns).where(eq(campaigns.studioId, studioId));

  type Old = [segment: Segment, type: ProjectType, place: string, budget: number, came: number, took: number, lostAt: LeadStage | null, why: string | null, ad?: true];
  const past: Old[] = [
    ["family_home", "villa", "Mirdif", 520_000, 330, 60, null, null, true], ["family_home", "villa", "Al Furjan", 310_000, 290, 35, "quoted", "Price too high", true], ["family_home", "villa", "Damac Hills", 460_000, 240, 20, "survey", "Timeline didn't suit"], ["family_home", "villa", "Mudon", 390_000, 200, 48, null, null], ["family_home", "villa", "Villanova", 280_000, 150, 9, "new", "No response from client", true], ["family_home", "villa", "Reem", 340_000, 120, 40, "quoted", "Chose a competitor", true],
    ["restaurant", "f_and_b", "Al Quoz", 610_000, 310, 70, null, null, true], ["restaurant", "f_and_b", "Deira", 430_000, 260, 30, "quoted", "Budget not approved"], ["restaurant", "f_and_b", "Motor City", 380_000, 190, 25, "design", "Project cancelled or postponed", true], ["restaurant", "f_and_b", "Al Barsha", 520_000, 130, 44, "negotiation", "Price too high"],
    ["small_office", "office", "JLT", 240_000, 300, 30, null, null, true], ["small_office", "office", "Barsha Heights", 180_000, 230, 21, "quoted", "Chose a competitor"], ["small_office", "office", "Media City", 260_000, 170, 38, null, null], ["small_office", "office", "Al Garhoud", 150_000, 110, 12, "qualified", "Timeline didn't suit", true],
    ["apartment", "apartment", "Downtown", 160_000, 280, 15, "survey", "Out of our scope"], ["apartment", "apartment", "JVC", 120_000, 210, 28, "quoted", "Price too high"], ["corporate", "office", "Dubai Internet City", 1_200_000, 320, 95, "negotiation", "Chose a competitor"], ["shop", "retail", "Al Wasl", 330_000, 180, 33, null, null], ["shop", "retail", "Deira", 210_000, 100, 14, "new", "No response from client"],
  ];
  const people = await db.insert(clients).values(past.map((r, n) => ({ studioId, name: `Sample client ${n + 1}`, email: `past${n + 1}@example.com` }))).returning({ id: clients.id });
  await db.insert(leads).values(past.map(([segment, projectType, community, budgetMaxAed, came, took, lostStage, lostReason, ad], n) => ({
    studioId, clientId: people[n].id, title: `Sample client ${n + 1}, ${community}`, segment, projectType, community, budgetMaxAed, areaSqft: null, score: 60, stage: lostStage ? ("lost" as const) : ("won" as const), lostStage, lostReason, wonValueAed: lostStage ? null : Math.round(budgetMaxAed * 0.92),
    channel: ad ? ads.find((a) => a.segment === segment)!.segment === "small_office" ? ("walk_in" as const) : ("instagram" as const) : ("referral" as const), campaignId: ad ? ads.find((a) => a.segment === segment)!.id : null, ownerId: n % 3 === 2 ? seller.userId : sales.userId, createdById: owner.userId,
    createdAt: ago(came), assignedAt: ago(came), firstContactAt: lostStage === "new" ? null : ago(came - 0.02), stageAt: ago(came - took), closedAt: ago(came - took), handedOverAt: lostStage ? null : ago(Math.max(1, came - took - 70)), updatedAt: ago(came - took),
  })));

  const list = (segment: Segment, places: string[], agreed: number, companies = false): ContactInput[] => places.map((community, n) => ({ name: `Sample ${companies ? "business" : "owner"}, ${community}`, company: companies ? `Sample company, ${community}` : null, phone: `050 000 ${String(1000 + segment.length * 100 + n)}`, email: null, segment, community, agreed: n < agreed, note: null }));
  await addContacts(owner, [...list("family_home", ["Mirdif", "Mudon", "Reem", "Al Furjan", "Villanova", "Town Square", "Arabian Ranches", "Damac Hills", "The Springs", "Jumeirah Park"], 5), ...list("restaurant", ["Al Quoz", "Deira", "JLT", "Al Barsha", "Motor City", "City Walk"], 3, true)], "exhibition", null);
  await addContacts(owner, [...list("small_office", ["Business Bay", "Barsha Heights", "Media City", "DIFC", "Al Garhoud", "Dubai South", "JLT", "Deira"], 2, true), ...list("clinic", ["Jumeirah", "Al Wasl", "Healthcare City", "Umm Suqeim"], 1, true)], "list", null);
  await shareOut(owner, { segment: "family_home", people: [sales.userId, seller.userId], each: 4 });
  await shareOut(owner, { segment: "restaurant", people: [seller.userId], each: 4 });
  await shareOut(owner, { segment: "small_office", people: [sales.userId], each: 5 });
  const mine = await db.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.studioId, studioId), eq(contacts.ownerId, sales.userId))).orderBy(asc(contacts.name)).limit(4);
  await logCall(sales, mine[0].id, { result: "no_answer", note: null, nextOn: null });
  await logCall(sales, mine[1].id, { result: "later", note: "Moves in after the summer. Wants the kitchen and two bathrooms done.", nextOn: addDays(D, 1) });
  await db.update(contacts).set({ nextOn: D }).where(eq(contacts.id, mine[1].id));
  await logCall(sales, mine[2].id, { result: "no", note: null, nextOn: null });
  await saveTargets(owner, sales.userId, month, { wonAed: 1_500_000, quotes: 12, talks: 90 }, { family_home: 900_000, small_office: 400_000 });
  await saveTargets(owner, seller.userId, month, { wonAed: 500_000, quotes: 6, talks: 60 }, { restaurant: 350_000 });

  const leadOf = async (name: string) => (await db.select().from(leads).where(and(eq(leads.studioId, studioId), like(leads.title, `${name}%`))))[0].id;
  // Measured, with one wall that has to be measured again, and the photos still to take.
  const palm = await leadOf("Palm Apartment");
  await saveAnswers(site, palm, { access: "goods", state: "lived", walls: "block", power: "spare" });
  await saveSurveyRoom(site, palm, null, { name: "Living room", kind: "living", w: 6_200, w2: 6_210, d: 4_800, d2: 4_800, h: 2_900, h2: 2_900, doors: 1, windows: 2, note: null });
  await saveSurveyRoom(site, palm, null, { name: "Main bedroom", kind: "bedroom", w: 4_400, w2: 4_480, d: 3_900, d2: 3_900, h: 2_900, h2: null, doors: 1, windows: 1, note: null });
  for (const name of ["Cove Café", "Garden Majlis"]) await makeOptions(designer, await leadOf(name));
  await shareOptions(sales, await leadOf("Cove Café"), true);
  // Past clients, their stars, and the partners who send people.
  const done = await db.select().from(leads).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"), like(leads.title, "Sample client %"))).orderBy(sql`${leads.title} collate "C"`); // The same order on every server.
  // One finished job whose closing figures wait for the client.
  await db.transaction((tx) => auto.planPayments(tx, done[0], { netFils: done[0].wonValueAed! * 100, vatPct: 5, terms: null, extra: null }));
  const closing = await db.select({ id: clientPayments.id }).from(clientPayments).where(eq(clientPayments.leadId, done[0].id)).orderBy(asc(clientPayments.position));
  for (const [n, p] of closing.entries()) await db.update(clientPayments).set(n < closing.length - 1 ? { dueOn: addDays(D, -190 + n * 40), invoicedOn: addDays(D, -197 + n * 40), paidOn: addDays(D, -188 + n * 40) } : { dueOn: addDays(D, 6) }).where(eq(clientPayments.id, p.id));
  await sendAccount(owner, done[0].id);
  const words: [number, string | null, boolean][] = [[5, "On time, and they answered every message. The wardrobes are the best part.", true], [5, "Our guests ask who did the counter.", true], [4, "Good work. The lift booking took a while.", true], [3, "We like the result, but nobody told us about the delay in week four.", false]];
  await db.insert(clientReviews).values(done.slice(0, words.length).map((l, n) => ({ leadId: l.id, studioId, name: "Sample client", stars: words[n][0], body: words[n][1], mayShow: words[n][2], createdAt: ago(20 + n * 24) })));
  await saveProgramme(owner, { rewardAed: 1_500, gift: "a free 3D picture of one room" });
  const none = { email: null, note: null, listedUntil: null as string | null, nextOn: null as string | null, rewardBps: 0, rewardAed: 0 };
  const tower = await saveAlly(owner, null, { ...none, kind: "building", name: "Sample Tower Management", person: "Building manager (sample)", phone: null, places: ["Dubai Marina", "JLT", "Palm Jumeirah"], status: "active", listedUntil: addDays(D, 35), nextOn: addDays(D, 4), ownerId: sales.userId });
  const broker = await saveAlly(owner, null, { ...none, kind: "broker", name: "Sample Homes Brokerage", person: "Broker (sample)", phone: null, places: ["Dubai Hills", "Arabian Ranches"], status: "active", rewardBps: 200, nextOn: addDays(D, 9), ownerId: seller.userId });
  await saveAlly(owner, null, { ...none, kind: "mall", name: "Sample Mall Leasing", person: null, phone: null, places: ["City Walk"], status: "talking", ownerId: sales.userId });
  await saveAlly(owner, null, { ...none, kind: "designer", name: "Sample Architects", person: "Architect (sample)", phone: null, places: [], status: "idea", ownerId: null });
  await db.update(leads).set({ allyId: tower }).where(inArray(leads.id, done.slice(4, 5).map((l) => l.id)));
  await db.update(leads).set({ allyId: broker }).where(inArray(leads.id, done.slice(5, 6).map((l) => l.id)));
  if (done[5]) await db.insert(rewards).values({ leadId: done[5].id, studioId, allyId: broker, toName: "Sample Homes Brokerage", amountFils: (done[5].wonValueAed ?? 0) * 2 });
  await setCommission(owner, sales.userId, 150);
  await setCommission(owner, seller.userId, 100);
  await saveHandover(owner, await leadOf("Meadow Villa"), { promised: "The majlis will be ready before Eid.", matters: "Quiet mornings. The family works from home.", decides: "The owner decides, by WhatsApp after 5.", access: "Service gate only. The neighbour has a new baby." });
  await setCloseOn(sales, await leadOf("Hills Villa"), addDays(D, 6));
  await setCloseOn(sales, await leadOf("Palm Apartment"), addDays(D, 24));

  // A quotation in Arabic with extras, and a client who asks for a better price.
  const retail = await leadOf("Studio Retail");
  const [q] = await db.select().from(quotations).where(eq(quotations.leadId, retail));
  await db.update(quotations).set({ lang: "ar", weeks: 10 }).where(eq(quotations.id, q.id));
  if (q.status === "review") await flow.reviewQuote(owner, q.id, true, null);
  await flow.sendQuote(owner, q.id);
  await clientWrites(q.token, { name: "Sample client", body: "Can you do a better price if we sign this week?", about: null, offerFils: null });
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

  await flow.importLibrary(estimator, libraryProducts(DEMO_MARKUP));
  await design.importLibraryMaterials(estimator, libraryMaterials());
  const all = await db.select().from(products).where(and(eq(products.studioId, studioId), inArray(products.code, starterProducts(45).map((p) => p.code))));
  const find = (code: string) => all.find((p) => p.code === code)!;
  for (const [code, quantity, reorder] of [["TIL-6060", 180, 50], ["LGT-DWN", 24, 40], ["HRD-HNG", 320, 100], ["HRD-HDL", 65, 30], ["PNT-EMU", 90, 40]] as const) {
    await db.update(products).set({ reorderAt: reorder }).where(eq(products.id, find(code).id));
    await flow.moveStock(estimator, find(code).id, { kind: "in", quantity, leadId: null, note: "Opening stock" });
  }
  // A believable warehouse: a third of the finishes and one in twelve products are on the shelf.
  const shelf = sql`studio_id = ${studioId} and reorder_at is null and not labour and cost_fils <= 60000 and (abs(hashtext(code)) % 12 = 0 or (abs(hashtext(code)) % 3 = 0 and code in (select code from materials where studio_id = ${studioId})))`;
  await db.execute(sql`with s as (update products set reorder_at = case when unit = 'pcs' then 2 else 40 end where ${shelf} returning id, code, unit)
    insert into stock_moves (studio_id, product_id, quantity, user_id, note) select ${studioId}, id, case when unit = 'pcs' then 3 + abs(hashtext(code)) % 14 else 60 + abs(hashtext(code)) % 240 end, ${estimator.userId}, 'Opening stock' from s`);
  // Each thing on the shelf has somebody who sells it, except for a few. Some were last counted long ago.
  await db.execute(sql`update products p set supplier_id = (select s.id from suppliers s where s.studio_id = p.studio_id and s.status = 'active' and p.trade = any(s.trades) order by s.name collate "C" limit 1) where p.studio_id = ${studioId} and p.supplier_id is null and p.reorder_at is not null and abs(hashtext(p.code)) % 40 > 0`);
  await db.execute(sql`update stock_moves m set created_at = m.created_at - interval '95 days' from products p where p.id = m.product_id and m.studio_id = ${studioId} and m.note = 'Opening stock' and p.code in ('TIL-6060', 'HRD-HNG', 'HRD-HDL', 'PNT-EMU')`);
  await flow.moveStock(pm, find("LGT-DWN").id, { kind: "out", quantity: 6, leadId: villa, note: null });
  // Two things the villa needs that are on the shelf: all of the hinges, and only a part of the paint.
  await svc.addItems(pm, villa, ([["HRD-HNG", 24, 12], ["PNT-EMU", 140, 16]] as const).map(([code, quantity, needIn]) => { const p = find(code); return { name: p.name, trade: p.trade, quantity, unit: p.unit, room: null, spec: null, budgetRateFils: p.costFils, requiredOn: addDays(today(), needIn), leadTimeDays: null, wastagePct: 0 }; }));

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
  const extra = await db.select().from(products).where(and(eq(products.studioId, studioId), inArray(products.code, ["RET-WAL-2400", "RET-TBL-1400", "RET-CSH", "CAF-CNT-3000", "CAF-BNQ-3000", "CAF-SQ"])));
  all.push(...extra.filter((p) => !all.some((x) => x.id === p.id)));
  const shop = (size: number) => [
    line("RET-WAL-2400", "Sales floor", 6), line("RET-TBL-1400", "Sales floor", 3), line("RET-CSH", "Sales floor", 1), line("LGT-DWN", "Sales floor", 28),
    line("FLR-OAK", "Whole shop", size), line("PNT-EMU", "Whole shop", size * 2), line("LAB-JOI", "Whole shop", 14), line("LAB-SUP", "Whole shop", 18), line("RET-TBL-1400", "Window", 1, { optional: true }),
  ];
  const cafe = (size: number) => [
    line("CAF-CNT-3000", "Counter", 1), line("CAF-BNQ-3000", "Dining area", 3), line("CAF-SQ", "Dining area", 14), line("DCH-UPH", "Dining area", 34), line("LGT-DOM-400", "Dining area", 8),
    line("TIL-6060", "Whole café", size), line("PNT-EMU", "Whole café", size * 2), line("LAB-JOI", "Whole café", 10), line("LAB-SUP", "Whole café", 16),
  ];
  const leadOf = async (name: string) => (await db.select().from(leads).where(and(eq(leads.studioId, studioId), like(leads.title, `${name}%`))))[0].id;
  const quote = async (name: string, brief: string, needed: number, size: number | null, discountPct = 0) => {
    const id = await flow.requestQuote(sales, await leadOf(name), { brief, neededOn: addDays(D, needed) });
    if (size) {
      const [q] = await db.select().from(quotations).where(eq(quotations.id, id));
      await flow.saveQuote(estimator, id, q.updatedAt.toISOString(), { discountPct, validUntil: addDays(D, 30), paymentTerms: q.paymentTerms, notes: null, lines: (name.startsWith("Cove") ? cafe : name.startsWith("Studio Retail") ? shop : rooms)(size) });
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
  const living = await design.createRoom(sales, { name: "Living room", leadId: await leadOf("Hills Villa"), scene: "living", look: "luxe", level: "premium" });
  await design.createRoom(sales, { name: "Family majlis", leadId: null, scene: "majlis" });
  const kitchen = await design.createRoom(sales, { name: "Show kitchen", leadId: null, scene: "kitchen" });

  // The small choices, made: brass handles, white skirting, and tiles with a grey grout.
  const code = async (c: string) => (await db.select({ id: products.id }).from(products).where(and(eq(products.studioId, studioId), eq(products.code, c))))[0]?.id ?? null;
  const [handle, skirting, grout] = await Promise.all([code("HDL-BAR-256-BRBR"), code("SKT-MDF-100-PUWH"), code("GRT-C-LIGR")]);
  const [{ data: k }] = await db.select({ data: roomsTable.data }).from(roomsTable).where(eq(roomsTable.id, kitchen));
  const [tile] = await db.select({ id: materials.id }).from(materials).where(and(eq(materials.studioId, studioId), eq(materials.kind, "tile"), eq(materials.pattern, "marble"))).orderBy(asc(materials.code)).limit(1);
  await db.update(roomsTable).set({ data: { ...k, floor: tile?.id ?? k.floor, tiling: { floor: { l: 600, w: 600, gap: 3, lay: "grid", grout } }, parts: { handle, skirting } } }).where(eq(roomsTable.id, kitchen));

  // Suppliers who keep their own stock up to date.
  const supplier = async (name: string, trades: (typeof suppliersTable.$inferInsert)["trades"], categories: string[], vendors: string[]) => {
    const [known] = await db.select({ id: suppliersTable.id }).from(suppliersTable).where(and(eq(suppliersTable.studioId, studioId), eq(suppliersTable.name, name)));
    const sid = known?.id ?? (await svc.saveSupplier(owner, null, { name, trades, leadTimeDays: 10, trn: "100000000000003", licenceExpiry: addDays(D, 300), advancePct: 0 }));
    for (const category of categories) await link.supplies(owner, sid, { category });
    for (const vendor of vendors) await link.supplies(owner, sid, { vendor });
    await link.setSupplierLink(owner, sid, true);
    return { id: sid, token: (await db.select({ token: suppliersTable.token }).from(suppliersTable).where(eq(suppliersTable.id, sid)))[0].token! };
  };
  const textiles = await supplier("Sample Textiles", ["furniture"], ["Upholstery fabrics", "Curtain fabrics"], ["Sample Textiles", "Sample Leathers"]);
  await supplier("Sample Tiles Co", ["stone_tile"], ["Tile fixing and grout"], ["Sample Tiles", "Sample Floors", "Sample Stone"]);
  await supplier("Sample Interior Finishes", ["painting", "ceilings"], ["Rugs"], ["Sample Paints", "Sample Wall Panels", "Sample Ceilings", "Sample Metals", "Sample Acrylics"]);
  await supplier("Sample Joinery", ["joinery"], ["Handles and knobs", "Skirting and mouldings"], ["Sample Boards", "Sample Laminates", "Sample Veneers"]);
  await supplier("Sample Furniture House", ["furniture"], ["Sofas", "Armchairs and poufs", "Coffee and side tables", "TV units and walls", "Dining chairs", "Majlis seating"], []);
  const fabrics = await db.select({ id: materials.id }).from(materials).where(and(eq(materials.supplierId, textiles.id), eq(materials.kind, "fabric"))).orderBy(asc(materials.name)).limit(40);
  for (const [n, f] of fabrics.entries()) if (n % 4 === 0) await link.confirmStock(textiles.token, { materialId: f.id }, n % 12 === 8 ? { status: "order", quantity: null, days: 12 } : { status: "available", quantity: 60 + n * 7, days: null });
  const fabric = (name: string, c: string, colour: string, pattern: "weave" | "plain", aed: number) => ({ vendor: "", code: c, name, kind: "fabric" as const, pattern, colour, photo: null, sheetL: null, sheetW: null, costFils: aed * 100, upliftPct: 0, status: "available" as const, leadDays: null, stock: { status: "available" as const, quantity: 120, days: null } });
  await link.propose(textiles.token, { finishes: [fabric("Desert bouclé, date brown", "NEW-201", "#7b5a43", "weave", 84), fabric("Cotton velvet, sea green", "NEW-202", "#3f6b62", "plain", 96)] });
  const [{ data: l }] = await db.select({ data: roomsTable.data }).from(roomsTable).where(eq(roomsTable.id, living));
  await link.askSuppliers(sales, living, [...usedMaterials(l), ...usedProducts(l)].map((x) => ({ id: x, quantity: 4 })));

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

  // The villa's safety papers: some approved and explained, some still to check.
  await safety.startSafety(pm, villa);
  const pack = (await safety.safetyOf(studioId, villa))!;
  await safety.saveSitePeople(pm, pack.pack.id, { lead: pm.name, leadPhone: "+971 50 000 0000", firstAider: site.name, assembly: "Main gate of the villa", hospital: "Sample Hospital, 10 minutes by car" });
  for (const [n, p] of pack.papers.entries()) if (n % 3 !== 2) {
    await safety.approvePaper(pm, p.id, p.rev, true);
    if (n % 3 === 0) await safety.brief(site, p.id, p.rev, { on: D, names: ["Sample worker 1", "Sample worker 2", "Sample worker 3"] });
  }

  const wrote = (who: svc.Actor, leadId: string, ago: number, done: string, crew: Crew, heldUp: string | null = null) => works.saveReport(who, leadId, { day: addDays(D, -ago), crew, done, heldUp, shared: true, photos: [] });
  await wrote(site, villa, 2, "Second coat of paint in the bedrooms. Wardrobe frames fixed in the master bedroom.", { supervision: 1, painting: 4, joinery: 3, helpers: 2 });
  await wrote(site, villa, 1, "Gypsum ceiling closed in the majlis. Light points marked with the electrician.", { supervision: 1, gypsum: 4, electrical: 2, helpers: 2 }, "The gate pass for the marble truck hasn't come");
  await wrote(site, villa, 0, "Ceiling jointed and sanded. Kitchen carcasses levelled.", { supervision: 1, gypsum: 3, joinery: 4, helpers: 2 });
  await wrote(pm, office, 1, "Old partitions out. Floor marked for the new meeting rooms.", { supervision: 1, civil: 5, helpers: 3 });
  // The floor plan of the job, shared with the client, to pin things on.
  const floor = await design.createRoom(owner, { name: "Ground floor", leadId: villa, scene: "living", brief: briefFor("luxury_villa", 150), look: "luxe", level: "premium" });
  await db.update(roomsTable).set({ sharedAt: new Date() }).where(eq(roomsTable.id, floor));
  const [{ data: laid }] = await db.select({ data: roomsTable.data }).from(roomsTable).where(eq(roomsTable.id, floor));
  // Near a corner of the first room of a kind, where such things are found.
  const at = (kind: string): works.Pin => {
    const z = (laid.zones ?? []).find((x) => x.kind === kind) ?? { x: 0, z: 0, w: laid.room.w, d: laid.room.d };
    return { kind: "room", id: floor, x: Math.round(((z.x + z.w * 0.85) / laid.room.w) * 10_000), y: Math.round(((z.z + z.d * 0.8) / laid.room.d) * 10_000) };
  };
  const snag = (place: string, title: string, trade: CrewKey, due: number, kind: string) => works.addSnag(pm, villa, { place, title, trade, assigneeId: site.userId, dueOn: addDays(D, due), pin: at(kind) }, []);
  await questions.ask(pm, villa, { kind: "material", title: "Light oak veneer for the bedroom wardrobes", detail: "The same oak as in your 3D room, matt lacquer. The workshop starts as soon as you approve.", itemId: null, dueOn: addDays(D, 2) }, []);
  await questions.ask(pm, villa, { kind: "question", title: "Which side should the kitchen fridge open to?", detail: null, itemId: null, dueOn: addDays(D, 4) }, []);
  await snag("Bathroom 1", "Chipped tile behind the door", "tiling", 2, "washroom");
  await snag("Bedroom 1", "Paint marks on the window frame", "painting", 1, "bedroom");
  await snag("Kitchen", "Cabinet door closes too fast", "joinery", 3, "homekitchen");
  const [first] = await db.select().from(snags).where(eq(snags.leadId, villa)).orderBy(asc(snags.no));
  await works.moveSnag(site, first.id, "fixed", { note: null, photos: [] });
  await works.saveChange(pm, villa, null, { title: "Two more sockets by the kitchen island", reason: "For the coffee machine and a charger. The floor is still open, so now is the cheapest time.", netFils: 1_450_00, costFils: 820_00, extraDays: 1 });
  const [change] = await db.select().from(siteChanges).where(eq(siteChanges.leadId, villa));
  await works.sendChange(pm, change.id);
  // One notice the client can answer, one whose time is running, and one that was the studio's own.
  await time.saveTime(pm, villa, { finishOn: addDays(D, 60), noticeDays: 28, penaltyFils: 500_00, penaltyCapPct: 10 });
  await time.saveRetention(owner, villa, { retentionBps: 1000, defectsMonths: 12 });
  await time.addDelay(site, villa, { cause: "decision", what: "The marble for the majlis floor was chosen eight days after the date in the programme", startedOn: addDays(D, -20), endedOn: addDays(D, -13) });
  await time.addDelay(site, villa, { cause: "access", what: "The building gave no gate pass for the marble truck", startedOn: addDays(D, -25), endedOn: null });
  await time.addDelay(site, villa, { cause: "rework", what: "Two wardrobe doors were made again after a wrong size", startedOn: addDays(D, -9), endedOn: addDays(D, -7) });
  const [asked] = await db.select().from(jobDelays).where(and(eq(jobDelays.leadId, villa), eq(jobDelays.no, 1)));
  await time.sendNotice(pm, asked.id, 8);

  const task = (title: string, assignee: svc.Actor, due: number, leadId: string | null, kind: "task" | "follow_up" = "task") =>
    flow.createTask(owner, { title, note: null, assigneeId: assignee.userId, leadId, dueOn: addDays(D, due), kind });
  await task("Get the gate pass renewed", pm, 0, villa);
  await task("Send me photos of the tile samples", site, -1, villa);
  // Something that rings: later today, or tomorrow morning.
  const hour = hourNow(), day = hour < 17 ? D : addDays(D, 1);
  await flow.createTask(owner, { title: "Call the landlord about the service lift", note: null, assigneeId: owner.userId, leadId: null, dueOn: day, kind: "task", remindAt: momentOf(day, `${String(hour < 17 ? hour + 2 : 9).padStart(2, "0")}:30`) });
  await task("Photograph the finished ceiling", site, 1, villa);
  await task("Confirm paint colours with the client", sales, 2, villa);
  await flow.createTask(pm, { title: "Choose the wardrobe handles", note: "Samples are on your desk", assigneeId: owner.userId, leadId: villa, dueOn: D, kind: "task" });
}

const removeSamplePeople = () => db.delete(users).where(like(users.email, "%@demo.fitwise.example"));

let building: Promise<string> | null = null;

/**
 * One rebuild at a time over all servers. During a release the old server and the new one run side by side,
 * and two rebuilds would delete each other's work. The lock goes by itself when its server stops.
 */
type Line = Awaited<ReturnType<typeof db.$client.reserve>>;
async function alone<T>(work: (line: Line) => Promise<T>): Promise<T> {
  const line = await db.$client.reserve();
  try {
    const until = Date.now() + 5 * 60_000;
    while (!(await line`select pg_try_advisory_lock(hashtext('demo')) as mine`)[0].mine) {
      if (Date.now() > until) throw new Error("Another server has been building the demo for five minutes");
      await new Promise((done) => setTimeout(done, 300));
    }
    try {
      return await work(line);
    } finally {
      await line`select pg_advisory_unlock_all()`;
    }
  } finally {
    line.release();
  }
}

/** Made new at night in Dubai, when the fewest people look around in it, so nobody waits for it by day. */
export async function renewDemo(now = new Date()) {
  if (!demoOn()) return false;
  const [have] = await db.select({ at: studios.createdAt }).from(users).innerJoin(memberships, eq(memberships.userId, users.id)).innerJoin(studios, eq(studios.id, memberships.studioId)).where(eq(users.email, DEMO_EMAIL)).orderBy(desc(studios.createdAt)).limit(1);
  const hours = have ? (now.getTime() - have.at.getTime()) / 3_600_000 : Infinity;
  const night = (now.getUTCHours() + 4) % 24 === 4;
  if (!(night && hours > 12) && hours < 36) return false;
  await freshDemoUser(true);
  return true;
}

/**
 * The demo account. Whoever presses the button gets the studio that is there, at once.
 * During a rebuild, or before the first one, they wait: there is only ever one at a time.
 */
export function freshDemoUser(rebuild = false): Promise<string> {
  building ??= build(rebuild).finally(() => {
    building = null;
  });
  return building;
}

/**
 * Empties the demo studio but leaves its library, which is 26,000 products and nearly all of its size.
 * Writing those anew each day would fill a small disk. Only products that were touched go, and come back fresh.
 */
/** What the sample team earns: made-up round figures. Last month is paid, and this month works itself out. */
async function salaries(studioId: string) {
  const earns: Record<string, [string, number, number]> = { salesperson: ["Interior sales", 5_000, 3_000], designer: ["Interior designer", 6_000, 4_000], estimator: ["Estimator", 6_000, 3_500], project_manager: ["Project manager", 8_000, 5_000], buyer: ["Procurement officer", 5_500, 3_000], accountant: ["Accountant", 5_500, 3_000], sales_coordinator: ["Sales coordinator", 4_000, 2_500], surveyor: ["Site supervisor", 4_000, 2_500], sales_manager: ["Sales manager", 9_000, 6_000] };
  const D = today(), team = await db.select({ id: users.id, name: users.name, role: memberships.role }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.studioId, studioId)).orderBy(asc(users.name));
  const boss = team.find((m) => m.role === "owner")!, owner: svc.Actor = { studioId, userId: boss.id, name: boss.name, role: "owner" };
  const add = (name: string, [job, basic, allowance]: [string, number, number], n: number, userId: string | null = null) => pay.savePerson(owner, null, { name, job, userId, joinedOn: addDays(D, -(260 + n * 170)), leftOn: null, basicFils: basic * 100, allowanceFils: allowance * 100, hoursPerDay: 8 });
  let n = 0;
  for (const m of team) if (earns[m.role]) await add(m.name, earns[m.role], n++, m.id);
  await add("Fitter one (sample)", ["Joiner", 1_800, 900], n++);
  await add("Fitter two (sample)", ["Painter", 1_600, 900], n++);
  const last = addDays(`${D.slice(0, 7)}-01`, -1);
  await pay.startRun(owner, last.slice(0, 7));
  const run = async () => (await pay.salariesOf(owner)).run!;
  const fitter = (await run()).lines.find((l) => l.name.startsWith("Fitter one"))!;
  await pay.saveLine(owner, fitter.id, { unpaidHalves: 0, overtimeMinutes: 14 * 60, extraFils: 0, lessFils: 0, note: null });
  const { id, fils } = await run();
  await pay.approveRun(owner, id, fils);
  await pay.payRun(owner, id, { on: last, ref: "SAL-DEMO" });
  await db.delete(tasks).where(and(eq(tasks.studioId, studioId), like(tasks.autoKey, "pay:%")));
}

async function empty(studioId: string, ownerId: string) {
  const same = (p: Record<string, unknown>) => JSON.stringify(LIBRARY_SAYS.map((k) => (p[k] == null ? null : String(p[k]))));
  const fresh = new Map<string, string>();
  for (const p of libraryProducts(DEMO_MARKUP)) if (!fresh.has(p.code)) fresh.set(p.code, same({ labour: false, showcase: false, active: true, pending: false, ...p }));
  await db.transaction(async (tx) => {
    for (const t of [invitations, notifications]) await tx.delete(t).where(eq(t.studioId, studioId));
    for (const { name, where } of backupTables().reverse()) if (name !== "studios" && name !== "products") await tx.execute(sql`delete from ${sql.identifier(name)} where ${where(studioId)}`);
    const touched = (await tx.select().from(products).where(eq(products.studioId, studioId))).filter((p) => fresh.get(p.code) !== same(p)).map((p) => p.id);
    for (let n = 0; n < touched.length; n += 1000) await tx.delete(products).where(inArray(products.id, touched.slice(n, n + 1000)));
    // It keeps its owner and says that it isn't finished, so a rebuild that is cut off here is found and done again.
    await tx.insert(memberships).values({ userId: ownerId, studioId, role: "owner" });
    await tx.update(studios).set({ createdAt: UNFINISHED }).where(eq(studios.id, studioId));
  });
}
const DEMO_MARKUP = 45;
const LIBRARY_SAYS = ["name", "brand", "spec", "trade", "labour", "unit", "costFils", "priceFils", "widthMm", "depthMm", "heightMm", "imageUrl", "supplierId", "reorderAt", "category", "description", "shape", "showcase", "standard", "active", "pending", "supplierStatus", "supplierQty", "supplierDays", "confirmedAt", "priceUntil", "offerFils", "offerUntil", "listingId"] as const;

async function build(rebuild: boolean): Promise<string> {
  if (!rebuild) {
    const [ready] = await db.select({ id: users.id }).from(users).innerJoin(memberships, eq(memberships.userId, users.id)).innerJoin(studios, eq(studios.id, memberships.studioId)).where(and(eq(users.email, DEMO_EMAIL), gt(studios.createdAt, UNFINISHED))).limit(1);
    if (ready) return ready.id;
  }
  return alone(async (line) => {
    // Someone who is still working in the old demo can get in the way. Then it is done again.
    for (let go = 1; ; go++)
      try {
        return await prepare(rebuild, line);
      } catch (err) {
        if (go === 3) throw err;
        console.error("The demo is built again:", err);
        await new Promise((done) => setTimeout(done, go * 1000));
      }
  });
}

async function prepare(rebuild: boolean, line: Line): Promise<string> {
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
    .where(eq(memberships.userId, user.id))
    .orderBy(desc(studios.createdAt));
  if (!rebuild && mine.some((s) => s.createdAt > UNFINISHED)) return user.id;
  // Background work that has begun is finished first, and none begins until this is done (see each-studio.ts).
  for (const s of mine) await line`select pg_advisory_lock(hashtext(${s.id}))`;
  const [keep, ...old] = mine;
  if (old.length) await db.delete(studios).where(inArray(studios.id, old.map((s) => s.id)));
  await removeSampleShops();
  if (keep) await empty(keep.id, user.id);
  await removeSamplePeople();
  const studioId = await seed(user.id, keep?.id);
  await seedMarket(studioId, user.id);
  await db.update(studios).set({ createdAt: new Date() }).where(eq(studios.id, studioId));
  // The room of the rows that went is used again next time.
  for (const table of [products, listings]) await db.execute(sql`vacuum ${table}`).catch((err) => console.error("Not vacuumed:", err));
  // Until Postgres has counted the new rows it plans as if there were none, and a page can take half a minute.
  await db.execute(sql`analyze`).catch((err) => console.error("Not counted:", err));
  await drainLogs((text) => db.$client.unsafe(text)).catch((err) => console.error("The logs were not cleared:", err));
  return user.id;
}

export async function setDemoPassword(userId: string) {
  await db.update(users).set({ passwordHash: await bcrypt.hash(process.env.DEMO_PASSWORD!, 12) }).where(eq(users.id, userId));
}
