import "server-only";
import { and, asc, count, eq, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import {
  activities,
  leads,
  memberships,
  milestones,
  notifications,
  procurementItems,
  procurementProjects,
  products,
  quotationLines,
  quotations,
  quoteMessages,
  rooms,
  stockMoves,
  studios, studioSettings,
  suppliers,
  tasks,
  type Role,
  type Trade,
} from "@/db/schema";
import { askOwner, forOwner, voices } from "./authority";
import { isTheirs, SALES_DESK } from "./leads";
import type { Level } from "./levels";
import { addDays, money, moneyShort, orderQuantity, qtyText, roundQty, today } from "./procurement";
import { LIBRARY_BYTES, PRODUCT_BYTES, roomFor } from "./storage";
import { sameUnit, unitOf } from "./units";
import { fail, itemProgress, need, newToken, nextNumber, record, type Actor, type Tx } from "./procurement-service";
import { defaultPlan } from "./execution";
import * as auto from "./automation-service";
import { awayOn, coverOf, present } from "./cover";
import { EDITABLE, quoteTotals, worstMargin } from "./quotes";
import { can } from "./roles";

/**
 * Every write for quotations, products, stock, tasks and site programmes. Same
 * rules as the procurement service: each function checks the caller's role and
 * studio, and does its work in one transaction.
 */

export async function membersWith(tx: Tx, studioId: string, roles: Role[]) {
  const rows = await tx
    .select({ id: memberships.userId, role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.studioId, studioId), inArray(memberships.role, roles)));
  return rows;
}

/** Tells people something happened. The person who did it is left out. */
export async function notify(tx: Pick<Tx, "insert">, studioId: string, to: (string | null | undefined)[], byId: string | null, n: { title: string; detail?: string; href: string; urgent?: boolean }) {
  const ids = [...new Set(to.filter((id): id is string => !!id && id !== byId))];
  if (ids.length) await tx.insert(notifications).values(ids.map((userId) => ({ studioId, userId, ...n })));
}

export async function log(tx: Tx, studioId: string, leadId: string, userId: string | null, body: string) {
  await tx.insert(activities).values({ studioId, leadId, userId, type: "system", body });
}

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

export const ownLead = (actor: Actor, lead: { ownerId: string | null; createdById: string | null }) =>
  isTheirs(actor, lead);

export async function leadFor(tx: Tx, actor: Actor, leadId: string) {
  const [lead] = await tx
    .select()
    .from(leads)
    .where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId)))
    .for("no key update");
  if (!lead) fail("Lead not found");
  return lead;
}

/** The lead is locked first, everywhere, so two people can't deadlock. "No key" lets other work, such as a delivery, still point at the lead meanwhile. */
export async function lockQuote(tx: Tx, actor: Actor, id: string) {
  const where = and(eq(quotations.id, id), eq(quotations.studioId, actor.studioId));
  const [ref] = await tx.select({ leadId: quotations.leadId }).from(quotations).where(where);
  if (!ref) fail("Quotation not found");
  const lead = await leadFor(tx, actor, ref.leadId);
  const [quote] = await tx.select().from(quotations).where(where).for("update");
  if (!can(actor.role, "view_all_quotes") && !ownLead(actor, lead)) fail("Quotation not found");
  return { lead, quote };
}

export const linesOf = (tx: Tx, id: string) =>
  tx.select().from(quotationLines).where(eq(quotationLines.quotationId, id)).orderBy(asc(quotationLines.position));

export const touch = (tx: Tx, id: string, set: Partial<typeof quotations.$inferInsert>) =>
  tx.update(quotations).set({ ...set, updatedAt: new Date() }).where(eq(quotations.id, id));

/** The estimator with the least on their desk, or a manager in a studio that has none. */
async function pickEstimator(tx: Tx, studioId: string) {
  const cover = await coverOf(tx, studioId, "estimation");
  if (cover !== undefined) return cover;
  const people = present(await membersWith(tx, studioId, ["estimator", "sales_manager", "owner"]), await awayOn(tx, studioId));
  for (const role of ["estimator", "sales_manager", "owner"] as Role[]) {
    const pool = people.filter((p) => p.role === role);
    if (pool.length === 0) continue;
    const busy = await tx
      .select({ id: quotations.estimatorId, n: sql<string>`count(*)` })
      .from(quotations)
      .where(and(eq(quotations.studioId, studioId), inArray(quotations.status, EDITABLE)))
      .groupBy(quotations.estimatorId);
    const load = new Map(busy.map((b) => [b.id, Number(b.n)]));
    return pool.sort((a, b) => (load.get(a.id) ?? 0) - (load.get(b.id) ?? 0) || a.id.localeCompare(b.id))[0].id;
  }
  return null;
}

export async function requestQuote(actor: Actor, leadId: string, input: QuoteRequest) {
  if (!SALES_DESK.includes(actor.role) && !can(actor.role, "price_quotes")) fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const lead = await leadFor(tx, actor, leadId);
    if (!can(actor.role, "view_all_quotes") && !ownLead(actor, lead)) fail("Lead not found");
    if (lead.stage === "lost") fail("This lead is marked as lost. Reopen it first.");
    const live = await liveQuote(tx, leadId);
    if (live) fail(`${live.number} is already open for this lead`);
    return openQuote(tx, lead, actor.userId, input, actor.role === "estimator" ? actor.userId : undefined);
  });
}
type QuoteRequest = { brief: string | null; neededOn: string | null; lines?: QuoteLineInput[] };

const liveQuote = async (tx: Tx, leadId: string) =>
  (await tx.select().from(quotations).where(and(eq(quotations.leadId, leadId), notInArray(quotations.status, ["accepted", "declined", "superseded"]))).for("update"))[0];

async function openQuote(tx: Tx, lead: typeof leads.$inferSelect, userId: string | null, { lines = [], ...input }: QuoteRequest, estimator?: string) {
  const { studioId } = lead;
  const [studio] = await tx.select().from(studios).where(eq(studios.id, studioId));
  const estimatorId = estimator ?? (await pickEstimator(tx, studioId));
  const number = await nextNumber(tx, studioId, "qt");
  const [q] = await tx
    .insert(quotations)
    .values({ ...input, studioId, leadId: lead.id, number, estimatorId, requestedById: userId, paymentTerms: studio.paymentTerms, token: newToken() })
    .returning({ id: quotations.id });
  if (lines.length) await tx.insert(quotationLines).values(lines.map((l, position) => ({ ...l, position, quotationId: q.id })));
  await log(tx, studioId, lead.id, userId, `Asked for a quotation (${number})`);
  await notify(tx, studioId, [estimatorId], userId, { title: `Price ${number}`, detail: lead.title, href: `/quotes/${q.id}` });
  return q.id;
}

/**
 * Puts a room's lines into the lead's quotation: a new one, or the open one
 * while it is still being priced. The lead must already be locked.
 */
export async function quoteFromRoom(tx: Tx, lead: typeof leads.$inferSelect, userId: string | null, roomName: string, lines: QuoteLineInput[], source = "3D room") {
  const live = await liveQuote(tx, lead.id);
  if (!live) return { id: await openQuote(tx, lead, userId, { brief: `From the ${source} "${roomName}"`, neededOn: null, lines }), added: true };
  if (!EDITABLE.includes(live.status)) return { id: live.id, added: false };
  // The furniture Fitwise guessed from the brief makes way for the real design.
  if (live.draft?.rooms.length && live.status === "requested") {
    await tx.delete(quotationLines).where(and(eq(quotationLines.quotationId, live.id), inArray(quotationLines.room, live.draft.rooms)));
    await tx.update(quotations).set({ draft: { ...live.draft, rooms: [], ask: ["A finished design replaced the drafted furniture. Check that floors and paint aren't in twice.", ...live.draft.ask] } }).where(eq(quotations.id, live.id));
  }
  // Lines typed in by the estimator stay; only this room's lines are replaced.
  await tx.delete(quotationLines).where(and(eq(quotationLines.quotationId, live.id), eq(quotationLines.room, roomName)));
  const [{ last }] = await tx.select({ last: sql<string | null>`max(${quotationLines.position})` }).from(quotationLines).where(eq(quotationLines.quotationId, live.id));
  if (lines.length) await tx.insert(quotationLines).values(lines.map((l, n) => ({ ...l, position: Number(last ?? -1) + 1 + n, quotationId: live.id })));
  await touch(tx, live.id, {});
  await notify(tx, lead.studioId, [live.estimatorId], userId, { title: `${live.number} has new items`, detail: `From the ${source} "${roomName}"`, href: `/quotes/${live.id}` });
  return { id: live.id, added: true };
}

/** The rooms already in the lead's live quotation, so a new one doesn't take the place of an old one with its name. */
export async function quotedRooms(tx: Tx, leadId: string): Promise<string[]> {
  const live = await liveQuote(tx, leadId);
  return live ? (await tx.selectDistinct({ room: quotationLines.room }).from(quotationLines).where(eq(quotationLines.quotationId, live.id))).flatMap((r) => r.room ?? []) : [];
}

export type QuoteLineInput = {
  productId: string | null;
  boqKey?: string | null;
  room: string | null;
  name: string;
  spec: string | null;
  trade: Trade;
  labour: boolean;
  optional: boolean;
  unit: string;
  quantity: number;
  costFils: number;
  priceFils: number;
};
export type QuoteInput = { discountPct: number; offFils?: number; riskPct?: number; lang?: "en" | "ar"; intro?: string | null; exclusions?: string | null; weeks?: number | null; validUntil: string | null; paymentTerms: string | null; notes: string | null; lines: QuoteLineInput[] };

/** Sales asks the estimator for one more item. It joins the brief, so a colleague's open editor isn't disturbed. */
export async function askForProduct(actor: Actor, id: string, input: { productId: string; quantity: number; room: string | null }) {
  if (!SALES_DESK.includes(actor.role)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    const { quote, lead } = await lockQuote(tx, actor, id);
    if (!EDITABLE.includes(quote.status)) fail("This quotation is finished. Start a new version first.");
    const [p] = await tx.select({ name: products.name, unit: products.unit }).from(products).where(and(eq(products.id, input.productId), eq(products.studioId, actor.studioId), products.active, or(products.showcase, products.labour)));
    if (!p) fail("Product not found");
    const wish = `Add ${qtyText(input.quantity, p.unit)} ${p.name}${input.room ? ` in ${input.room}` : ""}`;
    if (quote.brief?.split("\n").includes(wish)) fail("You already asked for this");
    const brief = [quote.brief, wish].filter(Boolean).join("\n");
    if (brief.length > 4_000) fail("The brief is full. Speak to the estimator.");
    await tx.update(quotations).set({ brief }).where(eq(quotations.id, id));
    await log(tx, actor.studioId, lead.id, actor.userId, `${quote.number}: ${wish.toLowerCase()}`);
    await notify(tx, actor.studioId, [quote.estimatorId], actor.userId, { title: `${quote.number}: ${wish}`, detail: lead.title, href: `/quotes/${id}` });
  });
}

/** Saves the whole quotation. `seen` is when the editor's copy was last saved, so nobody overwrites a colleague. */
export async function saveQuote(actor: Actor, id: string, seen: string, input: QuoteInput) {
  need(actor, "price_quotes");
  await db.transaction(async (tx) => {
    const { quote } = await lockQuote(tx, actor, id);
    if (!EDITABLE.includes(quote.status)) fail("This quotation can't be edited any more. Make a new version instead.");
    if (quote.updatedAt.toISOString() !== seen) fail("Someone else changed this quotation. Reload the page to see their version.");
    const ids = [...new Set(input.lines.map((l) => l.productId).filter((p): p is string => !!p))];
    if (ids.length) {
      const known = await tx.select({ id: products.id }).from(products).where(and(eq(products.studioId, actor.studioId), inArray(products.id, ids)));
      if (known.length !== ids.length) fail("One of the products no longer exists");
    }
    await tx.delete(quotationLines).where(eq(quotationLines.quotationId, id));
    if (input.lines.length) await tx.insert(quotationLines).values(input.lines.map((l, position) => ({ ...l, position, quotationId: id })));
    const { lines: _, ...head } = input;
    void _;
    await touch(tx, id, { ...head, status: "pricing", estimatorId: quote.estimatorId ?? actor.userId });
  });
}

/** Finished pricing. It goes straight to sales, unless the margin is below the studio's minimum. */
export async function submitQuote(actor: Actor, id: string): Promise<"ready" | "review" | "owner"> {
  need(actor, "price_quotes");
  return db.transaction(async (tx) => {
    const { quote, lead } = await lockQuote(tx, actor, id);
    if (!EDITABLE.includes(quote.status)) fail("This quotation has already been submitted");
    const lines = await linesOf(tx, id);
    const totals = quoteTotals(quote, lines);
    if (totals.netFils <= 0) fail("Add at least one priced line first");
    if (quote.validUntil && quote.validUntil < today()) fail("The valid-until date has passed");
    const [studio] = await tx.select().from(studios).where(eq(studios.id, actor.studioId));
    const margin = worstMargin(quote, lines, studio.minMarginPct);
    const low = margin < studio.minMarginPct;
    const [levels] = await tx.select().from(studioSettings).where(eq(studioSettings.studioId, actor.studioId));
    // The owner says it by finishing it.
    const big = actor.role !== "owner" && forOwner(levels?.ownerQuoteAed, totals.netFils);
    if (low || big) {
      await touch(tx, id, { status: "review", ownerSays: big, submittedById: actor.userId, reason: null });
      if (big) await askOwner(tx, actor.studioId, await voices(tx, actor.studioId, levels), actor.userId, { title: `Approve ${quote.number}`, detail: `${moneyShort(totals.netFils)} before VAT with a ${margin}% margin`, href: `/quotes/${id}` });
      const managers = big ? [] : await membersWith(tx, actor.studioId, ["owner", "sales_manager"]);
      await notify(tx, actor.studioId, managers.map((m) => m.id), actor.userId, {
        title: `Approve ${quote.number}`, detail: `${margin}% margin${margin < totals.marginPct! ? " if the client takes the cheap extras" : ""}, below your ${studio.minMarginPct}% minimum`, href: `/quotes/${id}`,
      });
      return big ? "owner" : "review";
    }
    await makeReady(tx, actor, quote, lead, { submittedById: actor.userId });
    return "ready";
  });
}

type Quote = typeof quotations.$inferSelect;
type Lead = typeof leads.$inferSelect;

async function makeReady(tx: Tx, actor: Actor, quote: Quote, lead: Lead, set: Partial<Quote>) {
  await touch(tx, quote.id, { ...set, status: "ready", ownerSays: false, readyAt: new Date(), reason: null, validUntil: quote.validUntil ?? addDays(today(), 30) });
  await log(tx, actor.studioId, lead.id, actor.userId, `Quotation ${quote.number} is ready to send`);
  await notify(tx, actor.studioId, [lead.ownerId ?? quote.requestedById], actor.userId, { title: `${quote.number} is ready to send`, detail: lead.title, href: `/quotes/${quote.id}` });
}

export async function reviewQuote(actor: Actor, id: string, approve: boolean, reason: string | null) {
  need(actor, "approve_spend");
  await db.transaction(async (tx) => {
    const { quote, lead } = await lockQuote(tx, actor, id);
    if (quote.status !== "review") fail("This quotation isn't waiting for approval");
    if (approve) {
      if (quote.ownerSays && !(await voices(tx, actor.studioId)).includes(actor.userId)) fail("The owner has to approve this one");
      // An owner may approve their own: in a small studio there is nobody else.
      if (quote.submittedById === actor.userId && actor.role !== "owner") fail("Someone else has to approve a quotation you priced");
      await makeReady(tx, actor, quote, lead, { approvedById: actor.userId });
      return;
    }
    if (!reason) fail("Say what needs to change");
    await touch(tx, id, { status: "pricing", reason });
    await notify(tx, actor.studioId, [quote.estimatorId], actor.userId, { title: `Change ${quote.number}`, detail: reason, href: `/quotes/${id}` });
  });
}

/** Opens the client's link, moves the lead on and books a follow-up. */
export async function sendQuote(actor: Actor, id: string) {
  if (!SALES_DESK.includes(actor.role)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    const { quote, lead } = await lockQuote(tx, actor, id);
    if (quote.status !== "ready") fail("This quotation isn't ready to send");
    if (quote.validUntil && quote.validUntil < today()) fail("The valid-until date has passed. Make a new version.");
    await touch(tx, id, { status: "sent", sentAt: new Date() });
    if (["new", "qualified", "survey", "design"].includes(lead.stage))
      await tx
        .update(leads)
        .set({ stage: "quoted", stageAt: new Date(), updatedAt: new Date(), firstContactAt: lead.firstContactAt ?? new Date() })
        .where(eq(leads.id, lead.id));
    await log(tx, actor.studioId, lead.id, actor.userId, `Sent quotation ${quote.number} to the client`);
    if (lead.stage !== "quoted") await auto.onStage(tx, lead, "quoted");
    await auto.onQuoteSent(tx, lead, quote, actor.userId);
  });
}

/** Copies a quotation into a new version that can be edited. The old link stops working. */
export async function reviseQuote(actor: Actor, id: string) {
  if (!SALES_DESK.includes(actor.role) && !can(actor.role, "price_quotes")) fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const { quote, lead } = await lockQuote(tx, actor, id);
    if (!["ready", "sent", "declined"].includes(quote.status)) fail("This version can't be revised");
    const [other] = await tx
      .select({ id: quotations.id })
      .from(quotations)
      .where(and(eq(quotations.leadId, lead.id), ne(quotations.id, id), notInArray(quotations.status, ["accepted", "declined", "superseded"])));
    if (other) fail("Another quotation is already open for this lead");
    const lines = await linesOf(tx, id);
    const [{ last }] = await tx
      .select({ last: sql<number>`max(${quotations.version})` })
      .from(quotations)
      .where(and(eq(quotations.studioId, actor.studioId), eq(quotations.number, quote.number)));
    const [next] = await tx
      .insert(quotations)
      .values({
        studioId: actor.studioId, leadId: lead.id, number: quote.number, version: Number(last) + 1, status: "pricing", brief: quote.brief,
        discountPct: quote.discountPct, offFils: quote.offFils, riskPct: quote.riskPct, vatPct: quote.vatPct, paymentTerms: quote.paymentTerms, notes: quote.notes,
        lang: quote.lang, intro: quote.intro, exclusions: quote.exclusions, weeks: quote.weeks, boq: quote.boq,
        estimatorId: quote.estimatorId, requestedById: actor.userId, token: newToken(), reason: quote.status === "declined" ? quote.reason : null,
      })
      .returning({ id: quotations.id });
    if (lines.length) await tx.insert(quotationLines).values(lines.map((l) => ({ ...l, id: undefined, quotationId: next.id })));
    await touch(tx, id, { status: "superseded" });
    await tx.update(quoteMessages).set({ offer: "replaced" }).where(and(eq(quoteMessages.quotationId, id), inArray(quoteMessages.offer, ["open", "manager"])));
    await tx.update(rooms).set({ quotationId: next.id }).where(eq(rooms.quotationId, id));
    await closeFollowUps(tx, id);
    await log(tx, actor.studioId, lead.id, actor.userId, `Started version ${Number(last) + 1} of ${quote.number}`);
    await notify(tx, actor.studioId, [quote.estimatorId], actor.userId, { title: `New version of ${quote.number}`, detail: lead.title, href: `/quotes/${next.id}` });
    return next.id;
  });
}

const closeFollowUps = (tx: Tx, quotationId: string) =>
  tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.quotationId, quotationId), isNull(tasks.doneAt)));

export async function lockQuoteByToken(tx: Tx, token: string) {
  const [ref] = await tx.select({ leadId: quotations.leadId }).from(quotations).where(eq(quotations.token, token));
  if (!ref) fail("This link isn't valid");
  const [lead] = await tx.select().from(leads).where(eq(leads.id, ref.leadId)).for("no key update");
  const [quote] = await tx.select().from(quotations).where(eq(quotations.token, token)).for("update");
  if (quote.status !== "sent") fail(quote.status === "accepted" ? "This quotation is already accepted" : "This quotation is no longer open");
  return { quote, lead };
}

/** The client opened the link. */
export async function quoteViewed(token: string) {
  await db.transaction(async (tx) => {
    const [q] = await tx
      .update(quotations)
      .set({ viewedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(quotations.token, token), eq(quotations.status, "sent"), isNull(quotations.viewedAt)))
      .returning();
    if (!q) return;
    const [lead] = await tx.select().from(leads).where(eq(leads.id, q.leadId));
    await notify(tx, q.studioId, [lead.ownerId], null, { title: `The client opened ${q.number}`, detail: lead.title, href: `/quotes/${q.id}` });
    await auto.onOpened(tx, lead, q.number, q.id, q.id);
  });
}

/** The client's answer. A yes wins the job and sets it up: budget, items to buy and a site programme. */
export async function answerQuote(token: string, answer: { accept: boolean; name: string; reason: string | null; /** Extras the client added, and the total on their screen. */ extras?: string[]; seenFils?: number }) {
  await db.transaction(async (tx) => {
    const { quote, lead } = await lockQuoteByToken(tx, token);
    const { studioId } = quote;
    if (answer.accept && quote.validUntil && quote.validUntil < today()) fail("This quotation has expired. Please ask the studio for a new one.");
    const all = await linesOf(tx, quote.id);
    const extras = new Set(answer.accept ? answer.extras : []);
    if ([...extras].some((x) => !all.some((l) => l.id === x && l.optional))) fail("The studio changed this quotation. Please reload the page.");
    const lines = all.map((l) => ({ ...l, chosen: extras.has(l.id) }));
    const totals = quoteTotals(quote, lines);
    if (answer.accept && answer.seenFils != null && answer.seenFils !== totals.totalFils) fail("The price has changed since you opened this page. Please reload it and look again.");
    if (extras.size) await tx.update(quotationLines).set({ chosen: true }).where(and(eq(quotationLines.quotationId, quote.id), inArray(quotationLines.id, [...extras])));
    await tx.update(quoteMessages).set({ offer: "replaced" }).where(and(eq(quoteMessages.quotationId, quote.id), inArray(quoteMessages.offer, ["open", "manager"])));
    await touch(tx, quote.id, { status: answer.accept ? "accepted" : "declined", decidedAt: new Date(), decidedBy: answer.name, reason: answer.reason });
    await closeFollowUps(tx, quote.id);
    const managers = await membersWith(tx, studioId, ["owner", "sales_manager", "project_manager"]);
    const bosses = managers.filter((m) => m.role !== "project_manager").map((m) => m.id);
    if (!answer.accept) {
      await log(tx, studioId, lead.id, null, `${answer.name} declined ${quote.number}${answer.reason ? `: ${answer.reason}` : ""}`);
      await notify(tx, studioId, [lead.ownerId, ...bosses], null, { title: `${quote.number} was declined`, detail: answer.reason ?? lead.title, href: `/quotes/${quote.id}` });
      return;
    }
    const wasWon = lead.stage === "won";
    await tx
      .update(leads)
      .set({
        stage: "won", ...(!wasWon && { stageAt: new Date() }), closedAt: lead.closedAt ?? new Date(), updatedAt: new Date(), lostReason: null, lostCompetitor: null, lostCompetitorPriceAed: null,
        // A second accepted quotation on a won job is extra work, so it adds to the contract.
        wonValueAed: (wasWon ? (lead.wonValueAed ?? 0) : 0) + Math.round(totals.netFils / 100),
      })
      .where(eq(leads.id, lead.id));
    await tx.insert(activities).values({ studioId, leadId: lead.id, userId: null, type: "stage_change", body: `${answer.name} accepted ${quote.number} for ${money(totals.netFils)} before VAT${extras.size ? `, with ${extras.size} ${extras.size === 1 ? "extra" : "extras"}` : ""}` });

    await tx
      .insert(procurementProjects)
      .values({
        leadId: lead.id, studioId, budgetFils: totals.materialsFils, otherCostsFils: totals.labourFils,
        siteAddress: [lead.building, lead.community].filter(Boolean).join(", ") || null,
      })
      .onConflictDoUpdate({
        target: procurementProjects.leadId,
        set: {
          budgetFils: sql`${procurementProjects.budgetFils} + ${totals.materialsFils}`,
          otherCostsFils: sql`${procurementProjects.otherCostsFils} + ${totals.labourFils}`,
        },
      });
    const toBuy = lines.filter((l) => !l.labour && (!l.optional || l.chosen));
    if (toBuy.length)
      await tx.insert(procurementItems).values(
        toBuy.map((l) => ({
          leadId: lead.id, studioId, productId: l.productId, name: l.name, spec: l.spec, trade: l.trade, room: l.room, unit: l.unit, quantity: l.quantity,
          wastagePct: 0, budgetRateFils: l.costFils, requiredOn: null, leadTimeDays: null,
        })),
      );
    await record(tx, { studioId, name: answer.name }, { leadId: lead.id }, `Accepted ${quote.number}. ${toBuy.length} items added to the schedule`);
    const [planned] = await tx.select({ id: milestones.id }).from(milestones).where(eq(milestones.leadId, lead.id)).limit(1);
    if (!planned) await insertPlan(tx, studioId, lead);
    if (!wasWon) await auto.onStage(tx, lead, "won");
    await auto.onWon(tx, lead, { netFils: totals.netFils, vatPct: quote.vatPct, terms: quote.paymentTerms, extra: wasWon ? quote.number : null });
    await notify(tx, studioId, [lead.ownerId, ...managers.map((m) => m.id)], null, {
      title: `${quote.number} was accepted`, detail: `${lead.title}, ${moneyShort(totals.netFils)}`, href: `/projects/${lead.id}`,
    });
  });
}

// ---------------------------------------------------------------------------
// Site programme
// ---------------------------------------------------------------------------

async function insertPlan(tx: Tx, studioId: string, lead: Pick<Lead, "id" | "timelineWeeks">) {
  await tx.insert(milestones).values(defaultPlan(today(), lead.timelineWeeks || 12).map((s) => ({ ...s, studioId, leadId: lead.id })));
}

export async function startPlan(actor: Actor, leadId: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const lead = await leadFor(tx, actor, leadId);
    if (lead.stage !== "won") fail("Mark the lead as won first");
    const [have] = await tx.select({ id: milestones.id }).from(milestones).where(eq(milestones.leadId, leadId)).limit(1);
    if (have) fail("This job already has a programme");
    await insertPlan(tx, actor.studioId, lead);
    await record(tx, actor, { leadId }, "Set up the site programme");
  });
}

async function lockStep(tx: Tx, actor: Actor, id: string) {
  const [step] = await tx
    .select()
    .from(milestones)
    .where(and(eq(milestones.id, id), eq(milestones.studioId, actor.studioId)))
    .for("update");
  return step ?? fail("Step not found");
}

export type StepInput = { name: string; startOn: string; dueOn: string };

export async function saveStep(actor: Actor, leadId: string, id: string | null, input: StepInput) {
  need(actor, "manage_procurement");
  if (input.dueOn < input.startOn) fail("The end date can't be before the start");
  await db.transaction(async (tx) => {
    if (id) {
      const step = await lockStep(tx, actor, id);
      await tx.update(milestones).set({ ...input, updatedAt: new Date() }).where(eq(milestones.id, id));
      if (step.dueOn !== input.dueOn) await record(tx, actor, { leadId: step.leadId }, `Moved "${input.name}" from ${step.dueOn} to ${input.dueOn}`);
      return;
    }
    const lead = await leadFor(tx, actor, leadId);
    if (lead.stage !== "won") fail("Mark the lead as won first");
    await tx.insert(milestones).values({ ...input, studioId: actor.studioId, leadId });
    await record(tx, actor, { leadId }, `Added "${input.name}" to the programme`);
  });
}

export async function deleteStep(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const step = await lockStep(tx, actor, id);
    await tx.delete(milestones).where(eq(milestones.id, id));
    await record(tx, actor, { leadId: step.leadId }, `Removed "${step.name}" from the programme`);
  });
}

/** Site staff report progress. A new blocker goes to the people who can clear it. */
export async function reportStep(actor: Actor, id: string, input: { progress: number; blocker: string | null }) {
  need(actor, "receive_goods");
  await db.transaction(async (tx) => {
    const step = await lockStep(tx, actor, id);
    const blocker = input.progress === 100 ? null : input.blocker;
    await tx.update(milestones).set({ progress: input.progress, blocker, updatedAt: new Date() }).where(eq(milestones.id, id));
    await record(tx, actor, { leadId: step.leadId }, `"${step.name}" is ${input.progress === 100 ? "finished" : `${input.progress}% done`}${blocker ? `. Held up: ${blocker}` : ""}`);
    const [lead] = await tx.select().from(leads).where(eq(leads.id, step.leadId));
    if (blocker && blocker !== step.blocker) {
      const people = await membersWith(tx, actor.studioId, ["owner", "project_manager"]);
      await notify(tx, actor.studioId, people.map((p) => p.id), actor.userId, { title: `Held up: ${step.name}`, detail: `${lead.title}: ${blocker}`, href: `/projects/${lead.id}` });
    }
    // Sales hears about each finished step, so they can update the client without asking.
    if (input.progress === 100 && step.progress < 100)
      await notify(tx, actor.studioId, [lead.ownerId], actor.userId, { title: `Finished: ${step.name}`, detail: lead.title, href: `/projects/${lead.id}` });
    if (input.progress === 100 && step.progress < 100) {
      const [left] = await tx.select({ id: milestones.id }).from(milestones).where(and(eq(milestones.leadId, lead.id), sql`${milestones.progress} < 100`)).limit(1);
      if (!left) await auto.onJobDone(tx, lead);
    }
  });
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export type TaskInput = { title: string; note: string | null; assigneeId: string; leadId: string | null; dueOn: string | null; kind: "task" | "follow_up"; remindAt?: Date | null };

export async function createTask(actor: Actor, input: TaskInput) {
  if (actor.role === "partner") fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const [m] = await tx
      .select({ role: memberships.role })
      .from(memberships)
      .where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, input.assigneeId)));
    if (!m || m.role === "partner") fail("Choose someone in your team");
    if (input.leadId) {
      const [lead] = await tx.select().from(leads).where(and(eq(leads.id, input.leadId), eq(leads.studioId, actor.studioId)));
      if (!lead || (lead.stage !== "won" && !can(actor.role, "view_all_leads") && !ownLead(actor, lead))) fail("Lead not found");
    }
    const [made] = await tx.insert(tasks).values({ ...input, studioId: actor.studioId, createdById: actor.userId }).returning({ id: tasks.id });
    await notify(tx, actor.studioId, [input.assigneeId], actor.userId, { title: input.title, detail: `From ${actor.name}`, href: "/tasks" });
    return made.id;
  });
}

export async function setTaskDone(actor: Actor, id: string, done: boolean) {
  await db.transaction(async (tx) => {
    const [task] = await tx.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.studioId, actor.studioId))).for("update");
    if (!task) fail("Task not found");
    if (task.assigneeId !== actor.userId && task.createdById !== actor.userId && !can(actor.role, "manage_team")) fail("This task belongs to someone else");
    if (!!task.doneAt === done) return;
    await tx.update(tasks).set({ doneAt: done ? new Date() : null }).where(eq(tasks.id, id));
    if (task.leadId && done) await log(tx, actor.studioId, task.leadId, actor.userId, `Done: ${task.title}`);
    if (done) await notify(tx, actor.studioId, [task.createdById], actor.userId, { title: `Done: ${task.title}`, detail: `By ${actor.name}`, href: "/tasks" });
    if (done) await auto.onTaskDone(tx, task);
  });
}

export async function markRead(actor: Actor) {
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.userId, actor.userId), eq(notifications.studioId, actor.studioId), isNull(notifications.readAt)));
}

// ---------------------------------------------------------------------------
// Products and stock
// ---------------------------------------------------------------------------

export type ProductInput = Pick<
  typeof products.$inferInsert,
  "code" | "name" | "brand" | "spec" | "trade" | "labour" | "unit" | "costFils" | "priceFils" | "widthMm" | "depthMm" | "heightMm" | "imageUrl" | "reorderAt" | "packSize" | "minQty" | "category" | "description" | "shape" | "showcase"
> & { supplierId?: string | null };

export async function saveProduct(actor: Actor, id: string | null, input: ProductInput & { active?: boolean }) {
  need(actor, "manage_catalogue");
  return db.transaction(async (tx) => {
    if (input.supplierId) {
      const [s] = await tx.select({ id: suppliers.id }).from(suppliers).where(and(eq(suppliers.id, input.supplierId), eq(suppliers.studioId, actor.studioId)));
      if (!s) fail("Supplier not found");
    }
    const [clash] = await tx
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.studioId, actor.studioId), eq(products.code, input.code), id ? ne(products.id, id) : undefined));
    if (clash) fail(`Code ${input.code} is already used`);
    const values = { ...input, unit: unitOf(input.unit), updatedAt: new Date() };
    const [row] = id
      ? await tx.update(products).set({ ...values, standard: sql`case when ${products.category} is not distinct from ${input.category} and ${input.showcase ?? true} and ${input.active ?? true} then ${products.standard} end` }).where(and(eq(products.id, id), eq(products.studioId, actor.studioId))).returning({ id: products.id })
      : await tx.insert(products).values({ ...values, studioId: actor.studioId }).returning({ id: products.id });
    return row?.id ?? fail("Product not found");
  });
}

export const IMPORT_BATCH = 2_000;

/** Adds products, or updates the ones whose code already exists. */
export async function importProducts(actor: Actor, rows: ProductInput[]) {
  need(actor, "manage_catalogue");
  if (rows.length > IMPORT_BATCH) fail(`Send up to ${IMPORT_BATCH} products at a time`);
  // The last row wins when a file has the same code twice.
  const unique = [...new Map(rows.map((r) => [r.code, r])).values()];
  if (unique.length === 0) return 0;
  await roomFor(db, null, unique.length * PRODUCT_BYTES);
  const from = (c: string) => sql.raw(`excluded.${c}`);
  await db
    .insert(products)
    .values(unique.map((r) => ({ ...r, unit: unitOf(r.unit), studioId: actor.studioId })))
    .onConflictDoUpdate({
      target: [products.studioId, products.code],
      set: {
        name: from("name"), brand: from("brand"), spec: from("spec"), trade: from("trade"), labour: from("labour"), unit: from("unit"),
        costFils: from("cost_fils"), priceFils: from("price_fils"), widthMm: from("width_mm"), depthMm: from("depth_mm"), heightMm: from("height_mm"),
        category: sql`coalesce(excluded.category, ${products.category})`,
        description: sql`coalesce(excluded.description, ${products.description})`,
        shape: sql`coalesce(${products.shape}, excluded.shape)`,
        showcase: sql`${products.showcase} or excluded.showcase`,
        // Stock settings and pictures already in the app stay when a file leaves them out.
        imageUrl: sql`coalesce(excluded.image_url, ${products.imageUrl})`,
        reorderAt: sql`coalesce(excluded.reorder_at, ${products.reorderAt})`,
        active: sql`true`,
        updatedAt: new Date(),
      },
    });
  return unique.length;
}

/** Adds the ready-made library. A code the studio already has keeps the studio's own name and rates. */
export async function importLibrary(actor: Actor, rows: Iterable<ProductInput>) {
  need(actor, "manage_catalogue");
  // It is by far the largest thing one tap can add, and a full disk stops the app for every studio.
  const [{ n }] = await db.select({ n: count() }).from(products).where(eq(products.studioId, actor.studioId));
  if (n < 20_000) await roomFor(db, null, LIBRARY_BYTES);
  let added = 0;
  let batch: ProductInput[] = [];
  const flush = async () => {
    if (!batch.length) return;
    added += (await db.insert(products).values(batch.map((r) => ({ ...r, studioId: actor.studioId }))).onConflictDoNothing().returning({ id: products.id })).length;
    batch = [];
  };
  for (const r of rows) if (batch.push(r) === IMPORT_BATCH) await flush();
  await flush();
  return added;
}

/** Marks the product to offer first at one price level of its category, or clears it. */
export async function setStandard(actor: Actor, productId: string, level: Level | null) {
  need(actor, "manage_catalogue");
  await db.transaction(async (tx) => {
    const [p] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.studioId, actor.studioId))).for("update");
    if (!p) fail("Product not found");
    if (level && !p.category) fail("Give the product a category first");
    if (level && (!p.active || !p.showcase || p.labour)) fail("Only products shown to customers can be a standard choice");
    if (level) await tx.update(products).set({ standard: null }).where(and(eq(products.studioId, actor.studioId), eq(products.category, p.category!), eq(products.standard, level)));
    await tx.update(products).set({ standard: level, updatedAt: new Date() }).where(eq(products.id, productId));
  });
}

export async function onHand(tx: Tx | typeof db, productIds: string[]) {
  const out = new Map(productIds.map((id) => [id, 0]));
  if (productIds.length === 0) return out;
  const rows = await tx
    .select({ id: stockMoves.productId, n: sql<string>`sum(${stockMoves.quantity})` })
    .from(stockMoves)
    .where(inArray(stockMoves.productId, productIds))
    .groupBy(stockMoves.productId);
  for (const r of rows) out.set(r.id, roundQty(Number(r.n)));
  return out;
}

/** The one thing on the job's schedule that this is, when it fits in whole. Then it isn't bought as well. */
async function itemFor(tx: Tx, leadId: string, p: { id: string; unit: string }, change: number) {
  const items = (await tx.select().from(procurementItems).where(and(eq(procurementItems.leadId, leadId), eq(procurementItems.productId, p.id)))).filter((i) => sameUnit(i.unit, p.unit));
  const progress = await itemProgress(tx, items.map((i) => i.id));
  const fit = items.filter((i) => { const g = progress.get(i.id)!; return change < 0 ? roundQty(orderQuantity(i) - g.ordered) >= -change : g.stock >= change; });
  return fit.length === 1 ? fit[0].id : null;
}

export type StockInput = { kind: "in" | "out" | "count"; quantity: number; leadId: string | null; note: string | null; /** For this piece in the workshop. */ buildId?: string };

export async function moveStock(actor: Actor, productId: string, input: StockInput) {
  need(actor, "manage_catalogue");
  return db.transaction(async (tx) => {
    const [p] = await tx.select().from(products).where(and(eq(products.id, productId), eq(products.studioId, actor.studioId))).for("update");
    if (!p) fail("Product not found");
    if (p.labour) fail("Labour isn't kept in stock");
    const have = (await onHand(tx, [productId])).get(productId)!;
    const change = input.kind === "in" ? input.quantity : input.kind === "out" ? -input.quantity : roundQty(input.quantity - have);
    if (input.kind !== "count" && input.quantity <= 0) fail("Enter a quantity above 0");
    if (input.kind === "count" || (input.kind === "in" && !input.leadId)) await tx.update(products).set(input.kind === "count" ? { countedAt: new Date() } : { askedOn: null }).where(eq(products.id, productId));
    if (change === 0) return have;
    if (roundQty(have + change) < 0) fail(`Only ${qtyText(have, p.unit)} in stock`);
    let itemId: string | null = null;
    if (input.leadId) {
      const [lead] = await tx.select({ id: leads.id }).from(leads).where(and(eq(leads.id, input.leadId), eq(leads.studioId, actor.studioId), eq(leads.stage, "won")));
      if (!lead) fail("Choose a won job");
      await record(tx, actor, { leadId: input.leadId }, `${change < 0 ? "Took" : "Returned"} ${qtyText(Math.abs(change), p.unit)} ${p.name} ${change < 0 ? "from" : "to"} stock`);
      itemId = await itemFor(tx, input.leadId, p, change);
    }
    await tx.insert(stockMoves).values({
      studioId: actor.studioId, productId, quantity: change, leadId: input.leadId, itemId, buildId: input.buildId ?? null, costFils: p.costFils, userId: actor.userId,
      note: input.note ?? (input.kind === "count" ? `Counted ${qtyText(input.quantity, p.unit)}` : null),
    });
    // The first movement makes it a stocked product.
    if (p.reorderAt == null) await tx.update(products).set({ reorderAt: 0 }).where(eq(products.id, productId));
    return roundQty(have + change);
  });
}

