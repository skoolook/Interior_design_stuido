/** Job margin, buying savings and hold-ups. No database, so it can be unit-tested. */
import type { InvoiceStatus, PoStatus } from "@/db/schema";
import { lineTotal } from "./procurement";

export type ForecastInput = {
  contractFils: number;
  budgetFils: number;
  committedFils: number;
  otherCostsFils: number;
  /** Really spent without an order, on materials and on everything else. */
  spent?: { materialsFils: number; otherFils: number };
  minMarginPct: number;
  /** `left` is what isn't on an approved order yet. */
  items: { left: number; budgetRateFils: number | null }[];
};

/**
 * Where a job's margin is heading. Materials are the higher of the budget and
 * (ordered + still to buy at budget rates), so a half-finished schedule can't
 * make a job look better than it is.
 */
export function forecastJob(i: ForecastInput) {
  const toBuy = i.items.filter((x) => x.left > 0);
  // Costs count as planned until more than that has really been spent.
  const otherFils = Math.max(i.otherCostsFils, i.spent?.otherFils ?? 0);
  const scheduled = i.committedFils + (i.spent?.materialsFils ?? 0) + toBuy.reduce((s, x) => s + lineTotal(x.left, x.budgetRateFils ?? 0), 0);
  const materialsFils = Math.max(i.budgetFils, scheduled);
  const profitFils = i.contractFils - materialsFils - otherFils;
  const marginPct = i.contractFils > 0 ? Math.round((profitFils / i.contractFils) * 1000) / 10 : null;
  return {
    materialsFils,
    otherFils,
    profitFils,
    marginPct,
    belowMinimum: marginPct != null && marginPct < i.minMarginPct,
    /** What to win back to reach the minimum margin. */
    shortfallFils: Math.max(0, Math.round((i.contractFils * i.minMarginPct) / 100) - profitFils),
    /** Items with neither an order nor a budget rate: the forecast is missing them. */
    unpriced: toBuy.filter((x) => x.budgetRateFils == null).length,
  };
}

export const itemKey = (name: string, unit: string) => `${name.trim().toLowerCase()}|${unit.trim().toLowerCase()}`;

type Rate = { key: string; rateFils: number; supplier: string; poId: string };
type OpenLine = { poId: string; number: string; name: string; unit: string; quantity: number; rateFils: number };

/** Unapproved order lines priced above the lowest rate paid before. Biggest saving first. */
export function priceAlerts(open: OpenLine[], history: Rate[]) {
  return open
    .flatMap((l) => {
      const past = history.filter((h) => h.key === itemKey(l.name, l.unit) && h.poId !== l.poId);
      if (past.length === 0) return [];
      const best = past.reduce((a, b) => (b.rateFils < a.rateFils ? b : a));
      if (l.rateFils <= best.rateFils) return [];
      return [{ ...l, best, savingFils: lineTotal(l.quantity, l.rateFils - best.rateFils) }];
    })
    .sort((a, b) => b.savingFils - a.savingFils);
}

/** The same item still to buy on more than one job: one larger order can earn a better rate. */
export function combineItems<T extends { leadId: string; name: string; unit: string; toOrder: number; budgetRateFils: number | null }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const i of items) {
    if (i.toOrder <= 0) continue;
    const key = itemKey(i.name, i.unit);
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  return [...groups.values()]
    .map((g) => ({
      name: g[0].name,
      unit: g[0].unit,
      jobs: [...new Set(g.map((i) => i.leadId))],
      quantity: g.reduce((s, i) => s + i.toOrder, 0),
      valueFils: g.reduce((s, i) => s + lineTotal(i.toOrder, i.budgetRateFils ?? 0), 0),
    }))
    .filter((g) => g.jobs.length > 1)
    .sort((a, b) => b.valueFils - a.valueFils);
}

/** Days each step may take before it counts as stuck. */
export const STEP_LIMIT_DAYS = { approve: 1, send: 1, finish: 3, confirm: 2, award: 1, invoice: 3 } as const;

export type HoldUp = { key: string; href: string; what: string; who: string; days: number; valueFils: number };

const daysSince = (d: Date, now: Date) => Math.floor((now.getTime() - d.getTime()) / 86_400_000);

export function holdUps(
  i: {
    orders: {
      id: string;
      number: string;
      supplier: string;
      status: PoStatus;
      netFils: number;
      createdAt: Date;
      submittedAt: Date | null;
      approvedAt: Date | null;
      sentAt: Date | null;
    }[];
    rfqs: { id: string; number: string; title: string; ready: Date | null }[];
    invoices: { id: string; poId: string; invoiceNo: string; supplier: string; status: InvoiceStatus; netFils: number; createdAt: Date }[];
  },
  now = new Date(),
): HoldUp[] {
  const out: HoldUp[] = [];
  const add = (since: Date | null, limit: number, h: Omit<HoldUp, "days">) => {
    if (!since) return;
    const days = daysSince(since, now);
    if (days >= limit) out.push({ ...h, days });
  };
  for (const o of i.orders) {
    const base = { key: o.id, href: `/procurement/orders/${o.id}`, valueFils: o.netFils };
    const name = `${o.number}, ${o.supplier}`;
    if (o.status === "draft") add(o.createdAt, STEP_LIMIT_DAYS.finish, { ...base, what: `${name}: draft not submitted`, who: "Buyer" });
    if (o.status === "pending_approval")
      add(o.submittedAt ?? o.createdAt, STEP_LIMIT_DAYS.approve, { ...base, what: `${name}: waiting for approval`, who: "Owner or sales manager" });
    if (o.status === "approved") add(o.approvedAt, STEP_LIMIT_DAYS.send, { ...base, what: `${name}: approved but not sent`, who: "Buyer" });
    if (o.status === "sent") add(o.sentAt, STEP_LIMIT_DAYS.confirm, { ...base, what: `${name}: supplier hasn't confirmed`, who: "Supplier; chase them" });
  }
  for (const r of i.rfqs)
    add(r.ready, STEP_LIMIT_DAYS.award, {
      key: r.id,
      href: `/procurement/rfqs/${r.id}`,
      what: `${r.number}, ${r.title}: ready to award`,
      who: "Buyer",
      valueFils: 0,
    });
  for (const v of i.invoices)
    if (v.status === "pending")
      add(v.createdAt, STEP_LIMIT_DAYS.invoice, {
        key: v.id,
        href: `/procurement/orders/${v.poId}#invoices`,
        what: `Invoice ${v.invoiceNo}, ${v.supplier}: not checked`,
        who: "Owner or sales manager",
        valueFils: v.netFils,
      });
  return out.sort((a, b) => b.days - a.days || b.valueFils - a.valueFils);
}
