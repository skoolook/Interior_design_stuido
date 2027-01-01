/** Questions about the suppliers themselves: who is preferred, whose score moved, how one or two of them are doing. No database, so it can be unit-tested. */
import type { Trade } from "@/db/schema";
import { TRADES, TRADE_LABEL } from "./procurement";

export type VendorName = { id: string; name: string };
export type VendorList = "best" | "preferred" | "careful" | "moved" | "new";
export type VendorAsk = { one: string[] } | { list: VendorList; trade: Trade | null };

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/[^\p{L}\d' ]+/gu, " ").replace(/\s+/g, " ").trim();
/** What a company adds to its name and nobody says. */
const TAIL = /\s+(sample|llc|l l c|fze|fzc|fzco|co|company|est|establishment|ltd|limited|trading|general|building|materials?|contracting|factory|industr(y|ies)|group|works?|supplies|international|uae|dubai)$/;
const has = (whole: string, words: string) => ` ${whole.replace(/'s\b|'/g, "")} `.includes(` ${words.replace(/'/g, "")} `);
/** The part of the name that people say. */
export function spoken(name: string) {
  const full = plain(name);
  let s = full;
  while (TAIL.test(s)) s = s.replace(TAIL, "");
  return s.length > 2 && s !== "the" ? s : full;
}
/** Suppliers named in full, or without the "Trading LLC". One word of a longer name isn't enough: "tiles" is no company. */
export function vendorsIn(text: string, all: VendorName[]): VendorName[] {
  const t = plain(text), hits = all.map((v) => ({ v, s: spoken(v.name) })).filter((x) => has(t, x.s) || has(t, plain(x.v.name)));
  // "Al Noor Stone" isn't also "Al Noor".
  return hits.filter((x) => !hits.some((y) => y.s !== x.s && has(y.s, x.s))).map((x) => x.v);
}

const WHO = String.raw`(?:suppliers?|vendors?|subcontractors?|sub-?contractors?)`;
const ASKS = /^(what|which|who|whom|whose|how|when|where|why|is|are|was|were|has|have|had|did|do|does|should|can|could|will|would|any|show|list|tell me|tell us|give me|compare|review|analy[sz]e|evaluate|rate|rank|check|explain|best|worst|top|preferred|most reliable)\b|\?$/;
const LISTS: [VendorList, RegExp][] = [
  ["moved", new RegExp(String.raw`\b${WHO}\b.*\b(dropp\w*|drop|down|fell|fallen|falling|worse|improv\w*|better than before|moved|changed)\b|\b(scores?|ratings?)\b.*\b(dropp\w*|drop|fell|fallen|falling|chang\w+|moved|improv\w*)\b`)],
  ["careful", new RegExp(String.raw`\b(worst|weak\w*|bad|poor|unreliable|risky|problem) ${WHO}\b|\b${WHO}\b.*\b(avoid|careful|on watch|watch|worst|weak\w*|bad|poor|unreliable|risky|stop using|blocked|on hold|not (use|buy)|problems?)\b|\b(avoid|stop using|be careful with|watch out for)\b.*\b${WHO}\b|\bnot (?:be )?(?:buy|buying|use|using|order|ordering)\b.*\b${WHO}\b`)],
  ["preferred", new RegExp(String.raw`\b(preferred|approved|favou?rite) ${WHO}\b|\b${WHO}\b.*\bpreferred\b|\bpreferred list\b`)],
  ["new", new RegExp(String.raw`\bnew ${WHO}\b|\b${WHO}\b.*\b(no history|not rated|without a score|no score)\b`)],
  ["best", new RegExp(String.raw`\b(best|top|strongest|most reliable|reliable|good) (?:[\p{L}]+ ){0,3}${WHO}\b|\b${WHO}\b.*\b(best|most reliable|reliable|ratings?|rated|scores?|on time|rank\w*|perform\w*|evaluat\w*|analy[sz]\w*)\b|\b(rate|rank|evaluate|review|analy[sz]e|compare) (?:all |our |my |the )*${WHO}\b`, "u")],
];
/** Words for a trade that aren't in its name. */
const ALSO: [RegExp, Trade][] = [[/\b(marble|granite|stone|porcelain|ceramic|tiles?)\b/, "stone_tile"], [/\b(parquet|vinyl|carpets?|floors?|flooring)\b/, "flooring"], [/\b(joinery|wood\w*|doors?|wardrobes?|kitchens?|carpent\w+)\b/, "joinery"], [/\b(lights?|lighting|lamps?)\b/, "lighting"], [/\b(furniture|sofas?|chairs?|desks?)\b/, "furniture"], [/\b(paints?|painting)\b/, "painting"], [/\b(sanitary|toilets?|basins?|mixers?)\b/, "sanitary"]];
const tradeIn = (t: string) => TRADES.find((k) => k !== "other" && has(t, plain(TRADE_LABEL[k]))) ?? ALSO.find(([re]) => re.test(t))?.[1] ?? null;

/** Work for a supplier, or a question about one order or one price, isn't about how good they are. */
const OTHER = /\b(orders?|pos?|rfqs?|quot\w+|bills?|invoices?|pay|paid|owe|owed|collect|pick ?up|deliver(y|ies)|arriv\w+|prices? (of|for)|stock)\b/;
const JUDGE = /\b(scores?|ratings?|rated|rank\w*|reliab\w*|trust\w*|good|bad|better|best|worst|preferred|avoid|drop\w*|fell|on watch|on time|doing|perform\w*|quality|strong\w*|weak\w*|expensive|cheap\w*|tell (me|us)|about|buy from|use|work with|order from|history|evaluat\w*|analy[sz]\w*|review|compare|how (is|are|was))\b/;

export function vendorAsk(text: string, all: VendorName[]): VendorAsk | null {
  const t = plain(text) + (/\?\s*$/.test(text) ? "?" : "");
  if (!ASKS.test(t) || /^(ask|tell|remind|give|send) (?!me\b|us\b)/.test(t)) return null;
  const named = vendorsIn(text, all);
  const judged = JUDGE.test(t), hard = /\b(scores?|ratings?|rated|preferred|reliab\w*|trust\w*|order from|perform\w*|evaluat\w*)\b/.test(t);
  if (named.length) return judged && (hard || !OTHER.test(t)) ? { one: named.slice(0, 4).map((v) => v.id) } : null;
  const list = LISTS.find(([, re]) => re.test(t));
  if (!list || (OTHER.test(t) && !hard)) return null;
  return { list: list[0], trade: tradeIn(t) };
}
