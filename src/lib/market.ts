/**
 * Public UAE price ranges, read from the named sites in December 2026. Facts
 * only: no photos or text from anyone's site. Shops change prices often, so the
 * studio sees these as a rough check, never as a quote.
 */
type Check = { categories: string[]; name?: RegExp; what: string; low: number; high: number; unit: string; sources: string[] };
export const MARKET_SEEN = "December 2026";
export const MARKET: Check[] = [
  { categories: ["Reception tables"], what: "Reception counters, from compact to custom curved", low: 2_500, high: 15_000, unit: "pcs", sources: ["Office Master"] },
  { categories: ["Office chairs"], name: /ergonomic|executive/i, what: "Ergonomic and executive chairs", low: 629, high: 3_440, unit: "pcs", sources: ["Workspace.ae"] },
  { categories: ["Meeting tables"], name: /^(meeting table|boardroom)/i, what: "Meeting tables, 2 to 2.2 m, dealer prices", low: 965, high: 10_265, unit: "pcs", sources: ["BAFCO stocking guide"] },
  { categories: ["Acoustic and privacy"], name: /booth|pod/i, what: "Phone booths and pods", low: 50_400, high: 81_085, unit: "pcs", sources: ["Dubai Audio", "Workspace.ae"] },
  { categories: ["Sofas"], name: /corner|chaise/i, what: "Three-seat corner sofas in fabric or velvet", low: 955, high: 8_000, unit: "pcs", sources: ["Danube Home", "Homebox"] },
  { categories: ["Beds"], name: /king/i, what: "Upholstered king beds, without mattress", low: 1_398, high: 3_999, unit: "pcs", sources: ["Danube Home"] },
  { categories: ["Kitchens"], what: "Kitchen cabinets, plywood or veneer", low: 1_500, high: 4_000, unit: "running metre", sources: ["Kitchen price guide"] },
  { categories: ["Bedroom storage"], name: /wardrobe/i, what: "Built-in wardrobes, entry to mid level", low: 1_800, high: 6_500, unit: "running metre", sources: ["Custom wardrobe guide"] },
  { categories: ["Walls and ceilings"], name: /gypsum partition/i, what: "Gypsum partitions, standard to acoustic", low: 70, high: 250, unit: "sqm", sources: ["Dubai Clean"] },
  { categories: ["Floors and tiles"], name: /spc/i, what: "SPC flooring, material", low: 25, high: 180, unit: "sqm", sources: ["DG Floors", "Wrapora"] },
  { categories: ["Floors and tiles"], name: /engineered/i, what: "Engineered wood, material", low: 150, high: 580, unit: "sqm", sources: ["DG Floors"] },
  { categories: ["Floors and tiles"], name: /quartz/i, what: "Quartz worktops", low: 400, high: 1_395, unit: "sqm", sources: ["IKEA UAE"] },
  { categories: ["Floors and tiles"], name: /porcelain/i, what: "Porcelain tiles, supply", low: 60, high: 180, unit: "sqm", sources: ["UAE fit-out guide"] },
];
export const marketCheck = (p: { category: string | null; name: string }) => MARKET.find((m) => !!p.category && m.categories.includes(p.category) && (!m.name || m.name.test(p.name))) ?? null;
/** Where a selling price sits against the range. Only for prices in the same unit. */
export function standing(priceFils: number, unit: string, m: Check) {
  if (unit !== m.unit) return null;
  return priceFils < m.low * 100 ? "below" : priceFils > m.high * 100 ? "above" : "within";
}
