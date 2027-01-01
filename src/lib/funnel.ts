/** How each kind of customer is won: the questions to ask, the follow-ups, and where leads are lost. No database, so it can be unit-tested. */
import type { LeadStage, ProjectType } from "@/db/schema";
import type { MessageKey } from "./messages";
import { SEGMENTS, type Segment } from "./segments";

// Questions ---------------------------------------------------------------------------------

export type Question = { key: string; ask: string; options: string[] };
const q = (key: string, ask: string, ...options: string[]): Question => ({ key, ask, options });
const DECIDES = q("decides", "Who decides?", "Only me", "My family and I", "A manager or a board");
const HOME = q("moved", "Do you live there now?", "Yes", "Not yet, it's empty", "It's being built");
const PAPERS = q("lease", "Is the lease signed?", "Yes", "Nearly", "Still looking");
/** What decides whether this job can be won, asked once. */
export const QUESTIONS: Record<Segment, Question[]> = {
  luxury_villa: [HOME, q("designer", "Do you have an architect or designer?", "No", "Yes, for drawings", "Yes, for everything"), DECIDES],
  family_home: [HOME, q("children", "Are there young children?", "Yes", "No"), DECIDES],
  apartment: [HOME, q("rules", "Do you have the building's fit-out rules?", "Yes", "No"), DECIDES],
  rental: [q("units", "How many units?", "1", "2 to 5", "More than 5"), q("guest", "When does the first guest arrive?", "This month", "In 1 to 3 months", "No date yet")],
  small_office: [PAPERS, q("people", "How many people?", "Up to 10", "11 to 30", "More than 30"), DECIDES],
  corporate: [PAPERS, q("tender", "How will you choose?", "We talk to one studio", "Three quotations", "A tender"), DECIDES],
  shop: [PAPERS, q("mall", "Where is it?", "In a mall", "On a street", "In a building"), q("opening", "When must it open?", "Within 2 months", "In 2 to 4 months", "Later")],
  restaurant: [PAPERS, q("duct", "Is there a kitchen extraction duct?", "Yes", "No", "I don't know"), q("opening", "When must it open?", "Within 3 months", "In 3 to 6 months", "Later")],
  hotel: [q("keys", "How many rooms?", "Up to 30", "31 to 100", "More than 100"), q("open", "Does it stay open during the work?", "Yes, floor by floor", "No"), DECIDES],
  clinic: [q("licence", "Is the licence approved?", "Yes", "Applied for", "Not yet"), PAPERS, q("rooms", "How many treatment rooms?", "Up to 3", "4 to 8", "More than 8")],
  nursery: [q("licence", "Is the nursery licence approved?", "Yes", "Applied for", "Not yet"), PAPERS, q("children", "How many children?", "Up to 40", "41 to 100", "More than 100")],
  university: [q("term", "When is the building empty?", "Summer", "Between terms", "It isn't open yet"), q("tender", "How will you choose?", "We talk to one studio", "Three quotations", "A tender"), DECIDES],
  school: [q("holiday", "When is the building empty?", "Summer", "Winter break", "Spring break", "It isn't open yet"), DECIDES],
  developer: [q("units", "How many units?", "Up to 20", "21 to 100", "More than 100"), q("mockup", "Do you need a show unit first?", "Yes", "No"), q("tender", "How will you choose?", "We talk to one studio", "Three quotations", "A tender")],
  government: [q("tender", "Is there a tender?", "Yes, it's open", "It's coming", "No"), q("list", "Must suppliers be approved first?", "Yes", "No", "I don't know")],
};
export const questionsFor = (s: Segment) => QUESTIONS[s];
/** Only answers that belong to a question of this kind of customer. */
export const cleanAnswers = (s: Segment, given: Record<string, unknown>) => Object.fromEntries(QUESTIONS[s].flatMap((x) => (x.options.includes(String(given[x.key])) ? [[x.key, String(given[x.key])]] : [])));

/** The usual kind of space for a kind of customer. */
export const TYPE_OF: Record<Segment, ProjectType> = { luxury_villa: "villa", family_home: "villa", apartment: "apartment", rental: "apartment", small_office: "office", corporate: "office", shop: "retail", restaurant: "f_and_b", hotel: "hospitality", clinic: "other", nursery: "other", school: "other", university: "other", developer: "apartment", government: "other" };

// Follow-up plans -----------------------------------------------------------------------------

export const HOW = { call: "Call", whatsapp: "WhatsApp", email: "Email" } as const;
export type How = keyof typeof HOW;
/** `day` counts from the first time you spoke. */
export type PlanStep = { day: number; how: How; say: string; message?: MessageKey };
const s = (day: number, how: How, say: string, message?: MessageKey): PlanStep => ({ day, how, say, ...(message && { message }) });
const HOME_PLAN = [s(2, "whatsapp", "Send a layout for a home like theirs", "room"), s(5, "call", "Ask who else decides, and offer two visit times"), s(10, "whatsapp", "Send the price range for their size"), s(21, "call", "Ask if the date has moved")];
const TRADE_PLAN = [s(1, "call", "Ask for the opening date and work back from it"), s(3, "whatsapp", "Send a layout for a place like theirs", "room"), s(7, "call", "Offer to check the landlord's rules for them"), s(14, "call", "Ask what is holding it up")];
const DESK_PLAN = [s(2, "email", "Send company papers, two similar jobs and the usual programme"), s(6, "call", "Ask who signs, and what they compare"), s(14, "email", "Send a one-page budget they can pass on"), s(30, "call", "Ask when the budget is decided"), s(60, "call", "Stay in touch: ask about the next stage")];
/** Homes decide with the family, shops against an opening date, companies in committees. The gaps follow that. */
export const PLANS: Record<Segment, PlanStep[]> = {
  luxury_villa: [s(2, "call", "Invite them to the showroom, privately"), s(7, "whatsapp", "Send a room in their taste", "room"), s(14, "call", "Ask what they liked, and offer a visit"), s(30, "call", "Ask how the plans are going")],
  family_home: HOME_PLAN, apartment: HOME_PLAN, rental: [s(1, "whatsapp", "Send a ready furniture package with a fixed price", "room"), s(3, "call", "Ask for the handover date and the number of units"), s(8, "whatsapp", "Remind them what an empty month costs")],
  small_office: TRADE_PLAN, corporate: DESK_PLAN, shop: TRADE_PLAN, restaurant: TRADE_PLAN, hotel: DESK_PLAN,
  clinic: [s(2, "call", "Ask how far the licence is"), s(6, "whatsapp", "Send a layout with treatment rooms", "room"), s(15, "call", "Offer to help with the drawings for the licence"), s(30, "call", "Ask about the licence again")],
  nursery: [s(2, "call", "Ask how far the licence is, and offer to help with the drawings"), s(6, "whatsapp", "Send a layout with play rooms and a sleeping room", "room"), s(15, "call", "Ask when the first children arrive"), s(30, "call", "Ask about the licence again")],
  university: DESK_PLAN,
  school: [s(3, "email", "Send a programme that fits the holidays"), s(10, "call", "Ask when the budget is decided"), s(30, "call", "Offer a visit before the next holiday"), s(60, "call", "Ask about the coming holidays")],
  developer: DESK_PLAN, government: DESK_PLAN,
};
export const MAX_STEPS = 8;
export const planOf = (segment: Segment, own: { segment: string; steps: PlanStep[] }[]) => own.find((o) => o.segment === segment)?.steps ?? PLANS[segment];

// The funnel ------------------------------------------------------------------------------------

export const FLOW = ["new", "qualified", "survey", "design", "quoted", "negotiation", "won"] as const satisfies readonly LeadStage[];
export type FunnelLead = { segment: Segment; channel: string; campaignId: string | null; stage: LeadStage; lostStage: LeadStage | null; lostReason: string | null; wonValueAed: number | null; budgetMaxAed: number | null; createdAt: Date; closedAt: Date | null; firstContactAt: Date | null };
/** The furthest step of a lead. A lost one counts up to where it was lost. */
export const reached = (l: Pick<FunnelLead, "stage" | "lostStage">) => Math.max(0, FLOW.indexOf((l.stage === "lost" ? (l.lostStage ?? "new") : l.stage) as (typeof FLOW)[number]));
const middle = (list: number[]) => { const o = [...list].sort((a, b) => a - b); return o.length ? o[Math.floor((o.length - 1) / 2)] : null; };

export function funnelOf(rows: FunnelLead[]) {
  const steps = FLOW.map((stage, n) => ({ stage, n: rows.filter((l) => reached(l) >= n).length }));
  const won = rows.filter((l) => l.stage === "won");
  const lost = rows.filter((l) => l.stage === "lost");
  const closed = won.length + lost.length;
  // The step after which most leads are lost. Open leads aren't lost, so they don't count.
  const dropped = FLOW.slice(0, -1).map((stage, n) => ({ stage, lost: lost.filter((l) => reached(l) === n).length }));
  const leak = dropped.reduce((a, b) => (b.lost > a.lost ? b : a));
  const reasons = Object.entries(Object.groupBy(lost, (l) => l.lostReason ?? "Not said")).map(([reason, l]) => ({ reason, n: l!.length })).sort((a, b) => b.n - a.n);
  const wonAed = won.reduce((t, l) => t + (l.wonValueAed ?? 0), 0);
  return {
    total: rows.length, steps, open: rows.length - closed, won: won.length, lost: lost.length, wonAed, openAed: rows.filter((l) => l.stage !== "won" && l.stage !== "lost").reduce((t, l) => t + (l.budgetMaxAed ?? 0), 0),
    winRate: closed ? Math.round((won.length / closed) * 100) : null, averageAed: won.length ? Math.round(wonAed / won.length) : null,
    leak: leak.lost ? leak : null, reasons,
    days: middle(won.flatMap((l) => (l.closedAt ? [Math.max(0, Math.round((l.closedAt.getTime() - l.createdAt.getTime()) / 86_400_000))] : []))),
    called: rows.length ? Math.round((rows.filter((l) => l.firstContactAt).length / rows.length) * 100) : null,
  };
}
export type Funnel = ReturnType<typeof funnelOf>;
/** What to do about the step where leads are lost. */
export const FIX: Record<string, string> = {
  new: "Call sooner. Ask the questions for this kind of customer on the first call.", qualified: "Offer two visit times on the first call, or send the booking link.", survey: "Show design options within three days of the survey.",
  design: "Show two or three options within the budget, with a price on each.", quoted: "Follow up three days after sending. Offer extras to add or leave out.", negotiation: "Answer offers the same day, and bring in a manager early.",
};

/** What it takes to sell this much, from how this studio really sells. Without enough history, usual figures are used. */
export function needFor(targetAed: number, f: Pick<Funnel, "steps" | "won" | "lost" | "averageAed" | "winRate">) {
  const enough = f.won >= 3 && f.won + f.lost >= 10;
  const average = f.averageAed ?? 250_000;
  const at = (stage: string) => f.steps.find((x) => x.stage === stage)?.n ?? 0;
  const closing = enough ? f.won / (f.won + f.lost) : 0.2;
  const perQuote = enough && at("quoted") >= f.won ? Math.min(1, f.won / Math.max(1, Math.min(at("quoted"), f.won + f.lost))) : 0.35;
  const wins = targetAed > 0 ? Math.ceil(targetAed / average) : 0;
  return { wins, quotes: Math.ceil(wins / Math.max(perQuote, closing)), leads: Math.ceil(wins / closing), average, guess: !enough };
}
/** Shares an amount by weights, in whole thousands, with nothing lost to rounding. */
export function shareTarget(totalAed: number, weights: number[]) {
  const all = weights.reduce((t, w) => t + w, 0);
  const w = all > 0 ? weights : weights.map(() => 1);
  const sum = w.reduce((t, x) => t + x, 0);
  const out = w.map((x) => Math.floor((totalAed * x) / sum / 1_000) * 1_000);
  if (out.length) out[out.indexOf(Math.max(...out))] += totalAed - out.reduce((t, x) => t + x, 0);
  return out;
}
export const isSegment = (v: unknown): v is Segment => typeof v === "string" && Object.hasOwn(SEGMENTS, v);
