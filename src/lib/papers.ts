/**
 * What a product needs before it can be promised to a client, sent for approval and bought: a fresh word from its
 * supplier, a price that holds, and the papers a consultant or an authority usually asks for.
 * No database, so it can be unit-tested.
 */
import type { DesignKind } from "./approvals";
import { NEEDS_FIRE_CERT } from "./approvals";
import type { Availability } from "./materials";

/** A supplier's word on stock counts for this long. */
export const SURE_DAYS = 14;
export type Word = "shelf" | "sure" | "order" | "ask" | "gone";
/** Can it be promised? `at` is when the supplier last said something about it. */
export function wordOn(p: { onShelf: number; needed: number; status: Availability | null; quantity: number | null; at: Date | null }, now = new Date()): Word {
  if (p.onShelf >= p.needed && p.onShelf > 0) return "shelf";
  if (p.status === "unavailable") return "gone";
  if (!p.at || !p.status || now.getTime() - p.at.getTime() > SURE_DAYS * 86_400_000) return "ask";
  if (p.status === "order") return "order";
  return p.quantity != null && p.quantity + p.onShelf < p.needed ? "ask" : "sure";
}

/** What the supplier charges today: their offer while it runs, otherwise the price they gave. */
export const priceNow = (p: { supplierPriceFils: number | null; offerFils: number | null; offerUntil: string | null }, day: string) => (p.offerFils && p.offerUntil && p.offerUntil >= day ? Math.min(p.offerFils, p.supplierPriceFils ?? p.offerFils) : p.supplierPriceFils);

export type Paper = Extract<DesignKind, "data_sheet" | "fire_certificate" | "test_report" | "mill_certificate" | "conformity" | "warranty">;
export const PAPERS: Paper[] = ["data_sheet", "fire_certificate", "test_report", "mill_certificate", "conformity", "warranty"];
/** The papers that usually go with a product to the consultant. The project's own list has the last word. */
export function papersFor(p: { name: string; category: string | null; trade: string; spec: string | null; labour?: boolean }): Paper[] {
  if (p.labour) return [];
  const v = `${p.name} ${p.category ?? ""} ${p.spec ?? ""}`.toLowerCase(), out = new Set<Paper>(["data_sheet"]);
  if (NEEDS_FIRE_CERT.includes(p.category ?? "") || /\bfire\b|fd ?\d\d|insulation|\bcable\b|acoustic|curtain|cladding|wall ?panel|partition board/.test(v)) out.add("fire_certificate");
  if (/\bsteel\b|\bstainless\b|\brebar\b|\bgi\b|galvani|alumin|metal stud/.test(v)) out.add("mill_certificate");
  if (["mep", "lighting", "sanitary", "appliances"].includes(p.trade)) { out.add("conformity"); out.add("warranty"); }
  if (["flooring", "painting", "stone_tile"].includes(p.trade) || /\bpaint\b|adhesive|sealant|\btiles?\b|plywood|\bmdf\b|\bglass\b|waterproof/.test(v)) out.add("test_report");
  return PAPERS.filter((k) => out.has(k));
}
export type Have = { kind: string; expiresOn: string | null };
/** What is still to be gathered. A certificate that ran out counts as missing. */
export const missingPapers = (need: Paper[], have: Have[], now: string) => need.filter((k) => !have.some((h) => h.kind === k && (!h.expiresOn || h.expiresOn >= now)));

const bare = (s: string) => s.toUpperCase().replace(/[^A-Z0-9\u0600-\u06ff]/g, "");
/** The code on the box against the code that was ordered. Dashes, spaces and what is printed around it don't matter. */
export function sameCode(ordered: string, onBox: string) {
  const a = bare(ordered), b = bare(onBox);
  if (!a || !b) return false;
  // "Ref: HPL 4501" is right for HPL-4501. "HPL-45012" isn't.
  return a === b || onBox.toUpperCase().split(/[\s:;,/|]+/).some((w) => bare(w) === a) || (a.length >= 5 && new RegExp(`(^|[^A-Z0-9])${ordered.toUpperCase().split(/[^A-Z0-9\u0600-\u06ff]+/).filter(Boolean).join("[^A-Z0-9]*")}([^A-Z0-9]|$)`).test(onBox.toUpperCase()));
}

export type Offer = { id: string; name: string; supplier: string; fils: number; word: Word; held: boolean; score: number | null; days: number | null };
/** Which supplier's product to take: one that can be had, at the lowest price, and among near prices the better supplier. */
export const bestFirst = (all: Offer[]) => {
  const rank: Record<Word, number> = { shelf: 0, sure: 0, order: 1, ask: 2, gone: 3 };
  const least = new Map<number, number>();
  for (const o of all) least.set(rank[o.word], Math.min(least.get(rank[o.word]) ?? Infinity, o.fils));
  // Within three percent of the lowest price, the supplier with the better record wins.
  const near = (o: Offer) => o.fils <= least.get(rank[o.word])! * 1.03;
  return [...all].sort((a, b) => rank[a.word] - rank[b.word] || Number(near(b)) - Number(near(a)) || (near(a) ? (b.score ?? 50) - (a.score ?? 50) : 0) || a.fils - b.fils);
};

// Material approval requests -----------------------------------------------------------------------------------------

/** The material as the schedule describes it. Capitals and spaces don't make it another one. */
export const saidOf = (i: { name: string; spec: string | null }) => [i.name, i.spec ?? ""].map((x) => x.toLowerCase().replace(/\s+/g, " ").trim()).join("|");
export const marCode = (s: { number: number; revision: number }) => `MAR-${String(s.number).padStart(3, "0")}${s.revision ? ` Rev ${s.revision}` : ""}`;
export const MAR_SAID = { approved: "approved", noted: "approved as noted", resubmit: "to be sent again", rejected: "rejected" } as const;
export const MAR_LABEL = { draft: "To send", sent: "With them", approved: "Approved", noted: "Approved as noted", resubmit: "Send again", rejected: "Rejected" } as const;
/** What a manager should know before something is bought that nobody has approved yet. Null when it is approved. */
export const marWarning = (s: { name: string; number: number; revision: number; status: keyof typeof MAR_LABEL; itemSaid: string | null }, now: string | null = null) =>
  s.status === "approved" || s.status === "noted" ? (s.itemSaid && now && s.itemSaid !== now ? `${s.name} was changed after ${marCode(s)} was approved` : null) : `${s.name} isn't approved yet: ${marCode(s)} ${s.status === "draft" ? "hasn't been sent" : s.status === "sent" ? "is waiting for an answer" : `was ${s.status === "resubmit" ? "sent back" : "rejected"}`}`;
