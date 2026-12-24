/** Quotation arithmetic and wording. No database, so it can be unit-tested. */
import type { QuotationStatus } from "@/db/schema";
import { lineTotal } from "./procurement";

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

type Line = { quantity: number; costFils: number; priceFils: number; optional: boolean; labour: boolean };

export function quoteTotals(q: { discountPct: number; vatPct: number }, lines: Line[]) {
  const counted = lines.filter((l) => !l.optional);
  const subtotalFils = counted.reduce((s, l) => s + lineTotal(l.quantity, l.priceFils), 0);
  const discountFils = Math.round((subtotalFils * q.discountPct) / 100);
  const netFils = subtotalFils - discountFils;
  const vatFils = Math.round((netFils * q.vatPct) / 100);
  const materialsFils = counted.filter((l) => !l.labour).reduce((s, l) => s + lineTotal(l.quantity, l.costFils), 0);
  const labourFils = counted.filter((l) => l.labour).reduce((s, l) => s + lineTotal(l.quantity, l.costFils), 0);
  const profitFils = netFils - materialsFils - labourFils;
  return {
    subtotalFils,
    discountFils,
    netFils,
    vatFils,
    totalFils: netFils + vatFils,
    materialsFils,
    labourFils,
    profitFils,
    /** Rounded down, so 19.96% never passes as 20%. */
    marginPct: netFils > 0 ? Math.floor((profitFils / netFils) * 1000) / 10 : null,
  };
}

/** Lines in the order they were entered, grouped by room. */
export function byRoom<T extends { room: string | null }>(lines: T[]) {
  return [...Map.groupBy(lines, (l) => l.room ?? "")].map(([room, rows]) => ({ room, rows }));
}
