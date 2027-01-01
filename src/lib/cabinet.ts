/**
 * Modular furniture as numbers. Every cabinet becomes a list of panels with a
 * size and a place; the 3D view, the drawings, the cut list, the sheet layout
 * and the price all come from that one list, so they can't disagree.
 * Sizes are millimetres. No database and no browser, so it can be unit-tested.
 */
import { bagKg, groutKg, tilingOf, type Tiling } from "./parts";
import type { Brief } from "./planner";
import { SHAPES, type Extra } from "./shapes";
import { needsCore, type Mat, type Mats } from "./materials";

export const UNIT_KINDS = ["base", "wall", "tall", "wardrobe", "shelves", "desk"] as const;
export type UnitKind = (typeof UNIT_KINDS)[number];
export const UNIT_LABEL: Record<UnitKind, string> = {
  base: "Base cabinet", wall: "Wall cabinet", tall: "Tall cabinet", wardrobe: "Wardrobe", shelves: "Open shelves", desk: "Reception / desk",
};
export const FRONTS = ["doors", "drawers", "open"] as const;
export type Front = (typeof FRONTS)[number];
export const WALLS = ["back", "left", "right", "middle"] as const;
export type Wall = (typeof WALLS)[number];
export const WALL_LABEL: Record<Wall, string> = { back: "Back wall", left: "Left wall", right: "Right wall", middle: "Free-standing" };

/** The id of a material in the studio's library. */
export type Finish = string;

export type Unit = {
  id: string;
  kind: UnitKind;
  label: string;
  /** Distance from the wall's start: the back corner for side walls, the left corner otherwise. */
  x: number;
  wall: Wall;
  w: number;
  h: number;
  d: number;
  front: Front;
  /** Doors or drawers in each bay. 0 = worked out from the width. */
  fronts: number;
  shelves: number;
  finish: Finish | null;
};
/** Ready-made furniture standing free in the room. Its price is looked up, never stored here. */
export type Item = {
  id: string;
  productId: string | null;
  label: string;
  shape: string;
  w: number;
  d: number;
  h: number;
  /** The middle of the item, from the back left corner. */
  x: number;
  z: number;
  /** Degrees. */
  turn: number;
  /** Height of its underside above the floor, for lamps, mirrors and pictures. */
  y: number;
  finish: Finish | null;
  /** Cushions, accents and legs with a finish of their own. */
  extras?: Partial<Record<Extra, Finish | null>>;
};
/** The part of a rectangle that isn't there: one front corner, square or rounded. */
export type Corner = { side: "left" | "right"; w: number; d: number; round: boolean };
/** A wall inside the space, as the line it follows. A door is an opening with its own leaf. */
export type Partition = {
  id: string;
  kind: "solid" | "glass" | "slats";
  door: boolean;
  path: [x: number, z: number][];
  productId: string | null;
  name: string;
  /** The size it is sold in, to work out how many to buy. */
  piece: { w: number; h: number };
};
export type Zone = { name: string; kind: string; x: number; z: number; w: number; d: number };
export type RoomData = {
  room: { w: number; d: number; h: number; cut?: Corner };
  /** Only in spaces made by the planner. */
  partitions?: Partition[];
  zones?: Zone[];
  /** The middle of the main entrance in the front wall, in mm from the left. */
  entry?: number;
  /** The answers the plan was made from, so it can be planned again. */
  brief?: Brief;
  floor: Finish | null;
  walls: Finish | null;
  /** Rooms made before ceilings could be chosen don't have it. */
  ceiling?: Finish | null;
  /** How tiles are laid, and the grout between them. */
  tiling?: { floor?: Tiling; walls?: Tiling };
  /** Products chosen for the whole room. */
  parts?: { handle?: string | null; skirting?: string | null; cornice?: string | null };
  /** Count the floor and walls in the price. */
  priceFinishes: boolean;
  carcass: Finish | null;
  /** Null = no worktops. */
  worktop: Finish | null;
  sheet: { l: number; w: number; kerf: number; trim: number };
  units: Unit[];
  items: Item[];
};
/** What making costs, apart from the materials. Amounts in fils. */
export type MakingRates = {
  /** Used when no carcass board is chosen, and for pressing laminate or veneer onto. */
  board: number;
  backSheet: number;
  edgePerM: number;
  hinge: number;
  runner: number;
  handle: number;
  leg: number;
  rail: number;
  makingPerUnit: number;
  markupPct: number;
};

/** Sample rates. Each studio enters its own; a new room starts from the studio's latest one. */
export const DEFAULT_RATES: MakingRates = {
  board: 14_500, backSheet: 7_000, edgePerM: 350, hinge: 900, runner: 4_800, handle: 2_500, leg: 400, rail: 3_500, makingPerUnit: 22_000, markupPct: 45,
};

const BOARD = 18;
const BACK = 8;
const EDGE = 1;
const GAP = 3;
const PLINTH = 100;
const WORKTOP = 30;
export const WALL_UNIT_BOTTOM = 1_450;
const MAX_DOOR = 600;
const MAX_BAY = 1_000;

/** Usual sizes when a cabinet is added, and the limits a carpenter can build. */
export const UNIT_DEFAULTS: Record<UnitKind, Omit<Unit, "id" | "label" | "x" | "wall" | "finish">> = {
  base: { kind: "base", w: 600, h: 870, d: 600, front: "doors", fronts: 0, shelves: 1 },
  wall: { kind: "wall", w: 600, h: 720, d: 350, front: "doors", fronts: 0, shelves: 2 },
  tall: { kind: "tall", w: 600, h: 2_170, d: 600, front: "doors", fronts: 0, shelves: 4 },
  wardrobe: { kind: "wardrobe", w: 1_800, h: 2_400, d: 620, front: "doors", fronts: 0, shelves: 1 },
  shelves: { kind: "shelves", w: 900, h: 2_000, d: 320, front: "open", fronts: 0, shelves: 5 },
  desk: { kind: "desk", w: 1_800, h: 1_100, d: 700, front: "open", fronts: 0, shelves: 1 },
};
export const LIMITS = { w: [200, 4_000], h: [200, 3_200], d: [150, 1_200] } as const;

export type Part = "side" | "bottom" | "top" | "rail" | "shelf" | "divider" | "back" | "door" | "drawer" | "box" | "boxbase" | "plinth" | "panel" | "worktop";
export type Panel = {
  unitId: string;
  name: string;
  part: Part;
  material: "carcass" | "front" | "back" | "worktop";
  finish: Finish | null;
  thickness: number;
  /** Finished size. Length runs along the grain. */
  l: number;
  w: number;
  /** Edged sides: how many of the two long and the two short ones. */
  edgeL: 0 | 1 | 2;
  edgeW: 0 | 1 | 2;
  /** Lowest corner and size inside the cabinet: x to the right, y up, z towards you. */
  at: [number, number, number];
  size: [number, number, number];
  /** How it moves when the cabinet opens. */
  open?: { kind: "swing"; hinge: "left" | "right" } | { kind: "slide"; group: number };
  /** Where the handle sits, inside the panel. */
  handle?: "left" | "right" | "top";
};
export type Hardware = { hinge: number; runner: number; handle: number; leg: number; rail: number; pin: number };

export const bays = (u: Pick<Unit, "w" | "kind">) => (u.kind === "desk" ? 1 : Math.max(1, Math.ceil((u.w - 2 * BOARD) / MAX_BAY)));
export const autoFronts = (u: Unit, bayW: number) => u.fronts || (u.front === "drawers" ? Math.min(6, Math.max(1, Math.round(u.h / 280))) : Math.max(1, Math.ceil(bayW / MAX_DOOR)));
const hinges = (h: number) => (h <= 900 ? 2 : h <= 1_600 ? 3 : h <= 2_000 ? 4 : 5);

export function buildUnit(u: Unit, carcass: Finish | null): { panels: Panel[]; hardware: Hardware } {
  const panels: Panel[] = [];
  const hardware: Hardware = { hinge: 0, runner: 0, handle: 0, leg: 0, rail: 0, pin: 0 };
  const T = BOARD;
  type Extra = Partial<Pick<Panel, "edgeL" | "edgeW" | "open" | "handle" | "finish">>;
  /** `along` says which direction the length runs in. */
  const add = (part: Part, name: string, material: Panel["material"], at: Panel["at"], size: Panel["size"], along: 0 | 1 | 2, extra: Extra = {}) => {
    const thin = size.indexOf(Math.min(...size));
    const across = [0, 1, 2].find((n) => n !== along && n !== thin)!;
    panels.push({
      unitId: u.id, part, name, material, thickness: size[thin], l: size[along], w: size[across], edgeL: 0, edgeW: 0, at, size,
      finish: material === "front" ? u.finish : carcass, ...extra,
    });
  };

  if (u.kind === "desk") {
    // A reception counter: panelled front and ends, a work surface behind, and a raised top.
    const surface = Math.min(740, u.h - 60);
    add("panel", "End panel", "front", [0, 0, 0], [T, u.h - T, u.d - T], 1, { edgeL: 2, edgeW: 1 });
    add("panel", "End panel", "front", [u.w - T, 0, 0], [T, u.h - T, u.d - T], 1, { edgeL: 2, edgeW: 1 });
    add("panel", "Front panel", "front", [0, 0, u.d - T], [u.w, u.h - T, T], 0, { edgeL: 2, edgeW: 2 });
    add("panel", "Counter top", "front", [0, u.h - T, Math.max(0, u.d - 350)], [u.w, T, Math.min(350, u.d)], 0, { edgeL: 2, edgeW: 2 });
    add("panel", "Work surface", "carcass", [T, surface - T, 0], [u.w - 2 * T, T, u.d - T], 0, { edgeL: 1 });
    const supports = Math.max(0, Math.ceil(u.w / 1_200) - 1);
    for (let n = 1; n <= supports; n++) add("divider", "Support", "carcass", [(u.w * n) / (supports + 1) - T / 2, 0, 0], [T, surface - T, u.d - T], 1, { edgeL: 1 });
    for (let n = 0; n < u.shelves; n++) add("shelf", "Shelf", "carcass", [T, ((surface - T) * (n + 1)) / (u.shelves + 1), u.d - T - 280], [u.w - 2 * T, T, 280], 0, { edgeL: 1 });
    hardware.leg = 4;
    return { panels, hardware };
  }

  const plinth = u.kind === "wall" ? 0 : PLINTH;
  const fronted = u.front !== "open";
  const H = u.h - plinth;
  const D = u.d - BACK - (fronted ? T : 0);
  const z = BACK;
  const inner = u.w - 2 * T;
  add("side", "Side", "carcass", [0, plinth, z], [T, H, D], 1, { edgeL: 1 });
  add("side", "Side", "carcass", [u.w - T, plinth, z], [T, H, D], 1, { edgeL: 1 });
  add("bottom", "Bottom", "carcass", [T, plinth, z], [inner, T, D], 0, { edgeL: 1 });
  if (u.kind === "base") {
    add("rail", "Top rail", "carcass", [T, u.h - T, z], [inner, T, 100], 0);
    add("rail", "Top rail", "carcass", [T, u.h - T, z + D - 100], [inner, T, 100], 0, { edgeL: 1 });
  } else add("top", "Top", "carcass", [T, u.h - T, z], [inner, T, D], 0, { edgeL: 1 });
  add("back", "Back", "back", [1, plinth + 1, 0], [u.w - 2, H - 2, BACK], 1);
  if (plinth) {
    add("plinth", "Plinth", "front", [0, 0, u.d - 60 - T], [u.w, plinth - 2, T], 0, { edgeL: 1 });
    hardware.leg = u.w > 900 ? 6 : 4;
  }

  const n = bays(u);
  const bay = (inner - (n - 1) * T) / n;
  for (let b = 0; b < n; b++) {
    const left = T + b * (bay + T);
    if (b) add("divider", "Divider", "carcass", [left - T, plinth + T, z], [T, H - 2 * T, D], 1, { edgeL: 1 });
    if (u.front !== "drawers") {
      const room = H - 2 * T;
      for (let s = 0; s < u.shelves; s++) {
        // A wardrobe keeps its shelves at the top, above the hanging space.
        const up = u.kind === "wardrobe" ? room - 350 * (s + 1) : (room * (s + 1)) / (u.shelves + 1) - T / 2;
        if (up < T) continue;
        add("shelf", "Shelf", "carcass", [left + 1, plinth + T + up, z], [bay - 2, T, D - 20], 0, { edgeL: 1 });
        hardware.pin += 4;
      }
      if (u.kind === "wardrobe") hardware.rail += 1;
    }
    if (!fronted) continue;
    // Fronts cover the carcass edges, meeting halfway over a divider.
    const from = b === 0 ? 0 : left - T / 2;
    const to = b === n - 1 ? u.w : left + bay + T / 2;
    const count = autoFronts(u, to - from);
    if (u.front === "doors") {
      const w = (to - from) / count;
      for (let k = 0; k < count; k++) {
        const hinge = count === 1 ? (b % 2 ? "right" : "left") : k % 2 ? "right" : "left";
        add("door", "Door", "front", [from + k * w + GAP / 2, plinth + GAP / 2, u.d - T], [w - GAP, H - GAP, T], 1, {
          edgeL: 2, edgeW: 2, open: { kind: "swing", hinge }, handle: hinge === "left" ? "right" : "left",
        });
        hardware.hinge += hinges(H);
        hardware.handle += 1;
      }
    } else {
      const h = H / count;
      const boxW = bay - 26;
      const boxD = Math.floor((D - 20) / 50) * 50;
      const boxH = Math.max(70, Math.min(220, h - 60));
      for (let k = 0; k < count; k++) {
        const group = b * 100 + k;
        const y = plinth + k * h;
        const open = { kind: "slide", group } as const;
        add("drawer", "Drawer front", "front", [from + GAP / 2, y + GAP / 2, u.d - T], [to - from - GAP, h - GAP, T], 0, { edgeL: 2, edgeW: 2, open, handle: "top" });
        const x0 = left + 13;
        const y0 = y + Math.max(T + 8, 26);
        const z0 = u.d - T - boxD;
        add("box", "Drawer side", "carcass", [x0, y0, z0], [T, boxH, boxD], 2, { edgeL: 1, open });
        add("box", "Drawer side", "carcass", [x0 + boxW - T, y0, z0], [T, boxH, boxD], 2, { edgeL: 1, open });
        add("box", "Drawer end", "carcass", [x0 + T, y0, z0], [boxW - 2 * T, boxH, T], 0, { edgeL: 1, open });
        add("box", "Drawer end", "carcass", [x0 + T, y0, z0 + boxD - T], [boxW - 2 * T, boxH, T], 0, { edgeL: 1, open });
        add("boxbase", "Drawer base", "back", [x0, y0 - BACK, z0], [boxW, BACK, boxD], 0, { open });
        hardware.runner += 1;
        hardware.handle += 1;
      }
    }
  }
  return { panels, hardware };
}

/** Where a cabinet stands in the room: the corner its own x and z start from, and its turn in quarter circles. */
export function place(u: Unit, room: RoomData["room"]) {
  const y = u.kind === "wall" ? Math.max(0, Math.min(WALL_UNIT_BOTTOM, room.h - u.h)) : 0;
  if (u.wall === "left") return { x: 0, y, z: u.x + u.w, turn: 1 };
  if (u.wall === "right") return { x: room.w, y, z: u.x, turn: 3 };
  return { x: u.x, y, z: u.wall === "middle" ? Math.max(0, room.d - u.d - 900) : 0, turn: 0 };
}
/** The space a cabinet takes up in the room. */
export function footprint(u: Unit, room: RoomData["room"]) {
  const p = place(u, room);
  if (u.wall === "left") return { x: [0, u.d], y: [p.y, p.y + u.h], z: [u.x, u.x + u.w] };
  if (u.wall === "right") return { x: [room.w - u.d, room.w], y: [p.y, p.y + u.h], z: [u.x, u.x + u.w] };
  return { x: [u.x, u.x + u.w], y: [p.y, p.y + u.h], z: [p.z, p.z + u.d] };
}
export const wallLength = (wall: Wall, room: RoomData["room"]) => (wall === "left" || wall === "right" ? room.d - (room.cut?.side === wall ? room.cut.d : 0) : room.w);

/** The corners of the floor, clockwise from the back left. A rounded corner becomes many short walls. */
export function outline({ w, d, cut }: RoomData["room"]): [number, number][] {
  if (!cut) return [[0, 0], [w, 0], [w, d], [0, d]];
  const steps = 14;
  // From the side wall round to the front, seen from the right. Mirrored for the left.
  const bend: [number, number][] = cut.round
    ? Array.from({ length: steps + 1 }, (_, n) => { const a = ((n / steps) * Math.PI) / 2; return [w - cut.w + cut.w * Math.cos(a), d - cut.d + cut.d * Math.sin(a)]; })
    : [[w, d - cut.d], [w - cut.w, d - cut.d], [w - cut.w, d]];
  if (cut.side === "right") return [[0, 0], [w, 0], ...bend, [0, d]];
  return [[0, 0], [w, 0], [w, d], ...bend.map(([x, z]): [number, number] => [w - x, z]).reverse()];
}
export function insideRoom({ w, d, cut }: RoomData["room"], x: number, z: number) {
  if (x < -1 || z < -1 || x > w + 1 || z > d + 1) return false;
  if (!cut) return true;
  const u = (cut.side === "right" ? x : w - x) - (w - cut.w);
  const v = z - (d - cut.d);
  if (u <= 1 || v <= 1) return true;
  return cut.round && (u / cut.w) ** 2 + (v / cut.d) ** 2 <= 1.001;
}
const edges = (p: [number, number][]) => p.map((a, n) => [a, p[(n + 1) % p.length]] as const);
/** Square metres of floor. */
export const roomArea = (r: RoomData["room"]) => Math.abs(edges(outline(r)).reduce((s, [a, b]) => s + a[0] * b[1] - b[0] * a[1], 0)) / 2e6;
/** Metres of outer wall. */
export const roomAround = (r: RoomData["room"]) => edges(outline(r)).reduce((s, [a, b]) => s + Math.hypot(a[0] - b[0], a[1] - b[1]), 0) / 1_000;
export const pathLength = (p: [number, number][]) => p.slice(1).reduce((s, b, n) => s + Math.hypot(b[0] - p[n][0], b[1] - p[n][1]), 0);
/** Square metres of wall to paint: the outer walls and both sides of solid partitions. */
export const wallArea = (d: RoomData) => (roomAround(d.room) * d.room.h) / 1_000 + (d.partitions ?? []).filter((p) => p.kind === "solid" && !p.door).reduce((s, p) => s + (2 * pathLength(p.path) * d.room.h) / 1e6, 0);

/** The first free place along a wall that fits, or the end of the row. */
export function freeX(d: RoomData, u: Unit): number {
  const hits = (x: number) => d.units.some((o) => o.id !== u.id && overlap(footprint({ ...u, x }, d.room), footprint(o, d.room)));
  const starts = [0, ...d.units.flatMap((o) => (o.wall === u.wall ? [o.x + o.w] : [o.d]))].sort((a, b) => a - b);
  return starts.find((x) => x + u.w <= wallLength(u.wall, d.room) && !hits(x)) ?? Math.max(0, wallLength(u.wall, d.room) - u.w);
}
type Box = ReturnType<typeof footprint>;
const overlap = (a: Box, b: Box) => (["x", "y", "z"] as const).every((k) => a[k][0] < b[k][1] - 0.5 && b[k][0] < a[k][1] - 0.5);

/** Things a carpenter would send the drawing back for. */
/** `says` has blanks that `put` fills, so it can be said in another language. */
export function problems(d: RoomData): { unitId: string; says: string; put: Record<string, string | number> }[] {
  const out: ReturnType<typeof problems> = [];
  d.units.forEach((u, n) => {
    const end = u.x + u.w - wallLength(u.wall, d.room);
    if (end > 0) out.push({ unitId: u.id, says: "{a} runs {n} mm past the end of the wall", put: { a: u.label, n: Math.ceil(end) } });
    if (place(u, d.room).y + u.h > d.room.h) out.push({ unitId: u.id, says: "{a} is taller than the room", put: { a: u.label } });
    for (const o of d.units.slice(n + 1)) if (overlap(footprint(u, d.room), footprint(o, d.room))) out.push({ unitId: o.id, says: "{a} and {b} are in the same place", put: { a: o.label, b: u.label } });
  });
  return out;
}

/** Worktops over each run of base cabinets that touch. */
export function worktops(d: RoomData) {
  if (!d.worktop) return [];
  const out: { wall: Wall; x: number; w: number; d: number; y: number }[] = [];
  for (const wall of WALLS) {
    const row = d.units.filter((u) => u.wall === wall && u.kind === "base").sort((a, b) => a.x - b.x);
    for (const u of row) {
      const last = out.at(-1);
      if (last && last.wall === wall && last.y === u.h && Math.abs(last.x + last.w - u.x) < 2) {
        last.w = u.x + u.w - last.x;
        last.d = Math.max(last.d, u.d + 20);
      } else out.push({ wall, x: u.x, w: u.w, d: u.d + 20, y: u.h });
    }
  }
  return out;
}
export const WORKTOP_THICKNESS = WORKTOP;

// Cut list --------------------------------------------------------------------

export type Cut = { material: string; key: string; name: string; units: string[]; thickness: number; l: number; w: number; qty: number; edgeL: number; edgeW: number; grain: boolean };

const matName = (m: Mat | undefined, fallback: string) => (m ? `${m.vendor} ${m.code} ${m.name}` : fallback);
function materialOf(p: Panel, mats: Mats) {
  if (p.material === "back") return { key: "back", material: `Back panel, ${p.thickness} mm`, grain: false };
  const m = p.finish ? mats[p.finish] : undefined;
  const name = matName(m, "White board");
  return { key: m?.id ?? "board", material: `${name}${m && needsCore(m) ? " on core board" : ""}, ${p.thickness} mm`, grain: m?.pattern === "wood" };
}

/** Size to saw, in whole millimetres: the finished size less the edging that goes on afterwards. */
const cutSize = (p: Panel) => ({ l: Math.floor(p.l - p.edgeW * EDGE + 0.05), w: Math.floor(p.w - p.edgeL * EDGE + 0.05) });

export function cutList(d: RoomData, mats: Mats): Cut[] {
  const out = new Map<string, Cut>();
  for (const u of d.units)
    for (const p of buildUnit(u, d.carcass).panels) {
      const m = materialOf(p, mats);
      const { l, w } = cutSize(p);
      const key = [m.key, p.name, l, w, p.edgeL, p.edgeW].join("|");
      const c = out.get(key) ?? { ...m, name: p.name, units: [], thickness: p.thickness, l, w, qty: 0, edgeL: p.edgeL, edgeW: p.edgeW };
      c.qty += 1;
      if (!c.units.includes(u.label)) c.units.push(u.label);
      out.set(key, c);
    }
  return [...out.values()].sort((a, b) => a.material.localeCompare(b.material) || b.l * b.w - a.l * a.w);
}

// Sheets ----------------------------------------------------------------------

export type Placed = { x: number; y: number; l: number; w: number; name: string; unit: string; turned: boolean };
export type Layout = { key: string; material: string; sheet: { l: number; w: number }; sheets: Placed[][]; usedPct: number; tooBig: Cut[] };
type Piece = { l: number; w: number; name: string; unit: string; grain: boolean };

/**
 * Lays the pieces out so that every cut runs edge to edge, the way a panel saw
 * works. Several orders are tried and the one with the fewest sheets wins.
 */
function pack(pieces: Piece[], sheet: RoomData["sheet"]): Placed[][] {
  const L = sheet.l - 2 * sheet.trim;
  const W = sheet.w - 2 * sheet.trim;
  const orders: ((a: Piece, b: Piece) => number)[] = [
    (a, b) => b.w - a.w || b.l - a.l,
    (a, b) => b.l - a.l || b.w - a.w,
    (a, b) => b.l * b.w - a.l * a.w,
    (a, b) => Math.max(b.l, b.w) - Math.max(a.l, a.w),
  ];
  let best: { sheets: Placed[][]; last: number } | null = null;
  for (const order of orders)
    for (const longFirst of [true, false]) {
      const free: { s: number; x: number; y: number; l: number; w: number }[] = [];
      const sheets: Placed[][] = [];
      for (const p of [...pieces].sort(order)) {
        const find = () => {
          let hit: { n: number; turned: boolean; score: number } | null = null;
          free.forEach((f, n) => {
            for (const turned of p.grain ? [false] : [false, true]) {
              const [l, w] = turned ? [p.w, p.l] : [p.l, p.w];
              if (l > f.l || w > f.w) continue;
              // Fill earlier sheets first, then the tightest gap.
              const score = f.s * 1e6 + Math.min(f.l - l, f.w - w);
              if (!hit || score < hit.score) hit = { n, turned, score };
            }
          });
          return hit as { n: number; turned: boolean } | null;
        };
        let hit = find();
        if (!hit) {
          free.push({ s: sheets.length, x: sheet.trim, y: sheet.trim, l: L, w: W });
          sheets.push([]);
          hit = find()!;
        }
        const f = free.splice(hit.n, 1)[0];
        const [l, w] = hit.turned ? [p.w, p.l] : [p.l, p.w];
        sheets[f.s].push({ x: f.x, y: f.y, l, w, name: p.name, unit: p.unit, turned: hit.turned });
        const right = f.l - l - sheet.kerf;
        const above = f.w - w - sheet.kerf;
        const across = longFirst ? right > above : right <= above;
        if (right > 0) free.push({ s: f.s, x: f.x + l + sheet.kerf, y: f.y, l: right, w: across ? f.w : w });
        if (above > 0) free.push({ s: f.s, x: f.x, y: f.y + w + sheet.kerf, l: across ? l : f.l, w: above });
      }
      const last = (sheets.at(-1) ?? []).reduce((s, p) => s + p.l * p.w, 0);
      if (!best || sheets.length < best.sheets.length || (sheets.length === best.sheets.length && last < best.last)) best = { sheets, last };
    }
  return best!.sheets;
}

export function layOut(d: RoomData, mats: Mats): Layout[] {
  return [...Map.groupBy(cutList(d, mats), (c) => c.key)].map(([key, cuts]) => {
    // Every vendor has its own sheet size.
    const m = mats[key];
    const sheet = { ...d.sheet, l: m?.sheetL ?? d.sheet.l, w: m?.sheetW ?? d.sheet.w };
    const L = sheet.l - 2 * sheet.trim;
    const W = sheet.w - 2 * sheet.trim;
    const fits = (c: Cut) => (c.l <= L && c.w <= W) || (!c.grain && c.w <= L && c.l <= W);
    const pieces = cuts.filter(fits).flatMap((c) => Array.from({ length: c.qty }, () => ({ l: c.l, w: c.w, name: c.name, unit: c.units.join(", "), grain: c.grain })));
    const sheets = pieces.length ? pack(pieces, sheet) : [];
    const area = pieces.reduce((s, p) => s + p.l * p.w, 0);
    return { key, material: cuts[0].material, sheet: { l: sheet.l, w: sheet.w }, sheets, usedPct: sheets.length ? Math.round((area / (sheets.length * sheet.l * sheet.w)) * 100) : 0, tooBig: cuts.filter((c) => !fits(c)) };
  });
}

const EXTRA_WORD: Record<Extra, string> = { cushion: "Cushions", second: "Accents", legs: "Legs" };
// Price -----------------------------------------------------------------------

export type Price = { costFils: number; priceFils: number };
/** A product with what a line needs to say about it. */
export type Goods = Price & { name?: string; unit?: string };
export type PriceLine = { key: string; name: string; spec: string; kind: "unit" | "item" | "finish"; productId: string | null; unit: string; quantity: number; /** The material of a finish line. */ matId?: string } & Price;

/** Selling price, rounded up to 5 dirhams. */
const sell = (cost: number, markupPct: number) => Math.ceil((cost * (100 + markupPct)) / 100 / 500 - 1e-6) * 500;
/**
 * What the finishes of a piece add to its price, in percent. The seat cushions
 * are about 40% of the covering; accents and legs count for a tenth each.
 */
export function upliftOf(i: Pick<Item, "finish" | "extras">, mats: Mats): number {
  const up = (id: Finish | null | undefined) => (id && mats[id]?.upliftPct) || 0;
  const { cushion, second, legs } = i.extras ?? {};
  return (cushion ? up(i.finish) * 0.6 + up(cushion) * 0.4 : up(i.finish)) + (up(second) + up(legs)) / 10;
}
/** What a finish does to the price of ready-made furniture. */
export const withFinish = (fils: number, upliftPct: number) => Math.round((fils * (100 + upliftPct)) / 100);
const sheetCost = (m: Mat | undefined, r: MakingRates) => (!m ? r.board : needsCore(m) ? 2 * m.costFils + r.board : m.costFils);
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The whole room, line by line. Whole sheets are shared between cabinets by
 * area, so the parts add up to what will really be bought.
 */
export function priceRoom(d: RoomData, mats: Mats, r: MakingRates, products: Record<string, Goods>) {
  const layouts = layOut(d, mats);
  const area = new Map<string, number>();
  const made = d.units.map((u) => {
    const { panels, hardware } = buildUnit(u, d.carcass);
    const mine = new Map<string, number>();
    let edgeMm = 0;
    for (const p of panels) {
      const { key } = materialOf(p, mats);
      mine.set(key, (mine.get(key) ?? 0) + p.l * p.w);
      area.set(key, (area.get(key) ?? 0) + p.l * p.w);
      edgeMm += p.edgeL * p.l + p.edgeW * p.w;
    }
    return { u, mine, edgeMm, hardware };
  });
  const sheets = layouts.map((x) => ({ key: x.key, material: x.material, count: x.sheets.length, costFils: x.sheets.length * (x.key === "back" ? r.backSheet : sheetCost(mats[x.key], r)) }));
  // Chosen handles are a line of their own, so they aren't counted twice.
  const own = d.parts?.handle ? products[d.parts.handle] : undefined;
  const fittings = (h: Hardware) => h.hinge * r.hinge + h.runner * r.runner + (own ? 0 : h.handle * r.handle) + h.leg * r.leg + h.rail * r.rail;
  const lines: PriceLine[] = made.map(({ u, mine, edgeMm, hardware }) => {
    const board = [...mine].reduce((s, [key, a]) => s + (sheets.find((x) => x.key === key)!.costFils * a) / area.get(key)!, 0);
    const cost = board + (edgeMm / 1000) * r.edgePerM + fittings(hardware) + r.makingPerUnit;
    const spec = [`${u.w} × ${u.d} × ${u.h} mm`, u.finish && mats[u.finish] && matName(mats[u.finish], "")].filter(Boolean).join(", ");
    return { key: u.id, name: u.label, spec, kind: "unit", productId: null, unit: "pcs", quantity: 1, costFils: Math.round(cost), priceFils: sell(cost, r.markupPct) };
  });
  for (const i of d.items) {
    const p = i.productId ? products[i.productId] : undefined;
    if (!p) continue;
    const m = i.finish ? mats[i.finish] : undefined;
    const extra = (Object.keys(EXTRA_WORD) as Extra[]).flatMap((k) => { const x = i.extras?.[k]; return x && mats[x] ? [`${EXTRA_WORD[k]}: ${matName(mats[x], "")}`] : []; });
    const spec = [`${i.w} × ${i.d} × ${i.h} mm`, m && matName(m, ""), ...extra].filter(Boolean).join(", ");
    const up = upliftOf(i, mats);
    const same = lines.find((l) => l.kind === "item" && l.productId === i.productId && l.spec === spec);
    if (same) same.quantity += 1;
    else lines.push({ key: i.id, name: i.label, spec, kind: "item", productId: i.productId, unit: "pcs", quantity: 1, costFils: withFinish(p.costFils, up), priceFils: withFinish(p.priceFils, up) });
  }
  const finish = (key: string, name: string, id: Finish | null, sqm: number) => {
    const m = id ? mats[id] : undefined;
    if (m && sqm > 0) lines.push({ key, name, spec: matName(m, ""), kind: "finish", productId: null, matId: m.id, unit: "sqm", quantity: round2(sqm), costFils: m.costFils, priceFils: Math.round((m.costFils * (100 + r.markupPct)) / 100) });
  };
  finish("worktop", "Worktop", d.worktop, worktops(d).reduce((s, t) => s + t.w * t.d, 0) / 1e6);
  if (d.priceFinishes) {
    finish("floor", "Floor", d.floor, roomArea(d.room));
    finish("ceiling", "Ceiling", d.ceiling ?? null, roomArea(d.room));
    finish("walls", "Walls", d.walls, wallArea(d));
  }
  const hardware = made.reduce(
    (t, { hardware: h }) => ({ hinge: t.hinge + h.hinge, runner: t.runner + h.runner, handle: t.handle + h.handle, leg: t.leg + h.leg, rail: t.rail + h.rail, pin: t.pin + h.pin }),
    { hinge: 0, runner: 0, handle: 0, leg: 0, rail: 0, pin: 0 } as Hardware,
  );
  const part = (key: string, id: string | null | undefined, name: string, quantity: number, spec = "") => {
    const p = id ? products[id] : undefined;
    if (p && quantity > 0) lines.push({ key: `part:${key}`, name: p.name ?? name, spec, kind: "item", productId: id!, unit: p.unit ?? "pcs", quantity, costFils: p.costFils, priceFils: p.priceFils });
  };
  part("handle", d.parts?.handle, "Handles", hardware.handle);
  const around = Math.ceil(roomAround(d.room));
  part("skirting", d.parts?.skirting, "Skirting", around);
  part("cornice", d.parts?.cornice, "Cornice", around);
  for (const [id, list] of Map.groupBy(d.partitions ?? [], (p) => p.productId)) {
    const [{ door, name, piece }] = list;
    const run = list.reduce((s, p) => s + pathLength(p.path), 0);
    // Panels are cut to height, and offcuts in length go into the next wall.
    part(`wall:${id}`, id, name, door ? list.length : Math.ceil((run / piece.w) * Math.max(1, d.room.h / piece.h) - 0.05), door ? "" : `For ${round2(run / 1000)} m of partition`);
  }
  if (d.priceFinishes) {
    const areas = { floor: roomArea(d.room), walls: wallArea(d) };
    const kg = new Map<string, { kg: number; where: string[] }>();
    for (const where of ["floor", "walls"] as const) {
      const t = tilingOf(d, where, mats);
      if (!t?.grout) continue;
      const g = kg.get(t.grout) ?? { kg: 0, where: [] };
      kg.set(t.grout, { kg: g.kg + groutKg(areas[where], t), where: [...g.where, `${where}, ${t.l} × ${t.w} mm tiles, ${t.gap} mm joints`] });
    }
    for (const [id, g] of kg) part(`grout:${id}`, id, "Grout", Math.ceil(g.kg / bagKg(products[id]?.name ?? "")), `For the ${g.where.join(" and the ")}`);
  }
  const total = (k: keyof Price) => lines.reduce((s, l) => s + Math.round(l.quantity * l[k]), 0);
  return { lines, sheets, hardware, edgeM: Math.round(made.reduce((s, x) => s + x.edgeMm, 0) / 100) / 10, costFils: total("costFils"), priceFils: total("priceFils") };
}

/**
 * Rates to send to someone who may see prices but not costs. Everything is
 * marked up already, so the price still updates in their browser and the
 * studio's costs never leave the server.
 */
export function sellingRates(mats: Mat[], r: MakingRates): { mats: Mat[]; rates: MakingRates } {
  const up = (n: number) => (n * (100 + r.markupPct)) / 100;
  const { markupPct: _, ...rest } = r;
  void _;
  return { mats: mats.map((m) => ({ ...m, costFils: up(m.costFils) })), rates: { ...(Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, up(v)])) as Omit<MakingRates, "markupPct">), markupPct: 0 } };
}

/** Square metres of every finish that covers a surface. */
export function surfaceAreas(d: RoomData): Record<Finish, number> {
  const out: Record<Finish, number> = {};
  const add = (id: Finish | null | undefined, sqm: number) => {
    if (id) out[id] = round2((out[id] ?? 0) + sqm);
  };
  add(d.floor, roomArea(d.room));
  add(d.ceiling, roomArea(d.room));
  add(d.walls, wallArea(d));
  add(d.worktop, worktops(d).reduce((s, t) => s + t.w * t.d, 0) / 1e6);
  return out;
}
/** Every material the room uses. */
export const usedMaterials = (d: RoomData) => new Set([d.floor, d.walls, d.ceiling, d.carcass, d.worktop, ...d.units.map((u) => u.finish), ...d.items.flatMap((i) => [i.finish, ...Object.values(i.extras ?? {})])].filter((x): x is string => !!x));
/** Replaces a material everywhere in the room. */
export function swapMaterial(d: RoomData, from: Finish, to: Finish): RoomData {
  const s = <T extends Finish | null>(x: T) => (x === from ? to : x) as T;
  return { ...d, floor: s(d.floor), walls: s(d.walls), ceiling: s(d.ceiling ?? null), carcass: s(d.carcass), worktop: s(d.worktop), units: d.units.map((u) => ({ ...u, finish: s(u.finish) })), items: d.items.map((i) => ({ ...i, finish: s(i.finish), ...(i.extras && { extras: Object.fromEntries(Object.entries(i.extras).map(([k, v]) => [k, s(v ?? null)])) }) })) };
}
/** Every product the room uses, furniture and parts. */
export const usedProducts = (d: RoomData) => [...new Set([...d.items.map((i) => i.productId), ...(d.partitions ?? []).map((p) => p.productId), d.parts?.handle, d.parts?.skirting, d.parts?.cornice, d.tiling?.floor?.grout, d.tiling?.walls?.grout].filter((x): x is string => !!x))];

// Files for the workshop --------------------------------------------------------

/** One outline per piece on layers a CNC or saw program can read (DXF R12, millimetres). */
export function sheetsDxf(layouts: Layout[]): string {
  const out: (string | number)[] = [0, "SECTION", 2, "ENTITIES"];
  const rect = (layer: string, x: number, y: number, l: number, w: number) => {
    out.push(0, "POLYLINE", 8, layer, 66, 1, 70, 1);
    for (const [px, py] of [[x, y], [x + l, y], [x + l, y + w], [x, y + w]]) out.push(0, "VERTEX", 8, layer, 10, px, 20, py);
    out.push(0, "SEQEND");
  };
  const plain = (s: string) => s.normalize("NFKD").replace(/[^\x20-\x7e]/g, "").slice(0, 60);
  let y = 0;
  for (const g of layouts)
    g.sheets.forEach((s, n) => {
      const { sheet } = g;
      out.push(0, "TEXT", 8, "LABELS", 10, 0, 20, y + sheet.w + 30, 40, 40, 1, plain(`${g.material}, sheet ${n + 1}`));
      rect("SHEET", 0, y, sheet.l, sheet.w);
      for (const p of s) {
        rect("CUT", p.x, y + p.y, p.l, p.w);
        out.push(0, "TEXT", 8, "LABELS", 10, p.x + 15, 20, y + p.y + 15, 40, 25, 1, plain(`${p.name} ${p.l}x${p.w}`));
      }
      y += sheet.w + 300;
    });
  out.push(0, "ENDSEC", 0, "EOF");
  return out.join("\r\n") + "\r\n";
}

/** A new cabinet with a free id and name, standing in the first free place. */
export function newUnit(d: RoomData, kind: UnitKind, wall: Wall, extra: Partial<Unit> = {}): Unit {
  const same = d.units.filter((u) => u.kind === kind).length + 1;
  const u: Unit = { ...UNIT_DEFAULTS[kind], label: `${UNIT_LABEL[kind]} ${same}`, finish: d.units.at(-1)?.finish ?? null, x: 0, wall, ...extra, id: freeId(d) };
  return extra.x == null ? { ...u, x: freeX(d, u) } : u;
}
export function freeId(d: RoomData) {
  let n = 1;
  while (d.units.some((u) => u.id === `p${n}`) || d.items.some((u) => u.id === `p${n}`)) n++;
  return `p${n}`;
}
/** Furniture dropped into the middle of the room, or on the back wall if it hangs there. */
export function newItem(d: RoomData, p: { id: string | null; name: string; shape: string; w: number; d: number; h: number }, extra: Partial<Item> = {}): Item {
  const hang = SHAPES[p.shape]?.hang;
  const y = hang === "ceiling" ? Math.max(0, d.room.h - p.h) : hang === "wall" ? Math.max(0, Math.min(1_500 - p.h / 2, d.room.h - p.h)) : 0;
  const i: Item = { id: freeId(d), productId: p.id, label: p.name, shape: p.shape, w: p.w, d: p.d, h: p.h, x: d.room.w / 2, z: hang === "wall" ? p.d / 2 : d.room.d / 2, turn: 0, y, finish: null, ...extra };
  return { ...i, ...keepInside(i, d.room) };
}
export function keepInside(i: Item, room: RoomData["room"]) {
  const a = (i.turn * Math.PI) / 180;
  const half = (p: number, q: number) => (Math.abs(p * Math.cos(a)) + Math.abs(q * Math.sin(a))) / 2;
  const clamp = (v: number, r: number, max: number) => Math.round(r * 2 > max ? max / 2 : Math.min(max - r, Math.max(r, v)));
  const at = { x: clamp(i.x, half(i.w, i.d), room.w), z: clamp(i.z, half(i.d, i.w), room.d) };
  // Out of the missing corner, back towards the room.
  return room.cut && !insideRoom(room, at.x, at.z) ? { x: at.x, z: clamp(at.z, half(i.d, i.w), room.d - room.cut.d) } : at;
}
