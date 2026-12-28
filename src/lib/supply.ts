/**
 * Follows an order from the approval to the goods on site: what has to happen by which day,
 * what can go wrong, and what to say to the supplier now. No database, so it can be unit-tested.
 */
import type { PoProgress, PoStatus, SupplyKind } from "@/db/schema";
import { hasSize, makeOf } from "./made-to-order";
import { workDay } from "./logistics";
import { PROGRESS_STEPS, addDays, daysBetween } from "./procurement";
import { ENGLISH, type Tongue } from "./say";

export type SupplyOrder = {
  id: string; number: string; status: PoStatus; progress: PoProgress; supplier: string; phone: string | null;
  approvedOn: string | null; sentOn: string | null;
  /** The day the studio ordered for, the day they promise, and the day the site needs it. */
  expectedOn: string | null; promisedOn: string | null; neededOn: string | null;
  /** How often their date moved to a later one. */
  moved: number;
  /** The studio fetches it. */
  collect: boolean; address: string | null; siteContact: boolean;
  /** An advance was agreed; is it paid? */
  advancePct: number; advancePaid: boolean; /** Their bill for it is here, so there is nothing to ask for. */ advanceBilled: boolean;
  /** The truck that fetches it, once there is one. */
  truck: { day: string; known: boolean; /** Agreed for loading. */ time?: string | null } | null;
  /** The gate pass for a supplier who brings it. */
  pass: { approved: boolean; driver: boolean } | null;
  part: boolean; licenceExpiry: string | null; score: number | null;
  /** The last day anything was heard from them about this order. */
  heardOn: string | null;
  /** Messages about it that got no answer. */
  unanswered: number;
  /** The day before was confirmed with them, by message or on the phone. */
  sureFor: string | null;
  /** Everything on it comes off a shelf, so nothing is being made. */
  ready?: boolean;
};
export const dueOf = (o: Pick<SupplyOrder, "promisedOn" | "expectedOn">) => o.promisedOn ?? o.expectedOn;

export type StepKey = "approved" | "sent" | "confirmed" | "advance" | "started" | "ready" | "truck" | "pass" | "sure" | "arrived";
export const STEP_LABEL: Record<StepKey, string> = { approved: "Approved", sent: "Sent", confirmed: "Confirmed", advance: "Advance paid", started: "In the making", ready: "Ready", truck: "Truck and driver", pass: "Gate pass", sure: "Date checked", arrived: "On site" };
export type Step = { key: StepKey; state: "done" | "now" | "late" | "ahead"; by: string | null };

const at = (p: PoProgress) => PROGRESS_STEPS.indexOf(p);
const MOVING = at("ready");
/** Every step an order has to go through. What doesn't apply to it is left out. */
export function stepsOf(o: SupplyOrder, now: string): Step[] {
  const due = dueOf(o);
  const sent = o.sentOn, half = !o.ready && sent && due && daysBetween(sent, due) >= 8 ? addDays(sent, Math.floor(daysBetween(sent, due) / 2)) : null;
  const before = (n: number) => (due ? addDays(due, -n) : null);
  const live = o.status === "sent" || o.status === "acknowledged";
  const rows: ([StepKey, boolean, string | null] | false)[] = [
    ["approved", !!o.approvedOn || live, null],
    ["sent", live, o.approvedOn && addDays(o.approvedOn, 1)],
    ["confirmed", o.status === "acknowledged", sent && addDays(sent, 1)],
    o.advancePct > 0 && ["advance", o.advancePaid, sent && addDays(sent, 3)],
    !!half && ["started", at(o.progress) >= at("in_production"), half],
    ["ready", at(o.progress) >= MOVING, before(2)],
    o.collect && ["truck", !!o.truck?.known, before(1)],
    !o.collect && !!o.pass && ["pass", o.pass.approved, before(1)],
    ["sure", at(o.progress) >= at("shipped") && o.progress !== "customs" || o.sureFor === due && !!due, before(1)],
    ["arrived", false, due],
  ];
  let open = false;
  const all = rows.filter((r) => !!r);
  // No step has longer than the ones after it.
  for (let n = all.length - 2; n >= 0; n--) { const after = all[n + 1][2]; if (after && (!all[n][2] || all[n][2]! > after)) all[n][2] = after; }
  return all.map(([key, done, by]) => {
    const state = done ? "done" : by && by < now ? "late" : open ? "ahead" : "now";
    if (!done) open = true;
    return { key, state, by };
  });
}

export type Risk = { key: string; high: boolean; say: string; /** What to do about it. */ act: string };
/** Everything that could keep this order from arriving, worst first. */
export function risksOf(o: SupplyOrder, now: string, { t, day }: Pick<Tongue, "t" | "day"> = ENGLISH): Risk[] {
  const due = dueOf(o), out: Risk[] = [];
  const add = (key: string, high: boolean, say: string, act: string) => out.push({ key, high, say, act: t(act) });
  const left = due ? daysBetween(now, due) : null;
  const waits = o.sentOn && o.status === "sent" ? daysBetween(o.sentOn, now) : 0;
  if (due && due < now) add("late", true, t("It should have arrived on {day}", { day: day(due) }), "Get a new date today. If there is none, ask another supplier.");
  if (due && o.neededOn && due > o.neededOn) add("after", true, t("It comes on {day}, but the site needs it on {need}", { day: day(due), need: day(o.neededOn) }), "Ask for an earlier date, or for a first part of it.");
  else if (due && o.neededOn && due >= now && daysBetween(due, o.neededOn) < 2) add("tight", false, t("There is no spare day before the site needs it"), "Check the date with them every few days.");
  if (!due) add("nodate", true, t("Nobody has said when it comes"), "Ask for a delivery date.");
  if (o.status === "approved" && o.approvedOn && daysBetween(o.approvedOn, now) >= 1) add("unsent", true, t("Approved, but the supplier doesn't have it yet"), "Send it to them now.");
  if (o.status === "sent" && waits < 2 && left != null && left >= 0 && left <= 2) add("unconfirmed", true, t("Due on {day}, and they haven't confirmed it", { day: day(due) }), "Call them. An order nobody confirmed is not being made.");
  if (o.unanswered >= 2) add("quiet", left != null && left <= 3, t("They haven't answered {n} messages", { n: o.unanswered }), "Call them today.");
  if (waits >= 2) add("unconfirmed", waits >= 4 || (left != null && left <= 7), t("Sent {n} days ago and not confirmed", { n: waits }), "Call them. An order nobody confirmed is not being made.");
  if (o.advancePct > 0 && !o.advancePaid && o.sentOn && daysBetween(o.sentOn, now) >= 3) add("advance", true, t("The {n}% advance isn't paid, so they may not have started", { n: o.advancePct }), o.advanceBilled ? "Their bill is here. Pay it, or they won't start." : "Ask for their bill for the advance, and pay it.");
  if (!o.phone) add("nophone", false, t("There is no phone number for them"), "Add it on the supplier's page.");
  if (!o.collect && !o.address) add("noaddress", left != null && left <= 7, t("The order has no delivery address"), "Write the address on the job, and send it to them.");
  if (!o.collect && !o.siteContact) add("nocontact", false, t("Nobody is named to take it in on site"), "Add a contact and a number on the job.");
  if (o.moved >= 2) add("moved", true, t("They have moved the date {n} times", { n: o.moved }), "Keep a second supplier ready.");
  if (o.score != null && o.score < 60) add("record", false, t("Their record with you is {n} of 100", { n: o.score }), "Ask for a photo of the goods before the day.");
  if (o.licenceExpiry && due && o.licenceExpiry < due) add("licence", false, t("Their trade licence ends on {day}", { day: day(o.licenceExpiry) }), "Ask for the new licence.");
  if (due && due >= now && !workDay(due)) add("sunday", false, t("It comes on a Sunday, when many sites are closed"), "Check that somebody is there, or choose another day.");
  if (left != null && left >= 0 && left <= 2 && o.collect && !o.truck?.known) add("truck", true, t("No truck and driver for the collection yet"), "Set them under Trips and gates.");
  if (left != null && left >= 0 && left <= 2 && o.pass && !o.pass.approved) add("pass", true, t("The gate pass isn't approved yet"), "Without it the truck is turned away. Call the gate.");
  if (left != null && left > 2 && o.status === "acknowledged" && o.heardOn && daysBetween(o.heardOn, now) >= 10) add("silent", false, t("Nothing heard from them for {n} days", { n: daysBetween(o.heardOn, now) }), "Ask how far it is.");
  if (o.part) add("part", false, t("Only a part of it has arrived"), "Ask when the rest comes.");
  return out.sort((a, b) => Number(b.high) - Number(a.high));
}
export type Safety = "safe" | "watch" | "risk";
export const safetyOf = (risks: Risk[]): Safety => (risks.some((r) => r.high) ? "risk" : risks.length ? "watch" : "safe");
export const SAFETY_LABEL: Record<Safety, string> = { safe: "Safe", watch: "Keep an eye on it", risk: "At risk" };

/** One thing to say. `n` is how often it has been said before. From the third time on somebody calls. */
export type Say = { key: string; kind: SupplyKind; way: "write" | "call"; n: number };
/** What was said already: the last time for each subject, "confirm:<order>". */
export type Said = ReadonlyMap<string, { n: number; on: string }>;
const CALL_FROM = 2;
export type Person = { id: string | null; name: string | null; phone: string | null; trades: string[]; lang: "en" | "ar"; whatsapp: boolean; awayUntil: string | null };
/**
 * Whom to write to at a supplier with several salespeople. Whoever answered about this last keeps it;
 * then those who sell this kind of thing, those who sell everything, and the rest. The reminder goes to
 * the next one who may know, and the call goes back to the first.
 */
export function personFor(people: Person[], trades: string[], n: number, answered: string | null | undefined, now: string): Person | null {
  const able = people.filter((p) => p.phone && !(p.awayUntil && p.awayUntil >= now));
  const rank = (p: Person) => (answered !== undefined && p.id === answered ? 0 : p.trades.some((t) => trades.includes(t)) ? 1 : p.trades.length ? 3 : 2);
  const order = able.map((p, i) => ({ p, i, r: rank(p) })).sort((a, b) => a.r - b.r || a.i - b.i);
  if (!order.length) return people[0] ?? null;
  // Somebody who sells other things is only asked when there is nobody better.
  const fit = order.filter((x) => x.r < 3), use = fit.length ? fit : order;
  return (n === 1 && use[1] ? use[1] : use[0]).p;
}

/** Nothing while an answer can still be expected. */
function next(kind: SupplyKind, about: string, said: Said, now: string, patience = 1): Say | null {
  const last = said.get(`${kind}:${about}`);
  if (last && daysBetween(last.on, now) < patience) return null;
  const n = last ? last.n + 1 : 0;
  return { key: `${kind}:${about}:${n}`, kind, way: n >= CALL_FROM ? "call" : "write", n };
}

/** What to say about an order today. One thing at a time, the most pressing: nobody answers four messages. */
export function sayAbout(o: SupplyOrder, now: string, said: Said = new Map()): Say | null {
  const id = o.id, due = dueOf(o);
  if (o.status === "approved") return next("confirm", id, said, now);
  if (o.status !== "sent" && o.status !== "acknowledged") return null;
  if (due && due < now) return next("late", `${id}:${due}`, said, now);
  // An order that was sent another way has had its first hello.
  if (o.status === "sent") return next("confirm", id, said.has(`confirm:${id}`) ? said : new Map([[`confirm:${id}`, { n: 0, on: o.sentOn ?? now }]]), now);
  const day = due ? daysBetween(now, due) : null;
  // They have to know when our truck stands at their door, and hear it again when that changes.
  if (o.collect && o.truck?.time && o.truck.day >= now) {
    const about = `pickup:${id}:${o.truck.day}T${o.truck.time.replace(":", "")}`;
    if (!said.has(about)) { const changed = [...said.keys()].some((k) => k.startsWith(`pickup:${id}:`)); return { key: `${about}:${changed ? 1 : 0}`, kind: "pickup", way: "write", n: 0 }; }
  }
  if (due && day! <= 1 && o.sureFor !== due && !(at(o.progress) >= at("shipped") && o.progress !== "customs")) return next("tomorrow", `${id}:${due}`, said, now);
  if (due && !o.collect && o.pass && !o.pass.driver && day! <= 4) return next("driver", `${id}:${due}`, said, now);
  if (due && day! <= 3 && at(o.progress) < MOVING) return next("ready", `${id}:${due}`, said, now);
  if (o.advancePct > 0 && !o.advanceBilled && o.sentOn && daysBetween(o.sentOn, now) >= 1) return next("advance", id, said, now, 2);
  const half = stepsOf(o, now).find((s) => s.key === "started");
  if (half && half.state !== "done" && half.by && half.by <= now) return next("halfway", id, said, now, 2);
  // A long order is asked about every two weeks.
  if (!o.ready && day != null && day > 3 && o.heardOn && daysBetween(o.heardOn, now) >= 14) return next("halfway", `${id}:${o.heardOn}`, said, now, 2);
  return null;
}

/** Is somebody still waiting for the answer to this? `key` is the message's own, with the day it was about. */
export function stillAsks(o: SupplyOrder, kind: SupplyKind, key: string): boolean {
  const due = dueOf(o), sameDay = !!due && key.includes(`:${due}:`);
  if (kind === "confirm") return o.status === "approved" || o.status === "sent";
  if (kind === "advance") return !o.advanceBilled;
  if (kind === "driver") return !!o.pass && !o.pass.driver && sameDay;
  if (kind === "ready") return at(o.progress) < MOVING && sameDay;
  if (kind === "pickup") return !!o.truck?.time && key.includes(`:${o.truck.day}T${o.truck.time.replace(":", "")}:`);
  if (kind === "tomorrow") return o.sureFor !== due && sameDay;
  return kind === "late" ? sameDay : true;
}

export type SupplyQuote = { id: string; status: "invited" | "quoted" | "declined"; closesOn: string; /** Which time a better price or other terms were asked for, when that is still open. */ better: number | null };
/** Suppliers need two days to work out a price, unless the request closes. */
export function sayAboutQuote(q: SupplyQuote, now: string, said: Said = new Map()): Say | null {
  if (q.closesOn < now) return null;
  const patience = q.closesOn <= addDays(now, 1) ? 1 : 2;
  if (q.better != null) return next("better", `${q.id}:${q.better}`, said, now, patience);
  return q.status === "invited" ? next("price", q.id, said, now, patience) : null;
}

/** What a supplier is asked about their own list, one thing at a time: a client's question first, then papers, then the whole list. */
export type ListWant = { supplierId: string; kind: "ask" | "papers" | "list"; since: string };
export function sayAboutList(w: ListWant, now: string, said: Said = new Map()): Say | null {
  const s = next(w.kind, `${w.supplierId}:${w.since}`, said, now, w.kind === "ask" ? 1 : w.kind === "papers" ? 3 : 7);
  // Nobody has to phone about a whole list. After two messages it shows as old, and that is all.
  return s && w.kind === "list" && s.n >= CALL_FROM ? null : s;
}

// Before there is an order ---------------------------------------------------------------------------------

export type Gap = { key: string; high: boolean; say: string; act: string; href: string; n: number };
type Wanted = { id: string; leadId: string; name: string; spec?: string | null; trade: string; toOrder: number; requiredOn: string | null; budgetRateFils: number | null; stage: string; orderByDay: string | null };
/** What is missing before things can be ordered at all: the holes nobody sees until it is too late. */
export function gapsOf(items: Wanted[], sources: { trades: string[]; status: string; licenceExpired: boolean; phone: string | null }[], now: string, { t }: Pick<Tongue, "t"> = ENGLISH): Gap[] {
  const open = items.filter((i) => i.toOrder > 0);
  const able = (trade: string) => sources.filter((s) => s.status === "active" && !s.licenceExpired && s.trades.includes(trade)).length;
  const out: Gap[] = [];
  const add = (key: string, high: boolean, rows: Wanted[], one: string, many: string, act: string, href: string) => { if (rows.length) out.push({ key, high, n: rows.length, say: rows.length === 1 ? t(one, { name: rows[0].name }) : t(many, { n: rows.length }), act: t(act), href }); };
  const job = (rows: Wanted[]) => `/procurement/projects/${rows[0]?.leadId ?? ""}`;
  const late = open.filter((i) => i.orderByDay && i.orderByDay < now), noDay = open.filter((i) => !i.requiredOn), none = open.filter((i) => !able(i.trade)), single = open.filter((i) => able(i.trade) === 1), rate = open.filter((i) => i.budgetRateFils == null);
  add("late", true, late, "{name} should have been ordered already", "{n} things should have been ordered already", "Order them now, or ask for a faster delivery.", job(late));
  add("nobody", true, none, "Nobody on your list supplies {name}", "Nobody on your list supplies {n} of the things you need", "Add a supplier for that trade.", "/procurement/suppliers/new");
  add("noday", true, noDay, "{name} has no date, so it is never asked for", "{n} things have no date, so they are never asked for", "Write the day the site needs them.", job(noDay));
  const bare = open.filter((i) => makeOf(i) === "custom" && !hasSize(i));
  add("nosize", true, bare, "{name} is made to measure, but no size is written", "{n} things are made to measure, but no size is written", "Measure on site and add the size, or the quotes can't be compared.", job(bare));
  add("single", false, single, "Only one supplier can bring {name}", "Only one supplier can bring {n} of the things you need", "Find a second one, before the first lets you down.", "/procurement/suppliers");
  add("norate", false, rate, "{name} has no budget, so a high price won't be noticed", "{n} things have no budget, so a high price won't be noticed", "Write what they may cost.", job(rate));
  return out;
}

// Payment terms ----------------------------------------------------------------------------------------------

/** "Net 30 days" is 30, "cash" and "100% advance" are 0, "PDC 60 days" is 60. Null when nobody can tell. */
export function creditDays(terms: string | null | undefined): number | null {
  const v = (terms ?? "").toLowerCase();
  if (!v.trim()) return null;
  const days = [...v.matchAll(/(\d{1,3})\s*-?\s*(?:days?|يوم)/g)].map((m) => Number(m[1])).filter((n) => n <= 365);
  if (days.length) return Math.max(...days);
  const net = v.match(/\bnet\s*(\d{1,3})\b/);
  if (net) return Number(net[1]);
  return /\b(cash|cod|cbd|advance|on delivery|before delivery|upfront|immediate)\b|100\s*%/.test(v) ? 0 : null;
}
/** Under this it isn't worth the asking. */
const TERMS_WORTH_FILS = 200_000;
/** Longer time to pay, when they gave it before or somebody else gives it now. Never more than they can explain. */
export function termsGoal(q: { supplier: string; terms: string | null; netFils: number }, before: number | null, others: { supplier: string; terms: string | null }[]): { days: number; now: number; why: "before" | "other" | "usual"; who: string | null } | null {
  const now = creditDays(q.terms);
  if (now == null || q.netFils < TERMS_WORTH_FILS) return null;
  const best = others.map((o) => ({ ...o, days: creditDays(o.terms) ?? 0 })).sort((a, b) => b.days - a.days)[0];
  const goal = before && before > now ? { days: before, why: "before" as const, who: null } : best && best.days > now ? { days: best.days, why: "other" as const, who: best.supplier } : now < 30 ? { days: 30, why: "usual" as const, who: null } : null;
  if (!goal) return null;
  // Nobody goes from cash to 90 days in one step.
  const days = Math.min(goal.days, now + 30);
  return days - now >= 7 ? { ...goal, days, now } : null;
}
