/** The rules of the marketplace. No database, so they can be tested on their own. */

export type ShopStatus = "pending" | "live" | "paused" | "closed";
export type ListingStatus = "live" | "hidden" | "blocked";
export type PayBy = "delivery" | "transfer";
export const ORDER_STATUS = ["placed", "accepted", "on_the_way", "delivered", "declined", "cancelled", "returned"] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const SHOP_LABEL: Record<ShopStatus, string> = { pending: "Waiting for approval", live: "Open", paused: "Paused", closed: "Closed" };
export const ORDER_LABEL: Record<OrderStatus, string> = { placed: "Waiting for the shop", accepted: "Accepted", on_the_way: "On the way", delivered: "Delivered", declined: "Declined", cancelled: "Cancelled", returned: "Returned" };
export const PAY_LABEL: Record<PayBy, string> = { delivery: "Pay on delivery", transfer: "Bank transfer to the shop" };
export const PAY_BY = Object.keys(PAY_LABEL) as PayBy[];
export const AREAS = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah", "Saudi Arabia", "Qatar", "Kuwait", "Bahrain", "Oman"] as const;
export const MAX_BASKET = 40;
export const VAT_PCT = 5;
export const DEFAULT_COMMISSION_BP = 1000;

/** Who may move an order from one state to the next. Everything else is refused. */
const MOVES: Record<"buyer" | "shop" | "market", Partial<Record<OrderStatus, OrderStatus[]>>> = {
  buyer: { placed: ["cancelled"] },
  shop: { placed: ["accepted", "declined"], accepted: ["on_the_way", "delivered", "cancelled"], on_the_way: ["delivered", "cancelled"] },
  market: { placed: ["cancelled"], accepted: ["cancelled"], on_the_way: ["cancelled"], delivered: ["returned"] },
};
export const mayMove = (who: keyof typeof MOVES, from: OrderStatus, to: OrderStatus) => MOVES[who][from]?.includes(to) ?? false;
export const isOpen = (s: OrderStatus) => s === "placed" || s === "accepted" || s === "on_the_way";
/** Moves that put reserved goods back on the shelf. Returned goods may be damaged, so the shop counts those itself. */
export const givesBack = (s: OrderStatus) => s === "declined" || s === "cancelled";

type Terms = { trn: string | null; deliveryFils: number; freeFromFils: number | null; minOrderFils: number; commissionBp: number };
/** Prices already include VAT. Commission is on the goods before VAT, never on delivery. */
export function orderSum(lines: { priceFils: number; quantity: number }[], shop: Terms) {
  const itemsFils = lines.reduce((s, l) => s + Math.round(l.priceFils * l.quantity), 0);
  const deliveryFils = shop.freeFromFils != null && itemsFils >= shop.freeFromFils ? 0 : shop.deliveryFils;
  const totalFils = itemsFils + deliveryFils;
  const vatIn = (fils: number) => (shop.trn ? Math.round((fils * VAT_PCT) / (100 + VAT_PCT)) : 0);
  return { itemsFils, deliveryFils, totalFils, vatFils: vatIn(totalFils), commissionFils: Math.round(((itemsFils - vatIn(itemsFils)) * shop.commissionBp) / 10_000), shortFils: Math.max(0, shop.minOrderFils - itemsFils) };
}
/** What a studio pays before VAT, for its own cost price. */
export const beforeVat = (fils: number, trn: string | null) => (trn ? Math.round((fils * 100) / (100 + VAT_PCT)) : fils);

export type BasketItem = { id: string; quantity: number };
/** The basket lives in a cookie. Anything that doesn't look like one is an empty basket. */
export function readBasket(raw: string | undefined): BasketItem[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(list)) return [];
    const seen = new Set<string>();
    return list.flatMap((x): BasketItem[] => {
      const [id, quantity] = Array.isArray(x) ? x : [];
      if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id) || seen.has(id) || !(Number(quantity) > 0) || Number(quantity) > 100_000) return [];
      seen.add(id);
      return [{ id, quantity: Math.round(Number(quantity) * 1000) / 1000 }];
    }).slice(0, MAX_BASKET);
  } catch {
    return [];
  }
}
export const writeBasket = (list: BasketItem[]) => JSON.stringify(list.map((x) => [x.id, x.quantity]));

const WHOLE = /^(pcs|piece|pieces|set|sets|box|roll|bag|sheet|pair|lot|unit|visit)$/i;
/** Whole pieces can't be bought by the half. */
export const wholeOnly = (unit: string) => WHOLE.test(unit.trim());
/** Why this many can't be ordered, or null. */
export function quantityProblem(l: { name: string; unit: string; stock: number | null; minQty: number }, quantity: number) {
  if (!(quantity > 0)) return `Enter how many of ${l.name}`;
  if (wholeOnly(l.unit) && !Number.isInteger(quantity)) return `${l.name} is sold in whole ${l.unit}`;
  if (l.stock != null && l.stock < l.minQty) return `${l.name} is sold out`;
  if (quantity < l.minQty) return `The smallest order of ${l.name} is ${l.minQty} ${l.unit}`;
  if (l.stock != null && quantity > l.stock) return `Only ${l.stock} ${l.unit} of ${l.name} left`;
  return null;
}
export const readyText = (l: { stock: number | null; minQty: number; leadDays: number }) =>
  l.stock == null ? `Made to order, ${l.leadDays} days` : l.stock < l.minQty ? "Sold out" : `In stock, ${l.leadDays === 0 ? "today" : l.leadDays === 1 ? "next day" : `${l.leadDays} days`}`;

export const slugOf = (name: string) => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 50) || "shop";
export const orderNo = (n: number | null) => `M-${n}`;
