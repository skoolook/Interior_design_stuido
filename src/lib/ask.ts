/**
 * Understands what someone types into the box on the first page. It is a fixed set of
 * things, matched by words, so the same words always do the same. When it isn't sure who
 * or what is meant it asks, and it never guesses. No database, so it can be unit-tested.
 */
import { readOff } from "./time-off";
import type { LeadStage, Role } from "@/db/schema";
import { itemWords } from "./buy-plan";
import { factOf, findItem, ideasFor, strangerIn, withinBudget, type Fact, type Limit } from "./facts";
import { STAGES } from "./leads";
import { spaceFrom, type SpaceKind } from "./planner";
import { readLead, readTask } from "./read-text";

import { spoken, vendorAsk, type VendorAsk, type VendorName } from "./ask-vendor";
import { understandBuying, type BuyIntent, type Buys } from "./ask-buy";

export type Who = { /** For those who buy: what is open with suppliers. */ buys?: Buys | null; /** Every supplier, for those who see costs. */ vendors?: VendorName[]; leads: { id: string; client: string; title: string; stage: LeadStage }[]; people: { id: string; name: string }[]; me: string; /** May add and move leads. */ sells: boolean; /** The time now, "14:05". */ clock?: string };
export const SHOWS = ["brief", "waiting", "yes", "today", "teams", "trips", "buy", "late", "unpaid", "quotes", "new", "month", "jobs", "company", "people", "grow", "lost", "week", "reports"] as const;
export type Show = (typeof SHOWS)[number];
/** The kinds of ready work someone can ask for by name. The key starts of the ideas each one means. */
export const KINDS = { price: ["draft", "quote"], bill: ["bill"], order: ["po", "submit", "award"], invoice: ["invoice"], design: ["options"], plan: ["plan"], any: [] } as const;
export type Kind = keyof typeof KINDS;
type On = { leadId: string; name: string };
export type Intent =
  | { do: "lead" }
  | { do: "show"; what: Show }
  | { do: "open"; lead: On }
  | { do: "move"; lead: On; from: LeadStage; stage: LeadStage }
  | { do: "said"; lead: On; talked: boolean; note: string | null; again: number | null }
  | { do: "note"; lead: On; note: string }
  | { do: "task"; title: string; dueOn: string; lead: On | null; to: { id: string; name: string } | null; call: boolean; at?: string | null }
  /** Everything of mine that is due goes to tomorrow; everyone who owes me something hears it now. */
  | { do: "shift" }
  | { do: "chase" }
  /** "I paid 120 for parking at Meadow Villa": noted, with the receipt to follow. */
  | { do: "spent"; fils: number; what: string; lead: On | null }
  /** Days off for whoever asks. */
  | { do: "off"; fromOn: string; toOn: string }
  | { do: "repeat"; title: string; every: "day" | "week" | "month"; from: string }
  | { do: "tell"; to: { id: string; name: string } | null; /** No name: the whole team. */ body: string; lead: On | null }
  /** How one person's work is going. */
  | { do: "review"; who: { id: string; name: string } }
  /** The day's most important moves, given to the people whose job they are. */
  | { do: "track" }
  /** Ask for the weekly report: one person, or everyone. */
  | { do: "report"; to: { id: string; name: string } | null; every: boolean }
  | { do: "price"; item: string }
  | { do: "how"; lead: On }
  /** Work Fitwise can do now, for one client or for a kind of work. */
  | { do: "offer"; about: On | null; kind: Kind }
  /** One question about the studio's own numbers. */
  | { do: "fact"; what: Fact; lead: On | null; item?: string }
  /** Something to look up in the catalogue. */
  | ({ do: "find"; item: string } & Limit)
  | { do: "ideas"; space: SpaceKind }
  /** A name that isn't among the clients this person sees. */
  | { do: "stranger"; name: string }
  | { do: "which"; leads: On[] }
  /** How good suppliers are, one or many. */
  | { do: "vendors"; ask: VendorAsk }
  | BuyIntent | { do: "award"; rfqs: string[]; supplierId: string | null; totalFils: number }
  | { do: "none" };

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, words: string) => new RegExp(`(?<![\\p{L}\\d])${esc(words)}(?![\\p{L}\\d])`, "u").test(text);
/** Words in many names say nothing about which one is meant. */
const COMMON = new Set(["villa", "villas", "apartment", "office", "offices", "shop", "cafe", "restaurant", "hotel", "studio", "residence", "the", "mr", "mrs", "ms", "dr", "al", "sample", "client", "tower", "house", "home", "design", "interiors", "llc", "group", "company"]);

/** The leads a text is about: a whole name beats a single word of it. */
export function findLeads(text: string, leads: Who["leads"]) {
  const t = plain(text);
  const whole = leads.filter((l) => has(t, plain(l.client)) || has(t, plain(l.title)));
  if (whole.length) {
    const longest = Math.max(...whole.map((l) => l.client.length));
    // "Sample client 11" also holds "Sample client 1": the longer name is the one that was typed.
    return whole.filter((l) => l.client.length === longest || has(t, plain(l.title)));
  }
  return leads.filter((l) => plain(l.client).split(/[^\p{L}\d]+/u).some((w) => w.length > 2 && !COMMON.has(w) && has(t, w)));
}

const STAGE_WORDS: [LeadStage, RegExp][] = [["negotiation", /\bnegotiat\w*/], ["quoted", /\bquot(ed|ation|e)\b/], ["design", /\bdesign\b/], ["survey", /\b(site )?survey\b/], ["qualified", /\bqualified\b/], ["won", /\bwon\b/], ["lost", /\blost\b/], ["new", /\bnew\b/]];
/** What an owner asks about the company. Only questions and wishes: "send the sales report to Noor" is a task. */
const TEAM = String.raw`(?:my |the |our |all |each |every )*(?:team|staff|people|sales ?(?:people|persons?|team|guys|men)?|employees?|everyone|everybody|colleagues?)`;
const OWNER: [Show, RegExp][] = [
  ["lost", /\bwhy (do|did|are|were) (we|i|they|clients?|customers?) (not )?(lose|losing|leave|leaving|say(ing)? no|win|winning)|\bwhere (do|are|did) (we|i) (win|lose|losing|winning)|\b(lost|losing) (leads?|clients?|customers?|jobs?|deals?)\b/],
  ["grow", /\b(increase|grow|growing|improve|raise|boost|maximi[sz]e|make|earn|get|need|want|bring)\b.*\b(profits?|profitab\w*|revenue|turnover|margins?|market share|more (sales|money|business|income|clients|customers|jobs)|earn more)\b|\bearn more\b|\b(increase|grow|improve|boost)\b.*\b(sales|business|company|income)\b|\bmarket share\b|\bhow (much )?profit|\bare we (making money|profitable)/],
  ["people", new RegExp(String.raw`\bproductiv\w*|\bunder ?perform\w*|\bwho('s| is| are)?( the)?( not)?( \w+)? (lagging|slow|slacking|falling behind|off track|out of track|doing (well|best|worst|good|bad)|performing|working|best|worst|top|on track)|\bwho (needs help|is not|isn't)|\bhow('s| is| are| was) ${TEAM}( team)?( doing| performing| going| working)|\b(analy[sz]e|review|check|compare|rate) ${TEAM}\b|\b(team|staff|people|sales ?\w*|employees?|everyone|individual)('s)? (performance|results|review|analysis)\b`)],
  ["company", /\bhow('s| is| are) (my |the |our )?(company|business|studio|firm|we)( (doing|going|running|performing))?\b|\b(daily|company|owner|ceo|full|business|status|today's|this morning's) report\b|^report( to me)?$|\b(audit|analy[sz]e|review|check) (my |the |our |this )?(whole |entire )?(company|business|studio|firm|everything|departments and people)\b|\b(what|where|who)('s| is| are|)( we| it| things?| they)? (lacking|slipping|going wrong|off track|out of track|getting out of track|losing money)|\b(off|out of) track\b|\bfull picture\b|\beverything (that is |that's )?(going on|happening)|\bwhat('s| is) (going on|happening|the problem|wrong)( in| with)?( (my|the|our) (company|business|studio))?$|\bwhat (should|must|do) i (worry about|look at|fix|know)( first| today)?/],
  ["reports", /\b(excel|spread ?sheets?|registers?)\b|\b(all|every) (of )?(the |my |our )?reports?\b|^(make|generate|create|download|prepare|get|give)( me)? (the |my |our )?reports\b/],
  ["week", /^(show |read |open |see )?(me )?(the |my |all |this week's )*weekly reports?\b|\bwho (sent|hasn't sent|has sent|didn't send) .*reports?\b/],
];
const SHOW: [Show, RegExp][] = [
  ["brief", /^((please )?(give me |read( me)? )?(a |my |the )?(daily |morning )?brief(ing)?( me)?|good (morning|afternoon|evening)|how (does|is) my day( look(ing)?)?( like)?|what did i miss|catch me up)\s*[?!.]*$/],
  ["waiting", /\b(who owes me( something| work)?|(what|who) am i waiting (for|on)|waiting for others|what did i (ask|give) (for|others|out)|with others)\b/],
  ["yes", /\b(needs? my (yes|approval|ok|okay|decision)|(waiting|waits?) for (me|my (yes|approval))|(to|must|should i|can i) approve|approvals?|what can you do( for me)?( now)?|what is ready)\b/],
  ["trips", /\b(trucks?|trips?|gate ?pass(es)?|pick.?ups?|collections?|logistics|drivers?)\b/],
  ["teams", /\b(departments?|pending (work|tasks?|things)|who is (busy|behind|free|late)|how (is|are) (the team|the teams|everyone|everybody)( doing)?|what is (everyone|everybody|the team) doing)\b/],
  ["buy", /\b(what (should|do|must|to)( i| we)?( have to| need to)? (order|buy)|what needs (ordering|buying)|to (order|buy)( next| soon)?\s*\??$)/],
  ["unpaid", /\b(who (hasn't|has not|didn't) paid|unpaid|who owes|owed|money due|late payments?|outstanding)\b/],
  ["unpaid", /^how much( money| is)*( is)? (overdue|late)\b/],
  ["late", /\b(what('s| is| are)? late|overdue|show( me)? late|late (jobs|tasks|things|work)|behind)\b/],
  ["quotes", /\b(open quot\w+|quotations?( waiting| open)?|quotes)\s*\??$/],
  ["new", /\b(new leads|not called|who (should|do) i call|leads waiting)\b/],
  ["month", /\b(this month|my target|how much (did|have) (we|i) (sold|sell|won|win)|sales so far)\b/],
  ["jobs", /\b(happening|going on) (on|at) (the )?sites?\b|\b(jobs|projects|on site|sites)\s*\??$/],
  ["today", /\b(what('s| is)? (next|today)|my (day|list|tasks)|today|what (should|do) i do( now| next| today)?)\s*\??$/],
];
/** Where a lead's name is only a help, the sentence is about something else. */
const TASKY = /^(call|phone|ring|whatsapp|message|email|send|order|book|check|visit|meet|ask|remind|buy|measure|prepare|get|give|tell|follow|confirm|draw|pay|invoice|fix|clean|print|bring|make|write|review|finish|update|collect|deliver|pick|start|plan|arrange|share|request|chase|talk to)\b/;

/** The word people use for a kind of space. */
const SPACE_WORDS: Record<string, string> = { villa: "home", house: "home", flat: "home", apartment: "home", family: "home", offices: "office", restaurants: "restaurant", cafe: "restaurant", coffee: "restaurant", bakery: "restaurant", store: "shop", retail: "shop", boutique: "shop", showroom: "shop", hospital: "clinic", dentist: "clinic", kindergarten: "nursery", classroom: "school" };
const spaceWord = (w: string) => SPACE_WORDS[w] ?? w;

export function understand(input: string, now: string, who: Who, chosen?: string, /** The lead on screen, or the one just talked about. */ near?: string): Intent {
  const text = input.replace(/\s+/g, " ").trim().slice(0, 4000);
  const t = plain(text);
  if (t.length < 2) return { do: "none" };
  const read = readLead(input);
  if (who.sells && text.length > 20 && (read.phone || read.email) && (read.projectType || read.budgetMaxAed || read.areaSqft || read.channel)) return { do: "lead" };
  if (who.sells && /^(add|new|create)( a| new)* lead\b/.test(t)) return { do: "lead" };

  // "Is Omar Trading reliable" is about the supplier, "how is Omar doing" about the colleague.
  const firms = (who.vendors ?? []).filter((v) => !who.people.some((p) => plain(p.name).split(" ")[0] === spoken(v.name) && !has(t, plain(v.name))));
  const vendors = chosen ? null : vendorAsk(text, firms), one = vendors && "one" in vendors;
  // "Compare them for the marble" is about their quotes for it.
  if (vendors && one && !/\bcompare\b.*\bfor\b/.test(t)) return { do: "vendors", ask: vendors };

  const buying = !chosen && who.buys ? understandBuying(text, now, who.buys, who.clock, who.people.filter((p) => p.id !== who.me).flatMap((p) => [p.name, p.name.split(" ")[0]])) : null;
  // "Who is the best supplier?" is about their record. Quotes are meant once an item or an offer is named.
  if (buying && !(buying.do === "compare" && vendors && !one && !/\b(quotes?|offers?|prices?|for|cheapest)\b/.test(t))) return buying;
  if (vendors && (one || !findLeads(text, who.leads).length)) return { do: "vendors", ask: vendors };

  const named = chosen ? who.leads.filter((l) => l.id === chosen) : findLeads(text, who.leads);
  // "Call them tomorrow" means the one just talked about.
  const theirs = /\b(them|him|her|they|he|she|it|this( lead| job| client)?|the client)\b/.test(t);
  const close = who.leads.filter((l) => l.id === near);
  const found = named.length ? named : theirs ? close : [];
  const on = (l: Who["leads"][number]): On => ({ leadId: l.id, name: l.client });
  const needsOne = (make: (l: Who["leads"][number]) => Intent): Intent => (found.length === 1 ? make(found[0]) : !found.length && close.length ? make(close[0]) : found.length ? { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) } : { do: "none" });

  if (/^(move|push|put|shift|leave) (everything|it all|all( of (it|them))?|the rest|my (day|list|tasks))( off)?( to| till| until| for)? tomorrow$/.test(t)) return { do: "shift" };
  if (/^(chase|remind|nudge|push) (them|everyone|everybody|all)( all)?( now| again)?$/.test(t) && !(near && /them$/.test(t))) return { do: "chase" };
  if (/\bweekly reports?\b/.test(t) && /^(ask|get|tell|assign|give|request|collect|send|i need|i want|make|have|let|remind)\b/.test(t)) {
    const to = who.people.filter((p) => p.id !== who.me && (has(t, plain(p.name)) || has(t, plain(p.name).split(" ")[0])));
    return { do: "report", to: to.length === 1 ? to[0] : null, every: /\b(every|each) (week|friday)\b|\bfrom now on\b|\bautomatic/.test(t) };
  }
  if (/^(get|bring|put|keep|pull|push) (the |my |our |all )*(team|staff|everyone|everybody|them|company|business|people|things|us|departments?|sales ?\w*)( all| everyone)? (back )?(on|in|into|to|onto)( the)? (right )?track( again)?$|^(assign|give out|hand out|share out|distribute) (the |these |those |all |today's |out )*(tasks?|work|moves|them|jobs)( all)?( to (the |my )?(team|everyone|everybody|them|departments?|right people))?$|^(fix|solve|sort) (it|them|this|these|that|everything|the problems?)( all)?$/.test(t)) return { do: "track" };
  const off = readOff(text, now);
  if (off) return { do: "off", ...off };
  const every = t.match(/\bevery (day|morning|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (every) {
    const day = /day$/.test(every[1]) && every[1] !== "day";
    const title = text.replace(new RegExp(`\\s*\\bevery ${every[1]}\\b[,:]?`, "i"), "").trim();
    if (title.length < 3) return { do: "none" };
    return { do: "repeat", title: title[0].toUpperCase() + title.slice(1, 200), every: every[1] === "month" ? "month" : every[1] === "day" || every[1] === "morning" ? "day" : "week", from: day ? readTask(`x on ${every[1]}`, now).dueOn : now };
  }

  if (who.sells && /^(move|put|set|mark|change)\b/.test(t)) {
    // The words after "to" or "as" name the step, so a client called "Design House" doesn't.
    const end = t.match(/\b(?:to|as|in|into)\s+([^,.]+)$/)?.[1] ?? t.split(" ").at(-1)!;
    const stage = STAGE_WORDS.find(([, re]) => re.test(end))?.[0];
    // "Move the sofa to the new design" is about a sofa: what isn't a lead stays untouched.
    if (stage && (named.length || theirs || new RegExp(`^(move|put|set|mark|change) (to|as|in|into) `).test(t))) return needsOne((l) => ({ do: "move", lead: on(l), from: l.stage, stage }));
  }

  const paid = text.match(/^(?:i|we) (?:have |just |already )*(?:paid|spent) (?:about )?(?:aed |dhs?\.? |dirhams? )?([\d,]+(?:\.\d{1,2})?)(?:\s*(?:aed|dhs?|dirhams?))?(?: cash| in cash)?\s+(?:for|on|to buy)\s+(.+)$/i);
  if (paid && Number(paid[1].replaceAll(",", "")) > 0) {
    if (found.length > 1) return { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
    const l = found[0] ?? null;
    // The client's name says which job, not what was bought.
    const cut = l ? paid[2].replace(new RegExp(`\\s*(?:\\b(?:at|for|on|in)\\s+)?(?:the\\s+)?${esc(l.client)}(?:'s)?(?:\\s+(?:job|site|project))?`, "i"), "") : paid[2];
    const what = cut.replace(/[\s.!]+$/, "").trim() || paid[2];
    return { do: "spent", fils: Math.round(Number(paid[1].replaceAll(",", "")) * 100), what: (what[0].toUpperCase() + what.slice(1)).slice(0, 120), lead: l ? on(l) : null };
  }

  const note = (re: RegExp) => { const m = text.match(re); return m ? m[1].trim() : null; };
  const again = (() => { const m = t.match(/\bcall (?:back |again |them |him |her )*(.*)$/); if (!m || !/tomorrow|next|\bin \d|\bon /.test(m[1])) return null; const due = readTask(m[0], now).dueOn; return due === now ? null : Math.round((Date.parse(due) - Date.parse(now)) / 86_400_000); })();
  if (who.sells && /\b(no answer|didn't (answer|pick up)|did not answer|not answering|no reply)\b/.test(t)) return needsOne((l) => ({ do: "said", lead: on(l), talked: false, note: null, again: again ?? 1 }));
  if (who.sells && /^(i )?(just )?(talked|spoke|called|met)( to| with)?\b/.test(t)) return needsOne((l) => ({ do: "said", lead: on(l), talked: true, note: note(/[,:.]\s*(.+)$/), again }));
  if (who.sells && /^note\b/.test(t)) return needsOne((l) => { const body = note(/[:,]\s*(.+)$/); return body ? { do: "note", lead: on(l), note: body } : { do: "none" }; });

  const wanted = !named.length && (!TASKY.test(t) || /^(get|give)\b/.test(t)) ? withinBudget(t) : null;
  if (wanted) return { do: "find", ...wanted };
  if (!/^(tell|ask|remind|show|give|check) (?!me\b)/.test(t) || named.length === 0) {
    const about = named.length > 0 || (theirs && close.length > 0 && !factOf(t, false));
    const f = factOf(t, about), stranger = !named.length && strangerIn(t);
    if (stranger && !who.people.some((p) => has(stranger, plain(p.name).split(" ")[0]))) return { do: "stranger", name: stranger };
    const space = named.length ? undefined : spaceFrom(spaceWord(ideasFor(t) ?? ""));
    if (space) return { do: "ideas", space };
    if (f && !who.people.some((p) => p.id !== who.me && new RegExp(`^(tell|ask|remind|give) ${esc(plain(p.name).split(" ")[0])}\\b`).test(t))) {
      if (!about || f.what === "stock") return { do: "fact", what: f.what, lead: null, ...(f.item && { item: f.item }) };
      return needsOne((l) => ({ do: "fact", what: f.what, lead: on(l) }));
    }
  }
  // A colleague, when no client has that name: "how is Omar doing", "review Lina".
  const mate = /^(how('s| is| are|s| am| was)|review|analy[sz]e|check on|what('s| is)|is|show me|tell me about|status of|audit)\b/.test(t) && !named.length
    ? /^how('s| is| am) (i|am i)\b|^how am i\b/.test(t) ? who.people.find((p) => p.id === who.me) : ((l) => (l.length === 1 ? l[0] : undefined))(who.people.filter((p) => has(t, plain(p.name)) || (plain(p.name).split(" ")[0].length > 2 && has(t, plain(p.name).split(" ")[0]))))
    : undefined;
  if (mate) return { do: "review", who: { id: mate.id, name: mate.name } };
  if (/^(how('s| is| are|s)|status|state|update on|where are we|what about|what's happening|news)\b/.test(t) && (named.length || close.length)) return needsOne((l) => ({ do: "how", lead: on(l) }));

  if (!named.length && !/^(call|phone|ring|whatsapp|email|send|order|book|buy|visit|draft|remind|ask|tell)\b/.test(t)) {
    const about = OWNER.find(([, re]) => re.test(t));
    if (about) return { do: "show", what: about[0] };
  }

  // "Last price of porcelain tiles", "what did we pay for marble?"
  if (/^((the )?(last|best|lowest|cheapest) (price|rate|cost)|cheapest|what (did|do|have) (we|i|you) (usually )?(pay|paid)|(what('s| is| was) )?the (last |best |lowest )?(price|rate|cost) (of|for)|(price|rate|cost) (of|for)|who sells)\b/.test(t)) {
    const item = itemWords(t);
    return item ? { do: "price", item: item.slice(0, 80) } : { do: "none" };
  }
  // "Draft the price for Atlas", "approve the bills", "make the design options for Cove"
  const offer = t.match(/^(?:please )?(?:can you )?(approve|accept|draft|price|award|make|do|prepare|start|calculate|work out)\b(.*)$/);
  if (offer && !/\b(today|tomorrow|next|on|by|every|in \d)\b/.test(offer[2])) {
    const w = offer[2];
    const kind: Kind | null = /\b(prices?|quotations?|quotes?|estimates?|boq)\b/.test(w) || /^(draft|price|calculate|work out)$/.test(offer[1]) ? "price" : /\bbills?\b/.test(w) ? "bill" : /\b(orders?|pos?|purchase)\b/.test(w) ? "order" : /\binvoices?\b/.test(w) ? "invoice" : /\b(designs?|options?|layouts?)\b/.test(w) ? "design" : /\b(programmes?|site plan|schedule)\b/.test(w) ? "plan" : /^(approve|accept|award)$/.test(offer[1]) || /^ (it|it all|everything|all( of it)?|my work|the work)$/.test(w) ? "any" : null;
    if (kind) {
      if (found.length > 1) return { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
      return { do: "offer", about: found[0] ? on(found[0]) : null, kind };
    }
  }
  if (!TASKY.test(t)) {
    const show = SHOW.find(([, re]) => re.test(t));
    if (show) return { do: "show", what: show[0] };
  }

  // "Ask Omar to send the samples tomorrow", "give Omar a task: …"
  const others = who.people.filter((p) => p.id !== who.me);
  const asks = text.match(/^(?:ask|tell|remind|get|message)\s+(.+?)\s+to\s+(.+)$/i) ?? text.match(/^(?:give|assign)\s+(.+?)\s+(?:a |the )?task:?\s+(?:to\s+)?(.+)$/i)
    // "Assign the tile order to Omar by Thursday"
    ?? ((m) => (m && others.some((p) => plain(p.name) === plain(m[2]) || plain(p.name).split(" ")[0] === plain(m[2])) ? [m[0], m[2], `${m[1].replace(/^(?:a |the )?task(?: of| to|:)?\s+/i, "")}${m[3]}`] : null))(text.match(/^(?:assign|give|hand)\s+(.+)\s+to\s+(\p{L}+)((?:\s+.*)?)$/iu));
  if (asks && plain(asks[1]) !== "me") {
    const name = plain(asks[1]);
    const to = others.filter((p) => plain(p.name) === name || plain(p.name).split(" ")[0] === name);
    if (to.length === 1) {
      const task = readTask(asks[2], now, who.clock);
      const leads = chosen ? found : findLeads(asks[2], who.leads);
      if (leads.length > 1) return { do: "which", leads: leads.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
      return { do: "task", title: task.title, dueOn: task.dueOn, lead: leads[0] ? on(leads[0]) : null, to: to[0], call: task.call, ...(task.at && { at: task.at }) };
    }
  }
  // "Tell Omar the client wants oak", "message everyone: …", "ask Lina when the plan is ready"
  const says = text.match(/^(ask|tell|message|let|write to)\s+(.+)$/i);
  if (says) {
    const rest = plain(says[2]);
    const all = rest.match(/^(everyone|everybody|all|the team|the whole team|my team)(?![\p{L}\d])/u)?.[1];
    const hits = all ? [] : others.filter((p) => has(rest, plain(p.name)) && rest.startsWith(plain(p.name)));
    const byFirst = all || hits.length ? hits : others.filter((p) => { const f = plain(p.name).split(" ")[0]; return rest.startsWith(f) && has(rest, f); });
    if (all || byFirst.length === 1) {
      const name = all ?? (hits.length ? plain(byFirst[0].name) : plain(byFirst[0].name).split(" ")[0]);
      const body = says[2].slice(name.length).replace(/^\s*(know\b)?\s*(that\b)?[\s:,]*/i, "").trim();
      if (body.length < 2) return { do: "none" };
      const about = chosen ? named : findLeads(body, who.leads);
      const ask = says[1].toLowerCase() === "ask" && !/[?.!]$/.test(body);
      return { do: "tell", to: all ? null : byFirst[0], body: (body[0].toUpperCase() + body.slice(1) + (ask ? "?" : "")).slice(0, 1000), lead: about.length === 1 ? on(about[0]) : null };
    }
  }
  if (TASKY.test(t)) {
    const task = readTask(text, now, who.clock);
    if (!task.at && task.title.split(" ").length < 2) return { do: "none" };
    if (found.length > 1) return { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
    return { do: "task", title: task.title, dueOn: task.dueOn, lead: found[0] ? on(found[0]) : null, to: null, call: task.call && !!found[0], ...(task.at && { at: task.at }) };
  }
  if (found.length === 1) return { do: "open", lead: on(found[0]) };
  if (found.length > 1) return { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
  // Said in a way nobody foresaw: a question about something it knows still gets that answer. It only shows, so a wrong guess costs nothing.
  if (/\?$|^(what|who|how|where|why|when|which|is|are|do|does|did|can|could|should|show|tell|give|any|i want to (know|see)|let me (know|see)|explain|analy[sz]e|check)\b/.test(t)) {
    const topic = TOPICS.find(([, re]) => re.test(t));
    const item = findItem(t);
    if (item && !topic) return { do: "find", item };
    if (topic) return { do: "show", what: topic[0] };
  }
  return { do: "none" };
}
const TOPICS: [Show, RegExp][] = [
  ["unpaid", /\b(paid|pay|payments?|invoices?|cash|collect\w*|owes?)\b/], ["quotes", /\b(quot\w+|estimat\w+|proposals?)\b/], ["new", /\b(new (clients?|customers?|enquir\w+)|enquir\w+)\b/],
  ["trips", /\b(deliver\w*|trucks?|gates?|logistics)\b/], ["buy", /\b(materials?|suppliers?|vendors?|purchas\w+|procurement)\b/], ["month", /\b(targets?|sold|won)\b/], ["people", /\b(team|staff|employees?|salesp\w+|colleagues?)\b/],
  ["teams", /\bdepartments?\b/], ["grow", /\b(profits?|revenue|margins?|market|money|sales|loss(es)?|losing)\b/], ["jobs", /\b(projects?|sites?|handovers?|jobs?)\b/], ["today", /\b(tasks?|to ?do|today|next|pending)\b/], ["company", /\b(company|business|studio|problems?|wrong|issues?|risks?)\b/],
];
export const stageName = (s: LeadStage) => STAGES.find((x) => x.id === s)!.label;

/** What each role is offered to try first. */
export const CHIPS: Partial<Record<Role, string[]>> = {
  owner: ["Brief me", "How is my company?", "What needs my yes?", "Get the team on track", "How do we earn more?", "Who is off track?"],
  sales_manager: ["Brief me", "Who is off track?", "What needs my yes?", "Get the team on track", "How do we earn more?"],
  salesperson: ["Brief me", "What's next?", "New leads", "This month", "Call my best client tomorrow", "Which sofas are under AED 3,000?"],
  sales_coordinator: ["Brief me", "New leads", "Open quotations", "What is late?"],
  designer: ["Brief me", "What's next?", "Jobs", "Order samples tomorrow", "Which sofas are under AED 3,000?"],
  estimator: ["Brief me", "Draft my prices", "Open quotations", "What's next?"],
  buyer: ["Brief me", "What can you do for me?", "What should I order?", "Who are my preferred vendors?", "Check deliveries every Monday"],
  project_manager: ["Brief me", "What should I order?", "Jobs", "What is late?", "Site meeting every Sunday"],
  surveyor: ["Brief me", "What's next?", "Jobs"],
  accountant: ["Brief me", "Who hasn't paid?", "Make the invoices", "Send the VAT papers every month"],
};
