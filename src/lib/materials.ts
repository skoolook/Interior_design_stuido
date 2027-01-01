/** Materials from vendor catalogues. No database, so it can be unit-tested. */
import { number, parseDelimited } from "./procurement";

export const MATERIAL_KINDS = ["board", "laminate", "veneer", "stone", "tile", "floor", "paint", "wallpanel", "ceiling", "fabric", "leather", "metal"] as const;
export type MaterialKind = (typeof MATERIAL_KINDS)[number];
export const KIND_LABEL: Record<MaterialKind, string> = {
  board: "Faced boards", laminate: "Laminates", veneer: "Veneers", stone: "Stone and quartz", tile: "Tiles", floor: "Floors", paint: "Paint", wallpanel: "Wall panels", ceiling: "Ceilings", fabric: "Fabrics", leather: "Leathers", metal: "Metals",
};
export const PATTERNS = ["plain", "wood", "marble", "terrazzo", "weave", "tile", "planks", "fluted", "metal"] as const;
export type Pattern = (typeof PATTERNS)[number];
export const PATTERN_LABEL: Record<Pattern, string> = {
  plain: "Plain", wood: "Wood grain", marble: "Marble", terrazzo: "Terrazzo", weave: "Woven", tile: "Tiles", planks: "Planks", fluted: "Fluted", metal: "Brushed metal",
};
export const AVAILABILITY = ["available", "order", "unavailable"] as const;
export type Availability = (typeof AVAILABILITY)[number];

export type Mat = {
  id: string; vendor: string; code: string; name: string; kind: MaterialKind; pattern: Pattern; colour: string; photo: string | null;
  sheetL: number | null; sheetW: number | null; costFils: number; upliftPct: number; status: Availability; leadDays: number | null;
  /** On the shelf now, when the matching product is kept in stock. */
  left?: number | null;
};
export type Mats = Record<string, Mat>;
export type MaterialInput = Omit<Mat, "id" | "left">;

export const availabilityText = (m: Pick<Mat, "status" | "leadDays">) =>
  m.status === "available" ? "In stock" : m.status === "unavailable" ? "Not available" : m.leadDays ? `${m.leadDays} days to order` : "To order";
/** The same in the reader's language. */
export const availabilityIn = (t: (s: string, put?: Record<string, number>) => string, m: Pick<Mat, "status" | "leadDays">) =>
  m.status === "order" && m.leadDays ? t("{n} days to order", { n: m.leadDays }) : t(availabilityText(m));
export const soldBySheet = (m: Pick<Mat, "kind">) => m.kind === "board" || m.kind === "laminate" || m.kind === "veneer";
/** Laminate and veneer are thin: they are pressed onto both faces of a board. */
export const needsCore = (m: Pick<Mat, "kind">) => m.kind === "laminate" || m.kind === "veneer";

/** Which materials suit which surface. */
export const FITS = {
  cabinet: ["board", "laminate", "veneer"],
  worktop: ["stone"],
  floor: ["floor", "tile", "stone"],
  walls: ["paint", "wallpanel", "tile"],
  ceiling: ["ceiling", "paint", "wallpanel"],
  soft: ["fabric", "leather"],
  wood: ["laminate", "veneer", "board", "stone"],
  metal: ["metal"],
  legs: ["metal", "veneer"],
} satisfies Record<string, MaterialKind[]>;
export type Surface = keyof typeof FITS;
/** Laid in pieces with joints between them. */
export const TILED: MaterialKind[] = ["tile", "stone"];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** How different two materials look: colour first, then pattern. */
export const distance = (a: Mat, b: Mat) => Math.hypot(...rgb(a.colour).map((v, i) => v - rgb(b.colour)[i])) + (a.pattern === b.pattern ? 0 : 60);
/** The closest look that can be had: same kind of surface, in stock before to order. */
export function alternatives(m: Mat, all: Mat[], n = 3) {
  const group = Object.values(FITS).find((k) => (k as MaterialKind[]).includes(m.kind)) as MaterialKind[];
  return all
    .filter((x) => x.id !== m.id && x.status !== "unavailable" && group.includes(x.kind))
    .sort((a, b) => distance(m, a) + (a.status === "order" ? 25 : 0) - distance(m, b) - (b.status === "order" ? 25 : 0))
    .slice(0, n);
}

export const MATERIAL_COLUMNS = ["Vendor", "Code", "Name", "Kind", "Pattern", "Colour (#hex)", "Sheet length mm", "Sheet width mm", "Cost (AED)", "Adds to furniture price %", "Availability", "Days to order"] as const;
const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const KIND_WORDS: [RegExp, MaterialKind][] = [
  [/ceiling/, "ceiling"], [/laminat|hpl/, "laminate"], [/veneer/, "veneer"], [/leather/, "leather"], [/fabric|textile|velvet|upholst/, "fabric"], [/tile|porcelain|ceramic|mosaic/, "tile"],
  [/paint|emulsion/, "paint"], [/panel/, "wallpanel"], [/floor|parquet|vinyl|spc|carpet/, "floor"], [/stone|marble|quartz|granite|solid surface/, "stone"], [/metal|steel|brass|aluminium/, "metal"], [/board|mdf|melamine|ply|acrylic/, "board"],
];
const pick = <T extends string>(list: readonly T[], label: Record<T, string>, v: string) => list.find((k) => plain(k) === plain(v) || plain(label[k]) === plain(v));

/** `vendor` names the brand of a list that has no column for it, as when the vendor sends it. */
export function readMaterials(text: string, vendor = ""): { items: MaterialInput[]; errors: string[] } {
  const rows = parseDelimited(text);
  const head = rows.shift()?.map(plain) ?? [];
  const col = (...names: string[]) => head.findIndex((h) => names.some((n) => h.startsWith(n)));
  const at = {
    vendor: col("vendor", "supplier", "brand"), code: col("code", "sku", "ref", "decor"), name: col("name", "description"), kind: col("kind", "type", "category"), pattern: col("pattern", "texture"),
    colour: col("colour", "color", "hex"), l: col("sheetlength", "length"), w: col("sheetwidth", "width"), cost: col("cost", "price"), uplift: col("adds", "uplift"), status: col("availab", "stock", "status"), days: col("days", "lead"),
  };
  if ((at.vendor < 0 && !vendor) || at.code < 0 || at.name < 0 || at.cost < 0) return { items: [], errors: ["The first row needs headings for at least vendor, code, name and cost"] };
  const items: MaterialInput[] = [];
  const errors: string[] = [];
  rows.forEach((r, n) => {
    const v = (k: keyof typeof at) => (k === "vendor" && vendor ? vendor : at[k] < 0 ? "" : (r[at[k]] ?? "").slice(0, 300));
    const problems: string[] = [];
    const num = (k: keyof typeof at, label: string, max: number) => {
      if (!v(k)) return null;
      const x = number(v(k).replace(/^AED\s*/i, ""));
      if (!(x >= 0 && x <= max)) problems.push(`${label} "${v(k)}" isn't a number I can use`);
      return x;
    };
    if (!v("vendor") || !v("code") || !v("name")) problems.push("vendor, code or name is missing");
    const words = `${v("kind")} ${v("name")}`.toLowerCase();
    const kind = pick(MATERIAL_KINDS, KIND_LABEL, v("kind")) ?? KIND_WORDS.find(([re]) => re.test(words))?.[1] ?? "laminate";
    const hex = /^#?([0-9a-f]{6})$/i.exec(v("colour"))?.[1];
    const cost = num("cost", "cost", 1e6);
    if (cost == null) problems.push("there is no cost");
    const l = num("l", "sheet length", 10_000);
    const w = num("w", "sheet width", 10_000);
    const status = plain(v("status"));
    const row: MaterialInput = {
      vendor: v("vendor"), code: v("code"), name: v("name"), kind, photo: null,
      pattern: pick(PATTERNS, PATTERN_LABEL, v("pattern")) ?? (/oak|walnut|ash|teak|wood|elm|maple/.test(words) ? (kind === "floor" ? "planks" : "wood") : /marble|carrara|calacatta/.test(words) ? "marble" : kind === "fabric" ? "weave" : kind === "tile" ? "tile" : "plain"),
      colour: `#${(hex ?? "c9c4bb").toLowerCase()}`, sheetL: l ? Math.round(l) : null, sheetW: w ? Math.round(w) : null, costFils: Math.round((cost ?? 0) * 100),
      upliftPct: Math.round(num("uplift", "the addition", 500) ?? 0), leadDays: num("days", "days to order", 365),
      status: !status || /^(available|instock|yes|instocks)/.test(status) ? "available" : /^(unavailable|notavailable|outofstock|no|discontinued)/.test(status) ? "unavailable" : "order",
    };
    if (problems.length) errors.push(`Row ${n + 2}: ${problems.join(", ")}`);
    else items.push(row);
  });
  return { items, errors };
}

/** Sample vendors and rates to start with. The names are made up; import your vendors' own lists over them. */
type S = [code: string, name: string, colour: string, pattern: Pattern, aed: number, uplift?: number, status?: Availability, days?: number];
const set = (vendor: string, kind: MaterialKind, sheet: [number, number] | null, rows: S[]): MaterialInput[] =>
  rows.map(([code, name, colour, pattern, aed, upliftPct = 0, status = "available", leadDays = undefined]) => ({
    vendor, kind, code, name, colour, pattern, costFils: aed * 100, upliftPct, status, leadDays: leadDays ?? null, photo: null, sheetL: sheet?.[0] ?? null, sheetW: sheet?.[1] ?? null,
  }));
export const STARTER_MATERIALS: MaterialInput[] = [
  ...set("Sample Boards", "board", [2800, 2070], [
    ["B100", "Matt White", "#f3f1ec", "plain", 185], ["B110", "Warm Grey", "#a8a29a", "plain", 195], ["B120", "Graphite", "#3b3c3e", "plain", 205], ["B200", "Light Oak", "#d6b88c", "wood", 230],
    ["B210", "Smoked Oak", "#8a6a4c", "wood", 235], ["B220", "Dark Walnut", "#5f4130", "wood", 240, 0, "order", 10], ["B300", "High Gloss White", "#fbfbfa", "plain", 390], ["B310", "Soft-touch Black", "#262627", "plain", 420],
  ]),
  ...set("Sample Laminates", "laminate", [2440, 1220], [
    ["L-01", "Natural Oak", "#cda878", "wood", 95], ["L-02", "American Walnut", "#74503a", "wood", 98], ["L-03", "White Ash", "#ddd2bf", "wood", 95], ["L-04", "Teak", "#a9713f", "wood", 102, 5, "order", 14],
    ["L-10", "Sage", "#8fa088", "plain", 110], ["L-11", "Clay", "#b97f62", "plain", 110], ["L-12", "Midnight Blue", "#2c3a4d", "plain", 110], ["L-13", "Sand", "#d9c9ae", "plain", 105], ["L-14", "Olive", "#6b6d4c", "plain", 110, 0, "unavailable"],
    ["L-20", "Carrara Marble", "#e9e8e6", "marble", 135, 5], ["L-21", "Black Marble", "#2b2b2e", "marble", 140, 5], ["L-30", "Fluted Oak", "#c49b69", "fluted", 210, 12, "order", 21],
  ]),
  ...set("Sample Veneers", "veneer", [2440, 1220], [
    ["V-OAK", "European Oak, crown cut", "#c79d68", "wood", 165, 18], ["V-WAL", "Walnut, quarter cut", "#6d4a34", "wood", 210, 25], ["V-ROS", "Rosewood", "#5a2f26", "wood", 320, 35, "order", 28], ["V-EBO", "Smoked Eucalyptus", "#4c4039", "wood", 290, 32, "order", 28],
  ]),
  ...set("Sample Stone", "stone", null, [
    ["Q-01", "Pure White Quartz", "#efeeeb", "plain", 480, 20], ["Q-02", "Calacatta Quartz", "#ebe9e5", "marble", 620, 28], ["Q-03", "Concrete Grey Quartz", "#9b9a97", "terrazzo", 520, 22],
    ["M-01", "Statuario Marble", "#e8e6e2", "marble", 950, 45, "order", 21], ["M-02", "Emperador Marble", "#5b4336", "marble", 640, 35], ["M-03", "Nero Marquina", "#252527", "marble", 720, 40], ["T-01", "Venetian Terrazzo", "#e4ddd2", "terrazzo", 390, 18],
  ]),
  ...set("Sample Floors", "floor", null, [
    ["F-01", "Engineered Oak, natural", "#c9a272", "planks", 190], ["F-02", "Engineered Oak, smoked", "#83644a", "planks", 210], ["F-03", "SPC Vinyl, light oak", "#d3b993", "planks", 60], ["F-04", "SPC Vinyl, grey oak", "#a79c8e", "planks", 60],
    ["F-05", "Carpet Tile, charcoal", "#4b4c50", "weave", 75], ["F-06", "Carpet Tile, sand", "#bcae99", "weave", 75], ["F-07", "Microcement, warm grey", "#bdb6ab", "plain", 260, 0, "order", 7],
  ]),
  ...set("Sample Tiles", "tile", null, [
    ["P-6060", "Porcelain 600 × 600, ivory", "#e7e0d3", "tile", 65], ["P-1260", "Porcelain 1200 × 600, stone grey", "#b3afa8", "tile", 95], ["P-MRB", "Porcelain, marble look", "#ecebe8", "marble", 120], ["P-GRN", "Zellige, sage", "#8ea38c", "tile", 180, 0, "order", 14],
  ]),
  ...set("Sample Paints", "paint", null, [
    ["9010", "Soft White", "#f4f1ea", "plain", 18], ["7044", "Silk Grey", "#cac4b8", "plain", 18], ["1015", "Light Ivory", "#e6d9bf", "plain", 18], ["6021", "Pale Green", "#a3b29a", "plain", 20], ["3012", "Terracotta Beige", "#c9977b", "plain", 20], ["5008", "Slate Blue", "#4a5866", "plain", 20], ["7022", "Umber", "#4c4a44", "plain", 20],
  ]),
  ...set("Sample Wall Panels", "wallpanel", null, [
    ["W-OAK", "Fluted Oak Slats", "#c39a69", "fluted", 185], ["W-WAL", "Fluted Walnut Slats", "#6b4934", "fluted", 195], ["W-LIN", "Linen Wallcovering", "#d8cdbb", "weave", 85], ["W-MRB", "Marble-look Panel", "#eae8e4", "marble", 150, 0, "order", 10],
  ]),
  ...set("Sample Textiles", "fabric", null, [
    ["T-BOU", "Bouclé, cream", "#eee6d8", "weave", 120, 15], ["T-LIN", "Linen, oatmeal", "#cfc2ac", "weave", 85], ["T-GRY", "Woven, stone grey", "#a29d94", "weave", 70], ["T-CHA", "Woven, charcoal", "#4a4a4d", "weave", 70],
    ["T-EMR", "Velvet, emerald", "#2f5d50", "plain", 95, 10], ["T-NVY", "Velvet, navy", "#2d3b55", "plain", 95, 10], ["T-RST", "Velvet, rust", "#a4532f", "plain", 95, 10, "order", 14], ["T-MJL", "Majlis weave, burgundy", "#6e2530", "weave", 130, 15],
  ]),
  ...set("Sample Leathers", "leather", null, [["H-COG", "Cognac", "#94572f", "plain", 260, 45], ["H-BLK", "Black", "#232324", "plain", 240, 40], ["H-TAU", "Taupe", "#9a8878", "plain", 250, 42, "order", 21]]),
  ...set("Sample Metals", "metal", null, [["X-BRS", "Brushed Brass", "#c2a05a", "metal", 340, 20], ["X-BLK", "Matt Black Steel", "#29292b", "plain", 190], ["X-CHR", "Satin Steel", "#bfc1c3", "metal", 230, 8]]),
];
