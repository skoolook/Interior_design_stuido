/**
 * What to ask a supplier for, and who to buy from. Everything comes from the studio's own
 * orders and the quotes in front of it. No database, so it can be unit-tested.
 */
import { addDays, dayText, lineTotal, money, type AwardQuote } from "./procurement";

export type BidItem = { id: string; name: string; unit: string; quantity: number; budgetRateFils: number | null; requiredOn: string | null; /** What shops ask for the same thing on the marketplace. */ market?: number | null; /** What was paid last time, and the least ever. */ last: Paid | null; best: Paid | null };
export type Paid = { rateFils: number; supplier: string; on: string };
export type Bid = AwardQuote & { supplier: string; score: number | null; deliveryFils: number; leadTimeDays: number | null };

/** Nobody takes a tenth and more off without cutting corners, so more is never asked. */
const MOST_OFF = 0.12;
/** Under 100 AED a line, the asking costs more than it brings. */
const WORTH = 10_000;

export type Target = { rateFils: number; targetFils: number; savesFils: number; why: string };
/** A price worth asking for: one this studio has seen for the same thing. Null when the quote is fair already. */
export function targetFor(item: BidItem, bid: Bid, bids: Bid[]): Target | null {
  const rate = bid.rates[item.id];
  if (!rate) return null;
  const lowest = Math.min(...bids.filter((b) => b.id !== bid.id && b.rates[item.id]).map((b) => b.rates[item.id]), Infinity);
  const refs = [
    item.last && { at: item.last.rateFils, why: `You paid ${money(item.last.rateFils)} to ${item.last.supplier} on ${dayText(item.last.on)}` },
    Number.isFinite(lowest) && { at: lowest, why: `Another supplier asks ${money(lowest)}` },
    item.market && { at: item.market, why: `Shops on the marketplace ask ${money(item.market)}` },
    item.budgetRateFils && { at: item.budgetRateFils, why: `Your budget is ${money(item.budgetRateFils)}` },
  ].filter((r): r is { at: number; why: string } => !!r && r.at < rate);
  if (!refs.length) return null;
  const ref = refs.reduce((a, b) => (b.at < a.at ? b : a));
  const step = rate >= 2_000 ? 100 : 25;
  const targetFils = Math.ceil(Math.max(ref.at, rate * (1 - MOST_OFF)) / step) * step;
  const savesFils = lineTotal(item.quantity, rate) - lineTotal(item.quantity, targetFils);
  return targetFils < rate && savesFils >= WORTH ? { rateFils: rate, targetFils, savesFils, why: ref.why } : null;
}

/** What a weak record is worth in money: a supplier with 60 of 100 has to be 4% cheaper to be the better buy. */
const risk = (score: number | null) => (score == null ? 0.03 : ((100 - score) / 100) * 0.1);
const isLate = (b: Bid, i: BidItem, now: string) => !!i.requiredOn && b.leadTimeDays != null && addDays(now, b.leadTimeDays) > i.requiredOn;

export type Advice = { picks: Record<string, string>; totalFils: number; reason: string; notes: Record<string, string> };
/** The best mix of suppliers: price, record, delivery dates and what each extra delivery costs. */
export function bestAward(items: BidItem[], bids: Bid[], now: string): Advice | null {
  const usable = bids.filter((b) => Object.keys(b.rates).length);
  const priced = items.filter((i) => usable.some((b) => b.rates[i.id]));
  if (!priced.length) return null;
  const expired = (b: Bid) => !!b.validUntil && b.validUntil < now;
  const cost = (b: Bid, i: BidItem) => lineTotal(i.quantity, b.rates[i.id]) * (1 + risk(b.score) + (isLate(b, i, now) ? 0.1 : 0) + (expired(b) ? 0.25 : 0));
  // Every mix is tried up to ten suppliers; past that only the ten cheapest overall.
  const pool = usable.length <= 10 ? usable : [...usable].sort((a, b) => priced.reduce((s, i) => s + (a.rates[i.id] ? 0 : 1) - (b.rates[i.id] ? 0 : 1), 0)).slice(0, 10);
  let best: { value: number; picks: Record<string, string> } | null = null;
  for (let mask = 1; mask < 1 << pool.length; mask++) {
    const group = pool.filter((_, n) => mask & (1 << n));
    const picks: Record<string, string> = {};
    let value = group.reduce((s, b) => s + b.deliveryFils, 0);
    let whole = true;
    for (const i of priced) {
      const from = group.filter((b) => b.rates[i.id]).sort((a, b) => cost(a, i) - cost(b, i))[0];
      if (!from) { if (pool.some((b) => b.rates[i.id])) { whole = false; break; } continue; }
      picks[i.id] = from.id;
      value += cost(from, i);
    }
    if (!whole || new Set(Object.values(picks)).size !== group.length) continue;
    if (!best || value < best.value) best = { value, picks };
  }
  if (!best) return null;
  const { picks } = best;
  const by = (id: string) => usable.find((b) => b.id === id)!;
  const used = [...new Set(Object.values(picks))].map(by);
  const notes: Record<string, string> = {};
  for (const i of priced) {
    const chosen = by(picks[i.id]);
    const low = usable.filter((b) => b.rates[i.id]).sort((a, b) => a.rates[i.id] - b.rates[i.id])[0];
    if (!low || low.rates[i.id] === chosen.rates[i.id]) { notes[i.id] = "Lowest price"; continue; }
    const why = expired(low) && !expired(chosen) ? `${low.supplier}'s quote has expired`
      : isLate(low, i, now) && !isLate(chosen, i, now) ? `${low.supplier} would deliver too late`
      : !used.includes(low) && low.deliveryFils > 0 ? `a second delivery from ${low.supplier} costs ${money(low.deliveryFils)}`
      : low.score == null ? `${low.supplier} has no record with you yet` : `better record: ${chosen.score ?? "—"} against ${low.score} of 100`;
    notes[i.id] = `${money(chosen.rates[i.id] - low.rates[i.id])} more than the lowest: ${why}`;
  }
  const dearer = priced.filter((i) => notes[i.id] !== "Lowest price");
  return {
    picks, notes,
    totalFils: priced.reduce((s, i) => s + lineTotal(i.quantity, by(picks[i.id]).rates[i.id]), 0) + used.reduce((s, b) => s + b.deliveryFils, 0),
    reason: (dearer.length ? dearer.map((i) => `${i.name}: ${notes[i.id]}`).join(". ") : "Lowest price for every item").slice(0, 900),
  };
}

export type Ask = { quoteId: string; itemId: string; rateFils: number; targetFils: number; savesFils: number; why: string };
/** Every line worth asking about, and what the whole order would cost if all of them said yes. */
export function asksFor(items: BidItem[], bids: Bid[], now: string, /** Lines that are settled or being talked about. */ skip: (quoteId: string, itemId: string) => boolean = () => false) {
  const asks = bids.flatMap((b) => items.flatMap((i): Ask[] => { const t = skip(b.id, i.id) ? null : targetFor(i, b, bids); return t ? [{ quoteId: b.id, itemId: i.id, ...t }] : []; }));
  const before = bestAward(items, bids, now);
  const after = bestAward(items, bids.map((b) => ({ ...b, rates: Object.fromEntries(Object.entries(b.rates).map(([id, r]) => [id, asks.find((a) => a.quoteId === b.id && a.itemId === id)?.targetFils ?? r])) })), now);
  return { asks: asks.sort((a, b) => b.savesFils - a.savesFils), couldSaveFils: before && after ? Math.max(0, before.totalFils - after.totalFils) : 0 };
}

/** One letter for a supplier, from deliveries (most of it) and prices. */
export function gradeOf(score: number | null, /** Average percent above the lowest quote. */ above: number | null) {
  if (score == null) return null;
  const points = above == null ? score : Math.round(score * 0.75 + Math.max(0, 100 - above * 4) * 0.25);
  return { points, letter: points >= 85 ? "A" : points >= 70 ? "B" : points >= 50 ? "C" : "D", says: points >= 85 ? "Rely on them" : points >= 70 ? "Good, keep an eye on dates" : points >= 50 ? "Only with a second offer" : "Look for someone else" } as const;
}
