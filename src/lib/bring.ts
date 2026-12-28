/** Reads the lists a firm keeps in Excel: its enquiries, running jobs and suppliers. No database, so it can be unit-tested. */
import type { LeadStage, ProjectType, Trade } from "@/db/schema";
import { bankAmount, bankDay } from "./bank";
import { western } from "./digits";
import { phoneKey } from "./contacts";
import type { Channel } from "./leads";

export const BRINGS = { enquiries: "Enquiries", jobs: "Running jobs", suppliers: "Suppliers" } as const;
export type BringKind = keyof typeof BRINGS;
export const isBring = (v: unknown): v is BringKind => typeof v === "string" && Object.hasOwn(BRINGS, v);
export const MOST_ROWS = 500;

export type Enquiry = { name: string; company: string | null; phone: string | null; email: string | null; title: string | null; type: ProjectType; place: string | null; areaSqft: number | null; budgetAed: number | null; stage: Exclude<LeadStage, "won">; owner: string | null; channel: Channel; note: string | null; on: string | null };
export type Job = { name: string; phone: string | null; email: string | null; title: string; type: ProjectType; place: string | null; valueFils: number; receivedFils: number; start: string | null; finish: string | null; /** Null when the list doesn't say. */ progress: number | null; done: boolean; owner: string | null };
export type Vendor = { name: string; trades: Trade[]; contactName: string | null; phone: string | null; email: string | null; address: string | null; trn: string | null; paymentTerms: string | null; leadTimeDays: number | null };
export type Items = { enquiries: Enquiry[]; jobs: Job[]; suppliers: Vendor[] };
export type Brought = { [K in BringKind]: { kind: K; items: Items[K]; skipped: { who: string; why: string }[] } }[BringKind];

type Field = "client" | "company" | "contact" | "phone" | "email" | "title" | "type" | "place" | "area" | "budget" | "stage" | "owner" | "channel" | "note" | "date" | "value" | "received" | "start" | "finish" | "progress" | "supplier" | "trade" | "trn" | "terms" | "lead";
const headOf = (t: string) => western(t).toLowerCase().replace(/%/g, " percent ").replace(/\(.*?\)|\baed\b|\bdhs?\b/g, " ").replace(/[^a-z]+/g, " ").trim();
const PEOPLE: [Field, RegExp][] = [
  ["email", /\be ?mail/], ["phone", /phone|mobile|whats ?app|\btel\b|contact (no|number)/], ["company", /^(company|organi[sz]ation|firm)( name)?$/],
  ["client", /^(client|customer|lead|owner|employer)( s)?( name)?$|^(client|customer) (company|contact)$|^name$|^contact( name| person)?$/],
  ["title", /^(project|job|site|work|enquiry|inquiry)( name| title| description| details)?$|^(description|scope|requirement)( of works?)?$|^nature of work$/],
  ["type", /^(project |job |property |unit )?(type|category|sector)$/], ["place", /location|address|community|^area name$|emirate|^city$/],
  ["owner", /sales ?(person|man|executive|engineer|rep)?$|assigned|handled by|attended by|responsible|account manager/],
];
const HEADS: Record<BringKind, [Field, RegExp][]> = {
  enquiries: [...PEOPLE, ["budget", /budget|estimated value|expected value|quot(e|ed|ation) (value|amount)|^(amount|value)$/], ["area", /^(area|size)( sq ?ft| sqft| in sq ?ft)?$|sq ?ft|square f/], ["stage", /status|stage/], ["channel", /source|came from|how did|referred|channel/], ["note", /note|remark|comment|follow ?up/], ["date", /date|received on|^day$/]],
  jobs: [...PEOPLE, ["received", /(received|collected|paid)( to date| amount| till date| with vat| so far)?$|^(amount |payments? |total )(received|collected|paid)/], ["value", /(contract|project|job|order|lpo|po|agreed|revised contract) (value|amount|sum|price)$|^(value|amount|contract|price)$/], ["progress", /percent|progress|completion status|work done/], ["start", /start|commence|mobili[sz]/], ["finish", /finish|complet|hand ?(ing )?over|end date|^end$|target|deadline|due/], ["stage", /status|stage/]],
  suppliers: [["supplier", /^(supplier|vendor|sub ?contractor)( s)?( name| company)?$|^(company|name)( name)?$/], ["email", /\be ?mail/], ["phone", /phone|mobile|whats ?app|\btel\b|contact (no|number)/], ["contact", /contact|person|sales ?man|representative/], ["trade", /trade|category|material|product|scope|suppl(y|ies)|service|type|speciali/], ["trn", /\btrn\b|vat (no|number|reg)|tax (reg|no)/], ["terms", /terms|credit/], ["lead", /lead time|delivery time/], ["place", /address|location|city|emirate/]],
};
/** Lists that name clients or suppliers but are about something else. */
const OTHER = /\b(lpo|po|bill|invoice|snag|variation|cheque|grn) ?(no|number|date|ref)?\b|^(qty|quantity|unit|unit price|rate|debit|credit|balance|basic salary|days late|step|due|ref)$/;
type Read = { kind: BringKind; row: number; at: Partial<Record<Field, number>>; score: number };

function headsIn(rows: string[][], kind: BringKind): Read | null {
  let best: Read | null = null;
  rows.slice(0, 40).forEach((r, row) => {
    const at: Read["at"] = {}, named = r.map(headOf);
    named.forEach((h, n) => { const k = h && HEADS[kind].find(([f, re]) => at[f] == null && re.test(h))?.[0]; if (k) at[k] = n; });
    // "Company" is the client when nobody else is named.
    if (at.client == null && at.company != null) { at.client = at.company; delete at.company; }
    const score = Object.keys(at).length;
    const ok = kind === "suppliers" ? at.supplier != null && score >= 2 && (named.some((h) => /supplier|vendor|contractor/.test(h)) || at.trade != null || at.trn != null)
      : kind === "jobs" ? at.client != null && at.value != null && (at.received != null || at.start != null || at.finish != null || at.progress != null)
      : at.client != null && (at.phone != null || at.email != null || at.stage != null || at.title != null) && score >= 2;
    if (ok && score > (best?.score ?? 0)) best = { kind, row, at, score };
  });
  return best;
}
/** What kind of list this is, or nothing when it is about something else, such as orders or invoices. */
export function kindOfSheet(rows: string[][]): BringKind | null {
  const found = (["jobs", "suppliers", "enquiries"] as const).map((k) => headsIn(rows, k)).filter((x): x is Read => !!x);
  const other = (x: Read) => rows[x.row].map(headOf).filter((h) => OTHER.test(h) && !/^(lpo|po) (value|amount)$/.test(h)).length;
  return found.filter((x) => !other(x)).sort((a, b) => (b.kind === "jobs" ? 2 : b.kind === "suppliers" ? 1 : 0) + b.score - ((a.kind === "jobs" ? 2 : a.kind === "suppliers" ? 1 : 0) + a.score))[0]?.kind ?? null;
}

const TYPES: [ProjectType, RegExp][] = [["f_and_b", /restaurant|caf[eé]|coffee|bakery|kitchen (?:central|cloud)|f ?& ?b|food/i], ["hospitality", /hotel|resort|hospitality|serviced/i], ["retail", /shop|retail|store|showroom|boutique|kiosk|mall/i], ["office", /office|corporate|workspace|\bhq\b/i], ["apartment", /apartment|flat\b|penthouse|studio/i], ["villa", /villa|town ?house|palace|majlis|mansion|house/i]];
export const typeOf = (...said: (string | null)[]): ProjectType => { for (const t of said) { const k = t && TYPES.find(([, re]) => re.test(t))?.[0]; if (k) return k; } return "other"; };
const STAGES: [LeadStage, RegExp][] = [["lost", /lost|cancel|reject|dead|declin|not interested|regret|dropped|closed$/i], ["won", /\bwon\b|award|confirm|signed|convert|accepted|lpo received/i], ["negotiation", /negotiat|revis|final/i], ["quoted", /quot|sent|submitted|offer|proposal|tender/i], ["design", /design|drawing|layout|3d/i], ["survey", /survey|visit|measure/i], ["qualified", /qualif|follow|contact|hot|warm|progress|discuss|interested|meeting|called/i]];
const stageOf = (t: string | null): LeadStage => (t && STAGES.find(([, re]) => re.test(t))?.[0]) || "new";
const CHANNELS: [Channel, RegExp][] = [["whatsapp", /whats/i], ["instagram", /insta|facebook|social|tiktok/i], ["website", /web|google|online|seo|email/i], ["phone", /phone|call/i], ["walk_in", /walk|showroom/i], ["repeat_client", /repeat|existing|old client/i], ["referral", /refer|friend|agent|broker/i]];
const TRADE_WORDS: [Trade, RegExp][] = [
  ["joinery", /join|carpent|wood|cabinet|veneer|laminate|mdf|ply|door/i], ["mep", /electr|cable|switch|\bmep\b|hvac|\ba\/?c\b|air ?con|duct|chiller|fire|plumb/i], ["sanitary", /sanitary|bathroom|faucet|mixer/i], ["flooring", /floor|carpet|parquet|vinyl|epoxy/i], ["stone_tile", /tile|marble|stone|granite|ceramic|quartz/i],
  ["painting", /paint|wall ?paper|coating/i], ["lighting", /light|chandelier/i], ["furniture", /furnitur|sofa|chair|desk|loose/i], ["ceilings", /ceiling|gypsum/i], ["partitions", /partition|dry ?wall|gypsum|block ?work/i], ["glass_metal", /glass|alumin|steel|metal|mirror/i], ["soft_furnishings", /curtain|blind|fabric|upholster|cushion|rug/i], ["appliances", /applianc|oven|kitchen equip/i], ["demolition", /demoli|dismantl|debris/i],
];
const DONE = /complet|hand(ed)? ?over|finish|closed|delivered/i, OFF = /cancel|terminat|lost/i;

/** A share of the work. Excel keeps 45% as 0.45, people also write 45. */
function shareOf(texts: string[]) {
  const n = texts.map((t) => { const m = /^(\d+(?:\.\d+)?)\s*(%?)$/.exec(western(t).trim()); return m ? { v: +m[1], pct: !!m[2] } : null; });
  const parts = n.every((x) => !x || x.pct || x.v <= 1);
  return n.map((x) => (x ? Math.round(x.pct || !parts ? x.v : x.v * 100) : null)).map((v) => (v == null || v > 100 ? null : v));
}

export function readBring(rows: string[][], kind: BringKind): Brought | null {
  const head = headsIn(rows, kind);
  if (!head) return null;
  const { at } = head, body = rows.slice(head.row + 1).filter((r) => r.some((c) => c.trim()));
  const skipped: { who: string; why: string }[] = [], seen = new Set<string>();
  const cell = (r: string[], f: Field, max = 200) => (at[f] == null ? "" : (r[at[f]!] ?? "").replace(/\s+/g, " ").trim()).slice(0, max).replace(/^(-+|n\/?a|nil|tba|tbc)$/i, "") || null;
  const phoneIn = (r: string[]) => { const p = western(cell(r, "phone", 60) ?? ""), whole = /^\d(\.\d+)?e\+?\d+$/i.test(p) ? String(Number(p)) : p; return phoneKey(whole) ? whole.slice(0, 40) : null; };
  const emailIn = (r: string[]) => { const e = cell(r, "email")?.toLowerCase(); return e && /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(e) ? e : null; };
  const amount = (r: string[], f: Field) => { const t = cell(r, f, 40); return t == null ? null : bankAmount(t); };
  const day = (r: string[], f: Field) => { const t = cell(r, f, 40); return t ? bankDay(t) : null; };
  /** The rows that are a line of the list, with why the others aren't. */
  const each = <X,>(f: (r: string[], skip: (why: string) => null, n: number) => X | null, key: (x: X) => string) => body.flatMap((r, n) => {
    const who = cell(r, "client", 60) ?? cell(r, "supplier", 60) ?? r.find((c) => /\p{L}/u.test(c))?.trim().slice(0, 60) ?? "A row";
    if (/^(grand |sub ?)?totals?\b/i.test(who)) return [];
    const skip = (why: string) => { skipped.push({ who, why }); return null; };
    const x = f(r, skip, n);
    if (!x) return [];
    if (seen.has(key(x))) { skip("twice in this list"); return []; }
    seen.add(key(x));
    return [x];
  });
  if (kind === "suppliers") {
    const items = each<Vendor>((r, skip) => {
      const name = cell(r, "supplier");
      if (!name) return skip("no name");
      const said = cell(r, "trade"), trn = (cell(r, "trn", 40) ?? "").replace(/\D/g, ""), lead = Number(/\d+/.exec(western(cell(r, "lead", 40) ?? ""))?.[0] ?? NaN), weeks = /week/i.test(cell(r, "lead", 40) ?? "");
      return { name, trades: said ? TRADE_WORDS.filter(([, re]) => re.test(said)).map(([t]) => t) : [], contactName: cell(r, "contact"), phone: phoneIn(r), email: emailIn(r), address: cell(r, "place", 300), trn: trn.length === 15 ? trn : null, paymentTerms: cell(r, "terms"), leadTimeDays: Number.isFinite(lead) && lead * (weeks ? 7 : 1) <= 365 ? lead * (weeks ? 7 : 1) : null };
    }, (x) => x.name.toLowerCase());
    return { kind, items, skipped };
  }
  if (kind === "jobs") {
    const share = at.progress == null ? body.map(() => null) : shareOf(body.map((r) => r[at.progress!] ?? ""));
    const items = each<Job>((r, skip, n) => {
      const name = cell(r, "client") ?? cell(r, "company"), said = cell(r, "stage"), value = amount(r, "value"), got = amount(r, "received") ?? 0, start = day(r, "start"), finish = day(r, "finish");
      if (!name) return skip("no client");
      if (said && OFF.test(said)) return skip("cancelled");
      if (!value || value < 100) return skip("no contract value");
      if (got < 0) return skip("the money received is below zero");
      if (start && finish && finish < start) return skip("it finishes before it starts");
      const type = typeOf(cell(r, "type"), cell(r, "title"), name), done = share[n] === 100 || (!!said && DONE.test(said) && (share[n] ?? 100) >= 95);
      return { name, phone: phoneIn(r), email: emailIn(r), title: cell(r, "title", 160) ?? name, type, place: cell(r, "place"), valueFils: value, receivedFils: got, start, finish, progress: done ? 100 : share[n], done, owner: cell(r, "owner") };
    }, (x) => `${x.name}|${x.title}`.toLowerCase());
    return { kind, items, skipped };
  }
  const items = each<Enquiry>((r, skip) => {
    const name = cell(r, "client") ?? cell(r, "company"), stage = stageOf(cell(r, "stage"));
    if (!name) return skip("no client");
    if (stage === "won") return skip("won already, so it belongs in the list of running jobs");
    // "100-150k" counts as the most they said.
    const whole = (f: Field) => { const last = [...western(cell(r, f, 60) ?? "").replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?)\s*(k|m(?:n|illion)?\b)?/gi)].at(-1), v = last ? Math.round(+last[1] * (!last[2] ? 1 : /k/i.test(last[2]) ? 1e3 : 1e6)) : 0; return v > 0 && v < 2e9 ? v : null; };
    const channel = cell(r, "channel"), title = cell(r, "title", 160);
    return { name, company: cell(r, "company"), phone: phoneIn(r), email: emailIn(r), title, type: typeOf(cell(r, "type"), title, cell(r, "note")), place: cell(r, "place"), areaSqft: whole("area"), budgetAed: whole("budget"), stage, owner: cell(r, "owner"), channel: (channel && CHANNELS.find(([, re]) => re.test(channel))?.[0]) || "other", note: cell(r, "note", 1000), on: day(r, "date") };
  }, (x) => `${x.name}|${x.title ?? ""}|${phoneKey(x.phone) ?? ""}`.toLowerCase());
  return { kind, items, skipped };
}
