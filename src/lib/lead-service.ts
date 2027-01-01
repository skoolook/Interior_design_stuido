import "server-only";
import { and, count, eq, gt, gte, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { activities, allies, campaigns, clientReviews, clients, contacts, leads, memberships, messageTexts, studioSettings, studios, type Lead } from "@/db/schema";
import { clientOf, make, onContact, onVisit } from "./automation-service";
import { fire } from "./own-rule-service";
import { phoneKey } from "./contacts";
import { pickAssignee, sameClient } from "./lead-data";
import { SELLING_ROLES, canAssign, canEditLead, scoreLead } from "./leads";
import { isId, today } from "./procurement";
import { MESSAGE_KEYS, type Lang, type MessageKey } from "./messages";
import { byWhom, fail, need, newToken, type Actor, type Tx } from "./procurement-service";
import { notify } from "./studio-service";
import { areaOf, kmBetween, minutesFor } from "./logistics";
import { clashes, freeSlots, visitText } from "./visits";

type NewLead = Pick<Lead, "projectType" | "segment" | "scope" | "community" | "building" | "areaSqft" | "budgetMinAed" | "budgetMaxAed" | "timelineWeeks" | "notes" | "source" | "channel" | "partnerUserId" | "title"> & Partial<Pick<Lead, "campaignId" | "answers" | "referredById" | "allyId">>;
/** Adds a lead with its client, scored. `ownerId` null gives it to the next salesperson in turn. */
export async function addLead(tx: Tx, studioId: string, d: NewLead & { client: { name: string; phone: string | null; email: string | null; company: string | null } }, by: { userId: string | null; ownerId: string | null; log: string }) {
  const { client: person, ...rest } = d;
  const ownerId = by.ownerId ?? (await pickAssignee(tx, studioId));
  const { score } = scoreLead({ ...rest, hasPhone: !!person.phone, hasEmail: !!person.email });
  const [client] = await tx.insert(clients).values({ studioId, ...person }).returning({ id: clients.id });
  const [lead] = await tx.insert(leads).values({ ...rest, studioId, clientId: client.id, score, ownerId, assignedAt: ownerId ? new Date() : null, createdById: by.userId }).returning();
  await tx.insert(activities).values({ studioId, leadId: lead.id, userId: by.userId, type: "system", body: by.log, partnerVisible: true });
  // Someone from the customer database asked by themselves: nobody should cold-call them now.
  const same = [phoneKey(person.phone) ? eq(contacts.phoneKey, phoneKey(person.phone)!) : null, person.email ? eq(contacts.email, person.email.toLowerCase()) : null].filter((x) => x != null);
  if (same.length) await tx.update(contacts).set({ status: "lead", leadId: lead.id, nextOn: null }).where(and(eq(contacts.studioId, studioId), or(...same)));
  // A rule of the studio can hand it to someone else straight away.
  return { ...lead, ownerId: await fire(tx, lead, "lead_new", "new") };
}

// The enquiry page --------------------------------------------------------------------

export async function enquiryStudio(token: string) {
  if (!/^[\w-]{20,60}$/.test(token)) return null;
  const [row] = await db.select({ studio: studios, settings: studioSettings }).from(studioSettings).innerJoin(studios, eq(studios.id, studioSettings.studioId)).where(eq(studioSettings.enquiryToken, token));
  if (row) return { ...row, campaign: null, ally: null };
  const [ad] = await db.select({ studio: studios, settings: studioSettings, campaign: campaigns }).from(campaigns).innerJoin(studios, eq(studios.id, campaigns.studioId)).leftJoin(studioSettings, eq(studioSettings.studioId, campaigns.studioId)).where(and(eq(campaigns.token, token), eq(campaigns.active, true)));
  if (ad) return { ...ad, ally: null };
  const [by] = await db.select({ studio: studios, settings: studioSettings, ally: allies }).from(allies).innerJoin(studios, eq(studios.id, allies.studioId)).leftJoin(studioSettings, eq(studioSettings.studioId, allies.studioId)).where(and(eq(allies.token, token), ne(allies.status, "paused")));
  return by ? { ...by, campaign: null } : null;
}
const PER_HOUR = 30;
/** A client asked by themselves. Someone who asked before goes back to the person they know. */
/** The happy client whose link this is. */
export async function friendBy(tx: Tx | typeof db, studioId: string, token?: string | null) {
  if (!token || !isId(token)) return null;
  const [row] = await tx.select({ id: leads.id, title: leads.title, ownerId: leads.ownerId }).from(clientReviews).innerJoin(leads, eq(leads.id, clientReviews.leadId)).where(and(eq(clientReviews.token, token), eq(clientReviews.studioId, studioId)));
  return row ?? null;
}
export async function enquire(token: string, d: { friend?: string | null } & Omit<NewLead, "source" | "channel" | "partnerUserId" | "building" | "budgetMinAed"> & { client: { name: string; phone: string | null; email: string | null; company: string | null } }) {
  const found = (await enquiryStudio(token)) ?? fail("This page is no longer in use. Please contact the studio.");
  const studioId = found.studio.id;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`enquiry:${studioId}`}))`);
    const [{ n }] = await tx.select({ n: count() }).from(leads).where(and(eq(leads.studioId, studioId), isNull(leads.createdById), gt(leads.createdAt, new Date(Date.now() - 3_600_000))));
    if (n >= PER_HOUR) fail("Many people are writing right now. Please try again in an hour, or call the studio.");
    const [before] = await sameClient(tx, studioId, d.client);
    // A known customer isn't a new one: no reward for sending them, or oneself.
    const friend = await friendBy(tx, studioId, d.friend);
    // Someone new goes to whoever looked after their friend.
    const theirs = before?.ownerId ?? friend?.ownerId ?? found.ally?.ownerId;
    const [still] = theirs ? await tx.select({ id: memberships.userId, role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, studioId), eq(memberships.userId, theirs))) : [];
    const known = still && SELLING_ROLES.includes(still.role) ? still.id : null;
    const lead = await addLead(tx, studioId, { ...d, building: found.ally?.kind === "building" && found.ally.places.length === 1 ? found.ally.places[0] : null, budgetMinAed: null, source: "self", campaignId: found.campaign?.id ?? null, referredById: before ? null : (friend?.id ?? null), allyId: before ? null : (found.ally?.id ?? null), channel: found.campaign?.channel ?? (before ? "repeat_client" : friend || found.ally ? "referral" : "website"), partnerUserId: null }, { userId: null, ownerId: known, log: found.ally && !before ? `Sent by ${found.ally.name}` : friend && !before ? `Sent by a happy client: ${friend.title}` : before ? `Asked through ${found.campaign ? `the campaign "${found.campaign.name}"` : "the enquiry page"}. They asked before: ${before.title}` : `Asked through ${found.campaign ? `the campaign "${found.campaign.name}"` : "the enquiry page"}` });
    if (lead.ownerId) await notify(tx, studioId, [lead.ownerId], null, { title: `New enquiry: ${lead.title}`, detail: "They just sent it. Call them now", href: `/leads/${lead.id}` });
    return lead.visitToken;
  });
}
export async function setEnquiryPage(actor: Actor, on: boolean) {
  need(actor, "manage_team");
  await db.insert(studioSettings).values({ studioId: actor.studioId, enquiryToken: on ? newToken() : null }).onConflictDoUpdate({ target: studioSettings.studioId, set: { enquiryToken: on ? sql`coalesce(${studioSettings.enquiryToken}, ${newToken()})` : null } });
}

// Site visits -------------------------------------------------------------------------

/** When this person is out on other visits, and how far those are from here. */
const busy = async (tx: Tx | typeof db, lead: Pick<Lead, "id" | "studioId" | "ownerId" | "building" | "community">) =>
  (await tx.select({ at: leads.visitAt, building: leads.building, community: leads.community }).from(leads).where(and(eq(leads.studioId, lead.studioId), ne(leads.id, lead.id), lead.ownerId ? eq(leads.ownerId, lead.ownerId) : isNull(leads.ownerId), gte(leads.visitAt, new Date()), notInArray(leads.stage, ["lost"])))).flatMap((r) => (r.at ? [{ at: r.at, drive: minutesFor(kmBetween(areaOf(r.building, r.community), areaOf(lead.building, lead.community))) }] : []));

export async function visitPage(token: string) {
  if (!/^[0-9a-f-]{36}$/.test(token)) return null;
  const [row] = await db.select({ lead: leads, studio: studios, settings: studioSettings }).from(leads).innerJoin(studios, eq(studios.id, leads.studioId)).leftJoin(studioSettings, eq(studioSettings.studioId, leads.studioId)).where(eq(leads.visitToken, token));
  if (!row) return null;
  const s = row.settings;
  return { ...row, slots: freeSlots({ days: s?.visitDays ?? [1, 2, 3, 4, 5, 6], from: s?.visitFrom ?? 9, to: s?.visitTo ?? 18 }, await busy(db, row.lead)) };
}
const closed = (l: Lead) => l.stage === "won" || l.stage === "lost";

async function book(tx: Tx, lead: Lead, at: Date, userId: string | null) {
  if (lead.visitAt?.getTime() === at.getTime()) return;
  await tx.update(leads).set({ visitAt: at, updatedAt: new Date() }).where(eq(leads.id, lead.id));
  await tx.insert(activities).values({ studioId: lead.studioId, leadId: lead.id, userId, type: "system", body: `${lead.visitAt ? "Site visit moved to" : "Site visit booked for"} ${visitText(at)}${userId ? "" : ", by the client"}` });
  await onVisit(tx, lead, at);
}
/** The client picks one of the free hours. Checked again here, one booking at a time. */
export async function clientBooks(token: string, at: Date) {
  const page = (await visitPage(token)) ?? fail("This link is no longer in use. Please contact the studio.");
  if (closed(page.lead)) fail("Please contact the studio to plan a visit.");
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`visits:${page.lead.studioId}`}))`);
    const [lead] = await tx.select().from(leads).where(eq(leads.id, page.lead.id));
    const taken = await busy(tx, lead);
    if (!page.slots.some((d) => d.slots.some((s) => s.getTime() === at.getTime())) || taken.some((t) => clashes(t, at))) fail("That time was just taken. Please choose another.");
    await book(tx, lead, at, null);
  });
}
const mine = async (tx: Tx, actor: Actor, leadId: string) => {
  const [lead] = await tx.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId)));
  if (!lead || !canEditLead(actor.role, actor.userId, lead, actor.covers)) fail("You can't update this lead");
  return lead;
};
/** The team can choose any time, also outside the hours that clients see. */
export async function teamBooks(actor: Actor, leadId: string, at: Date) {
  if (at.getTime() < Date.now()) fail("Choose a time in the future");
  if (at.getTime() > Date.now() + 366 * 86_400_000) fail("Choose a time within a year");
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`visits:${actor.studioId}`}))`);
    const lead = await mine(tx, actor, leadId);
    if (lead.stage === "lost") fail("This lead is closed");
    await book(tx, lead, at, actor.userId);
  });
}
export async function saveVisitHours(actor: Actor, h: { days: number[]; from: number; to: number }) {
  need(actor, "manage_team");
  if (!h.days.length) fail("Choose at least one day");
  if (h.to <= h.from) fail("The last hour must be after the first");
  const set = { visitDays: h.days, visitFrom: h.from, visitTo: h.to };
  await db.insert(studioSettings).values({ studioId: actor.studioId, ...set }).onConflictDoUpdate({ target: studioSettings.studioId, set });
}

// Messages ----------------------------------------------------------------------------

export const messageRows = (studioId: string) => db.select().from(messageTexts).where(eq(messageTexts.studioId, studioId));
export async function saveMessage(actor: Actor, key: string, lang: Lang, body: string | null) {
  need(actor, "manage_team");
  if (!MESSAGE_KEYS.includes(key as MessageKey)) fail("Message not found");
  if (!body) await db.delete(messageTexts).where(and(eq(messageTexts.studioId, actor.studioId), eq(messageTexts.key, key), eq(messageTexts.lang, lang)));
  else await db.insert(messageTexts).values({ studioId: actor.studioId, key, lang, body }).onConflictDoUpdate({ target: [messageTexts.studioId, messageTexts.key, messageTexts.lang], set: { body } });
}
/** Keeps what was sent on the lead, and moves its follow-ups along. */
export async function logMessage(actor: Actor, leadId: string, by: "whatsapp" | "email", body: string) {
  await db.transaction(async (tx) => {
    const lead = await mine(tx, actor, leadId);
    await tx.insert(activities).values({ studioId: actor.studioId, leadId, userId: actor.userId, type: by, body });
    await tx.update(leads).set({ updatedAt: new Date(), ...(lead.firstContactAt ? {} : { firstContactAt: new Date() }) }).where(eq(leads.id, leadId));
    await onContact(tx, lead, actor.userId);
  });
}
export async function saveLeadAnswers(actor: Actor, leadId: string, answers: Record<string, string>) {
  await db.transaction(async (tx) => {
    await mine(tx, actor, leadId);
    await tx.update(leads).set({ answers, updatedAt: new Date() }).where(eq(leads.id, leadId));
  });
}

/** Gives a lead to someone who sells. */
export async function giveLead(actor: Actor, leadId: string, ownerId: string) {
  if (!canAssign(actor.role)) fail("Your role can't do that");
  return db.transaction(async (tx) => {
    const [m] = await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, ownerId)));
    if (!m || !SELLING_ROLES.includes(m.role)) return false;
    const [lead] = await tx.update(leads).set({ ownerId, assignedAt: new Date(), updatedAt: new Date() }).where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId))).returning();
    if (!lead) return false;
    await tx.insert(activities).values({ studioId: actor.studioId, leadId, userId: byWhom(actor), type: "assignment", body: actor.auto ? "Fitwise gave this lead to the salesperson with the fewest" : "Lead reassigned" });
    // A client who knows someone here hears from the new person first, not from a strange number.
    if (["design", "quoted", "negotiation", "won"].includes(lead.stage) && !lead.handedOverAt) await make(tx, actor.studioId, { key: `intro:${leadId}:${ownerId}:${today()}`, to: ownerId, title: `Say hello to ${(await clientOf(tx, lead)).name}: you look after them now`.slice(0, 200), note: `${lead.title}. A short call today, before anyone else does. Their page shows your name already.`, due: today(), leadId, call: true });
    return true;
  });
}
