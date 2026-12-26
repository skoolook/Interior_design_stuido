/** Partners who send customers, the referral programme for clients, and what is owed for it. */
import "server-only";
import { and, asc, count, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { allies, clientPayments, clientReviews, clients, leads, memberships, rewards, studioSettings, tasks, users, type Ally } from "@/db/schema";
import { ALLIES, looksAfter } from "./allies";
import { SALES_DESK, canAssign, canEditLead } from "./leads";
import { addDays, isId, today } from "./procurement";
import { fail, need, newToken, type Actor } from "./procurement-service";
import { leadFor, log } from "./studio-service";

export type { AllyKind } from "./allies";
export type AllyInput = Pick<Ally, "kind" | "name" | "person" | "phone" | "email" | "places" | "status" | "rewardBps" | "rewardAed" | "listedUntil" | "ownerId" | "nextOn" | "note">;
const desk = (actor: Actor) => { if (!SALES_DESK.includes(actor.role)) fail("Your role can't do that"); };

/** Salespeople look after partners. What is paid for a job is a manager's decision. */
export async function saveAlly(actor: Actor, id: string | null, a: AllyInput) {
  desk(actor);
  if (!a.name.trim()) fail("Enter a name");
  if (a.rewardBps > 2_000) fail("A reward can be up to 20%");
  const runs = canAssign(actor.role);
  const ownerId = runs ? a.ownerId : actor.userId;
  if (ownerId) {
    const [m] = await db.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, ownerId)));
    if (!m || !SALES_DESK.includes(m.role)) fail("Choose someone from sales");
  }
  const set = { ...a, places: [...new Set(a.places.map((p) => p.trim().slice(0, 120)).filter(Boolean))].slice(0, 100), ownerId };
  if (!id) {
    if (!runs && (a.rewardBps || a.rewardAed)) fail("A manager agrees the reward");
    const [{ n }] = await db.select({ n: count() }).from(allies).where(eq(allies.studioId, actor.studioId));
    if (n >= 1_000) fail("You have 1,000 partners already");
    const [row] = await db.insert(allies).values({ ...set, studioId: actor.studioId, token: newToken() }).returning({ id: allies.id });
    return row.id;
  }
  await db.transaction(async (tx) => {
    const [now] = isId(id) ? await tx.select().from(allies).where(and(eq(allies.id, id), eq(allies.studioId, actor.studioId))).for("update") : [];
    if (!now || (!runs && now.ownerId !== actor.userId)) fail("Partner not found");
    await tx.update(allies).set({ ...set, ...(!runs && { rewardBps: now.rewardBps, rewardAed: now.rewardAed }) }).where(eq(allies.id, id));
    // A new day or a new date makes the old reminder pointless.
    if (now.nextOn !== a.nextOn || now.listedUntil !== a.listedUntil || a.status === "paused") await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, actor.studioId), isNull(tasks.doneAt), sql`${tasks.autoKey} like ${`ally:${id}:%`}`));
  });
  return id;
}
/** Puts the first steps for this kind of partner into the diary of whoever looks after them. */
export async function startPlay(actor: Actor, id: string) {
  desk(actor);
  return db.transaction(async (tx) => {
    const [a] = isId(id) ? await tx.select().from(allies).where(and(eq(allies.id, id), eq(allies.studioId, actor.studioId))).for("update") : [];
    if (!a || (!canAssign(actor.role) && a.ownerId !== actor.userId)) fail("Partner not found");
    const have = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.studioId, actor.studioId), sql`${tasks.autoKey} like ${`play:${id}:%`}`)).limit(1);
    if (have.length) fail("These steps are in the diary already");
    const steps = ALLIES[a.kind].steps;
    await tx.insert(tasks).values(steps.map((s, n) => ({ studioId: actor.studioId, autoKey: `play:${id}:${n}`, title: `${a.name}: ${s.title}`.slice(0, 200), note: s.note ?? null, assigneeId: a.ownerId ?? actor.userId, createdById: actor.userId, dueOn: addDays(today(), s.day), kind: "task" as const })));
    if (a.status === "idea") await tx.update(allies).set({ status: "talking" }).where(eq(allies.id, id));
    return steps.length;
  });
}
export async function listAllies(actor: Actor) {
  desk(actor);
  const rows = await db.select({ a: allies, owner: users.name }).from(allies).leftJoin(users, eq(users.id, allies.ownerId)).where(and(eq(allies.studioId, actor.studioId), canAssign(actor.role) ? undefined : eq(allies.ownerId, actor.userId))).orderBy(asc(allies.name));
  const sent = await db.select({ id: leads.allyId, n: count(), won: sql<number>`(count(*) filter (where ${leads.stage} = 'won'))::int`, aed: sql<string>`coalesce(sum(${leads.wonValueAed}) filter (where ${leads.stage} = 'won'), 0)` }).from(leads).where(and(eq(leads.studioId, actor.studioId), sql`${leads.allyId} is not null`)).groupBy(leads.allyId);
  const begun = new Set((await db.select({ key: tasks.autoKey }).from(tasks).where(and(eq(tasks.studioId, actor.studioId), sql`${tasks.autoKey} like 'play:%'`))).map((t) => t.key!.split(":")[1]));
  return rows.map(({ a, owner }) => { const s = sent.find((x) => x.id === a.id); return { ...a, owner, leads: s?.n ?? 0, won: s?.won ?? 0, wonAed: Number(s?.aed ?? 0), begun: begun.has(a.id) }; });
}
/** Partners who look after the place this lead is in. */
export async function alliesFor(studioId: string, lead: { building: string | null; community: string | null; allyId: string | null }) {
  const rows = await db.select().from(allies).where(eq(allies.studioId, studioId));
  return rows.filter((a) => a.id === lead.allyId || (a.status !== "paused" && looksAfter(a.places, lead.building, lead.community)));
}

/** Who sent this customer. It decides who is rewarded, so it is fixed once the job is won. */
export async function setSender(actor: Actor, leadId: string, allyId: string | null) {
  await db.transaction(async (tx) => {
    const lead = isId(leadId) ? await leadFor(tx, actor, leadId) : fail("Lead not found");
    if (!canEditLead(actor.role, actor.userId, lead, actor.covers)) fail("You can't change this lead");
    if (lead.stage === "won" || lead.stage === "lost") fail("This lead is closed");
    const [a] = allyId && isId(allyId) ? await tx.select().from(allies).where(and(eq(allies.id, allyId), eq(allies.studioId, actor.studioId))) : [];
    if (allyId && !a) fail("Partner not found");
    await tx.update(leads).set({ allyId: a?.id ?? null, updatedAt: new Date() }).where(eq(leads.id, leadId));
    await log(tx, actor.studioId, leadId, actor.userId, a ? `Sent by ${a.name}` : "Not sent by a partner");
  });
}

// The programme for clients, and what is owed ----------------------------------------------------------

export async function saveProgramme(actor: Actor, a: { rewardAed: number; gift: string | null }) {
  need(actor, "manage_team");
  const set = { friendRewardAed: a.rewardAed, friendGift: a.gift };
  await db.insert(studioSettings).values({ studioId: actor.studioId, ...set }).onConflictDoUpdate({ target: studioSettings.studioId, set });
}
/** Rewards, with whether the new customer has paid something yet. Paying before that is a risk. */
export async function listRewards(actor: Actor) {
  if (!canAssign(actor.role) && actor.role !== "accountant") fail("Your role can't do that");
  return db.select({ r: rewards, title: leads.title, ready: sql<boolean>`exists (select 1 from ${clientPayments} p where p.lead_id = ${sql.raw('"rewards"."lead_id"')} and p.paid_on is not null)` }).from(rewards).innerJoin(leads, eq(leads.id, rewards.leadId)).where(eq(rewards.studioId, actor.studioId)).orderBy(sql`${rewards.paidOn} is not null`, desc(rewards.createdAt)).limit(200);
}
export const programmeOf = async (studioId: string) => (await db.select({ rewardAed: studioSettings.friendRewardAed, gift: studioSettings.friendGift, page: studioSettings.enquiryToken }).from(studioSettings).where(eq(studioSettings.studioId, studioId)))[0] ?? { rewardAed: 0, gift: null, page: null };
/** Happy clients and how many friends each has sent. The ones who sent nobody yet come first. */
export async function happyClients(actor: Actor) {
  desk(actor);
  const rows = await db.select({ leadId: leads.id, title: leads.title, name: clients.name, stars: clientReviews.stars, token: clientReviews.token, friends: sql<number>`(select count(*)::int from leads f where f.referred_by_id = ${sql.raw('"leads"."id"')})` }).from(clientReviews).innerJoin(leads, eq(leads.id, clientReviews.leadId)).innerJoin(clients, eq(clients.id, leads.clientId))
    .where(and(eq(clientReviews.studioId, actor.studioId), gte(clientReviews.stars, 4), canAssign(actor.role) ? undefined : eq(leads.ownerId, actor.userId))).orderBy(desc(clientReviews.createdAt)).limit(60);
  return rows.sort((a, b) => a.friends - b.friends);
}
export async function payReward(actor: Actor, leadId: string, a: { paidOn: string; ref: string }) {
  if (actor.role !== "owner" && actor.role !== "accountant") fail("The owner or the accountant pays rewards");
  if (a.paidOn > today()) fail("The payment date can't be in the future");
  const [row] = isId(leadId) ? await db.update(rewards).set({ paidOn: a.paidOn, paidRef: a.ref }).where(and(eq(rewards.leadId, leadId), eq(rewards.studioId, actor.studioId), isNull(rewards.paidOn))).returning({ id: rewards.leadId }) : [];
  if (!row) fail("This reward is paid already, or it is gone");
}
