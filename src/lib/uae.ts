/**
 * What things usually cost and how big spaces usually are in the UAE. Collected
 * in December 2026 from prices that shops and contractors publish. They are
 * wide ranges to check a rate or a budget against, never a price to sell at.
 */
import type { Segment } from "./segments";
import type { Level } from "./levels";

export const CHECKED = "December 2026";
export type MarketRate = {
  group: "Boards" | "Floors and tiles" | "Walls and ceilings" | "Furniture";
  name: string; unit: string; from: number; to: number; fitted: boolean; note?: string;
  /** Where the studio's own rates for the same thing are: a catalogue category, and a word in the name. */
  mine?: { category: string; word?: string };
};
/** AED, before any discount. Shops don't always say whether VAT is in. */
export const MARKET_RATES: MarketRate[] = [
  { group: "Boards", name: "Plain MDF, 18 mm, 1220 × 2440 mm", unit: "sheet", from: 62, to: 195, fitted: false },
  { group: "Boards", name: "Melamine MDF, 18 mm, 1220 × 2440 mm", unit: "sheet", from: 148, to: 455, fitted: false, note: "Whites are cheapest, wood designs cost most" },
  { group: "Boards", name: "Marine plywood, 18 mm", unit: "sheet", from: 120, to: 275, fitted: false },
  { group: "Floors and tiles", name: "SPC click floor", unit: "sqm", from: 35, to: 140, fitted: false, mine: { category: "Vinyl floors", word: "spc" } },
  { group: "Floors and tiles", name: "SPC click floor", unit: "sqm", from: 120, to: 260, fitted: true },
  { group: "Floors and tiles", name: "Vinyl floor", unit: "sqm", from: 25, to: 60, fitted: false },
  { group: "Floors and tiles", name: "Engineered wood", unit: "sqm", from: 130, to: 680, fitted: true, note: "Herringbone costs more than straight planks" },
  { group: "Floors and tiles", name: "Carpet tiles", unit: "sqm", from: 75, to: 100, fitted: false, mine: { category: "Carpets", word: "tile" } },
  { group: "Floors and tiles", name: "Porcelain floor tiles", unit: "sqm", from: 60, to: 180, fitted: false, mine: { category: "Porcelain tiles" } },
  { group: "Floors and tiles", name: "Large porcelain slabs, 1200 × 2600 mm", unit: "sqm", from: 160, to: 475, fitted: false },
  { group: "Walls and ceilings", name: "Flat gypsum ceiling", unit: "sqm", from: 70, to: 160, fitted: true },
  { group: "Walls and ceilings", name: "Gypsum ceiling with coves or steps", unit: "sqm", from: 90, to: 250, fitted: true },
  { group: "Walls and ceilings", name: "Fire-rated gypsum ceiling", unit: "sqm", from: 100, to: 200, fitted: true },
  { group: "Walls and ceilings", name: "Gypsum partition", unit: "sqm", from: 75, to: 140, fitted: true },
  { group: "Walls and ceilings", name: "Glass partition, single glass", unit: "sqm", from: 300, to: 600, fitted: true, note: "Prices from 2025" },
  { group: "Walls and ceilings", name: "Glass partition, double or acoustic", unit: "sqm", from: 450, to: 1200, fitted: true, note: "Prices from 2025" },
  { group: "Walls and ceilings", name: "Interior painting", unit: "sqm", from: 10, to: 40, fitted: true, note: "Prices from 2025. Washable and eco paints are at the top" },
  { group: "Furniture", name: "Ergonomic office chair", unit: "piece", from: 800, to: 2500, fitted: false, mine: { category: "Office chairs" } },
  { group: "Furniture", name: "Workstation with chair and drawers", unit: "person", from: 1500, to: 3500, fitted: false, note: "4,000 to 7,000 with a height-adjustable desk" },
  { group: "Furniture", name: "Sit-stand desk", unit: "piece", from: 1200, to: 3000, fitted: false },
  { group: "Furniture", name: "Reception desk, ready-made", unit: "piece", from: 2500, to: 8000, fitted: false },
  { group: "Furniture", name: "Reception desk, made to order", unit: "piece", from: 8000, to: 25000, fitted: false },
  { group: "Furniture", name: "L-shaped office sofa", unit: "piece", from: 5500, to: 22000, fitted: false },
];

type PerFoot = Record<Level, [from: number, to: number]>;
const OFFICE: PerFoot = { budget: [180, 550], mid: [350, 900], premium: [800, 1500] };
const APARTMENT: PerFoot = { budget: [80, 200], mid: [150, 350], premium: [350, 600] };
const VILLA: PerFoot = { budget: [90, 250], mid: [250, 500], premium: [600, 2000] };
/** What a full fit-out costs per square foot, in AED. Only for the kinds of job that have published figures. */
export const FIT_OUT: Partial<Record<Segment, PerFoot>> = {
  small_office: OFFICE, corporate: OFFICE,
  shop: { budget: [250, 600], mid: [600, 1000], premium: [1000, 1800] },
  restaurant: { budget: [450, 750], mid: [700, 1200], premium: [1200, 2000] },
  apartment: APARTMENT, rental: APARTMENT, family_home: VILLA, luxury_villa: VILLA,
};

/** Is the budget enough for the size? Null when there is nothing to compare. */
export function budgetCheck(segment: Segment, areaSqft: number | null, budgetAed: number | null) {
  const usual = FIT_OUT[segment];
  if (!usual || !areaSqft || !budgetAed) return null;
  const perFoot = Math.round(budgetAed / areaSqft);
  const from = usual.budget[0];
  const levels = (["premium", "mid", "budget"] as const).filter((l) => perFoot >= usual[l][0]);
  return { perFoot, enough: perFoot >= from, from, to: usual.premium[1], needsAed: from * areaSqft, level: levels[0] ?? null };
}

/** Sizes that come up again and again in UAE listings and finished jobs. The shape is ours to assume. */
export const UAE_UNITS: { name: string; sqft: number; segment: Segment; rooms?: Record<string, number>; style?: string }[] = [
  { name: "Studio apartment", sqft: 500, segment: "apartment", rooms: { bedroom: 0, homekitchen: 1, washroom: 1 }, style: "compact" },
  { name: "One-bedroom, Business Bay", sqft: 830, segment: "apartment", rooms: { bedroom: 1, homekitchen: 1, washroom: 1 }, style: "compact" },
  { name: "Two-bedroom apartment", sqft: 1200, segment: "apartment", rooms: { bedroom: 2, homekitchen: 1, washroom: 2 } },
  { name: "Two-bedroom suite, Business Bay", sqft: 1580, segment: "apartment", rooms: { bedroom: 2, homekitchen: 1, washroom: 2 } },
  { name: "Three-bedroom villa", sqft: 2750, segment: "family_home" },
  { name: "Four-bedroom villa", sqft: 4000, segment: "luxury_villa" },
  { name: "Small fitted office, JLT", sqft: 760, segment: "small_office", rooms: { cabin: 1, meeting: 1, pantry: 1 } },
  { name: "Fitted office, JLT", sqft: 1270, segment: "small_office" },
  { name: "Office floor, Business Bay", sqft: 3000, segment: "corporate" },
  { name: "Small restaurant", sqft: 1500, segment: "restaurant" },
  { name: "Street restaurant, City Walk", sqft: 2500, segment: "restaurant" },
  { name: "Beachfront restaurant, JBR", sqft: 3200, segment: "restaurant" },
];

/** The number WhatsApp wants. People here write 050 123 4567, without the country. */
export function waNumber(phone: string | null | undefined) {
  const n = (phone ?? "").replace(/\D/g, "").replace(/^00/, "");
  return /^0\d{8,9}$/.test(n) ? `971${n.slice(1)}` : /^5\d{8}$/.test(n) ? `971${n}` : n;
}
