/**
 * Procurement rules with no database or framework in them, so they can be
 * unit-tested and shared by server and client code.
 */
import type { Say } from "./say";
import { differsText, type Differs } from "./spec-check";
import type { PoProgress, PoStatus, Trade } from "@/db/schema";

export const TRADE_LABEL: Record<Trade, string> = {
  demolition: "Demolition",
  partitions: "Partitions",
  ceilings: "Ceilings",
  flooring: "Flooring",
  joinery: "Joinery",
  painting: "Painting",
  mep: "MEP",
  lighting: "Lighting",
  sanitary: "Sanitary ware",
  stone_tile: "Stone & tile",
  glass_metal: "Glass & metal",
  furniture: "Furniture",
  soft_furnishings: "Soft furnishings",
  appliances: "Appliances",
  other: "Other",
};
export const TRADES = Object.keys(TRADE_LABEL) as Trade[];

export const UNITS = ["pcs", "sqm", "sq ft", "lm", "m", "kg", "ltr", "box", "roll", "set", "lot"];

export const PO_STATUS_LABEL: Record<PoStatus, string> = {
  draft: "Draft",
  pending_approval: "Needs approval",
  approved: "Approved",
  sent: "Sent",
  acknowledged: "Confirmed by supplier",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const PROGRESS_LABEL: Record<PoProgress, string> = {
  not_started: "Not started",
  in_production: "In production",
  ready: "Ready to ship",
  shipped: "Shipped",
  customs: "In customs",
  out_for_delivery: "Out for delivery",
};
export const PROGRESS_STEPS = Object.keys(PROGRESS_LABEL) as PoProgress[];

/** Orders that commit the studio to spend. */
export const COMMITTED: PoStatus[] = ["approved", "sent", "acknowledged", "closed"];
/** Orders the supplier is working on. */
export const LIVE: PoStatus[] = ["sent", "acknowledged"];

/** Days added to a supplier's lead time when working out the latest order date. */
export const ORDER_BUFFER_DAYS = 3;
export const DEFAULT_VAT_PCT = 5;
/** Small orders to one supplier on one job within this many days are added together for approval. */
export const SPLIT_WINDOW_DAYS = 7;

// ---------------------------------------------------------------------------
// Money and quantities
// ---------------------------------------------------------------------------

/** Quantities carry at most 3 decimals. */
export function roundQty(n: number) {
  return Math.round((n + Number.EPSILON) * 1000) / 1000;
}

export function lineTotal(quantity: number, rateFils: number) {
  return Math.round((Math.round(quantity * 1000) * rateFils) / 1000);
}

/** The quantity to buy, including the wastage allowance. */
export function orderQuantity(item: { quantity: number; wastagePct: number }) {
  return roundQty((item.quantity * (100 + item.wastagePct)) / 100);
}

/** Made once: building one of these for every row is what makes a long list slow. */
const WHOLE = new Intl.NumberFormat("en-US"), CENTS = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SHORT_DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function money(fils: number | null | undefined) {
  if (fils == null) return "—";
  return `AED ${CENTS.format(fils / 100)}`;
}

/** Whole dirhams, for headline figures. */
/** An id that is safe to hand to the database. */
export const isId = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

export function moneyShort(fils: number) {
  return `AED ${WHOLE.format(Math.round(fils / 100))}`;
}

export function qtyText(n: number, unit?: string) {
  const v = WHOLE.format(n);
  return unit ? `${v} ${unit}${n !== 1 && /^(sheet|roll|unit|point|door|panel|set|bag|tin|view|visit|day|hour|month)$/.test(unit) ? "s" : ""}` : v;
}

export type TotalsInput = {
  lines: { quantity: number; rateFils: number }[];
  discountFils: number;
  deliveryFils: number;
  vatPct: number;
};

export function orderTotals({ lines, discountFils, deliveryFils, vatPct }: TotalsInput) {
  const subtotalFils = lines.reduce((s, l) => s + lineTotal(l.quantity, l.rateFils), 0);
  const netFils = subtotalFils - discountFils + deliveryFils;
  const vatFils = Math.round((netFils * vatPct) / 100);
  return { subtotalFils, netFils, vatFils, totalFils: netFils + vatFils };
}

// ---------------------------------------------------------------------------
// Dates. Calendar days are "YYYY-MM-DD" strings, and "today" is Dubai's today.
// ---------------------------------------------------------------------------

export function today(now = new Date()) {
  // Dubai is four hours ahead all year.
  return new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
}

export function addDays(day: string, days: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function isDay(v: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

export function dayText(day: string | null | undefined) {
  if (!day) return "—";
  const at = new Date(`${day}T00:00:00Z`);
  return Number.isNaN(at.getTime()) ? "Invalid Date" : SHORT_DAY.format(at);
}

// ---------------------------------------------------------------------------
// Where each scheduled item stands
// ---------------------------------------------------------------------------

export type ItemStage = "to_buy" | "quoting" | "preparing" | "part_ordered" | "ordered" | "part_delivered" | "delivered";

export const ITEM_STAGE_LABEL: Record<ItemStage, string> = {
  to_buy: "To buy",
  quoting: "Getting quotes",
  preparing: "Order not sent yet",
  part_ordered: "Part ordered",
  ordered: "Ordered",
  part_delivered: "Part delivered",
  delivered: "Delivered",
};

/**
 * `ordered` includes drafts and orders awaiting approval. `placed` counts only
 * what a supplier has actually been sent.
 */
export function itemStage(i: {
  needed: number;
  ordered: number;
  placed: number;
  delivered: number;
  inOpenRfq: boolean;
}): ItemStage {
  if (i.delivered >= i.needed) return "delivered";
  if (i.delivered > 0) return "part_delivered";
  if (i.placed >= i.needed) return "ordered";
  if (i.placed > 0) return "part_ordered";
  if (i.ordered > 0) return "preparing";
  return i.inOpenRfq ? "quoting" : "to_buy";
}

/** The last day an item can be ordered and still reach site in time. */
export function orderBy(requiredOn: string | null, leadTimeDays: number | null) {
  if (!requiredOn) return null;
  return addDays(requiredOn, -((leadTimeDays ?? 0) + ORDER_BUFFER_DAYS));
}

export type Urgency = "late" | "soon" | "ok";

export function orderUrgency(orderByDay: string | null, todayDay: string): Urgency {
  if (!orderByDay) return "ok";
  const left = daysBetween(todayDay, orderByDay);
  return left < 0 ? "late" : left <= 7 ? "soon" : "ok";
}

// ---------------------------------------------------------------------------
// Purchase order approval
// ---------------------------------------------------------------------------

/** Why an order can't be approved automatically. Empty means it can. */
export function approvalReasons(i: {
  netFils: number;
  limitFils: number;
  budgetFils: number;
  committedFils: number;
  licenceExpiry: string | null;
  todayDay: string;
  /** Orders for the same job and supplier that went through on their own in the last few days. */
  recentAutoFils: number;
}) {
  const reasons: string[] = [];
  if (i.netFils > i.limitFils) reasons.push(`Above the ${moneyShort(i.limitFils)} approval limit`);
  // Stops one purchase being split into several small orders to avoid approval.
  else if (i.recentAutoFils > 0 && i.recentAutoFils + i.netFils > i.limitFils)
    reasons.push(
      `With other orders to this supplier in the last ${SPLIT_WINDOW_DAYS} days, it comes to ${money(i.recentAutoFils + i.netFils)}, above the ${moneyShort(i.limitFils)} approval limit`,
    );
  const over = i.committedFils + i.netFils - i.budgetFils;
  if (i.budgetFils > 0 && over > 0) reasons.push(`Takes the job ${money(over)} over its procurement budget`);
  if (i.licenceExpiry && i.licenceExpiry < i.todayDay)
    reasons.push(`Supplier's trade licence expired on ${dayText(i.licenceExpiry)}`);
  return reasons;
}

// ---------------------------------------------------------------------------
// Quotes
// ---------------------------------------------------------------------------

export type AwardQuote = {
  id: string;
  validUntil: string | null;
  /** rfqItemId → rate in fils. Items the supplier skipped are absent. */
  rates: Record<string, number>;
  /** Where they offer something else than was asked for. */
  other?: Record<string, Differs[]>;
};

/** Lowest rate per RFQ item, across all quotes. */
export function lowestRates(quotes: AwardQuote[]) {
  const low: Record<string, number> = {};
  for (const q of quotes)
    for (const [item, rate] of Object.entries(q.rates)) if (low[item] == null || rate < low[item]) low[item] = rate;
  return low;
}

/** Why this award needs a written justification. Empty means it doesn't. */
export function awardFlags(picks: Record<string, string>, quotes: AwardQuote[], minQuotes: number, todayDay: string, /** For the screen. What is stored stays in English. */ say?: Say) {
  const flags: string[] = [];
  if (quotes.length < minQuotes)
    flags.push(say?.("only {n} of the {m} quotes your studio asks for came in", { n: quotes.length, m: minQuotes }) ?? `only ${quotes.length} of the ${minQuotes} quotes your studio asks for came in`);
  const low = lowestRates(quotes);
  const chosen = Object.entries(picks).map(([item, quoteId]) => ({ item, quote: quotes.find((q) => q.id === quoteId) }));
  if (chosen.some(({ item, quote }) => quote && quote.rates[item] > low[item])) flags.push(say?.("a higher rate was chosen") ?? "a higher rate was chosen");
  if (chosen.some(({ quote }) => quote?.validUntil && quote.validUntil < todayDay)) flags.push(say?.("a chosen quote has expired") ?? "a chosen quote has expired");
  const odd = chosen.flatMap(({ item, quote }) => quote?.other?.[item] ?? []);
  if (odd.length) flags.push(say?.("something else is offered than was asked for: {what}", { what: differsText(odd.slice(0, 3), say) }) ?? `something else is offered than was asked for: ${differsText(odd.slice(0, 3))}`);
  return flags;
}

// ---------------------------------------------------------------------------
// Three-way match: order, goods received, invoice
// ---------------------------------------------------------------------------

/** 1 AED, so suppliers' rounding doesn't fail a match. */
export const MATCH_TOLERANCE_FILS = 100;

/**
 * The most a supplier can have billed so far, before VAT: the agreed advance,
 * plus the balance in proportion to the value of goods accepted.
 */
export function billableNet(po: { netFils: number; subtotalFils: number; advancePct: number }, acceptedFils: number) {
  const share = po.subtotalFils > 0 ? Math.min(1, acceptedFils / po.subtotalFils) : 0;
  const advance = po.advancePct / 100;
  return Math.round(po.netFils * (advance + (1 - advance) * share));
}

/** "Net 30 days", "50% advance, balance 45 days after delivery": the day a bill has to be paid. Unclear terms give none. */
export function dueFrom(terms: string | null, invoicedOn: string): string | null {
  const days = [...(terms ?? "").matchAll(/(\d{1,3})\s*-?\s*days?\b/gi)].map((m) => Number(m[1]));
  if (new Set(days).size === 1 && days[0] <= 365) return addDays(invoicedOn, days[0]);
  return null;
}

export type MatchCode = "over_order" | "ahead_of_goods" | "vat";

export function matchInvoice(i: Parameters<typeof checkInvoice>[0]) {
  return checkInvoice(i).map((x) => x.text);
}

/** The three-way match: order, goods accepted, invoice. */
export function checkInvoice(i: {
  po: { netFils: number; subtotalFils: number; advancePct: number; vatPct: number };
  acceptedFils: number;
  /** Net of invoices already approved or paid on this order. */
  alreadyBilledFils: number;
  netFils: number;
  vatFils: number;
}) {
  const issues: { code: MatchCode; text: string }[] = [];
  const billed = i.alreadyBilledFils + i.netFils;
  const billable = billableNet(i.po, i.acceptedFils);
  if (billed > i.po.netFils + MATCH_TOLERANCE_FILS)
    issues.push({ code: "over_order", text: `Total billed is ${money(billed - i.po.netFils)} more than the order` });
  else if (billed > billable + MATCH_TOLERANCE_FILS)
    issues.push({ code: "ahead_of_goods", text: `Billed ${money(billed - billable)} ahead of goods accepted on site` });
  const vat = Math.round((i.netFils * i.po.vatPct) / 100);
  if (Math.abs(vat - i.vatFils) > MATCH_TOLERANCE_FILS)
    issues.push({ code: "vat", text: `VAT should be ${money(vat)} (${i.po.vatPct}%), not ${money(i.vatFils)}` });
  return issues;
}

// ---------------------------------------------------------------------------
// Supplier scorecard
// ---------------------------------------------------------------------------

export type ScorecardInput = {
  /** Orders with a due date that are either complete or already late. */
  dueOrders: number;
  onTimeOrders: number;
  acceptedQty: number;
  rejectedQty: number;
  /** RFQs whose due date has passed or that were answered. */
  rfqsClosed: number;
  rfqsAnswered: number;
};

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : null);

/**
 * Percentages, or null where there is no history yet. Weighted 50/35/15. There
 * is no overall score until something has been delivered or is overdue: quick
 * replies alone don't make a good supplier.
 */
export function scorecard(i: ScorecardInput) {
  const onTime = pct(i.onTimeOrders, i.dueOrders);
  const quality = pct(i.acceptedQty, i.acceptedQty + i.rejectedQty);
  const response = pct(i.rfqsAnswered, i.rfqsClosed);
  const parts = [
    [onTime, 50],
    [quality, 35],
    [response, 15],
  ].filter((p): p is [number, number] => p[0] != null);
  const weight = parts.reduce((s, [, w]) => s + w, 0);
  const overall = onTime != null || quality != null ? Math.round(parts.reduce((s, [v, w]) => s + v * w, 0) / weight) : null;
  return { onTime, quality, response, overall };
}

// ---------------------------------------------------------------------------
// Pasting a schedule from Excel, and exporting one
// ---------------------------------------------------------------------------

export const IMPORT_COLUMNS = [
  "Item",
  "Quantity",
  "Unit",
  "Trade",
  "Room",
  "Specification",
  "Budget rate (AED)",
  "Needed on site (YYYY-MM-DD)",
  "Lead time (days)",
] as const;
export const IMPORT_LIMIT = 500;

export type ImportedItem = {
  name: string;
  quantity: number;
  unit: string;
  trade: Trade;
  room: string | null;
  spec: string | null;
  budgetRateFils: number | null;
  requiredOn: string | null;
  leadTimeDays: number | null;
};

/** Reads delimited text, honouring quoted cells that contain commas or line breaks. */
export function parseDelimited(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0];
  const sep = firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) {
      row.push(cell.trim());
      cell = "";
    } else if (c === "\n") {
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = "";
    } else if (c !== "\r") cell += c;
  }
  row.push(cell.trim());
  rows.push(row);
  return rows.filter((r) => r.some(Boolean));
}

export const number = (v: string) => Number(v.replace(/,/g, ""));

export function matchTrade(v: string): Trade | null {
  if (!v) return "other";
  const key = v.toLowerCase().replace(/[^a-z]/g, "");
  return TRADES.find((t) => [t, TRADE_LABEL[t]].some((n) => n.toLowerCase().replace(/[^a-z]/g, "") === key)) ?? null;
}

export function parseSchedule(text: string): { items: ImportedItem[]; errors: string[] } {
  const rows = parseDelimited(text);
  if (rows[0]?.[0]?.toLowerCase() === "item") rows.shift();
  const items: ImportedItem[] = [];
  const errors: string[] = [];
  if (rows.length === 0) errors.push("Paste at least one row");
  if (rows.length > IMPORT_LIMIT) return { items, errors: [`Paste up to ${IMPORT_LIMIT} rows at a time`] };
  rows.forEach((r, idx) => {
    const [name = "", q = "", unit = "", tradeText = "", room = "", spec = "", rate = "", required = "", lead = ""] = r;
    const problems: string[] = [];
    const quantity = roundQty(number(q));
    const trade = matchTrade(tradeText);
    const budget = rate ? number(rate) : null;
    const leadTime = lead ? number(lead) : null;
    if (!name) problems.push("item name is missing");
    if (!q || !(quantity > 0) || quantity > 1e9) problems.push(`quantity "${q}" isn't a number above 0`);
    if (!unit) problems.push("unit is missing");
    if (!trade) problems.push(`trade "${tradeText}" isn't recognised`);
    if (budget != null && !(budget >= 0 && budget <= 1e8)) problems.push(`budget rate "${rate}" isn't a number`);
    if (required && !isDay(required)) problems.push(`date "${required}" should look like 2027-03-15`);
    if (leadTime != null && !(Number.isInteger(leadTime) && leadTime >= 0 && leadTime <= 730))
      problems.push(`lead time "${lead}" isn't a number of days`);
    if (problems.length) errors.push(`Row ${idx + 1}: ${problems.join(", ")}`);
    else
      items.push({
        name,
        quantity,
        unit,
        trade: trade!,
        room: room || null,
        spec: spec || null,
        budgetRateFils: budget == null ? null : Math.round(budget * 100),
        requiredOn: required || null,
        leadTimeDays: leadTime,
      });
  });
  return { items, errors };
}

/** One CSV cell. Text that a spreadsheet would run as a formula is defused. */
export function csvCell(v: string | number | null | undefined) {
  if (v == null) return "";
  if (typeof v === "number") return String(v);
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: (string | number | null | undefined)[][]) {
  // The BOM makes Excel read Arabic text correctly.
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
