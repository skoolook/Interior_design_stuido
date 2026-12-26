/** The customer database: reading lists, finding doubles, and the rules for calling. No database, so it can be unit-tested. */
import { SEGMENTS, SEGMENT_KEYS, type Segment } from "./segments";
import { waNumber } from "./uae";

export const SOURCES = { exhibition: "Exhibition or event", walk_in: "Showroom visit", referral: "Referral", instagram: "Instagram", website: "Website", past: "Past client or lead", partner: "Partner or agent", list: "Our own list", other: "Other" } as const;
export type Source = keyof typeof SOURCES;
export const isSource = (v: unknown): v is Source => typeof v === "string" && Object.hasOwn(SOURCES, v);
export const STATUS = { new: "Not called yet", tried: "No answer yet", later: "Call later", lead: "Became a lead", no: "Don't contact" } as const;
export const RESULTS = { lead: "Wants a project", later: "Interested, later", no_answer: "No answer", no: "Not interested" } as const;
export type Result = keyof typeof RESULTS;

/** One person, however the number is written. */
export const phoneKey = (phone: string | null) => { const d = waNumber(phone).slice(-9); return d.length >= 7 ? d : null; };
export type ContactInput = { name: string; company: string | null; phone: string | null; email: string | null; segment: Segment | null; community: string | null; agreed: boolean; note: string | null };

const WORDS: [Segment, RegExp][] = [
  ["luxury_villa", /luxury|palace|mansion/i], ["rental", /rental|holiday|airbnb|investor/i], ["developer", /develop|contract(or|ing)|builder/i], ["government", /gov|mosque|municipal|ministry|community/i], ["restaurant", /restaurant|caf[eé]|coffee|f\s*&\s*b|food|bakery/i],
  ["hotel", /hotel|hospitality|resort|serviced/i], ["clinic", /clinic|salon|spa|dental|medical|beauty/i], ["nursery", /nursery|kindergarten|preschool|early (childhood|learning)|day ?care/i], ["university", /college|university|training|institute|academy/i], ["school", /school|education/i], ["shop", /shop|retail|showroom|store|boutique/i], ["small_office", /start-?up|small office|sme/i],
  ["corporate", /office|corporate|company|bank/i], ["apartment", /apartment|flat|studio/i], ["family_home", /villa|townhouse|home|family|house/i],
];
export const guessSegment = (text: string): Segment | null => SEGMENT_KEYS.find((k) => k === text.trim() || SEGMENTS[k].label.toLowerCase() === text.trim().toLowerCase()) ?? WORDS.find(([, re]) => re.test(text))?.[0] ?? null;

const COLUMNS: [keyof ContactInput | "last", RegExp][] = [
  ["company", /company|organi[sz]ation|business|employer/i], ["last", /last name|surname|family name/i], ["email", /e-?mail/i], ["phone", /phone|mobile|whats|tel|number/i], ["segment", /category|segment|kind|customer type|^type|industry/i],
  ["community", /communit|area|location|city|emirate|address/i], ["agreed", /agreed|consent|opt.?in|permission/i], ["note", /note|comment|remark/i], ["name", /name|contact|client|customer/i],
];
export const MAX_CONTACTS = 5_000;
/** Reads a sheet with a header row, as phones, spreadsheets and other software save it. */
export function readContacts(rows: string[][], usual: { segment: Segment | null; agreed: boolean }): { items: ContactInput[]; skipped: { who: string; why: string }[]; error?: string } {
  const head = rows[0] ?? [];
  const at: Partial<Record<keyof ContactInput | "last", number>> = {};
  head.forEach((h, n) => { const k = COLUMNS.find(([key, re]) => at[key] == null && re.test(h))?.[0]; if (k) at[k] = n; });
  if (at.name == null && at.company == null) return { items: [], skipped: [], error: "The first row must name the columns, with at least Name, and Phone or Email" };
  if (at.phone == null && at.email == null) return { items: [], skipped: [], error: "Add a column for Phone or Email" };
  if (rows.length - 1 > MAX_CONTACTS) return { items: [], skipped: [], error: `Bring in up to ${MAX_CONTACTS.toLocaleString("en-US")} people at a time` };
  const items: ContactInput[] = [];
  const skipped: { who: string; why: string }[] = [];
  const seen = new Set<string>();
  rows.slice(1).forEach((r) => {
    const get = (k: keyof ContactInput | "last", max = 200) => (at[k] == null ? "" : (r[at[k]!] ?? "").trim().replace(/^'(?=[+\d])/, "")).slice(0, max) || null;
    if (!r.some((c) => c.trim())) return;
    const skip = (why: string) => skipped.push({ who: r.find((c) => c.trim())!.trim().slice(0, 60), why });
    const name = [get("name"), get("last")].filter(Boolean).join(" ") || get("company");
    if (!name) return skip("no name");
    const phone = phoneKey(get("phone")) ? get("phone", 40) : null;
    const email = get("email")?.toLowerCase() ?? null;
    const good = email && /^[^\s@,;]+@[^\s@,;]+\.[a-z]{2,}$/.test(email) ? email : null;
    if (!phone && !good) return skip(get("phone") || email ? "the phone or email can't be read" : "no phone or email");
    const keys = [phoneKey(phone), good].filter((k): k is string => !!k);
    if (keys.some((k) => seen.has(k))) return skip("already in this file");
    keys.forEach((k) => seen.add(k));
    items.push({ name, company: get("company"), phone, email: good, segment: guessSegment(get("segment") ?? "") ?? usual.segment, community: get("community"), agreed: at.agreed == null ? usual.agreed : /^(y|yes|true|1|نعم)$/i.test(get("agreed") ?? ""), note: get("note", 2_000) });
  });
  return { items, skipped };
}

/** Marketing calls in the UAE are only allowed from 9 to 18. */
export function mayCallNow(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Dubai" }).format(now));
  return h >= 9 && h < 18;
}
/** When to try again after no answer: tomorrow, then later and later. After five, once in three months. */
export const nextTry = (tries: number) => [1, 3, 7, 14][tries - 1] ?? 90;
