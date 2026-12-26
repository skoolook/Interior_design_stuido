/**
 * Turns measured rooms into two or three designs: each room furnished with what
 * fits it, in a look and at a price level, and brought within the budget. Works
 * only with what the studio sells and can get. No database.
 */
import type { ProjectType } from "@/db/schema";
import { priceRoom, type Goods, type MakingRates, type RoomData } from "./cabinet";
import { LEVELS, LOOKS, applyLook, finisher, fitToBudget, type Alts, type Level, type LookKey } from "./levels";
import type { Mat, Mats } from "./materials";
import type { Piece } from "./planner";
import { addToRoom, choice, setInfo, setRoom, type SetKey } from "./sets";
import type { SurveyKind } from "./survey";

export type OptionRoom = { name: string; kind: string; data: RoomData };
export type DesignOption = {
  key: string; name: string; level: Level; look: LookKey; rooms: OptionRoom[]; priceFils: number;
  /** Things to buy: on the shelf, to order, and the longest wait we know of. */
  have: number; order: number; days: number | null; within: boolean;
};

/** What goes into each kind of room, the most important first. `ask` is the count that grows with the floor. */
const FURNISH: Record<SurveyKind, { set: SetKey; type?: string; ask?: string }[]> = {
  living: [{ set: "sofas" }, { set: "tv", type: "floating", ask: "metres" }, { set: "reading" }], majlis: [{ set: "majlis", ask: "people" }], dining: [{ set: "family", ask: "people" }],
  kitchen: [{ set: "kitchen", ask: "metres" }], bedroom: [{ set: "bed", ask: "wardrobe" }, { set: "reading" }], kids: [{ set: "kids", ask: "children" }],
  dressing: [{ set: "wardrobe", ask: "metres" }], study: [{ set: "study" }], bathroom: [{ set: "bathroom", type: "shower" }], terrace: [{ set: "outdoor", ask: "people" }],
  reception: [{ set: "reception", ask: "seats" }], openoffice: [{ set: "desks", ask: "people" }], cabin: [{ set: "manager", ask: "visitors" }], meeting: [{ set: "meeting", ask: "people" }],
  training: [{ set: "training", ask: "people" }], pantry: [{ set: "pantry", ask: "seats" }], sales: [{ set: "display", ask: "metres" }, { set: "cash" }, { set: "floor", ask: "many" }], fitting: [],
  tables: [{ set: "dining", ask: "tables" }], counter: [{ set: "counter", ask: "metres" }], backkitchen: [], guest: [{ set: "bed", ask: "wardrobe" }, { set: "guest" }],
  consult: [{ set: "consult", ask: "visitors" }], treatment: [{ set: "treatment", ask: "cabinets" }], salon: [{ set: "salon", ask: "stations" }], classroom: [{ set: "classroom", ask: "students" }],
  prayer: [{ set: "prayer", ask: "people" }], washroom: [{ set: "bathroom", type: "guest" }], store: [{ set: "storage", ask: "metres" }], corridor: [], room: [],
};
/** Share of the floor that furniture may take, so people can still walk. */
const FULL = 0.62;

const blank = (w: number, d: number, h: number): RoomData => ({ room: { w, d, h }, floor: null, walls: null, ceiling: null, priceFinishes: true, carcass: null, worktop: null, sheet: { l: 2_800, w: 2_070, kerf: 4, trim: 10 }, units: [], items: [] });

/** The room as it was measured, with as much of the right furniture as fits. Long rooms are turned so the long side is the back wall. */
export function furnish(kind: SurveyKind, size: { w: number; d: number; h: number }, level: Level, pieces: Piece[]): RoomData {
  const cap = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(v)));
  const [w, d] = [Math.max(size.w, size.d), Math.min(size.w, size.d)].map((v) => cap(v, 1_500, 30_000));
  let room = blank(w, d, cap(size.h, 2_000, 6_000));
  let used = 0;
  for (const { set, type, ask } of FURNISH[kind]) {
    const a = ask ? setInfo(set).asks[ask] : null;
    // From the usual number down when the room is small, and up to what fits when it is large.
    const counts = a ? Array.from({ length: a.max - a.min + 1 }, (_, n) => a.max - n) : [null];
    // The other things in the set give way before the set does.
    const less = Object.fromEntries(Object.entries(setInfo(set).asks).filter(([k]) => k !== ask).map(([k, x]) => [k, x.min]));
    search: for (const extra of [{}, less])
      for (const n of counts) {
        const { data, size: need } = setRoom(choice(set, { type, level, n: { ...extra, ...(ask && n != null && { [ask]: n }) } }), pieces);
        if (!data.items.length || need.w > w || need.d > d || used + need.w * need.d > w * d * FULL) continue;
        const next = addToRoom(room, data);
        if (!next.fits || next.data.items.length > 400) continue;
        room = next.data;
        used += need.w * need.d;
        break search;
      }
  }
  return centred(room, FREE.includes(kind));
}
/** Tables stand free, so they go in the middle. The rest stays on the back wall. */
const FREE: SurveyKind[] = ["tables", "meeting", "dining", "openoffice", "training", "classroom", "terrace"];
function centred(data: RoomData, both: boolean): RoomData {
  const boxes = data.items.map((i) => { const a = (i.turn * Math.PI) / 180, [s, c] = [Math.abs(Math.sin(a)), Math.abs(Math.cos(a))]; const [p, q] = [(i.w * c + i.d * s) / 2, (i.d * c + i.w * s) / 2]; return [i.x - p, i.x + p, i.z - q, i.z + q]; });
  if (!boxes.length) return data;
  const move = (low: number, high: number, size: number) => Math.round((size - (Math.max(...boxes.map((b) => b[high])) - Math.min(...boxes.map((b) => b[low])))) / 2 - Math.min(...boxes.map((b) => b[low])));
  const [dx, dz] = [move(0, 1, data.room.w), both ? move(2, 3, data.room.d) : 0];
  return { ...data, items: data.items.map((i) => ({ ...i, x: i.x + dx, z: i.z + dz })) };
}

/** The part of a client's budget that furniture and finishes may take. The rest is for building work, services and labour. */
export const shareFor = (scope: string) => ({ full_fit_out: 0.55, renovation: 0.6, joinery: 0.85, furniture: 0.95, design_only: 0.55 })[scope] ?? 0.55;

export type Measured = { name: string; kind: SurveyKind; w: number; d: number; h: number };
export type Shelf = { mats: Mat[]; rates: MakingRates; pieces: Piece[]; goods: Record<string, Goods> };
export const priceOf = (rooms: OptionRoom[], mats: Mats, rates: MakingRates, goods: Record<string, Goods>) => rooms.reduce((s, r) => s + priceRoom(r.data, mats, rates, goods).priceFils, 0);

/** From the cheapest to the dearest. */
export const NAMES = ["Good value", "Balanced", "Signature"];
/** Which three to show: the level that suits the budget, with one below and one above it, each in its own look. */
export function plans(level: Level, looks: LookKey[]): { key: string; level: Level; look: LookKey }[] {
  const k = looks.length ? looks : (["neutral"] as LookKey[]);
  return LEVELS.map((l, n) => ({ key: "abc"[n], level: l, look: k[Math.abs(LEVELS.indexOf(l) - LEVELS.indexOf(level)) % k.length] })).map((p, n, all) => {
    // Two options with the same colours would look like one.
    const taken = all.slice(0, n).map((x) => x.look);
    const free = [...k, ...(Object.keys(LOOKS) as LookKey[])].find((x) => !taken.includes(x));
    return taken.includes(p.look) && free ? ((p.look = free), p) : p;
  });
}

/** Builds one option. Only finishes that can be bought are used; `alts` are stand-ins for each piece. */
export function draft(p: { level: Level; look: LookKey }, rooms: Measured[], shelf: Shelf): OptionRoom[] {
  const find = finisher(shelf.mats.filter((m) => m.status !== "unavailable"));
  return rooms.map((r) => ({ name: r.name, kind: r.kind, data: applyLook(furnish(r.kind, r, p.level, shelf.pieces), LOOKS[p.look], p.level, find) }));
}
/** Brings the whole option under the target, each room giving up its fair share. */
export function within(rooms: OptionRoom[], target: number | null, shelf: Shelf, alts: Alts): { rooms: OptionRoom[]; priceFils: number; ok: boolean } {
  const mats: Mats = Object.fromEntries(shelf.mats.map((m) => [m.id, m]));
  const goods = { ...shelf.goods, ...Object.fromEntries(Object.values(alts).flat().map((a) => [a.id, { costFils: 0, priceFils: a.priceFils }])) };
  const price = (d: RoomData) => priceRoom(d, mats, shelf.rates, goods).priceFils;
  const now = rooms.map((r) => price(r.data));
  const total = now.reduce((a, b) => a + b, 0);
  if (target == null || total <= target) return { rooms, priceFils: total, ok: true };
  const find = finisher(shelf.mats.filter((m) => m.status !== "unavailable"));
  let left = target;
  let rest = total;
  const out = rooms.map((r, n) => {
    const fit = fitToBudget(r.data, rest ? (left * now[n]) / rest : 0, mats, alts, find, price);
    left -= fit.total;
    rest -= now[n];
    return { room: { ...r, data: fit.data }, total: fit.total };
  });
  const sum = out.reduce((s, o) => s + o.total, 0);
  return { rooms: out.map((o) => o.room), priceFils: sum, ok: sum <= target };
}

/** Rooms to start from when nobody has measured yet: the usual ones, sharing the size we were told. */
export function guessRooms(type: ProjectType, sqm: number): Measured[] {
  const mix: Record<ProjectType, [SurveyKind, string, number][]> = {
    villa: [["living", "Living room", 0.26], ["majlis", "Majlis", 0.2], ["kitchen", "Kitchen", 0.14], ["bedroom", "Main bedroom", 0.18], ["dining", "Dining room", 0.12]], apartment: [["living", "Living room", 0.34], ["kitchen", "Kitchen", 0.14], ["bedroom", "Main bedroom", 0.24]],
    office: [["reception", "Reception", 0.14], ["openoffice", "Open office", 0.5], ["meeting", "Meeting room", 0.13], ["cabin", "Manager's cabin", 0.09]], retail: [["sales", "Sales floor", 0.8]], f_and_b: [["tables", "Dining area", 0.52], ["counter", "Counter", 0.14]],
    hospitality: [["guest", "Guest room", 0.75]], other: [["reception", "Reception", 0.25], ["openoffice", "Main room", 0.5]],
  };
  return mix[type].map(([kind, name, share]) => {
    const area = Math.max(6, Math.min(400, sqm * share)) * 1e6;
    const w = Math.round(Math.sqrt(area * 1.3) / 100) * 100;
    return { name, kind, w, d: Math.round(area / w / 100) * 100, h: 2_900 };
  });
}
