/**
 * Questions about the studio's own numbers. A question gets the answer to what it asks,
 * and never one that only sounds like it: what the studio owes is not what it is owed.
 * No database, so it can be unit-tested.
 */
export const FACTS = ["bills", "invoices", "cash", "vat", "profit", "over", "saved", "opened", "expiring", "follow", "price", "deals", "best_client", "best_seller", "calls", "visits", "finish", "blocked", "snags", "paid", "orders_late", "arrivals", "unanswered", "best_supplier", "low", "stock", "approvals", "surveys", "design", "did", "auto", "missing", "commission", "order", "leave", "unready", "changed"] as const;
export type Fact = (typeof FACTS)[number];

const Q = /^(what|which|who|whom|whose|how|when|where|why|is|are|was|were|has|have|had|did|do|does|will|any|anything|show|list|tell|give|didn't|hasn't)\b|\?$/;
const SUPPLIER = String.raw`(suppliers?|vendors?|subcontractors?|sub-?contractors?)`;
const PO = String.raw`(orders?|purchase orders?|pos|lpos?|deliver(y|ies)|materials?|suppliers?|vendors?)`;
/** The first that fits wins, so what the studio owes comes before anything about payments. */
/** Before and after an order: what nobody wrote down, and what changed too late. */
const CHECKS: [Fact, RegExp][] = [
  ["changed", /\b(items?|materials?|specs?|specifications?|what|anything|quantit\w+)\b.*\b(changed?|changes)\b.*\b(after|since)\b.*\b(order\w*|asked|quot\w+|suppliers?|approved?|requests?|rfqs?)\b/],
  ["unready", /\b(not|isn't|aren't|can't|cannot|nothing|yet) (be )?(ready|ordered|order)\b.*\b(order\w*|bought|buy\w*|yet)\b|\b(items?|materials?|things?|goods)\b.*\b(missing|without|no|incomplete|lack\w*) ?.*\b(details?|specs?|specifications?|sizes?|codes?|finish(es)?)\b|\b(missing|incomplete) (details?|specs?|specifications?)\b/],
];
const RULES: [Fact, RegExp][] = [
  ...CHECKS,
  ["commission", /\b(my|our) commissions?\b|\bcommissions?\b.*\b(earn\w*|get|due|have)\b/],
  ["leave", /\bwho(?:'s| is|s| will be)? (?:not )?(?:away|off(?! (?:track|target|plan|budget|the|course))|absent|in today|here today)\b|\bon (leave|holiday|vacation)\b|\b(off sick|sick (today|leave)|leave days?|holidays left)\b/],
  ["vat", /\bvat\b/],
  ["bills", new RegExp(String.raw`\b(do|did|does|must|should|will|have to|to) (we|i|the (company|studio)) (still |have to |need to )?(owe|pay)\b(?!.*\b(last time|for)\b)|\b(owe|pay|due to|payable to|owed to)( (all|the|our|my))* ${SUPPLIER}\b|\b(bills?|payables?)\b`)],
  ["invoices", /\b(which|what|any|how many)\b.*\binvoices?\b.*\b(send|make|issue|raise|write|sent out)\b|\b(to|not( yet)?) (be )?invoiced?\b/],
  ["saved", /\b(did|have|has) (we|i|buying|procurement) (saved?|negotiat\w+)\b|\bsavings?\b/],
  ["cash", /\b(cash ?flow|(cash|money|payments?)\b.*\b(come|comes|coming|expected?|expect|receive|due|arriv\w+)\b|\b(expect|collect|receive)\b.*\b(cash|money|payments?)\b|enough (cash|money))\b/],
  ["over", /\b(over|above|exceed\w*|beyond) (the |its |their )?budgets?\b|\b(jobs?|projects?)\b.*\b(los(e|es|ing) money|lose|unprofitable|in the red|below (the )?minimum|least profit\w*)\b/],
  ["profit", /\b(what|how (much|big|high|good)|show|tell)\b.*\b(profits?|margins?)\b(?!.*\b(increase|improve|grow|raise|boost|more)\b)/],
  ["best_supplier", new RegExp(String.raw`\b(best|cheapest) ${SUPPLIER}\b`)],
  ["unanswered", new RegExp(String.raw`\b${SUPPLIER}\b.*\b(not |n't |yet to |still )?(answer|reply|replied|respond|quot)\w*|\b(price requests?|rfqs?)\b.*\b(open|waiting|unanswered|answer\w*)\b`)],
  ["orders_late", new RegExp(String.raw`\b(late|delayed|overdue|behind)\b.*\b${PO}\b|\b${PO}\b.*\b(late|delayed|overdue|behind)\b`)],
  ["arrivals", new RegExp(String.raw`\b(what|which|anything|when)\b.*\b(arriv\w+|being delivered|gets? delivered|will be delivered|deliver(y|ies)\b.*\b(tomorrow|week|expect))\b`)],
  ["low", /\b(low (in|on) stock|running (low|out)|out of stock|low stock|below (the )?minimum stock|restock\w*|reorder)\b/],
  ["opened", /\b(open|opened|seen|saw|viewed?|read|looked at)\b.*\b(quot\w+|proposals?|offers?)\b(?!.*\bopen quot)/],
  ["expiring", /\b(quot\w+|proposals?|offers?)\b.*\b(expir\w+|run(s|ning)? out|valid)\b|\bexpir\w+ (quot\w+|proposals?|offers?)\b/],
  ["follow", /\b(quot\w+|proposals?|offers?)\b.*\b(follow|chase|no answer|unanswered|waiting for (the )?client|quiet)\b|\bwhich\b.*\bfollow up\b/],
  ["price", /\b(what|which|anything)\b.*\b(have to|need to|must|should|to)( i| we)? (price|estimate|quote)\b|\b(which|what) (drafts?|quot\w+|estimates?)\b.*\b(ready|to check|to review|to price|not priced)\b/],
  ["deals", /\b(biggest|largest|top|best|most valuable|highest)( \d+)? (open )?(deals?|leads?|opportunit\w+|enquir\w+)\b/],
  ["best_client", /\b(best|biggest|most valuable|top|most important|largest) (clients?|customers?)\b|\b(clients?|customers?)\b.*\b(most valuable|brings? (us |in )?(the )?most|spen[dt]s? (the )?most|worth (the )?most)\b/],
  ["best_seller", /\b(best|top|worst|weakest|strongest|number one) (sales ?(person|man|people|persons|guy)|sellers?)\b|\bwho (sold|sells|won|wins|closed|closes) (the )?(most|best)\b/],
  ["calls", /\bwho (should|do|must|can) (i|we) (call|phone|contact|ring)\b|\b(clients?|leads?|customers?)\b.*\b(call|contact|cold|quiet|silent|forgotten|neglected|not (called|contacted))\b/],
  ["visits", /\b(site )?visits?\b/],
  ["snags", /\b(snags?|defects?|punch ?list|snag ?list)\b/],
  ["approvals", /\b(drawings?|permits?|nocs?|authority|municipality|civil defen[cs]e|dcd|trakhees)\b.*\b(approv\w*|waiting|pending|missing|expir\w*|status|ready|submitted)\b|\b(approvals?|permits?|nocs?)\b.*\b(drawings?|pending|missing|expir\w*|submitted|authority|municipality)\b/],
  ["surveys", /\bsurveys?\b.*\b(ready|done|finished|complete\w*|open|waiting|left)\b/],
  ["blocked", /\b(block(s|ed|ing)?|held up|holding up|stuck|stopped|stopping|in the way)\b.*\b(sites?|jobs?|projects?|works?|us)\b|\b(sites?|jobs?|projects?|works?)\b.*\b(block\w*|held up|stuck|stopped)\b/],
  ["finish", /\b(jobs?|projects?|sites?|handovers?|hand overs?)\b.*\b(finish\w*|complet\w+|hand(ed)? ?over|end|ends|due|ready|on time|late|this (week|month))\b|\b(on time|handovers?)\b|\b(late|behind)\b.*\b(on site|on the sites?)\b/],
  ["design", /\b(what|which)\b.*\b(should|do|must|to|have to|need to)( i| we)? (design|draw)\b|\bwaiting for (a |the )?designs?\b/],
  ["auto", /\b(did|has|have) (fitwise|you|the system) (do|done|did)\b|\bby itself\b|\bautomatically\b/],
  ["did", /\b(what|show|any|anything|tell|news)\b.*\b(happened|changed|was done|yesterday|news|new today)\b/],
];
/** The same, once it is about one client. */
const ABOUT: [Fact, RegExp][] = [
  ...CHECKS,
  ["opened", /\b(open|opened|seen|saw|viewed?|read|looked at)\b/],
  ["snags", /\b(snags?|defects?)\b/],
  ["missing", /\b(missing|still (open|needed|to do)|left to do|(need|needs|needed)\b.*\b(next|do|done|finish)|next steps?|to do next)\b/],
  ["profit", /\b(profitab\w*|profits?|margins?|los(e|es|ing) money|over budget)\b/],
  ["paid", /\b(paid|pay|pays|payments?|owes?|owed|outstanding|unpaid|invoices?)\b/],
  ["blocked", /\b(block\w*|held up|holding|stuck|stopped|delay\w*)\b/],
  ["finish", /\b(finish\w*|complete[ds]?|completion|on time|late|ready|hand(ed)? ?over|end|done|how far|progress)\b/],
];
const STOCK = /\b(?:do we have|have we got|is there|are there|have we|any)\s+(?:any |some |enough )?(.+?)\s+(?:left )?(?:in stock|available|in the store|in the yard|left)\b|\bhow (?:much|many)\s+(.+?)\s+(?:do we have|are (?:left|in stock)|is (?:left|in stock)|have we got|in stock)\b|\bstock of (.+?)\s*\??$/;

/** "Where is the tile order?", "when does the marble arrive?" */
const ORDER = /^(?:where(?:'s| is| are)|when (?:does|do|will|is|are)|has|have|did)\s+(?:the |our |my )*(.+?)\s+(?:order|orders|deliver(?:y|ies)|(?:be |been |being |get )*(?:arrive[ds]?|arriving|deliver(?:ed|ing)|come|coming))\b/;
/** Somebody named who isn't among the clients that this person sees. */
const STRANGER = /^(?:has|have|did)\s+(?!(?:the|any|my|our|all|a|an|some|clients?|customers?|suppliers?|vendors?|any\w*|every\w*|some\w*|we|i|you|they|he|she|it|fitwise)\b)([\p{L}][\p{L}\d' &-]{2,40}?)\s+(?:open(?:ed)?|seen?|read|paid|pay|accept(?:ed)?|approved?|answer(?:ed)?|repl(?:y|ied))\b/u;
/** A name nobody in the studio's lists has: better said than answered with somebody else's numbers. */
export const strangerIn = (t: string) => STRANGER.exec(t)?.[1] ?? null;

export function factOf(t: string, about: boolean): { what: Fact; item?: string } | null {
  if (!Q.test(t)) return null;
  const m = STOCK.exec(t), item = (m?.[1] ?? m?.[2] ?? m?.[3])?.trim();
  if (item && item.length > 2 && !/^(money|time|cash|leads?|clients?|jobs?|tasks?|people|invoices?|quot\w+|budget)$/.test(item)) return { what: "stock", item: item.slice(0, 80) };
  const order = !about && ORDER.exec(t)?.[1].trim();
  if (order && order.length > 2 && !/^(next|last|late|open|purchase|suppliers?|vendors?|they|it|this|that|everything|anything|money|payments?)\b/.test(order)) return { what: "order", item: order.slice(0, 80) };
  const hit = (about ? ABOUT : RULES).find(([, re]) => re.test(t));
  return hit ? { what: hit[0] } : null;
}
/** Something to look up in the catalogue: "show me reception tables". */
const IDEAS = /\b(ideas?|inspiration|suggest\w*|layouts?|designs?|concepts?|examples?)\b.*\bfor (?:an? |the |my |our |small |big |new )*([a-z]+)/;
/** "Give me ideas for a restaurant": the word for the kind of space. */
export const ideasFor = (t: string) => (/^(please )?(give|show|find|any|i need|i want|what|do we|have we|suggest)\b/.test(t) ? (IDEAS.exec(t)?.[2] ?? null) : null);
const NUM = String.raw`(?:aed |dhs?\.? ?|dirhams? )?(\d[\d,]*(?:\.\d+)?) ?(k\b|thousand\b)?(?: ?(?:aed|dhs?|dirhams?)\b)?`;
const BETWEEN = new RegExp(String.raw`\b(?:between|from) ${NUM} (?:and|to) ${NUM}`), UNDER = new RegExp(String.raw`\b(?:(?:for )?(?:under|below|less than|up to|at most|not more than|no more than|max(?:imum)?(?: of)?|within)|(?:with |on |for )?an? budget of) ${NUM}`), OVER = new RegExp(String.raw`\b(?:over|above|more than|at least) ${NUM}`);
const READY = /\b(?:that (?:is|are) |which (?:is|are) )?(?:available(?: (?:right )?now)?|in stock|ready(?: now)?|(?:right )?now|today)\b/;
const ASKS = /^(?:please )?(?:(?:show|find|get|give)(?: me)?|search(?: for)?|look for|suggest|do (?:we|you) (?:sell|offer|have)|(?:is|are) there|(?:what|which)(?: kind of| kinds of| other)?|(?:i|we) (?:need|want)|any)\b/;
/** Money that isn't the price of a product. */
const OTHER = /\b(leads?|clients?|customers?|quot\w+|invoices?|bills?|orders?|jobs?|projects?|payments?|paid|pay|spen[dt]\w*|expenses?|discounts?|margins?|profits?|salar\w+|deals?|tasks?|suppliers?|vendors?|owes?|cost us|receipts?|deliver\w*|trucks?)\b/;
export type Limit = { minFils?: number; maxFils?: number; now?: boolean };
/** "Which sofas can I get under AED 3,000 in stock": the thing, and what it may cost. Null when no price is named. */
export function withinBudget(t: string): ({ item: string } & Limit) | null {
  if (OTHER.test(t)) return null;
  const fils = (n: string, k?: string) => Math.round(Number(n.replaceAll(",", "")) * (k ? 1000 : 1) * 100);
  const both = BETWEEN.exec(t), under = both ? null : UNDER.exec(t), over = both ? null : OVER.exec(t);
  if (!both && !under && !over) return null;
  const limit: Limit = both ? { minFils: Math.min(fils(both[1], both[2]), fils(both[3], both[4])), maxFils: Math.max(fils(both[1], both[2]), fils(both[3], both[4])) } : { ...(over && { minFils: fils(over[1], over[2]) }), ...(under && { maxFils: fils(under[1], under[2]) }) };
  if (![limit.minFils ?? 1, limit.maxFils ?? 1].every((n) => n > 0 && n <= 1e12)) return null;
  // "For up to 10 people" and "under 90 cm" are about something else.
  if (/(?:under|below|less than|up to|at most|than|max(?:imum)?|within|of|over|above|least|between|from) \d[\d,.]*(?: (?:and|to) \d[\d,.]*)? ?(?:people|persons?|pax|seat\w*|staff|guests|mm|cm|m|sqm|sqft|metres?|meters?|days?|weeks?|months?|years?|years|%|percent|kg|watts?|w)\b/.test(t)) return null;
  let left = t.replace(both?.[0] ?? "\0", " ").replace(under?.[0] ?? "\0", " ").replace(over?.[0] ?? "\0", " ").replace(/[?!.,]+/g, " ").replace(/\s+/g, " ").trim();
  // "3 seater sofa under 5000" said by itself is a search too. A sentence that starts another way is something to do.
  const asked = ASKS.test(left), now = READY.test(left);
  left = left.replace(ASKS, " ").replace(READY, " ").replace(/\b(can|could|do|should) (i|we|you) (get|have|buy|offer|sell|show|find|use|suggest|propose)\b|\b(?:is|are) there\b|\b(per|a|each) (piece|sqm|metre|meter|one|unit)\b/g, " ").replace(/^\s*(?:(?:me|all|some|any|a|an|the|our|your|good|nice|best|cheap)\s+)+/, " ").replace(/\b(that|which|cost\w*|price[ds]?|with|for|at|and|of|is|are|we|i|you|have|got)\s*$/, "").replace(/\s+/g, " ").trim();
  if (left.length < 3 || left.split(" ").length > (asked ? 6 : 4)) return null;
  return { item: left.slice(0, 60), ...limit, ...(now && { now }) };
}
export const findItem = (t: string) => /^(?:please )?(?:show(?: me)?|find(?: me)?|search(?: for)?|look for|do we (?:sell|offer|have))\s+(?:all |some |any |a |an |the |our |your )*(.{3,60}?)\s*[?.!]*$/.exec(t)?.[1] ?? null;
