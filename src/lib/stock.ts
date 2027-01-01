/** What the store needs: what runs low, what to count, what isn't written down properly. No database, so it can be unit-tested. */
import { roundQty } from "./procurement";
import { nameKey, unitKey, unitOf } from "./units";

export type Shelf = {
  id: string; code: string; name: string; brand: string | null; unit: string; costFils: number; supplierId: string | null; reorderAt: number;
  onHand: number; /** Went out in the last 90 days. */ used: number; leadDays: number; countedAt: Date | null; since: Date; askedOn: string | null;
};
const DAY = 86_400_000;

/** Enough for the time a delivery takes and half as long again. Whole numbers, because nobody orders 13.7 tins. */
export const levelFor = (p: Pick<Shelf, "used" | "leadDays">) => (p.used > 0 ? Math.ceil((p.used / 90) * Math.max(3, p.leadDays) * 1.5) : 0);
export const isLow = (p: Pick<Shelf, "reorderAt" | "onHand">) => p.reorderAt > 0 && p.onHand <= p.reorderAt;
/** Up to twice the level, or a month of use where that is more. */
export const orderFor = (p: Pick<Shelf, "reorderAt" | "onHand" | "used">) => Math.max(1, Math.ceil(Math.max(p.reorderAt * 2, p.reorderAt + p.used / 3) - p.onHand));

export type Fault = "supplier" | "level" | "cost" | "unit" | "twin";
export const FAULTS: Record<Fault, { says: string; why: string }> = {
  twin: { says: "Written down twice", why: "Half of the stock is under each name, so both look low." },
  cost: { says: "No cost", why: "What the store is worth and what a job used come out too low." },
  supplier: { says: "No supplier", why: "Nobody knows who to ask when it runs low." },
  level: { says: "No reorder level", why: "Fitwise can't warn you before it runs out." },
  unit: { says: "Unit written another way", why: "It isn't recognised when a job needs it." },
};
/** What keeps each thing from running by itself. Twins point at the one to keep: the one with more on the shelf. */
export function faultsOf(all: Shelf[]) {
  const out = new Map<string, Fault[]>(), keep = new Map<string, string>();
  const groups = Map.groupBy(all, (p) => `${nameKey(p.name)}|${nameKey(p.brand ?? "")}|${unitKey(p.unit)}`);
  for (const g of groups.values()) if (g.length > 1) { const [first, ...rest] = [...g].sort((a, b) => b.onHand - a.onHand || a.code.localeCompare(b.code)); for (const p of rest) keep.set(p.id, first.id); }
  for (const p of all) {
    const f: Fault[] = [...(keep.has(p.id) ? ["twin" as const] : []), ...(p.costFils <= 0 ? ["cost" as const] : []), ...(p.supplierId ? [] : ["supplier" as const]), ...(p.reorderAt > 0 ? [] : ["level" as const]), ...(unitOf(p.unit) === p.unit ? [] : ["unit" as const])];
    if (f.length) out.set(p.id, f);
  }
  return { faults: out, keep, ready: all.length ? Math.round(((all.length - out.size) / all.length) * 100) : 100 };
}

/** What to count this week. The fifth that is worth most every month, the rest every quarter, longest ago first. */
export function toCount(all: Shelf[], now: Date) {
  const worth = [...all].sort((a, b) => b.onHand * b.costFils - a.onHand * a.costFils || a.code.localeCompare(b.code));
  const often = new Set(worth.slice(0, Math.ceil(all.length / 5)).map((p) => p.id));
  const due = all.map((p) => { const last = (p.countedAt ?? p.since).getTime(); return { p, late: (now.getTime() - last) / DAY - (often.has(p.id) ? 30 : 90) }; }).filter((x) => x.late >= 0);
  const most = Math.min(40, Math.max(5, Math.ceil(all.length / 13)));
  return due.sort((a, b) => b.late - a.late || a.p.code.localeCompare(b.p.code)).slice(0, most).map((x) => x.p);
}

export type Need = { id: string; productId: string; quantity: number; on: string | null; soon: boolean };
/**
 * Whose material comes from the shelf. The job that needs it first goes first. By itself only when all of
 * it is there: half of a floor from another batch shows, so a part is offered to a person instead.
 */
export function shareOut(needs: Need[], have: Map<string, number>) {
  const left = new Map(have);
  return [...needs].sort((a, b) => (a.on ?? "9").localeCompare(b.on ?? "9") || a.id.localeCompare(b.id)).flatMap((n) => {
    const there = left.get(n.productId) ?? 0, take = roundQty(Math.min(there, n.quantity));
    if (take <= 0) return [];
    left.set(n.productId, roundQty(there - take));
    return [{ id: n.id, productId: n.productId, take, all: take >= n.quantity, auto: n.soon && take >= n.quantity }];
  });
}
