/** Quotation arithmetic and wording. No database, so it can be unit-tested. */
import type { QuotationStatus, Trade } from "@/db/schema";
import { lineTotal } from "./procurement";
import { guessShape } from "./shapes";

export const QUOTE_STATUS_LABEL: Record<QuotationStatus, string> = {
  requested: "Requested",
  pricing: "Being priced",
  review: "Needs approval",
  ready: "Ready to send",
  sent: "With the client",
  accepted: "Accepted",
  declined: "Declined",
  superseded: "Replaced",
};
/** The stages a live quotation moves through, in order. */
export const QUOTE_FLOW: QuotationStatus[] = ["requested", "pricing", "review", "ready", "sent", "accepted"];
export const EDITABLE: QuotationStatus[] = ["requested", "pricing"];

type Line = { quantity: number; costFils: number; priceFils: number; optional: boolean; labour: boolean; /** An extra the client added. */ chosen?: boolean };
type Terms = { discountPct: number; vatPct: number; offFils?: number; riskPct?: number };

export function quoteTotals(q: Terms, lines: Line[]) {
  const counted = lines.filter((l) => !l.optional || l.chosen);
  const subtotalFils = counted.reduce((s, l) => s + lineTotal(l.quantity, l.priceFils), 0);
  const percentFils = Math.round((subtotalFils * q.discountPct) / 100);
  const discountFils = Math.min(subtotalFils, percentFils + (q.offFils ?? 0));
  const netFils = subtotalFils - discountFils;
  const vatFils = Math.round((netFils * q.vatPct) / 100);
  const materialsFils = counted.filter((l) => !l.labour).reduce((s, l) => s + lineTotal(l.quantity, l.costFils), 0);
  const labourFils = counted.filter((l) => l.labour).reduce((s, l) => s + lineTotal(l.quantity, l.costFils), 0);
  // Money kept back for surprises counts as spent, so it can't be given away as a discount.
  const riskFils = Math.round(((materialsFils + labourFils) * (q.riskPct ?? 0)) / 100);
  const profitFils = netFils - materialsFils - labourFils - riskFils;
  return {
    subtotalFils,
    discountFils,
    percentFils,
    netFils,
    vatFils,
    totalFils: netFils + vatFils,
    materialsFils,
    labourFils,
    riskFils,
    profitFils,
    /** Rounded down, so 19.96% never passes as 20%. */
    marginPct: netFils > 0 ? Math.floor((profitFils / netFils) * 1000) / 10 : null,
  };
}

/** The margin if the client picks exactly the extras that earn least. Extras must not open a way below the minimum. */
export function worstMargin(q: Terms, lines: Line[], minPct: number) {
  const keep = (1 - q.discountPct / 100) * (1 - minPct / 100);
  const poor = lines.map((l) => ({ ...l, chosen: l.optional && l.priceFils * keep < l.costFils * (1 + (q.riskPct ?? 0) / 100) }));
  return Math.min(quoteTotals(q, lines).marginPct ?? 0, quoteTotals(q, poor).marginPct ?? 0);
}
/** The reduction that brings the total, without extras, to this price before VAT. Null when it is above today's price or nothing is left. */
export function offFor(q: Terms, lines: Line[], netFils: number) {
  const t = quoteTotals({ ...q, offFils: 0 }, lines.map((l) => ({ ...l, chosen: false })));
  const off = t.subtotalFils - t.percentFils - netFils;
  return netFils > 0 && off >= 0 ? off : null;
}

/** Lines in the order they were entered, grouped by room. */
export function byRoom<T extends { room: string | null }>(lines: T[]) {
  return [...Map.groupBy(lines, (l) => l.room ?? "")].map(([room, rows]) => ({ room, rows }));
}

export type LinePicture = { name: string; imageUrl: string | null; shape: string | null; trade: Trade; widthMm: number | null; depthMm: number | null; heightMm: number | null };
/** The product's own picture, or one drawn from the line's words and size, or its material. */
export function linePicture(l: { name: string; spec: string | null; trade: Trade; labour: boolean }, p?: Omit<LinePicture, "name" | "trade">): LinePicture | null {
  if (l.labour) return null;
  const base = { name: l.name, trade: l.trade };
  if (p?.imageUrl || (p?.shape && p.widthMm && p.depthMm && p.heightMm)) return { ...base, ...p };
  const [, w, d, h] = /(\d{2,5}) × (\d{2,5}) × (\d{2,5}) mm/.exec(l.spec ?? "") ?? [];
  const size = { widthMm: Number(w) || null, depthMm: Number(d) || null, heightMm: Number(h) || null };
  return { ...base, imageUrl: null, shape: w ? guessShape(l.name) : null, ...size };
}
