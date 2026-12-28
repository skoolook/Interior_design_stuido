/**
 * What a supplier is worth to this studio, from what really happened: seven things, each 0 to 100, weighed the way
 * the studio wants. From the result come the preferred suppliers. No database, so it can be unit-tested.
 */
import { plural } from "./procurement";

export const CRITERIA = {
  delivery: { label: "Delivery", what: "Orders that came in full, by the date you ordered for", usual: 30 },
  quality: { label: "Quality", what: "Goods accepted, out of everything delivered", usual: 20 },
  price: { label: "Price", what: "How close their quotes are to the lowest one", usual: 20 },
  bills: { label: "Bills", what: "Bills that match the order and what arrived", usual: 10 },
  answers: { label: "Answers", what: "Quote requests they answer, and how fast", usual: 10 },
  terms: { label: "Payment terms", what: "Days to pay, and how little they want in advance", usual: 5 },
  papers: { label: "Papers", what: "A trade licence that is valid, with its date on file", usual: 5 },
} as const;
export type Criterion = keyof typeof CRITERIA;
export const CRITERION_KEYS = Object.keys(CRITERIA) as Criterion[];
export type Weights = Record<Criterion, number>;
export const USUAL = Object.fromEntries(CRITERION_KEYS.map((k) => [k, CRITERIA[k].usual])) as Weights;
export const weightsFrom = (w: Partial<Weights> | null | undefined): Weights => ({ ...USUAL, ...(w ?? {}) });

export type VendorFacts = {
  /** Orders that have arrived in full, were closed short, or whose date has passed. `late` in days; `never` when it still isn't all here. */
  orders: { late: number; never: boolean; ago: number }[];
  goods: { accepted: number; rejected: number; ago: number }[];
  /** Average percent above the lowest quote, over so many prices. */
  above: number | null; compared: number;
  bills: number; wrongBills: number;
  asked: number; answered: number; /** Days to answer, on average. */ answerDays: number | null;
  creditDays: number | null; advancePct: number;
  licence: "valid" | "expired" | "unknown";
  usable: boolean;
  /** A person decided: always first, or never. */
  prefer: boolean | null;
};
export type Part = { key: Criterion; score: number | null; say: string };
export type Tier = "preferred" | "approved" | "watch" | "avoid" | "new" | "stopped";
export const TIER: Record<Tier, { label: string; what: string }> = {
  preferred: { label: "Preferred", what: "Asked first" },
  approved: { label: "Good", what: "Asked when a preferred one can't" },
  watch: { label: "On watch", what: "Only with a second offer" },
  avoid: { label: "Avoid", what: "Asked only when there is nobody else" },
  new: { label: "New", what: "Not enough history to judge" },
  stopped: { label: "Can't be used", what: "On hold, blocked, or the licence has run out" },
};
export type Rating = {
  parts: Part[]; points: number | null; /** Without the price, for comparing quotes, where the price is counted already. */ trust: number | null;
  tier: Tier; byHand: boolean; /** Finished orders behind it. */ finished: number; sure: "few" | "some" | "many";
  strong: string[]; weak: string[]; /** What stands between them and being preferred. */ next: string | null;
};

export const PREFERRED = { points: 80, orders: 3, delivery: 75, quality: 80 };
/** What happened a year ago counts half as much as what happened today. */
const weightOf = (ago: number) => 0.5 ** (Math.max(0, ago) / 365);
const clamp = (n: number) => Math.round(Math.min(100, Math.max(0, n)));
const mean = (rows: { v: number; w: number }[]) => { const w = rows.reduce((s, r) => s + r.w, 0); return w ? rows.reduce((s, r) => s + r.v * r.w, 0) / w : null; };
/** A day late is a nuisance, a week stops the site. */
const punctual = (o: { late: number; never: boolean }) => (o.never ? 0 : o.late <= 0 ? 100 : o.late <= 2 ? 70 : o.late <= 7 ? 40 : 10);

export function rate(f: VendorFacts, weights: Weights = USUAL): Rating {
  const onTime = f.orders.filter((o) => !o.never && o.late <= 0).length;
  const delivery = mean(f.orders.map((o) => ({ v: punctual(o), w: weightOf(o.ago) })));
  const all = f.goods.reduce((s, g) => s + (g.accepted + g.rejected) * weightOf(g.ago), 0), bad = f.goods.reduce((s, g) => s + g.rejected * weightOf(g.ago), 0);
  const badPct = all ? (bad / all) * 100 : null;
  const lateBy = f.orders.filter((o) => o.late > 0).map((o) => o.late);
  const say = (n: number) => (n < 10 ? String(Math.round(n * 10) / 10) : String(Math.round(n)));
  const parts: Part[] = [
    { key: "delivery", score: delivery == null ? null : clamp(delivery), say: f.orders.length ? `${onTime} of ${plural(f.orders.length, "order")} on time${lateBy.length ? `, late by ${plural(Math.round(lateBy.reduce((s, d) => s + d, 0) / lateBy.length), "day")} on average` : ""}` : "No finished order yet" },
    // One in twenty sent back is already a problem on site.
    { key: "quality", score: badPct == null ? null : clamp(100 - badPct * 4), say: badPct == null ? "Nothing delivered yet" : badPct ? `${say(badPct)}% of the goods were turned down` : "Everything was accepted" },
    { key: "price", score: f.above == null ? null : clamp(100 - f.above * 4), say: f.above == null ? "No quote to compare with yet" : f.above ? `${say(f.above)}% above the lowest on average, over ${plural(f.compared, "price")}` : `The lowest on ${f.compared === 1 ? "the one price" : `all ${f.compared} prices`} compared` },
    { key: "bills", score: f.bills ? clamp((1 - f.wrongBills / f.bills) * 100) : null, say: f.bills ? (f.wrongBills ? `${f.wrongBills} of ${plural(f.bills, "bill")} didn't match` : `${plural(f.bills, "bill")}, all matched`) : "No bill yet" },
    { key: "answers", score: f.asked ? clamp((f.answered / f.asked) * (70 + (f.answerDays == null ? 15 : Math.max(0, 30 - Math.max(0, f.answerDays - 1) * 6)))) : null, say: f.asked ? `Answered ${f.answered} of ${plural(f.asked, "request")}${f.answerDays == null ? "" : f.answerDays < 1 ? ", the same day" : `, in ${plural(Math.round(f.answerDays), "day")}`}` : "Not asked yet" },
    { key: "terms", score: f.creditDays == null && !f.advancePct ? null : clamp(40 + (f.creditDays ?? 0) - f.advancePct * 0.4), say: [f.creditDays == null ? null : f.creditDays ? `${f.creditDays} days to pay` : "Paid at once", f.advancePct ? `${f.advancePct}% in advance` : null].filter(Boolean).join(", ") || "No terms on file" },
    { key: "papers", score: f.licence === "valid" ? 100 : f.licence === "expired" ? 0 : 50, say: f.licence === "valid" ? "Licence is valid" : f.licence === "expired" ? "Licence has run out" : "No licence date on file" },
  ];
  const by = (k: Criterion) => parts.find((p) => p.key === k)!.score;
  const over = (keep: (k: Criterion) => boolean) => mean(parts.filter((p) => p.score != null && keep(p.key)).map((p) => ({ v: p.score!, w: weights[p.key] })));
  // Quick answers and good papers alone don't make a good supplier.
  const judged = delivery != null || badPct != null, total = judged ? over(() => true) : null, trust = judged ? over((k) => k !== "price") : null;
  const points = total == null ? null : clamp(total), finished = f.orders.length;
  const d = by("delivery"), q = by("quality");
  const own = points == null ? "new" : points < 50 ? "avoid" : points < 65 || (d ?? 100) < 50 || (q ?? 100) < 60 ? "watch"
    : points >= PREFERRED.points && finished >= PREFERRED.orders && (d ?? 0) >= PREFERRED.delivery && (q ?? 0) >= PREFERRED.quality ? "preferred"
    // Part of a first order says too little to call anyone good.
    : finished === 0 ? "new" : "approved";
  const tier: Tier = !f.usable || f.licence === "expired" ? "stopped" : f.prefer === true ? "preferred" : f.prefer === false ? "avoid" : own;
  const known = parts.filter((p) => p.score != null && p.key !== "papers" && weights[p.key] > 0);
  const missing = own === "preferred" ? [] : [
    finished < PREFERRED.orders && `${plural(PREFERRED.orders - finished, "more finished order")}`,
    d != null && d < PREFERRED.delivery && "better delivery dates", q != null && q < PREFERRED.quality && "fewer goods turned down",
    points != null && points < PREFERRED.points && `${PREFERRED.points - points} more points`,
  ].filter((x): x is string => !!x);
  return {
    parts, points, trust: trust == null ? null : clamp(trust), tier, byHand: tier !== "stopped" && f.prefer != null, finished, sure: finished < 3 ? "few" : finished < 8 ? "some" : "many",
    strong: known.filter((p) => p.score! >= 85).sort((a, b) => b.score! - a.score!).slice(0, 3).map((p) => p.say),
    weak: known.filter((p) => p.score! < 60).sort((a, b) => a.score! - b.score!).slice(0, 3).map((p) => p.say),
    next: missing.length ? missing.join(", ") : null,
  };
}

/** The last score that wasn't today's, with the day it was kept. `past` is the oldest first. */
export const moves = (past: { day: string; points: number }[], now: number | null) => (now == null ? null : (past.findLast((p) => p.points !== now) ?? null));

const ORDER: Tier[] = ["preferred", "approved", "new", "watch", "avoid", "stopped"];
export const byRating = (a: { rating: Rating; name: string }, b: { rating: Rating; name: string }) => ORDER.indexOf(a.rating.tier) - ORDER.indexOf(b.rating.tier) || (b.rating.points ?? 0) - (a.rating.points ?? 0) || a.name.localeCompare(b.name);
/** Their place among everyone who supplies the same trade. */
export function placesOf<T extends { id: string; name: string; trades: string[]; rating: Rating }>(all: T[]) {
  const out = new Map<string, { trade: string; place: number; of: number }[]>();
  for (const trade of new Set(all.flatMap((s) => s.trades))) {
    const rows = all.filter((s) => s.trades.includes(trade) && s.rating.tier !== "stopped" && s.rating.points != null).sort(byRating);
    rows.forEach((s, n) => out.set(s.id, [...(out.get(s.id) ?? []), { trade, place: n + 1, of: rows.length }]));
  }
  return out;
}
