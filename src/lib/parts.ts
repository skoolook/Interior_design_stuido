/**
 * The small choices that finish a room: grout, handles, skirting and cornice.
 * Each one is a product of the catalogue, so its price, stock, supplier and
 * quotation line are the same everywhere. No database, so it can be unit-tested.
 */
import { finishOf } from "./finish";
import type { Finish, RoomData } from "./cabinet";
import { TILED, type Mat, type Mats, type Pattern } from "./materials";

export const PART_KINDS = ["grout", "handle", "skirting", "cornice"] as const;
export type PartKind = (typeof PART_KINDS)[number];
export const PART_LABEL: Record<PartKind, string> = { grout: "Grout", handle: "Handles", skirting: "Skirting", cornice: "Cornice" };
/** Where each kind is found in the catalogue. */
export const PART_FROM: Record<PartKind, { category: string; word: string | null }> = {
  grout: { category: "Tile fixing and grout", word: "grout" },
  handle: { category: "Handles and knobs", word: null },
  skirting: { category: "Skirting and mouldings", word: "skirting" },
  cornice: { category: "Skirting and mouldings", word: "cornice" },
};
export type Part = { id: string; name: string; colour: string; pattern: Pattern; w: number; h: number; unit: string; left: number | null; priceFils: number; costFils: number };
export type Parts = Record<string, Part>;
export const partLook = (name: string, category: string | null) => finishOf(name, category ?? "") ?? { colour: "#c9c6c0", pattern: "plain" as Pattern };

/** How the tiles of a floor or wall are laid. */
export type Tiling = { l: number; w: number; gap: number; lay: "grid" | "brick"; grout: string | null };
export const TILE_SIZES: [l: number, w: number][] = [[100, 100], [75, 300], [200, 200], [300, 300], [300, 600], [600, 600], [600, 1200], [800, 800], [1200, 1200], [1200, 2400]];
export const GAPS = [1.5, 2, 3, 5, 8, 10];
export const isTiled = (m: Mat | undefined) => !!m && (TILED as string[]).includes(m.kind);
/** The joints to draw and buy grout for, or null when that surface isn't tiled. */
export function tilingOf(d: RoomData, where: "floor" | "walls", mats: Mats): Tiling | null {
  const id: Finish | null = d[where];
  const t = d.tiling?.[where];
  return t && id && isTiled(mats[id]) ? t : null;
}
/** Kilograms of grout: the joints around one tile, 9 mm deep, 1.6 kg a litre, a tenth lost on the way. */
export const groutKg = (sqm: number, t: Pick<Tiling, "l" | "w" | "gap">) => sqm * ((t.l + t.w) / (t.l * t.w)) * 9 * t.gap * 1.6 * 1.1;
export const bagKg = (name: string) => Number(/([\d.]+) ?kg/i.exec(name)?.[1]) || 5;

export type HandleStyle = "bar" | "square" | "cup" | "edge" | "arch" | "strap" | "tbar" | "knob";
export const handleStyle = (name: string): HandleStyle =>
  /knob/i.test(name) ? "knob" : /\bcup\b/i.test(name) ? "cup" : /edge/i.test(name) ? "edge" : /arch/i.test(name) ? "arch" : /leather|strap/i.test(name) ? "strap" : /t bar/i.test(name) ? "tbar" : /square/i.test(name) ? "square" : "bar";

/** "Cabinet handle, Bar, 160 mm, Chrome" is a family and its choices. */
export const nameParts = (name: string) => name.split(", ");
/**
 * The choices left for each place in the name, given what is picked now. A new
 * choice keeps as many of the others as it can.
 */
export function pickPart(all: Part[], now: Part | undefined, place: number, value: string): Part | undefined {
  const have = now ? nameParts(now.name) : [];
  const score = (p: Part) => nameParts(p.name).reduce((n, v, i) => n + (i !== place && v === have[i] ? 1 : 0), 0);
  const options = all.filter((p) => nameParts(p.name)[place] === value && (place === 0 || !now || nameParts(p.name)[0] === have[0]));
  return options.reduce<Part | undefined>((best, p) => (!best || score(p) > score(best) ? p : best), undefined);
}
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** The part whose colour is nearest, among those like the one picked now. */
export function nearest(all: Part[], colour: string, now?: Part): Part | undefined {
  const start = (p: Part) => nameParts(p.name).slice(0, -1).join();
  const like = now ? all.filter((p) => start(p) === start(now)) : all;
  const far = (p: Part) => Math.hypot(...rgb(p.colour).map((v, i) => v - rgb(colour)[i]));
  return (like.length ? like : all).reduce<Part | undefined>((a, p) => (!a || far(p) < far(a) ? p : a), undefined);
}
