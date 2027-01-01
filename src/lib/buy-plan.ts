/** What has to be bought soon, and whom to ask. No database, so it can be unit-tested. */
import type { Trade } from "@/db/schema";
import { addDays, orderBy } from "./procurement";
import type { Tier } from "./vendor-rating";

export type ToBuy = { id: string; leadId: string; name: string; trade: Trade; requiredOn: string | null; leadTimeDays: number | null; toOrder: number; stage: string };
export type Source = { id: string; name: string; trades: Trade[]; status: string; leadTimeDays: number | null; licenceExpired: boolean; score: { overall: number | null; response: number | null }; /** Preferred ones are asked first, those to avoid only when nobody else can. */ tier?: Tier };
export type Request = { leadId: string; trade: Trade; items: { id: string; name: string }[]; /** The day the order has to leave. */ orderOn: string; suppliers: { id: string; name: string }[]; quotesOn: string };

/** Prices take a few days to come in and to compare, so asking starts this long before the order. */
export const ASK_AHEAD = 14;
/** Who to ask: reliable first, new ones before poor ones, and never more than three. */
export function sourcesFor(trade: Trade, all: Source[]) {
  const worth = (s: Source) => (s.score.overall ?? 60) + (s.score.response ?? 60) / 10;
  const can = all.filter((s) => s.status === "active" && !s.licenceExpired && s.trades.includes(trade)), good = can.filter((s) => s.tier !== "avoid"), first = (s: Source) => Number(s.tier === "preferred");
  return (good.length ? good : can).sort((a, b) => first(b) - first(a) || worth(b) - worth(a) || a.name.localeCompare(b.name)).slice(0, 3);
}
/** One request for each trade of each job, soonest first. Things nobody supplies, or without a date, are left out. */
export function requestsFor(items: ToBuy[], all: Source[], now: string): Request[] {
  const out: Request[] = [];
  for (const group of Map.groupBy(items.filter((i) => i.stage === "to_buy" && i.toOrder > 0 && i.requiredOn), (i) => `${i.leadId}|${i.trade}`).values()) {
    const { leadId, trade } = group[0];
    const suppliers = sourcesFor(trade, all);
    if (!suppliers.length) continue;
    // Without a delivery time on the item, the slowest of those asked decides.
    const usual = Math.max(0, ...suppliers.map((s) => s.leadTimeDays ?? 0));
    const dated = group.map((i) => ({ i, on: orderBy(i.requiredOn, i.leadTimeDays ?? usual)! }));
    const orderOn = dated.map((d) => d.on).sort()[0];
    if (orderOn > addDays(now, ASK_AHEAD)) continue;
    // What is needed within another two weeks goes along: one delivery instead of two.
    const along = dated.filter((d) => d.on <= addDays(now, ASK_AHEAD * 2)).sort((a, b) => a.on.localeCompare(b.on) || a.i.name.localeCompare(b.i.name));
    const room = addDays(orderOn, -2), soonest = addDays(now, 2), usualDue = addDays(now, 5);
    out.push({ leadId, trade, items: along.map(({ i }) => ({ id: i.id, name: i.name })), orderOn, suppliers: suppliers.map(({ id, name }) => ({ id, name })), quotesOn: room < soonest ? soonest : room < usualDue ? room : usualDue });
  }
  return out.sort((a, b) => a.orderOn.localeCompare(b.orderOn));
}
/** "Tiles, glue and 2 more" */
export const listOf = (names: string[]) => { const n = [...new Set(names)]; return n.length <= 2 ? n.join(" and ") : `${n.slice(0, 2).join(", ")} and ${n.length - 2} more`; };

const FILLER = /\b(what|whats|what's|was|is|are|were|the|a|an|of|for|on|did|do|does|we|i|you|pay|paid|last|best|lowest|cheapest|price|prices|cost|costs|rate|rates|time|usually|have|per|who|sells|sell|supplier|suppliers|it|us|our)\b|[?.!,]/g;
/** The item in "what did we pay for porcelain tiles last time?" */
export const itemWords = (t: string) => t.replace(FILLER, " ").replace(/\s+/g, " ").trim();
const stem = (w: string) => (w.length > 3 ? w.replace(/(?<=[^s])s$/, "") : w);
/** Every word has to be in the name, so nothing else is ever quoted. */
export const isAbout = (name: string, words: string) => { const n = name.toLowerCase().split(/[^\p{L}\d]+/u).map(stem); return words.split(" ").every((w) => n.some((x) => x === stem(w) || (w.length > 3 && x.startsWith(stem(w))))); };
