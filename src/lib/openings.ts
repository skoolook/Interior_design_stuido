/**
 * Where the windows, the entrance and the door swings of a planned space are.
 * Worked out from the plan, never stored: a first proposal that the site survey
 * replaces. The 2D drawing and the 3D view both use it, so they always agree.
 */
import type { Partition, RoomData } from "./cabinet";
import { SHAPES } from "./shapes";

type Side = "back" | "front" | "left" | "right";
/** `from` and `to` run along the wall, from its left or back end. */
export type Window = { side: Side; from: number; to: number; sill: number; head: number };
export type Openings = { windows: Window[]; entry: { x: number; w: number } | null };

/** Tiles where the floor gets wet, boards or the plain floor elsewhere. */
export const WET = new Set(["kitchen", "homekitchen", "pantry", "bathroom", "washroom", "washrooms", "nurse"]);
/** Rooms that are planned without a window: wet rooms, stores and changing rooms. */
const DARK = new Set(["bathroom", "washroom", "washrooms", "store", "storage", "fitting", "nap"]);
const ENTRY = 1_600;
const PIER = 400;

/** The middle of the main entrance in the front wall. */
function entryOf(d: RoomData): number | null {
  if (d.entry != null) return d.entry;
  if (!d.brief) return null;
  const { w, cut } = d.room;
  const lost = (s: "left" | "right") => (cut?.side === s ? cut.w : 0);
  return d.brief.entrance === "left" ? lost("left") + 1_200 : d.brief.entrance === "right" ? w - lost("right") - 1_200 : (lost("left") + w - lost("right")) / 2;
}

const half = (i: { w: number; d: number; turn: number }) => { const a = (i.turn * Math.PI) / 180; return [(Math.abs(i.w * Math.cos(a)) + Math.abs(i.d * Math.sin(a))) / 2, (Math.abs(i.d * Math.cos(a)) + Math.abs(i.w * Math.sin(a))) / 2]; };

export function openings(d: RoomData): Openings {
  const { w, d: deep, h, cut } = d.room;
  const zones = d.zones ?? [];
  const x = entryOf(d);
  const entry = x == null ? null : { x: Math.min(w - ENTRY / 2, Math.max(ENTRY / 2, x)), w: ENTRY };
  if (!zones.length) return { windows: [], entry };

  const sides: Record<Side, { len: [number, number]; near: (x: number, z: number) => number; along: (x: number, z: number) => number }> = {
    back: { len: [0, w], near: (_x, z) => z, along: (px) => px },
    front: { len: [cut?.side === "left" ? cut.w : 0, cut?.side === "right" ? w - cut.w : w], near: (_x, z) => deep - z, along: (px) => px },
    left: { len: [0, cut?.side === "left" ? deep - cut.d : deep], near: (px) => px, along: (_x, z) => z },
    right: { len: [0, cut?.side === "right" ? deep - cut.d : deep], near: (px) => w - px, along: (_x, z) => z },
  };
  // Tall pieces and things that hang on a wall keep the window away.
  const tall = d.items.filter((i) => SHAPES[i.shape]?.hang !== "ceiling" && i.y < 2_200 && i.y + i.h > 1_050 && !["curtain", "blind"].includes(i.shape));
  const shop = d.brief && ["shop", "restaurant"].includes(d.brief.kind);
  const find = (side: Side, only?: (at: number) => boolean): Window[] => {
    const s = sides[side];
    const flat = side === "back" || side === "front";
    const shut: [number, number][] = [];
    for (const i of tall) {
      const [hx, hz] = half(i);
      const m = s.along(i.x, i.z);
      const [reach, run] = flat ? [hz, hx] : [hx, hz];
      if (s.near(i.x, i.z) - reach < 450) shut.push([m - run - 60, m + run + 60]);
    }
    for (const p of d.partitions ?? []) for (const [px, pz] of p.path) if (s.near(px, pz) < 160) shut.push([s.along(px, pz) - 170, s.along(px, pz) + 170]);
    for (const u of d.units) if (u.wall === side && u.kind !== "base") shut.push([u.x, u.x + u.w]);
    for (const z of zones) if (DARK.has(z.kind) && s.near(z.x + (side === "right" ? z.w : 0), z.z + (side === "front" ? z.d : 0)) < 200) shut.push(flat ? [z.x, z.x + z.w] : [z.z, z.z + z.d]);
    if (side === "front" && entry) shut.push([entry.x - entry.w / 2 - 350, entry.x + entry.w / 2 + 350]);
    shut.sort((a, b) => a[0] - b[0]);
    const out: Window[] = [];
    const [sill, head] = [side === "front" && shop ? 150 : 900, Math.min(h - 200, 2_400)];
    const span = (a: number, b: number) => {
      const room = b - a - 2 * 200;
      if (room < 800) return;
      const n = Math.max(1, Math.round((room + PIER) / (2_100 + PIER)));
      const each = Math.min(2_600, (room - (n - 1) * PIER) / n);
      const step = room / n;
      for (let k = 0; k < n; k++) { const m = a + 200 + step * (k + 0.5); if (!only || only(m)) out.push({ side, from: Math.round(m - each / 2), to: Math.round(m + each / 2), sill, head }); }
    };
    let at = s.len[0];
    for (const [a, b] of shut) { if (a > at) span(at, Math.min(a, s.len[1])); at = Math.max(at, b); }
    if (at < s.len[1]) span(at, s.len[1]);
    return out;
  };
  const windows = [...find("back"), ...find("front")];
  // Rooms at the sides get a window there only when they have none at the back or the front.
  const lit = (z: (typeof zones)[number]) => windows.some((v) => (v.side === "back" ? z.z < 200 : v.side === "front" ? z.z + z.d > deep - 200 : false) && v.from < z.x + z.w && v.to > z.x);
  for (const side of ["left", "right"] as const) {
    const need = zones.filter((z) => !DARK.has(z.kind) && z.kind !== "main" && !lit(z) && (side === "left" ? z.x < 200 : z.x + z.w > w - 200));
    if (need.length) windows.push(...find(side, (at) => need.some((z) => at > z.z && at < z.z + z.d)));
  }
  return { windows, entry };
}

/** A door opens into its own room: 1 is to the right of its line, looking along it, -1 to the left. */
export function swingOf(d: RoomData, p: Partition): 1 | -1 {
  const [a, b] = p.path;
  const run = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const n = [-(b[1] - a[1]) / run, (b[0] - a[0]) / run];
  const inRoom = (s: number) => (d.zones ?? []).filter((z) => z.kind !== "main").some((z) => { const [x, y] = [(a[0] + b[0]) / 2 + n[0] * 300 * s, (a[1] + b[1]) / 2 + n[1] * 300 * s]; return x > z.x && x < z.x + z.w && y > z.z && y < z.z + z.d; });
  return inRoom(1) && !inRoom(-1) ? 1 : -1;
}
