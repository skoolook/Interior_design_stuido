/**
 * What a buyer says about suppliers in one sentence: compare the quotes, award, arrange or move a pickup,
 * send the place, ask them something. Only what matches an open order or request is understood here;
 * everything else goes on to the rest of the assistant. No database, so it can be unit-tested.
 */
import { readTask } from "./read-text";
import { readDate } from "./supply-words";

export type Buys = {
  orders: { id: string; number: string; supplier: string; supplierId: string }[];
  rfqs: { id: string; number: string; title: string; suppliers: { id: string; name: string; quoted: boolean }[]; items: string[] }[];
};
export type BuyIntent =
  | { do: "compare"; rfqs: string[] }
  | { do: "award"; rfqs: string[]; supplierId: string | null }
  | { do: "pickup"; orders: string[]; day: string | null; at: string | null }
  | { do: "place"; orders: string[] }
  | { do: "askSupplier"; supplierId: string; name: string; body: string };

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
const LITTLE = new Set(["the", "and", "for", "with", "from", "sample", "llc", "fze", "trading", "general", "building", "materials", "material", "company", "group", "gulf", "emirates", "dubai", "international", "supplies", "supplier", "suppliers", "contracting", "factory", "industries", "works", "quote", "quotes", "price", "prices", "order", "best", "work", "site", "all", "new", "one"]);
const wordsOf = (s: string) => plain(s).split(/[^\p{L}\d]+/u).filter((w) => w.length > 2 && !LITTLE.has(w)).map((w) => w.replace(/(?<=...)s$/, ""));
/** How well a name fits what was said: 0 when no word of it was. */
const fit = (said: Set<string>, whole: string, name: string) => (whole.includes(plain(name)) ? 100 : wordsOf(name).filter((w) => said.has(w)).length);
/** The ones that fit best, all of them when they fit equally well. */
function bestOf<T>(list: T[], score: (x: T) => number): T[] {
  const rows = list.map((x) => ({ x, s: score(x) })), top = Math.max(0, ...rows.map((r) => r.s));
  return top ? rows.filter((r) => r.s === top).map((r) => r.x) : [];
}

/** "If they can deliver on Sunday" becomes "Can you deliver on Sunday?" */
export function toQuestion(rest: string): string {
  let s = rest.trim().replace(/^[,:\s]+/, "").replace(/[.?!\s]+$/, "");
  const cap = (x: string) => x[0].toUpperCase() + x.slice(1);
  const you = (x: string) => x.replace(/\b(they|he|she)\b/gi, "you").replace(/\b(their|his|her)\b/gi, "your").replace(/\byou (is|has)\b/gi, (_, v: string) => `you ${v.toLowerCase() === "is" ? "are" : "have"}`);
  const whether = s.match(/^(?:if|whether)\s+(.+)$/i)?.[1];
  if (whether) {
    s = you(whether);
    const m = s.match(/^(.+?)\s+(is|are|can|could|will|would|has|have|do|does)\s+(.+)$/i);
    return m && m[1].split(" ").length <= 6 ? `${cap(m[2].toLowerCase())} ${m[1][0].toLowerCase()}${m[1].slice(1)} ${m[3]}?` : `${cap(s)}?`;
  }
  if (/^to\s/i.test(s)) return `Please ${you(s.slice(3).trim())}.`;
  if (/^(for|about)\s/i.test(s)) return /^for/i.test(s) ? `Please send us ${s.slice(4).trim()}.` : `How is it going with ${s.slice(6).trim()}?`;
  if (/^(that\s)/i.test(s)) return `${cap(s.slice(5).trim())}.`;
  return `${cap(you(s))}${/^(when|what|how|where|who|which|can|could|is|are|do|does|will)\b/i.test(s) ? "?" : "."}`;
}

export function understandBuying(input: string, now: string, b: Buys, clock?: string, /** First names in the team: they are meant before a supplier is. */ team: string[] = []): BuyIntent | null {
  const text = input.replace(/\s+/g, " ").trim().slice(0, 1000), t = plain(text);
  const said = new Set(t.split(/[^\p{L}\d]+/u).map((w) => w.replace(/(?<=...)s$/, "")));
  const byNumber = b.orders.filter((o) => t.includes(plain(o.number)));
  const orders = () => (byNumber.length ? byNumber : bestOf(b.orders, (o) => fit(said, t, o.supplier)));

  const pickup = /\b(pick(ing)?[ -]?ups?|collections?|collect)\b/.test(t);
  if (/^(please )?(arrange|plan|book|schedule|set( up)?|organi[sz]e|move|change|re-?schedule|shift|push|postpone|delay|bring forward|pick ?up|collect|fetch)\b/.test(t) && (pickup || /^(please )?fetch\b|\btruck\b/.test(t))) {
    let hit = orders();
    if (!hit.length && b.orders.length === 1 && /^(please )?(arrange|plan|book|schedule|move|change|re-?schedule|shift|push|postpone)\b/.test(t) && !/\b(from|of|for|at) (?!\d)\p{L}/u.test(t.replace(/\b(from|for|at|of) (today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next|the|it)\b/g, ""))) hit = b.orders;
    if (hit.length) return { do: "pickup", orders: hit.map((o) => o.id), day: readDate(text.replace(/\bat \d.*$/i, ""), now) ?? readDate(text, now), at: readTask(text, now, clock).at };
  }
  if (/^(please )?(send|share|give|message|whatsapp|tell)\b/.test(t) && /\b(location|address|map|pin|where (the site|it) is)\b/.test(t)) {
    const hit = orders();
    if (hit.length) return { do: "place", orders: hit.map((o) => o.id) };
  }
  const rfqs = () => {
    const n = b.rfqs.filter((r) => t.includes(plain(r.number)));
    if (n.length) return n;
    const hit = bestOf(b.rfqs, (r) => Math.max(fit(said, t, r.title), ...r.items.map((i) => fit(said, t, i)), 0) * 2 + (r.suppliers.some((s) => fit(said, t, s.name)) ? 1 : 0));
    return hit.length ? hit : b.rfqs.length === 1 ? b.rfqs : [];
  };
  if (/^(please )?(compare|check|analy[sz]e|cross ?-?check|show|which|who)\b/.test(t) && (/^(please )?compare\b/.test(t) || /\b(cheapest|best (price|quote|offer|supplier for)|quotes? (for|of)|prices? (for|of) .*(suppliers?|vendors?)|(vendor|supplier) (is|has) )/.test(t))) {
    const hit = rfqs();
    // "Show quotes" is about clients. Here something that is being bought has to be named.
    if (hit.length && (/^(please )?compare\b/.test(t) || hit.length < b.rfqs.length || b.rfqs.length === 1 && /\b(supplier|vendor)s?\b/.test(t))) return { do: "compare", rfqs: hit.map((r) => r.id) };
  }
  if (/^(please )?(award|give (it|them|this|the (order|job|work))|order it from|buy it from|go with)\b/.test(t)) {
    let hit = rfqs();
    const from = [...new Map(hit.flatMap((r) => r.suppliers).map((s) => [s.id, s])).values()];
    const who = bestOf(from, (s) => fit(said, t, s.name));
    if (who.length === 1) hit = hit.filter((r) => r.suppliers.some((s) => s.id === who[0].id));
    if (hit.length && (/^(please )?award\b/.test(t) || who.length === 1)) return { do: "award", rfqs: hit.map((r) => r.id), supplierId: who.length === 1 ? who[0].id : null };
  }
  const ask = text.match(/^(?:please )?(?:ask|tell|message|whatsapp|write to|remind|chase)\s+(.+)$/i);
  if (ask) {
    const rest = plain(ask[1]);
    const all = [...new Map([...b.orders.map((o) => ({ id: o.supplierId, name: o.supplier })), ...b.rfqs.flatMap((r) => r.suppliers)].map((s) => [s.id, s])).values()];
    // The name comes first, whole or its first words: "Al Noor", "Al Noor Tiles".
    const starts = (s: { name: string }) => { const w = plain(s.name).replace(/ \(sample\)$/, "").split(" "); let n = w.length; while (n && !(rest === w.slice(0, n).join(" ") || rest.startsWith(`${w.slice(0, n).join(" ")} `) || rest.startsWith(`${w.slice(0, n).join(" ")},`) || rest.startsWith(`${w.slice(0, n).join(" ")}:`))) n--; return n && !(n === 1 && (LITTLE.has(w[0]) || ["al", "el"].includes(w[0]))) ? w.slice(0, n).join(" ").length : 0; };
    const who = bestOf(all, starts);
    const mate = team.some((n) => rest === plain(n) || rest.startsWith(`${plain(n)} `));
    if (who.length === 1 && !mate) {
      const body = ask[1].slice(starts(who[0])).trim();
      return { do: "askSupplier", supplierId: who[0].id, name: who[0].name, body: (body.replace(/^[,:\s]+/, "") ? toQuestion(body) : "Is there any news?").slice(0, 600) };
    }
  }
  return null;
}
