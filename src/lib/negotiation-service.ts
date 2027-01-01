/**
 * What client and studio say about a sent quotation, and the prices they agree.
 * The lowest price stays protected: below the minimum margin, a manager decides
 * before the client hears of it.
 */
import "server-only";
import { and, asc, count, eq, gt, ne } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { leads, quotations, quoteMessages, studios } from "@/db/schema";
import * as auto from "./automation-service";
import { SALES_DESK } from "./leads";
import { isId, moneyShort, today } from "./procurement";
import { fail, type Actor, type Tx } from "./procurement-service";
import { offFor, quoteTotals, worstMargin } from "./quotes";
import { can } from "./roles";
import { linesOf, lockQuote, lockQuoteByToken, log, membersWith, notify, touch } from "./studio-service";

type Quote = typeof quotations.$inferSelect;
type Lead = typeof leads.$inferSelect;
type Message = typeof quoteMessages.$inferSelect;
const WAITING: ("open" | "manager")[] = ["open", "manager"];

/** Every version of a quotation shares one conversation. */
const sameNumber = (q: Pick<Quote, "studioId" | "number">) => and(eq(quotations.studioId, q.studioId), eq(quotations.number, q.number));
export async function talkOf(q: Pick<Quote, "studioId" | "number">): Promise<(Message & { version: number })[]> {
  const rows = await db.select({ m: quoteMessages, version: quotations.version }).from(quoteMessages).innerJoin(quotations, eq(quotations.id, quoteMessages.quotationId)).where(sameNumber(q)).orderBy(asc(quoteMessages.createdAt));
  return rows.map(({ m, version }) => ({ ...m, version }));
}
/** What the client may read: never a price that still waits for a manager, or one that a manager refused. */
export const forClient = <T extends Pick<Message, "fromClient" | "offer">>(list: T[]) => list.filter((m) => m.fromClient || !m.offer || m.offer === "agreed" || m.offer === "replaced");

const baseNet = (q: Quote, lines: Parameters<typeof quoteTotals>[1]) => quoteTotals(q, lines.map((l) => ({ ...l, chosen: false }))).netFils;
const settleOthers = (tx: Tx, quoteId: string, but?: string) => tx.update(quoteMessages).set({ offer: "replaced" }).where(and(eq(quoteMessages.quotationId, quoteId), inArray(quoteMessages.offer, WAITING), but ? ne(quoteMessages.id, but) : undefined));

/** The client asks something, or says what they would pay. */
export async function clientWrites(token: string, m: { name: string; body: string | null; about: string | null; offerFils: number | null }) {
  await db.transaction(async (tx) => {
    const { quote, lead } = await lockQuoteByToken(tx, token);
    if (quote.validUntil && quote.validUntil < today()) fail("This quotation has expired. Please ask the studio for a new one.");
    if (!m.body && !m.offerFils) fail("Write something first");
    const mine = and(eq(quoteMessages.quotationId, quote.id), eq(quoteMessages.fromClient, true));
    const [[{ all }], [{ hour }]] = [await tx.select({ all: count() }).from(quoteMessages).where(mine), await tx.select({ hour: count() }).from(quoteMessages).where(and(mine, gt(quoteMessages.createdAt, new Date(Date.now() - 3_600_000))))];
    if (hour >= 15 || all >= 100) fail("That is a lot of messages. Please call the studio, so they can help you faster.");
    const lines = await linesOf(tx, quote.id);
    if (m.about && !lines.some((l) => l.name === m.about)) fail("The studio changed this quotation. Please reload the page.");
    const now = baseNet(quote, lines);
    if (m.offerFils && m.offerFils >= now) fail(`The price is ${moneyShort(now)} before VAT already. Offer less, or accept it above.`);
    if (m.offerFils && m.offerFils < now / 4) fail("Please check the amount you typed");
    if (m.offerFils) await settleOthers(tx, quote.id);
    await tx.insert(quoteMessages).values({ ...m, studioId: quote.studioId, quotationId: quote.id, fromClient: true, ...(m.offerFils && { offer: "open" as const, fromFils: now }) });
    if (m.offerFils && lead.stage === "quoted") {
      await tx.update(leads).set({ stage: "negotiation", stageAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, lead.id));
      await auto.onStage(tx, lead, "negotiation");
    }
    await auto.onClientWrote(tx, lead, quote, !!m.offerFils);
    await notify(tx, quote.studioId, [lead.ownerId, m.about ? quote.estimatorId : null], null, { title: m.offerFils ? `${m.name} offers ${moneyShort(m.offerFils)} for ${quote.number}` : `${m.name} wrote about ${quote.number}`, detail: m.body?.slice(0, 200) ?? lead.title, href: `/quotes/${quote.id}` });
  });
}

const mayTalk = (actor: Actor) => SALES_DESK.includes(actor.role) || can(actor.role, "price_quotes");
export async function teamWrites(actor: Actor, quoteId: string, body: string) {
  if (!mayTalk(actor)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    const { quote } = await lockQuote(tx, actor, quoteId);
    if (quote.status !== "sent") fail("The client can only read this while the quotation is with them");
    await tx.insert(quoteMessages).values({ studioId: actor.studioId, quotationId: quoteId, userId: actor.userId, fromClient: false, name: actor.name, body });
    const [offer] = await tx.select({ id: quoteMessages.id }).from(quoteMessages).where(and(eq(quoteMessages.quotationId, quoteId), inArray(quoteMessages.offer, WAITING))).limit(1);
    // Words alone don't answer an offer.
    if (!offer) await auto.onAnswered(tx, actor.studioId, quoteId);
  });
}

/** Moves the total to this price if this person may, or passes it to a manager. */
async function moveTo(tx: Tx, actor: Actor, quote: Quote, lead: Lead, netFils: number): Promise<"agreed" | "manager"> {
  const lines = await linesOf(tx, quote.id);
  const off = offFor(quote, lines, netFils);
  if (off == null || off < quote.offFils) fail("That is more than today's price. Make a new version to raise it.");
  const [studio] = await tx.select().from(studios).where(eq(studios.id, actor.studioId));
  const margin = worstMargin({ ...quote, offFils: off }, lines, studio.minMarginPct);
  if (margin < studio.minMarginPct && !can(actor.role, "approve_spend")) {
    const managers = await membersWith(tx, actor.studioId, ["owner", "sales_manager"]);
    await notify(tx, actor.studioId, managers.map((m) => m.id), actor.userId, { title: `Decide on ${moneyShort(netFils)} for ${quote.number}`, detail: `${margin}% margin, below your ${studio.minMarginPct}% minimum`, href: `/quotes/${quote.id}` });
    return "manager";
  }
  await touch(tx, quote.id, { offFils: off });
  await log(tx, actor.studioId, lead.id, actor.userId, `${quote.number} is now ${moneyShort(netFils)} before VAT, down from ${moneyShort(baseNet(quote, lines))}`);
  return "agreed";
}

/** Offers the client a lower price, unasked or as an answer to theirs. */
export async function offerPrice(actor: Actor, quoteId: string, netFils: number, body: string | null) {
  if (!mayTalk(actor)) fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const { quote, lead } = await lockQuote(tx, actor, quoteId);
    if (quote.status !== "sent") fail("This quotation isn't with the client");
    const from = baseNet(quote, await linesOf(tx, quoteId));
    if (netFils >= from) fail(`The price is ${moneyShort(from)} before VAT already`);
    // A missing nought would reach the client at once.
    if (netFils < from / 4) fail("Please check the amount you typed");
    const [theirs] = await tx.select({ fils: quoteMessages.offerFils }).from(quoteMessages).where(and(eq(quoteMessages.quotationId, quoteId), eq(quoteMessages.fromClient, true), inArray(quoteMessages.offer, WAITING))).limit(1);
    if (theirs && netFils < theirs.fils!) fail(`They offered ${moneyShort(theirs.fils!)}. That is more than this.`);
    const offer = await moveTo(tx, actor, quote, lead, netFils);
    // While a manager thinks, the client's own offer stays open.
    if (offer === "agreed") await settleOthers(tx, quoteId);
    else await tx.update(quoteMessages).set({ offer: "replaced" }).where(and(eq(quoteMessages.quotationId, quoteId), eq(quoteMessages.fromClient, false), eq(quoteMessages.offer, "manager")));
    await tx.insert(quoteMessages).values({ studioId: actor.studioId, quotationId: quoteId, userId: actor.userId, fromClient: false, name: actor.name, body, offerFils: netFils, fromFils: from, offer });
    if (offer === "agreed") await auto.onAnswered(tx, actor.studioId, quoteId);
    return offer;
  });
}

/** Yes or no to a price that waits: the client's offer, or a colleague's that is below the minimum. */
export async function settleOffer(actor: Actor, id: string, yes: boolean, body: string | null) {
  if (!mayTalk(actor)) fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const [ref] = isId(id) ? await tx.select({ quoteId: quoteMessages.quotationId }).from(quoteMessages).where(and(eq(quoteMessages.id, id), eq(quoteMessages.studioId, actor.studioId))) : [];
    if (!ref) fail("Offer not found");
    const { quote, lead } = await lockQuote(tx, actor, ref.quoteId);
    const [m] = await tx.select().from(quoteMessages).where(eq(quoteMessages.id, id));
    if (!m?.offerFils || (m.offer !== "open" && m.offer !== "manager")) fail("This offer was already answered. Reload the page.");
    if (quote.status !== "sent") fail("This quotation isn't with the client");
    if (m.offer === "manager" && !can(actor.role, "approve_spend")) fail("This one waits for a manager");
    const offer = yes ? await moveTo(tx, actor, quote, lead, m.offerFils) : "refused";
    await tx.update(quoteMessages).set({ offer }).where(eq(quoteMessages.id, id));
    if (offer === "manager") return offer;
    if (yes) await settleOthers(tx, quote.id, id);
    if (body) await tx.insert(quoteMessages).values({ studioId: actor.studioId, quotationId: quote.id, userId: actor.userId, fromClient: false, name: actor.name, body });
    if (m.fromClient || yes) await auto.onAnswered(tx, actor.studioId, quote.id);
    await notify(tx, actor.studioId, [lead.ownerId, m.userId], actor.userId, { title: `${moneyShort(m.offerFils)} for ${quote.number}: ${yes ? "yes" : "no"}`, detail: body ?? lead.title, href: `/quotes/${quote.id}` });
    return offer;
  });
}

/** The version that is with the client now, for someone who opens an older link. */
export async function latestSent(q: Pick<Quote, "studioId" | "number" | "id">) {
  const [row] = await db.select({ token: quotations.token }).from(quotations).where(and(sameNumber(q), ne(quotations.id, q.id), inArray(quotations.status, ["sent", "accepted"]))).limit(1);
  return row?.token ?? null;
}
