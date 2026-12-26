/** Reads what people type and paste: a client's message, or a task in one line. No database, so it can be unit-tested. */
import type { ProjectType } from "@/db/schema";
import type { Scope } from "./leads";
import { addDays } from "./procurement";

const western = (s: string) => s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/٬/g, ",").replace(/٫/g, ".").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");

export type ReadLead = Partial<{ clientName: string; phone: string; email: string; projectType: ProjectType; scope: Scope; community: string; areaSqft: number; budgetMinAed: number; budgetMaxAed: number; timelineWeeks: number; channel: "whatsapp"; notes: string }>;

const TYPES: [ProjectType, RegExp][] = [
  ["f_and_b", /\b(restaurants?|caf[eé]s?|coffee shops?|cafeteria|bakery|cloud kitchen|bistro)(?!\p{L})|مطعم|مقهى|كافيه/iu],
  ["hospitality", /\b(hotels?|hotel apartments?|resort|guest ?house)\b|فندق/i],
  ["retail", /\b(shops?|store|showroom|boutique|retail|kiosk|salon)\b|محل|متجر|معرض/i],
  ["office", /\b(offices?|workspace|co-?working|headquarters)\b|مكتب/i],
  ["villa", /\b(villas?|town ?houses?)\b|فيلا|فلل/i],
  ["apartment", /\b(apartments?|flats?|studio|penthouse|\d ?(bhk|br|bed(room)?s?))\b|شقة|شقه/i],
];
const SCOPES: [Scope, RegExp][] = [
  ["design_only", /\b(only (the )?design|design only|just (the )?(design|drawings|3d))\b|تصميم فقط/i],
  ["renovation", /\b(renovat\w*|refurbish\w*|remodel\w*|upgrade)\b|تجديد|ترميم/i],
  ["full_fit_out", /\b(fit[- ]?out|turn ?key|shell and core|from scratch)\b|تشطيب/i],
  ["joinery", /\b(only (the )?(joinery|wardrobes?|kitchen cabinets?)|joinery only|wardrobes?|kitchen cabinets?)\b|خزائن/i],
  ["furniture", /\b(only (the )?furniture|furniture only|furnish\w*)\b|أثاث/i],
];
/** Well-known communities in the Gulf, longest first so "Dubai Hills Estate" wins over "Dubai Hills". */
const PLACES = ["Dubai Hills Estate", "Dubai Hills", "Palm Jumeirah", "Palm Jebel Ali", "Dubai Marina", "Business Bay", "Downtown Dubai", "Downtown", "Jumeirah Lake Towers", "JLT", "Jumeirah Beach Residence", "JBR", "Jumeirah Village Circle", "JVC", "Jumeirah Village Triangle", "JVT", "Jumeirah Golf Estates", "Jumeirah Park", "Jumeirah Islands", "Arabian Ranches", "Emirates Hills", "Emirates Living", "The Springs", "The Meadows", "The Lakes", "The Greens", "Al Barari", "Al Barsha", "Al Quoz", "Al Furjan", "Al Warqa", "Al Khawaneej", "Al Nahda", "Mirdif", "Damac Hills", "Damac Lagoons", "Tilal Al Ghaf", "Dubai South", "Dubai Creek Harbour", "Creek Harbour", "City Walk", "Bluewaters", "DIFC", "Dubai Silicon Oasis", "Silicon Oasis", "Sports City", "Motor City", "Discovery Gardens", "Dubai Investment Park", "Internet City", "Media City", "Knowledge Park", "Deira", "Bur Dubai", "Karama", "Oud Metha", "Umm Suqeim", "Nad Al Sheba", "Meydan", "Mohammed Bin Rashid City", "MBR City", "Town Square", "Mudon", "Yas Island", "Saadiyat Island", "Saadiyat", "Al Reem Island", "Reem Island", "Al Raha", "Khalifa City", "Mohammed Bin Zayed City", "Al Reef", "Masdar City", "Corniche", "Al Maryah Island", "Al Khan", "Al Majaz", "Aljada", "Al Zahia", "Al Hamra", "Mina Al Arab", "Al Marjan Island", "Jumeirah", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah", "Fujairah", "Al Ain", "Lusail", "The Pearl", "West Bay", "Doha", "Riyadh", "Jeddah", "Al Khobar", "Kuwait City", "Manama", "Muscat", "Dubai"].sort((a, b) => b.length - a.length);

const UNIT: Record<string, number> = { k: 1e3, thousand: 1e3, "ألف": 1e3, "الف": 1e3, m: 1e6, mn: 1e6, mil: 1e6, million: 1e6, "مليون": 1e6 };
const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const MULT = String.raw`\s?(k|thousand|million|mil|mn|m|ألف|الف|مليون)?(?![\p{L}\d])`;
const amount = (n: string, u?: string) => Math.round(Number(n.replace(/,/g, "")) * (u ? UNIT[u.toLowerCase()] : 1));
const MONEY = String.raw`(?:aed|dhs?|dirhams?|د\.?إ|درهم)`;

function budget(t: string): Pick<ReadLead, "budgetMinAed" | "budgetMaxAed"> {
  const ok = (n: number) => n >= 1000 && n <= 1e9;
  const near = (at: number) => /budget|spend|cost|aed|dhs?|dirham|ميزانية|درهم/i.test(t.slice(Math.max(0, at - 28), at + 40));
  for (const m of t.matchAll(new RegExp(`${NUM}${MULT}\\s*(?:${MONEY}\\s*)?(?:-|–|to|and|إلى|الى)\\s*(?:${MONEY}\\s*)?${NUM}${MULT}`, "giu"))) {
    const to = amount(m[3], m[4]);
    const from = amount(m[1], m[2] ?? m[4]);
    if ((m[2] || m[4] || near(m.index)) && ok(from) && ok(to) && from <= to) return { budgetMinAed: from, budgetMaxAed: to };
  }
  for (const re of [`(?:budget|spend|ميزانية|ميزانيتي)\\D{0,24}?${NUM}${MULT}`, `${MONEY}\\s*${NUM}${MULT}`, `${NUM}${MULT}\\s*${MONEY}`, `${NUM}\\s?(k|thousand|million|ألف|الف|مليون)(?![\\p{L}\\d])`]) {
    const m = t.match(new RegExp(re, "iu"));
    const n = m && amount(m[1], m[2]);
    if (n && ok(n)) return { budgetMaxAed: n };
  }
  return {};
}

/** Fills a lead from a message someone sent. Only what is really there: a wrong guess is worse than an empty box. */
export function readLead(input: string): ReadLead {
  const all = western(input).slice(0, 4000).trim();
  const out: ReadLead = {};
  if (!all) return out;
  // "[24/12/2026, 10:12] Noor Ali: Hello" is how WhatsApp copies messages.
  const HEAD = /^\[?\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},? \d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.?m\.?)?\]?(?: -)? ([^:\n]{2,60}): ?/gimu;
  const heads = [...all.matchAll(HEAD)].map((m) => m[1].trim());
  const text = all.replace(HEAD, "").trim();
  if (heads.length) out.channel = "whatsapp";

  const email = text.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/)?.[0];
  if (email) out.email = email.toLowerCase();
  const phone = [heads.find((h) => /^\+?[\d ()-]{8,}$/.test(h)) ?? "", text].join("\n").match(/(?:\+|\b00)\d[\d ()-]{7,16}\d|\b0?5\d[ -]?\d{3}[ -]?\d{4}\b|\b0[2-9][ -]?\d{3}[ -]?\d{4}\b|\b971[ -]?\d{1,2}[ -]?\d{3}[ -]?\d{4}\b/)?.[0];
  if (phone) out.phone = phone.replace(/[()]/g, "").replace(/\s+/g, " ").trim();

  const named = text.match(/(?:my name is|this is|i am|i['’]m|name:)\s+((?:(?:mr|mrs|ms|dr|eng)\.?\s+)?\p{L}[\p{L}'’-]+(?:\s+(?!from\b|and\b|here\b|with\b|at\b|the\b|of\b)\p{Lu}[\p{L}'’-]+){0,3})/iu)?.[1] ?? text.match(/(?:اسمي|انا اسمي)\s+(\p{L}+(?:\s+\p{L}+)?)/u)?.[1];
  const signed = heads.find((h) => !/^\+?[\d ()-]+$/.test(h));
  // "I'm looking for" isn't a name: names start with a capital, unless the script has none.
  if (named && !/^(looking|interested|planning|searching|trying|in|a|an|the|about|regarding|just|not|very|also|moving|opening|urgent)\b/i.test(named) && (/^\p{Lu}/u.test(named) || /[\u0600-\u06ff]/.test(named))) out.clientName = named;
  else if (signed) out.clientName = signed;

  const type = TYPES.map(([k, re]) => [k, text.search(re)] as const).filter(([, at]) => at >= 0).sort((a, b) => a[1] - b[1])[0];
  if (type) out.projectType = type[0];
  const scope = SCOPES.find(([, re]) => re.test(text));
  if (scope) out.scope = scope[0];
  const place = PLACES.find((p) => new RegExp(`(?<![\\p{L}])${p.replace(/ /g, "\\s+")}(?![\\p{L}])`, "iu").test(text));
  if (place) out.community = place;

  const feet = text.match(new RegExp(`${NUM}\\s*(k)?\\s*(?:sq\\.? ?f(?:ee|oo)?t|sqft|sft|square f(?:ee|oo)t|قدم)`, "iu"));
  const metres = feet ? null : text.match(new RegExp(`${NUM}\\s*(?:sq\\.? ?m(?:et(?:er|re)s?|trs?)?|sqm|m2|m²|square met(?:er|re)s?|متر)(?![\\p{L}])`, "iu"));
  const size = feet ? amount(feet[1], feet[2]) : metres ? Math.round(amount(metres[1]) * 10.7639) : 0;
  if (size >= 50 && size <= 5e6) out.areaSqft = size;
  Object.assign(out, budget(text.replace(feet?.[0] ?? metres?.[0] ?? "\0", " ").replace(phone ?? "\0", " ")));

  const span = text.match(/(?:in|within|next|under|خلال)\s+(?:about\s+|around\s+|the next\s+)?(\d{1,2}|a|an|one|two|three|four|six)\s*(weeks?|months?|أسابيع|اسابيع|أشهر|اشهر|شهر)/i);
  if (span) {
    const n = Number(span[1]) || ({ a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, six: 6 }[span[1].toLowerCase()] ?? 1);
    out.timelineWeeks = /month|شهر/i.test(span[2]) || /أشهر|اشهر/.test(span[2]) ? Math.round(n * 4.345) : n;
  }
  out.notes = text;
  return out;
}

const WEEK = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const DAY = "sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?";
/** "Call Noor on Thursday" is a task for Thursday. Without a day it is for today. */
export function readTask(input: string, now: string): { title: string; dueOn: string; call: boolean } {
  const text = western(input).replace(/\s+/g, " ").trim().replace(/^(?:remind me to|remember to|todo:?|task:?)\s+/i, "");
  let dueOn = now;
  let cut = "";
  const hit = (re: RegExp, day: (m: RegExpMatchArray) => string) => {
    const m = !cut && text.match(re);
    if (m) { cut = m[0]; dueOn = day(m); }
  };
  hit(/\s*\b(?:on |by )?(?:the )?day after tomorrow\b/i, () => addDays(now, 2));
  hit(/\s*\b(?:by )?tomorrow\b/i, () => addDays(now, 1));
  hit(/\s*\b(?:by )?today\b/i, () => now);
  hit(/\s*\bnext week\b/i, () => addDays(now, 7));
  hit(/\s*\bin (\d{1,2}|a) (days?|weeks?)\b/i, (m) => addDays(now, (Number(m[1]) || 1) * (/week/i.test(m[2]) ? 7 : 1)));
  // A short name of a day needs a word before it, or it is someone's name: "Sun shades" is no Sunday.
  const onDay = (m: RegExpMatchArray) => {
    const day = WEEK.findIndex((w) => w.startsWith(m[1].toLowerCase().slice(0, 3)));
    return addDays(now, (day - new Date(`${now}T00:00:00Z`).getUTCDay() + 7) % 7 || 7);
  };
  hit(new RegExp(`\\s*\\b(?:on|by|next|this) (${DAY})\\b`, "i"), onDay);
  hit(new RegExp(`\\s*\\b(${WEEK.join("|")})\\b`, "i"), onDay);
  const left = cut ? text.replace(cut, " ").replace(/\s+/g, " ").trim() : text;
  const title = (left || text).slice(0, 200);
  return { title: title[0] ? title[0].toUpperCase() + title.slice(1) : "", dueOn, call: /^(call|phone|ring|whatsapp|message)\b/i.test(title) };
}
