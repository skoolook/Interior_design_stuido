import "server-only";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, inArray, like } from "drizzle-orm";
import { db } from "@/db";
import {
  activities,
  clients,
  leads,
  memberships,
  poLines,
  procurementItems,
  purchaseOrders,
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
  } catch (err) {
    // Leave nothing half made, so the next try can start clean.
    await db.delete(studios).where(eq(studios.id, studio.id));
    await removeSamplePeople();
    throw err;
  }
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
