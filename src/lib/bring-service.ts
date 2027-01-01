import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clientPayments, clients, leads, memberships, milestones, studios, suppliers, users, type Lead } from "@/db/schema";
import { make, onStage, onWon, pick } from "./automation-service";
import { DOES, readTerms, splitByShare } from "./automations";
import { phoneKey } from "./contacts";
import { MOST_ROWS, type Enquiry, type Job, type Vendor } from "./bring";
import { defaultPlan, jobHealth } from "./execution";
import { addLead } from "./lead-service";
import { SELLING_ROLES, PROJECT_TYPE_LABEL, scoreLead } from "./leads";
import { addDays, daysBetween, plural, today } from "./procurement";
import { fail, need, newToken, record, type Actor, type Tx } from "./procurement-service";
import { notify } from "./studio-service";

/** Puts a firm's own Excel lists into Fitwise, so that the usual follow-ups start by themselves. What is there already is left alone. */
export type Done = { added: number; known: number; skipped: { who: string; why: string }[] };

const one = (tx: Tx, a: Actor) => tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`bring:${a.studioId}`}))`);
const same = (name: string, title: string) => `${name}|${title}`.toLowerCase().replace(/\s+/g, " ").trim();
const known = async (tx: Tx, studioId: string) => new Set((await tx.select({ name: clients.name, company: clients.company, title: leads.title }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(eq(leads.studioId, studioId))).flatMap((r) => [same(r.name, r.title), ...(r.company ? [same(r.company, r.title)] : [])]));
/** A name in the list that fits exactly one person who sells. */
async function sellers(tx: Tx, studioId: string) {
  const all = await tx.select({ id: users.id, name: users.name }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, SELLING_ROLES)));
  return (said: string | null) => {
    const t = said?.toLowerCase().trim();
    if (!t) return null;
    const whole = all.filter((p) => p.name.toLowerCase() === t), first = all.filter((p) => p.name.toLowerCase().split(" ")[0] === t.split(" ")[0]);
    return (whole.length === 1 ? whole : first.length === 1 ? first : [])[0]?.id ?? null;
  };
}
const past = () => addDays(`${today().slice(0, 7)}-01`, -1);
const noon = (day: string) => new Date(`${day}T12:00:00+04:00`);
const few = <T,>(items: T[]) => { if (!items.length) fail("There is nothing to bring in"); if (items.length > MOST_ROWS) fail(`Bring in up to ${MOST_ROWS} rows at a time`); };

export async function bringEnquiries(actor: Actor, items: Enquiry[]): Promise<Done> {
  need(actor, "manage_team");
  few(items);
  return db.transaction(async (tx) => {
    await one(tx, actor);
    const have = await known(tx, actor.studioId), who = await sellers(tx, actor.studioId), D = today();
    const phones = new Set((await tx.select({ phone: clients.phone, title: leads.title }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(eq(leads.studioId, actor.studioId))).map((r) => `${phoneKey(r.phone)}|${r.title.toLowerCase()}`));
    const theirs = new Map<string, number>(), out: Done = { added: 0, known: 0, skipped: [] };
    for (const e of items) {
      const title = e.title ?? `${e.name}, ${PROJECT_TYPE_LABEL[e.type].toLowerCase()}`, key = same(e.name, title), byPhone = phoneKey(e.phone) && `${phoneKey(e.phone)}|${title.toLowerCase()}`;
      if (have.has(key) || (byPhone && phones.has(byPhone))) { out.known++; continue; }
      have.add(key);
      const on = e.on && e.on <= D ? e.on : null, lost = e.stage === "lost";
      const lead = await addLead(tx, actor.studioId, {
        title, projectType: e.type, segment: null, scope: "full_fit_out", community: e.place, building: null, areaSqft: e.areaSqft, budgetMinAed: null, budgetMaxAed: e.budgetAed, timelineWeeks: null, notes: e.note, source: "self", channel: e.channel, partnerUserId: null,
        client: { name: e.name, company: e.company, phone: e.phone, email: e.email },
      }, { userId: actor.userId, ownerId: who(e.owner), log: "Brought in from Excel" });
      if (lead.ownerId && !lost) theirs.set(lead.ownerId, (theirs.get(lead.ownerId) ?? 0) + 1);
      await tx.update(leads).set({
        stage: e.stage, ...(on && { createdAt: noon(on) }), ...(e.stage !== "new" && { firstContactAt: on ? noon(on) : new Date() }),
        // Lost before Fitwise, so it doesn't count as lost this month.
        ...(lost && { lostReason: "Other", closedAt: noon(on ?? past()), stageAt: noon(on ?? past()) }),
      }).where(eq(leads.id, lead.id));
      if (e.stage !== "new" && !lost) await onStage(tx, { ...lead, stage: e.stage }, e.stage);
      out.added++;
    }
    for (const [id, n] of theirs) await notify(tx, actor.studioId, [id], actor.userId, { title: `${plural(n, "enquiry", "enquiries")} from Excel ${n === 1 ? "is" : "are"} yours`, detail: "Open your leads to see the next step of each", href: "/leads" });
    return out;
  });
}

/** What is still to come, by the studio's usual stages: what came in already counts for the first ones. */
export function stagesLeft(netFils: number, receivedFils: number, terms: string | null, from: string, finish: string) {
  const parts = readTerms(terms), nets = splitByShare(netFils, parts.map((p) => p.pct));
  let got = receivedFils;
  const open = parts.flatMap((p, n) => { const off = Math.min(got, nets[n]); got -= off; return nets[n] > off ? [{ name: p.name, netFils: nets[n] - off }] : []; });
  const first = addDays(from, 7), last = finish > first ? finish : first, days = daysBetween(first, last);
  return open.map((p, n) => ({ ...p, dueOn: open.length === 1 ? last : addDays(first, Math.round((days * n) / (open.length - 1))) }));
}
/** Spreads what is done over the steps, the first ones first. */
export function planOf(start: string, finish: string, progress: number) {
  const steps = defaultPlan(start, Math.max(7, daysBetween(start, finish) + 1) / 7), long = steps.map((s) => daysBetween(s.startOn, s.dueOn) + 1);
  let left = (long.reduce((a, b) => a + b, 0) * progress) / 100;
  return steps.map((s, n) => { const on = Math.min(left, long[n]); left -= on; return { ...s, progress: progress === 100 ? 100 : Math.min(100, Math.round((on / long[n]) * 100)) }; });
}

export async function bringJobs(actor: Actor, items: Job[], withVat: boolean): Promise<Done> {
  need(actor, "manage_team");
  need(actor, "manage_money");
  few(items);
  return db.transaction(async (tx) => {
    await one(tx, actor);
    const [studio] = await tx.select().from(studios).where(eq(studios.id, actor.studioId));
    const have = await known(tx, actor.studioId), who = await sellers(tx, actor.studioId), D = today(), vat = studio.trn ? 5 : 0;
    const out: Done = { added: 0, known: 0, skipped: [] }, net = (gross: number) => Math.round((gross * 100) / (100 + vat));
    let open = 0;
    for (const j of items) {
      if (have.has(same(j.name, j.title))) { out.known++; continue; }
      // The contract is kept in whole dirhams.
      const worth = Math.round((withVat ? net(j.valueFils) : j.valueFils) / 100) * 100, gross = worth + Math.round((worth * vat) / 100);
      if (j.receivedFils > gross + 100) { out.skipped.push({ who: j.title, why: "more was received than the contract is worth" }); continue; }
      have.add(same(j.name, j.title));
      const got = Math.min(worth, net(j.receivedFils)), weeks = 12;
      const start = j.start ?? (j.finish ? addDays(j.finish, -weeks * 7) : D), finish = j.finish ?? addDays(start, weeks * 7);
      const won = start < D ? start : j.start ? D : past();
      const [client] = await tx.insert(clients).values({ studioId: actor.studioId, name: j.name, phone: j.phone, email: j.email }).returning({ id: clients.id });
      const base = { projectType: j.type, scope: "full_fit_out" as const, community: j.place, areaSqft: null, budgetMinAed: null, budgetMaxAed: null, timelineWeeks: Math.max(1, Math.round(daysBetween(start, finish) / 7)), notes: null };
      const [lead]: Lead[] = await tx.insert(leads).values({
        ...base, studioId: actor.studioId, clientId: client.id, title: j.title, channel: "other", stage: "won", stageAt: noon(won), closedAt: noon(won), createdAt: noon(won), firstContactAt: noon(won), assignedAt: noon(won),
        wonValueAed: worth / 100, ownerId: who(j.owner), createdById: actor.userId, score: scoreLead({ ...base, source: "self", channel: "other", partnerUserId: null, hasPhone: !!j.phone, hasEmail: !!j.email } as Parameters<typeof scoreLead>[0]).score,
        ...(j.done && { handedOverAt: noon(finish < D ? finish : D), handedOverBy: "Before Fitwise" }),
      }).returning();
      await tx.insert(activities).values({ studioId: actor.studioId, leadId: lead.id, userId: actor.userId, type: "system", body: `Brought in from Excel${j.progress == null ? ". The list had no progress, so the programme starts as planned. Correct it if the site is behind" : ""}` });
      // Without a share of the work, it stands where its dates say.
      const blank = planOf(start, finish, 0).map((s) => ({ ...s, blocker: null }));
      await tx.insert(milestones).values(planOf(start, finish, j.progress ?? Math.min(99, jobHealth(blank, D)?.planned ?? 0)).map((s) => ({ ...s, studioId: actor.studioId, leadId: lead.id })));
      const tax = (n: number) => Math.round((n * vat) / 100);
      const rows = [
        ...(got > 0 ? [{ name: "Received before Fitwise", netFils: got, vatFils: Math.min(tax(got), Math.max(0, j.receivedFils - got)), dueOn: won < past() ? won : past(), paidOn: won < past() ? won : past(), paymentRef: "From your Excel list" }] : []),
        ...stagesLeft(worth, got, studio.paymentTerms, D, finish).map((s) => ({ ...s, vatFils: tax(s.netFils), paidOn: null, paymentRef: null })),
      ];
      if (rows.length) await tx.insert(clientPayments).values(rows.map((r, position) => ({ ...r, position, studioId: actor.studioId, leadId: lead.id, token: newToken() })));
      await record(tx, actor, { leadId: lead.id }, "Brought in from Excel");
      // Only a job that is still to begin gets the kick-off list.
      if (!j.done && !j.progress && j.start && j.start >= D) await onWon(tx, lead, { netFils: worth, vatPct: vat, terms: studio.paymentTerms, extra: null });
      if (!j.done) open++;
      out.added++;
    }
    if (open) await make(tx, actor.studioId, { key: `bring:budgets:${D}`, to: await pick(tx, actor.studioId, DOES.buy), title: `Set the buying budget of ${open === 1 ? "the job" : `the ${open} jobs`} brought in from Excel`, note: "Fitwise can then warn you before a job loses money.", due: addDays(D, 3), leadId: null });
    return out;
  });
}

export async function bringSuppliers(actor: Actor, items: Vendor[]): Promise<Done> {
  need(actor, "manage_procurement");
  few(items);
  return db.transaction(async (tx) => {
    await one(tx, actor);
    const made = await tx.insert(suppliers).values(items.map((v) => ({ ...v, trades: v.trades, studioId: actor.studioId }))).onConflictDoNothing().returning({ id: suppliers.id });
    if (made.length) await record(tx, actor, {}, `Brought in ${plural(made.length, "supplier")} from Excel`);
    return { added: made.length, known: items.length - made.length, skipped: [] };
  });
}
