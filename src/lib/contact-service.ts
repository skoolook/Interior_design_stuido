/** The customer database: who is in it, who calls them, and what they said. */
import "server-only";
import { and, asc, count, desc, eq, gte, ilike, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { campaigns, clients, contactCalls, contacts, followPlans, leads, memberships, salesTargets, users, type Contact } from "@/db/schema";
import * as auto from "./automation-service";
import { nextTry, phoneKey, type ContactInput, type Result, type Source } from "./contacts";
import { MAX_STEPS, TYPE_OF, funnelOf, isSegment, needFor, shareTarget, type PlanStep } from "./funnel";
import { addLead } from "./lead-service";
import { SALES_DESK, SELLING_ROLES, canAssign } from "./leads";
import { addDays, isId, today } from "./procurement";
import { fail, need, newToken, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { segmentInfo, segmentOf, type Segment } from "./segments";
import { notify } from "./studio-service";

const runs = (actor: Pick<Actor, "role">) => canAssign(actor.role);
export const seesContacts = (role: Actor["role"]) => SALES_DESK.includes(role);
const desk = (actor: Actor) => { if (!seesContacts(actor.role)) fail("Your role can't do that"); };
const boss = (actor: Actor) => { if (!runs(actor)) fail("Your role can't do that"); };
/** People still to be called, by someone. */
const OPEN: Contact["status"][] = ["new", "tried", "later"];
const mine = (actor: Actor) => and(eq(contacts.studioId, actor.studioId), runs(actor) ? undefined : eq(contacts.ownerId, actor.userId));

// Getting people in ------------------------------------------------------------------------------

/** Clients and leads are customers already. Matching them stops a colleague's client from being cold-called. */
async function known(tx: Tx, studioId: string) {
  const rows = await tx.select({ phone: clients.phone, email: clients.email }).from(clients).innerJoin(leads, eq(leads.clientId, clients.id)).where(eq(clients.studioId, studioId));
  return new Set(rows.flatMap((r) => [phoneKey(r.phone), r.email?.toLowerCase()]).filter((k): k is string => !!k));
}
export async function addContacts(actor: Actor, items: ContactInput[], source: Source, ownerId: string | null) {
  desk(actor);
  if (!runs(actor) && (items.length > 1 || ownerId !== actor.userId)) fail("A manager brings in whole lists");
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`contacts:${actor.studioId}`}))`);
    const theirs = await known(tx, actor.studioId);
    const have = await tx.select({ phone: contacts.phoneKey, email: contacts.email }).from(contacts).where(eq(contacts.studioId, actor.studioId));
    const seen = new Set(have.flatMap((h) => [h.phone, h.email]).filter((k): k is string => !!k));
    let [double, client] = [0, 0];
    const rows = [];
    for (const i of items) {
      const keys = [phoneKey(i.phone), i.email].filter((k): k is string => !!k);
      if (keys.some((k) => theirs.has(k))) { client++; continue; }
      if (keys.some((k) => seen.has(k))) { double++; continue; }
      keys.forEach((k) => seen.add(k));
      rows.push({ ...i, phoneKey: phoneKey(i.phone), studioId: actor.studioId, source, ownerId, createdById: actor.userId });
    }
    for (let n = 0; n < rows.length; n += 500) await tx.insert(contacts).values(rows.slice(n, n + 500));
    return { added: rows.length, double, client };
  });
}
/** Past clients and lost leads are the warmest list a studio has. */
export async function addPast(actor: Actor) {
  boss(actor);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`contacts:${actor.studioId}`}))`);
    const rows = await tx.select({ lead: leads, client: clients }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(eq(leads.studioId, actor.studioId)).orderBy(desc(leads.createdAt));
    const have = await tx.select({ phone: contacts.phoneKey, email: contacts.email }).from(contacts).where(eq(contacts.studioId, actor.studioId));
    const seen = new Set(have.flatMap((h) => [h.phone, h.email]).filter((k): k is string => !!k));
    const people = Map.groupBy(rows, (r) => phoneKey(r.client.phone) ?? r.client.email?.toLowerCase() ?? r.client.id);
    const add = [];
    for (const list of people.values()) {
      const { lead, client } = list[0];
      const phone = phoneKey(client.phone);
      const email = client.email?.toLowerCase() ?? null;
      if (!phone && !email) continue;
      // Only when nothing is running, and enough time has passed to ask again.
      const ago = (Date.now() - (lead.handedOverAt ?? lead.closedAt ?? new Date()).getTime()) / 86_400_000;
      if (list.some((l) => !["won", "lost"].includes(l.lead.stage) || (l.lead.stage === "won" && !l.lead.handedOverAt && !l.lead.closedAt)) || ago < 90) continue;
      const keys = [phone, email].filter((k): k is string => !!k);
      if (keys.some((k) => seen.has(k))) continue;
      keys.forEach((k) => seen.add(k));
      add.push({ studioId: actor.studioId, name: client.name, company: client.company, phone: client.phone, phoneKey: phone, email, segment: segmentOf(lead), community: lead.community, agreed: lead.stage === "won", source: "past", ownerId: lead.ownerId, note: `${lead.stage === "won" ? "Client" : "Lost lead"}: ${lead.title}`, createdById: actor.userId });
    }
    for (let n = 0; n < add.length; n += 500) await tx.insert(contacts).values(add.slice(n, n + 500));
    return add.length;
  });
}

// Sharing out ---------------------------------------------------------------------------------------

/** Deals the people nobody calls yet to the team in turn, those who agreed first. */
export async function shareOut(actor: Actor, a: { segment: Segment | null; people: string[]; each: number }) {
  boss(actor);
  const ids = [...new Set(a.people)].filter(isId);
  if (!ids.length) fail("Choose who calls");
  return db.transaction(async (tx) => {
    const team = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), inArray(memberships.userId, ids), inArray(memberships.role, SELLING_ROLES)));
    if (team.length !== ids.length) fail("Only people who sell can get a call list");
    const free = await tx.select({ id: contacts.id }).from(contacts).where(and(eq(contacts.studioId, actor.studioId), isNull(contacts.ownerId), inArray(contacts.status, OPEN), a.segment ? eq(contacts.segment, a.segment) : undefined)).orderBy(desc(contacts.agreed), asc(contacts.createdAt), asc(contacts.id)).limit(ids.length * a.each).for("update", { skipLocked: true });
    if (!free.length) fail("Everybody in this group already has someone who calls them");
    for (const [n, id] of ids.entries()) {
      const part = free.filter((_, i) => i % ids.length === n).map((f) => f.id);
      if (!part.length) continue;
      await tx.update(contacts).set({ ownerId: id }).where(and(inArray(contacts.id, part), isNull(contacts.ownerId)));
      await notify(tx, actor.studioId, [id], actor.userId, { title: `${part.length} new ${part.length === 1 ? "person" : "people"} to call`, detail: a.segment ? segmentInfo(a.segment).label : undefined, href: "/customers/calls" });
    }
    return free.length;
  });
}
/** Gives one person's open list back, for when they leave or are away. */
export async function takeBack(actor: Actor, userId: string) {
  boss(actor);
  const rows = isId(userId) ? await db.update(contacts).set({ ownerId: null }).where(and(eq(contacts.studioId, actor.studioId), eq(contacts.ownerId, userId), inArray(contacts.status, OPEN))).returning({ id: contacts.id }) : [];
  return rows.length;
}

// Calling ---------------------------------------------------------------------------------------------

export async function callList(actor: Actor, limit = 40) {
  desk(actor);
  const due = and(eq(contacts.studioId, actor.studioId), eq(contacts.ownerId, actor.userId), inArray(contacts.status, OPEN), or(isNull(contacts.nextOn), lte(contacts.nextOn, today())));
  const [[{ n }], rows, [{ done }]] = await Promise.all([
    db.select({ n: count() }).from(contacts).where(due),
    // Promised calls first, then people who agreed, then the rest.
    db.select().from(contacts).where(due).orderBy(sql`${contacts.status} = 'later' desc`, desc(contacts.agreed), asc(contacts.nextOn), asc(contacts.createdAt), asc(contacts.id)).limit(limit),
    db.select({ done: count() }).from(contactCalls).where(and(eq(contactCalls.studioId, actor.studioId), eq(contactCalls.userId, actor.userId), gte(contactCalls.createdAt, new Date(`${today()}T00:00:00+04:00`)))),
  ]);
  return { left: n, rows, done };
}
export async function logCall(actor: Actor, id: string, a: { result: Result; note: string | null; nextOn: string | null }) {
  desk(actor);
  return db.transaction(async (tx) => {
    const [c] = isId(id) ? await tx.select().from(contacts).where(and(eq(contacts.id, id), mine(actor))).for("update") : [];
    if (!c) fail("This person isn't on your list");
    if (c.status === "no") fail("They asked not to be contacted");
    if (c.status === "lead") fail("They are a lead already");
    const D = today();
    if (a.result === "later" && (!a.nextOn || a.nextOn <= D || a.nextOn > addDays(D, 730))) fail("Choose the day to call again");
    const tries = c.tries + 1;
    await tx.insert(contactCalls).values({ studioId: actor.studioId, contactId: id, userId: actor.userId, result: a.result, note: a.note });
    const set: Partial<Contact> = { lastAt: new Date(), tries, ...(a.note && { note: a.note }) };
    if (a.result === "no") Object.assign(set, { status: "no", nextOn: null, agreed: false });
    if (a.result === "no_answer") Object.assign(set, { status: c.status === "later" ? "later" : "tried", nextOn: addDays(D, nextTry(tries)) });
    if (a.result === "later") Object.assign(set, { status: "later", nextOn: a.nextOn, agreed: true, tries: 0 });
    let leadId: string | null = null;
    if (a.result === "lead") {
      const segment = c.segment ?? "family_home";
      const lead = await addLead(tx, actor.studioId, {
        title: `${c.name}, ${segmentInfo(segment).label.toLowerCase()}`.slice(0, 300), projectType: TYPE_OF[segment], segment, scope: "full_fit_out", community: c.community, building: null, areaSqft: null, budgetMinAed: null, budgetMaxAed: null, timelineWeeks: null, notes: a.note ?? c.note,
        source: "self", channel: c.source === "past" ? "repeat_client" : c.source === "referral" ? "referral" : "phone", partnerUserId: null, client: { name: c.name, phone: c.phone, email: c.email, company: c.company },
      }, { userId: actor.userId, ownerId: c.ownerId ?? (SELLING_ROLES.includes(actor.role) ? actor.userId : null), log: "Came from the call list" });
      leadId = lead.id;
      // They were spoken to just now.
      const [fresh] = await tx.update(leads).set({ firstContactAt: new Date() }).where(eq(leads.id, lead.id)).returning();
      await auto.onContact(tx, fresh, actor.userId);
      Object.assign(set, { status: "lead", leadId, nextOn: null });
    }
    await tx.update(contacts).set(set).where(eq(contacts.id, id));
    return leadId;
  });
}
export async function changeContact(actor: Actor, id: string, a: { ownerId?: string | null; status?: "no" | "new"; segment?: Segment | null; remove?: boolean }) {
  boss(actor);
  if (!isId(id)) fail("Person not found");
  if (a.ownerId) {
    const [m] = await db.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, a.ownerId)));
    if (!m || !SELLING_ROLES.includes(m.role)) fail("Choose someone who sells");
  }
  const where = and(eq(contacts.id, id), eq(contacts.studioId, actor.studioId));
  if (a.remove) await db.delete(contacts).where(where);
  else await db.update(contacts).set({ ...(a.ownerId !== undefined && { ownerId: a.ownerId }), ...(a.segment !== undefined && { segment: a.segment }), ...(a.status && { status: a.status, nextOn: null, ...(a.status === "no" && { agreed: false }) }) }).where(where);
}

// Looking ----------------------------------------------------------------------------------------------

export async function listContacts(actor: Actor, f: { q?: string; segment?: string; status?: string; owner?: string; page?: number }) {
  desk(actor);
  const text = f.q?.trim().slice(0, 100);
  const digits = text?.replace(/\D/g, "") ?? "";
  const like = text ? `%${text.replace(/[\\%_]/g, "\\$&")}%` : "";
  const where = and(mine(actor), isSegment(f.segment) ? eq(contacts.segment, f.segment) : f.segment === "none" ? isNull(contacts.segment) : undefined, f.status ? eq(contacts.status, f.status as Contact["status"]) : undefined, f.owner === "none" ? isNull(contacts.ownerId) : isId(f.owner ?? "") ? eq(contacts.ownerId, f.owner!) : undefined,
    text ? or(ilike(contacts.name, like), ilike(contacts.company, like), ilike(contacts.email, like), ilike(contacts.community, like), digits.length >= 4 ? sql`${contacts.phoneKey} like ${`%${digits.slice(-9)}%`}` : undefined) : undefined);
  const page = Math.max(1, f.page ?? 1);
  const [rows, [{ n }]] = await Promise.all([
    db.select({ c: contacts, owner: users.name }).from(contacts).leftJoin(users, eq(users.id, contacts.ownerId)).where(where).orderBy(asc(contacts.name), asc(contacts.id)).limit(50).offset((page - 1) * 50),
    db.select({ n: count() }).from(contacts).where(where),
  ]);
  return { rows: rows.map((r) => ({ ...r.c, owner: r.owner })), total: n, page, pages: Math.max(1, Math.ceil(n / 50)) };
}
/** For each kind of customer: how many there are, and how far the calling is. */
export async function contactSums(actor: Actor) {
  desk(actor);
  const n = (where: ReturnType<typeof sql>) => sql<number>`(count(*) filter (where ${where}))::int`;
  return db.select({ segment: contacts.segment, all: sql<number>`count(*)::int`, free: n(sql`${contacts.ownerId} is null and ${contacts.status} in ('new','tried','later')`), fresh: n(sql`${contacts.status} = 'new'`), later: n(sql`${contacts.status} = 'later'`), leads: n(sql`${contacts.status} = 'lead'`), no: n(sql`${contacts.status} = 'no'`) }).from(contacts).where(mine(actor)).groupBy(contacts.segment).orderBy(sql`count(*) desc`);
}

// Campaigns -----------------------------------------------------------------------------------------------

export async function saveCampaign(actor: Actor, id: string | null, a: { name: string; segment: Segment; channel: (typeof campaigns.$inferSelect)["channel"]; costAed: number }) {
  need(actor, "manage_team");
  if (id) {
    const [row] = isId(id) ? await db.update(campaigns).set(a).where(and(eq(campaigns.id, id), eq(campaigns.studioId, actor.studioId))).returning({ id: campaigns.id }) : [];
    if (!row) fail("Campaign not found");
    return;
  }
  const [{ n }] = await db.select({ n: count() }).from(campaigns).where(eq(campaigns.studioId, actor.studioId));
  if (n >= 200) fail("That is a lot of campaigns. Change an old one instead.");
  await db.insert(campaigns).values({ ...a, studioId: actor.studioId, token: newToken(), createdById: actor.userId });
}
export async function switchCampaign(actor: Actor, id: string, active: boolean) {
  need(actor, "manage_team");
  if (isId(id)) await db.update(campaigns).set({ active }).where(and(eq(campaigns.id, id), eq(campaigns.studioId, actor.studioId)));
}

// The funnel ---------------------------------------------------------------------------------------------------

/** Leads that came in during this time, ready to count. Salespeople see their own. */
export async function funnelRows(actor: Actor, days: number) {
  desk(actor);
  const rows = await db.select().from(leads).where(and(eq(leads.studioId, actor.studioId), gte(leads.createdAt, new Date(Date.now() - days * 86_400_000)), can(actor.role, "view_all_leads") ? undefined : or(eq(leads.ownerId, actor.userId), eq(leads.createdById, actor.userId))));
  return rows.map((l) => ({ id: l.id, ownerId: l.ownerId, segment: segmentOf(l), channel: l.channel, campaignId: l.campaignId, stage: l.stage, lostStage: l.lostStage, lostReason: l.lostReason, wonValueAed: l.wonValueAed, budgetMaxAed: l.budgetMaxAed, createdAt: l.createdAt, closedAt: l.closedAt, firstContactAt: l.firstContactAt }));
}
export async function listCampaigns(actor: Actor) {
  need(actor, "manage_team");
  const [rows, all] = await Promise.all([db.select().from(campaigns).where(eq(campaigns.studioId, actor.studioId)).orderBy(desc(campaigns.active), desc(campaigns.createdAt)), db.select().from(leads).where(and(eq(leads.studioId, actor.studioId), sql`${leads.campaignId} is not null`))]);
  return rows.map((c) => {
    const f = funnelOf(all.filter((l) => l.campaignId === c.id).map((l) => ({ ...l, segment: c.segment })));
    return { ...c, leads: f.total, won: f.won, wonAed: f.wonAed, perLead: f.total && c.costAed ? Math.round(c.costAed / f.total) : null, perJob: f.won && c.costAed ? Math.round(c.costAed / f.won) : null };
  });
}

// Follow-up plans ------------------------------------------------------------------------------------------------

export const ownPlans = (studioId: string, tx: Tx | typeof db = db) => tx.select({ segment: followPlans.segment, steps: followPlans.steps }).from(followPlans).where(eq(followPlans.studioId, studioId));
export async function savePlan(actor: Actor, segment: Segment, steps: PlanStep[] | null) {
  need(actor, "manage_team");
  if (!steps) return void (await db.delete(followPlans).where(and(eq(followPlans.studioId, actor.studioId), eq(followPlans.segment, segment))));
  if (steps.length > MAX_STEPS) fail(`A plan can have ${MAX_STEPS} steps`);
  const sorted = [...steps].sort((a, b) => a.day - b.day);
  if (new Set(sorted.map((x) => x.day)).size !== sorted.length) fail("Two steps are on the same day");
  await db.insert(followPlans).values({ studioId: actor.studioId, segment, steps: sorted }).onConflictDoUpdate({ target: [followPlans.studioId, followPlans.segment], set: { steps: sorted } });
}

// Targets -----------------------------------------------------------------------------------------------------------

export type Target = { wonAed: number | null; talks: number | null; quotes: number | null };
const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
const monthEnds = (m: string) => { const [y, n] = m.split("-").map(Number); return `${n === 12 ? y + 1 : y}-${String(n === 12 ? 1 : n + 1).padStart(2, "0")}`; };
async function sellerOf(tx: Tx, actor: Actor, userId: string) {
  const [m] = isId(userId) ? await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, userId))) : [];
  if (!m || !SELLING_ROLES.includes(m.role)) fail("Only people who sell have a target");
}
const put = (tx: Tx, actor: Actor, userId: string, month: string, segment: Segment | "", t: Target) => tx.insert(salesTargets).values({ studioId: actor.studioId, userId, month, segment, ...t }).onConflictDoUpdate({ target: [salesTargets.studioId, salesTargets.userId, salesTargets.month, salesTargets.segment], set: t });
/** One person's month: the total, what it takes, and how it splits over kinds of customers. */
export async function saveTargets(actor: Actor, userId: string, month: string, total: Target, bySegment: Partial<Record<Segment, number>>) {
  need(actor, "manage_team");
  if (!isMonth(month)) fail("Choose a month");
  const parts = Object.entries(bySegment).filter(([s, v]) => isSegment(s) && v) as [Segment, number][];
  const sum = parts.reduce((s, [, v]) => s + v, 0);
  if (total.wonAed != null && sum > total.wonAed) fail(`The kinds of customers add up to AED ${sum.toLocaleString("en-US")}, more than the total`);
  await db.transaction(async (tx) => {
    await sellerOf(tx, actor, userId);
    await tx.delete(salesTargets).where(and(eq(salesTargets.studioId, actor.studioId), eq(salesTargets.userId, userId), eq(salesTargets.month, month)));
    await put(tx, actor, userId, month, "", { ...total, wonAed: total.wonAed ?? (sum || null) });
    for (const [s, v] of parts) await put(tx, actor, userId, month, s, { wonAed: v, talks: null, quotes: null });
    await notify(tx, actor.studioId, [userId], actor.userId, { title: `Your target for ${monthName(month)} is set`, detail: total.wonAed ? `AED ${total.wonAed.toLocaleString("en-US")}` : undefined, href: "/team/results" });
  });
}
/** Splits the studio's goal over the team, evenly or by what each won in the last six months, with the quotations and calls it takes. */
export async function shareTeamTarget(actor: Actor, month: string, totalAed: number, how: "even" | "won") {
  need(actor, "manage_team");
  if (!isMonth(month)) fail("Choose a month");
  const rows = await funnelRows(actor, 365);
  return db.transaction(async (tx) => {
    const people = await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.role, "salesperson"))).orderBy(asc(memberships.createdAt));
    if (!people.length) fail("Invite a salesperson first");
    const half = Date.now() - 182 * 86_400_000;
    const won = people.map((p) => rows.filter((r) => r.ownerId === p.id && r.stage === "won" && r.closedAt && r.closedAt.getTime() > half).reduce((s, r) => s + (r.wonValueAed ?? 0), 0));
    // Someone new still gets a share: half of what the average person won.
    const floor = won.reduce((s, w) => s + w, 0) / people.length / 2;
    const parts = shareTarget(totalAed, how === "won" ? won.map((w) => Math.max(w, floor)) : people.map(() => 1));
    const all = funnelOf(rows);
    for (const [n, p] of people.entries()) {
      const it = needFor(parts[n], all);
      await put(tx, actor, p.id, month, "", { wonAed: parts[n], quotes: it.quotes, talks: it.leads * 4 });
      await notify(tx, actor.studioId, [p.id], actor.userId, { title: `Your target for ${monthName(month)} is set`, detail: `AED ${parts[n].toLocaleString("en-US")}`, href: "/team/results" });
    }
    return people.length;
  });
}
export const monthName = (m: string) => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
/** Targets of a month with what is won so far in each kind of customer. */
export async function targetsOf(studioId: string, month: string, userIds: string[]) {
  if (!userIds.length || !isMonth(month)) return new Map<string, { total: Target | null; parts: { segment: Segment; wonAed: number; doneAed: number }[]; calls: number; toCall: number }>();
  const [from, to] = [new Date(`${month}-01T00:00:00+04:00`), new Date(`${monthEnds(month)}-01T00:00:00+04:00`)];
  const [rows, won, calls, due] = await Promise.all([
    db.select().from(salesTargets).where(and(eq(salesTargets.studioId, studioId), eq(salesTargets.month, month), inArray(salesTargets.userId, userIds))),
    db.select().from(leads).where(and(eq(leads.studioId, studioId), eq(leads.stage, "won"), gte(leads.closedAt, from), lt(leads.closedAt, to), inArray(leads.ownerId, userIds))),
    db.select({ id: contactCalls.userId, n: count() }).from(contactCalls).where(and(eq(contactCalls.studioId, studioId), gte(contactCalls.createdAt, from), lt(contactCalls.createdAt, to), inArray(contactCalls.userId, userIds))).groupBy(contactCalls.userId),
    db.select({ id: contacts.ownerId, n: count() }).from(contacts).where(and(eq(contacts.studioId, studioId), inArray(contacts.ownerId, userIds), inArray(contacts.status, OPEN), or(isNull(contacts.nextOn), lte(contacts.nextOn, today())))).groupBy(contacts.ownerId),
  ]);
  return new Map(userIds.map((id) => {
    const own = rows.filter((r) => r.userId === id);
    const total = own.find((r) => r.segment === "");
    return [id, {
      total: total ? { wonAed: total.wonAed, talks: total.talks, quotes: total.quotes } : null, calls: calls.find((c) => c.id === id)?.n ?? 0, toCall: due.find((c) => c.id === id)?.n ?? 0,
      parts: own.flatMap((r) => (isSegment(r.segment) && r.wonAed ? [{ segment: r.segment, wonAed: r.wonAed, doneAed: won.filter((w) => w.ownerId === id && segmentOf(w) === r.segment).reduce((s, w) => s + (w.wonValueAed ?? 0), 0) }] : [])).sort((a, b) => b.wonAed - a.wonAed),
    }] as const;
  }));
}
export const activeCampaigns = (studioId: string) => db.select({ id: campaigns.id, name: campaigns.name }).from(campaigns).where(and(eq(campaigns.studioId, studioId), ne(campaigns.active, false)));
