import { FAMILIES, variants, type Family } from "./library-build";
import { SERVICES, serviceCode } from "./library-services";
import { starterProducts } from "./library";
import { finishOf } from "./finish";
import { STARTER_MATERIALS, type MaterialInput, type MaterialKind } from "./materials";
import type { ProductInput } from "./studio-service";

/** The whole library: furniture, every building material, and services A to Z. */

/** Cheap goods keep their fils; the rest round up to a whole dirham or five. */
const tidy = (fils: number) => {
  const step = fils < 2_000 ? 25 : fils < 50_000 ? 100 : 500;
  return Math.ceil(fils / step - 1e-6) * step;
};
const base = { brand: null, imageUrl: null, reorderAt: null };

export function* libraryProducts(markupPct: number): Generator<ProductInput> {
  yield* starterProducts(markupPct);
  const price = (cost: number) => tidy((cost * (100 + markupPct)) / 100);
  for (const f of FAMILIES)
    for (const v of variants(f)) {
      const cost = Math.max(25, Math.round((v.aed * 100) / 25) * 25);
      yield {
        ...base, category: f.category, trade: f.trade, unit: f.unit, shape: f.shape, description: f.about, showcase: true, labour: false, name: v.name, code: v.code, spec: v.spec,
        costFils: cost, priceFils: price(cost), widthMm: Math.round(v.size[0]), depthMm: Math.round(v.size[1]), heightMm: Math.round(v.size[2]),
      };
    }
  for (const [category, trade, list] of SERVICES)
    for (const [name, unit, aed, about] of list)
      yield { ...base, category, trade, unit, shape: null, description: about, showcase: false, labour: true, name, code: serviceCode(name), spec: null, costFils: aed * 100, priceFils: price(aed * 100), widthMm: null, depthMm: null, heightMm: null };
}

/**
 * Finishes that can be tried in the 3D room. Each is a product of the library in
 * one common size, and keeps its code, so stock and prices stay connected.
 */
type Pick = [family: string, kind: MaterialKind, label: string, vendor: string, fixed: Record<string, string>, extra?: { uplift?: number; days?: number; aed?: number }];
const PICKS: Pick[] = [
  ["MFB", "board", "Melamine on MR MDF", "Sample Boards", { Texture: "Smooth", Core: "MR MDF 18 mm" }],
  ["MFB", "board", "Melamine on particleboard", "Sample Boards", { Texture: "Smooth", Core: "Particleboard 18 mm" }],
  ["MFB", "board", "Supermatt MR MDF", "Sample Boards", { Texture: "Supermatt anti-fingerprint", Core: "MR MDF 18 mm" }, { uplift: 6 }],
  ["HPL", "laminate", "Laminate", "Sample Laminates", { Texture: "Suede", Thickness: "0.8 mm" }],
  ["ACR", "board", "Acrylic, high gloss", "Sample Acrylics", { Finish: "High gloss" }, { uplift: 12, days: 10 }],
  ["ACR", "board", "Acrylic, supermatt", "Sample Acrylics", { Finish: "Supermatt" }, { uplift: 14, days: 10 }],
  ["VNR", "veneer", "Wood veneer", "Sample Veneers", { Cut: "Crown", Finish: "Pre-lacquered" }, { uplift: 20 }],
  ["QTZ", "stone", "Quartz", "Sample Stone", { Thickness: "20 mm", Finish: "Polished" }, { uplift: 20 }],
  ["SNT", "stone", "Sintered stone", "Sample Stone", { Thickness: "12 mm", Finish: "Silk" }, { uplift: 30, days: 14 }],
  ["SLB", "stone", "Marble and stone slab", "Sample Stone", { Thickness: "20 mm", Finish: "Polished" }, { uplift: 35, days: 21 }],
  ["SSF", "stone", "Solid surface", "Sample Stone", { Edge: "Eased" }, { uplift: 22 }],
  ["LMF", "floor", "Laminate floor", "Sample Floors", { Thickness: "8 mm", Grade: "AC4 home" }],
  ["SPC", "floor", "SPC click floor", "Sample Floors", { Thickness: "5 mm", "Wear layer": "0.5 mm" }],
  ["ENG", "floor", "Engineered wood floor", "Sample Floors", { Width: "190 mm", Lay: "Plank", Finish: "Matt lacquer" }],
  ["ENG", "floor", "Herringbone wood floor", "Sample Floors", { Width: "130 mm", Lay: "Herringbone", Finish: "Matt lacquer" }, { days: 14 }],
  ["CPT", "floor", "Carpet tile", "Sample Floors", { Pile: "Loop", Backing: "Bitumen" }],
  ["PRD", "floor", "Epoxy floor", "Sample Floors", { System: "Epoxy, self-levelling 2 mm" }],
  ["PRD", "floor", "Microcement floor", "Sample Floors", { System: "Microcement, 3 mm" }, { days: 7 }],
  ["PRC", "tile", "Porcelain 600 × 600 mm", "Sample Tiles", { Size: "600 × 600 mm", Finish: "Matt" }],
  ["PRC", "tile", "Porcelain 1200 × 2400 mm, polished", "Sample Tiles", { Size: "1200 × 2400 mm", Finish: "Polished" }],
  ["PWD", "tile", "Wood-look porcelain", "Sample Tiles", { Size: "200 × 1200 mm", Finish: "Matt" }],
  ["CER", "tile", "Ceramic wall tile", "Sample Tiles", { Size: "300 × 600 mm", Finish: "Gloss" }],
  ["ZLG", "tile", "Zellige tile", "Sample Tiles", { Size: "100 × 100 mm" }, { days: 21 }],
  ["EMU", "paint", "Emulsion paint", "Sample Paints", { Sheen: "Matt" }],
  ["DEC", "paint", "Venetian plaster", "Sample Paints", { Effect: "Venetian" }],
  ["DEC", "paint", "Lime wash", "Sample Paints", { Effect: "Lime wash" }],
  ["WPR", "wallpanel", "Wallpaper, linen weave", "Sample Wall Panels", { Pattern: "Linen weave", Type: "Non-woven" }],
  ["SLT", "wallpanel", "Slatted wall panel", "Sample Wall Panels", { Height: "2700 mm", Felt: "Black felt" }],
  ["FLU", "wallpanel", "Fluted WPC panel", "Sample Wall Panels", { Material: "WPC" }],
  ["UVS", "wallpanel", "Marble-look PVC sheet", "Sample Wall Panels", { Thickness: "3 mm" }],
  ["PET", "wallpanel", "PET felt acoustic panel", "Sample Wall Panels", { Thickness: "12 mm", Face: "Plain" }],
  ["CTL", "ceiling", "Mineral fibre ceiling tile", "Sample Ceilings", { Type: "Mineral fibre", Size: "600 × 600 mm", Edge: "Lay-in" }],
  ["CTL", "ceiling", "Perforated metal ceiling", "Sample Ceilings", { Type: "Metal, perforated", Size: "600 × 600 mm", Edge: "Tegular" }],
  ["CTL", "ceiling", "Acoustic ceiling tile", "Sample Ceilings", { Type: "Glass wool acoustic", Size: "600 × 1200 mm", Edge: "Concealed" }],
  ["BAF", "ceiling", "Baffle ceiling, aluminium", "Sample Ceilings", { Material: "Aluminium", Depth: "150 mm deep", Spacing: "150 mm apart" }, { days: 14 }],
  ["BAF", "ceiling", "Baffle ceiling, PET felt", "Sample Ceilings", { Material: "PET felt", Depth: "200 mm deep", Spacing: "200 mm apart" }, { days: 14 }],
  ["STR", "ceiling", "Stretch ceiling, matt", "Sample Ceilings", { Finish: "Matt" }],
  ["STR", "ceiling", "Stretch ceiling, high gloss", "Sample Ceilings", { Finish: "Gloss" }],
  ["UPH", "fabric", "Chenille", "Sample Textiles", { Fabric: "Chenille" }],
  ["UPH", "fabric", "Linen blend", "Sample Textiles", { Fabric: "Linen blend" }, { uplift: 5 }],
  ["UPH", "fabric", "Velvet", "Sample Textiles", { Fabric: "Velvet" }, { uplift: 10 }],
  ["UPH", "fabric", "Performance weave", "Sample Textiles", { Fabric: "Performance weave" }, { uplift: 12 }],
  ["UPH", "fabric", "Bouclé", "Sample Textiles", { Fabric: "Bouclé" }, { uplift: 18 }],
  ["LTH", "leather", "Semi-aniline leather", "Sample Leathers", { Grade: "Semi-aniline" }, { uplift: 42 }],
  ["MTP", "metal", "Metal, hairline", "Sample Metals", { Texture: "Hairline" }, { uplift: 10 }],
];

function matsOf([code, kind, label, vendor, fixed, extra = {}]: Pick): MaterialInput[] {
  const f = FAMILIES.find((x) => x.code === code) as Family;
  // Keep the axis that carries the colour open and hold the others at the size and grade above.
  const held: Family = { ...f, choices: Object.fromEntries(Object.entries(f.choices).map(([axis, list]) => [axis, fixed[axis] ? list.filter(([l]) => l === fixed[axis]) : list])) };
  const sheet: [number, number] | null = kind === "board" || kind === "laminate" || kind === "veneer" ? [f.size[0], f.size[1]] : null;
  return [...variants(held)].flatMap((v): MaterialInput[] => {
    const look = finishOf(v.name, f.category);
    if (!look) return [];
    const colour = v.name.split(", ").find((p) => finishOf(`x, ${p}`)) ?? v.name;
    const plain = kind === "ceiling" && label.startsWith("Baffle") ? "fluted" : kind === "ceiling" && /tile|Perforated/.test(label) ? "tile" : kind === "paint" || label === "Velvet" ? "plain" : kind === "metal" ? "metal" : look.pattern;
    return [{ vendor, code: v.code, name: `${label}, ${colour}`, kind, colour: look.colour, pattern: plain, photo: null, sheetL: sheet?.[0] ?? null, sheetW: sheet?.[1] ?? null, costFils: Math.max(25, Math.round((v.aed * 100) / 25) * 25), upliftPct: extra.uplift ?? 0, status: extra.days ? "order" : "available", leadDays: extra.days ?? null }];
  });
}
/** Gypsum ceilings are painted, so they come in white and the wall colours. */
const GYPSUM: MaterialInput[] = (["Flat", "One step", "With light cove", "Coffered"] as const).map((design) => {
  const v = [...variants(FAMILIES.find((f) => f.code === "GCL")!)].find((x) => x.name === `Gypsum ceiling, installed, Standard, ${design}, up to 3 m`)!;
  return { vendor: "Sample Ceilings", code: v.code, name: `Gypsum ceiling, ${design.toLowerCase()}`, kind: "ceiling", colour: "#f7f6f2", pattern: "plain", photo: null, sheetL: null, sheetW: null, costFils: Math.round(v.aed * 100), upliftPct: 0, status: "available", leadDays: null };
});
export const libraryMaterials = (): MaterialInput[] => [...STARTER_MATERIALS, ...GYPSUM, ...PICKS.flatMap(matsOf)];
