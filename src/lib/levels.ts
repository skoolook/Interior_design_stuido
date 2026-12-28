/** Price levels, ready looks and fitting a room to a budget. Runs in the browser, so every tap answers at once. */
import type { Say } from "./say";
import { keepInside, swapMaterial, usedMaterials, type Item, type Price, type PriceLine, type RoomData } from "./cabinet";
import { FITS, distance, needsCore, type Mat, type MaterialKind, type Mats, type Pattern, type Surface } from "./materials";
import { SHAPES } from "./shapes";

export const LEVELS = ["budget", "mid", "premium"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { budget: "Budget", mid: "Mid-range", premium: "Premium" };
/** "Budget" the price level isn't the same word in Arabic as the budget of a job. */
export const levelIn = (t: Say, l: Level) => { const own = t("Budget level"); return l === "budget" && own !== "Budget level" ? own : t(LEVEL_LABEL[l]); };

/** What a finish costs a room, so different kinds can be compared. */
const weight = (m: Mat, surface: Surface) => {
  if (surface === "soft" || surface === "metal" || surface === "wood") return m.upliftPct * 1e6 + m.costFils;
  const area = m.sheetL && m.sheetW ? (m.sheetL * m.sheetW) / 1e6 : 1;
  // Laminate goes on both faces of a board that has to be paid for too.
  return needsCore(m) ? (2 * m.costFils) / area + 4_000 : m.costFils / area;
};
/** The cheapest third, the middle and the dearest third of what fits a surface. */
export function levelsOf(mats: Mat[], surface: Surface): Map<string, Level> {
  const fit = mats.filter((m) => (FITS[surface] as string[]).includes(m.kind)).map((m) => ({ id: m.id, n: weight(m, surface) })).sort((a, b) => a.n - b.n);
  // Many finishes share a price, so the thirds are of the different prices.
  const prices = [...new Set(fit.map((m) => m.n))];
  const at = new Map(prices.map((n, i) => [n, LEVELS[Math.min(2, Math.floor((i / prices.length) * 3))]]));
  return new Map(fit.map((m) => [m.id, at.get(m.n)!]));
}

type Tone = [colour: string, pattern: Pattern];
export type Look = { label: string; hint: string; floor: Tone; walls: Tone; ceiling: Tone; front: Tone; accent: Tone; worktop: Tone; soft: Tone; softAccent: Tone; metal: Tone };
const L = (label: string, hint: string, floor: Tone, walls: Tone, front: Tone, accent: Tone, worktop: Tone, soft: Tone, softAccent: Tone, metal: Tone, ceiling: Tone = ["#f7f6f2", "plain"]): Look => ({ label, hint, floor, walls, ceiling, front, accent, worktop, soft, softAccent, metal });
const STEEL = new Set(["fridge", "appliance", "hood", "washer", "whiteboard"]);
export const LOOKS = {
  oak: L("Warm oak", "Light wood, cream and brass", ["#cda878", "planks"], ["#f3eee2", "plain"], ["#cda878", "wood"], ["#f7f7f4", "plain"], ["#f0f0ee", "marble"], ["#ece0c5", "weave"], ["#b7613f", "plain"], ["#bd9a5a", "metal"]),
  neutral: L("Soft neutral", "Greige, stone and linen", ["#d4c8b2", "tile"], ["#efeae0", "plain"], ["#b9afa1", "plain"], ["#dcc09a", "wood"], ["#d4c8b2", "marble"], ["#efeae0", "weave"], ["#9a8a7a", "weave"], ["#d2bf9d", "metal"]),
  gulf: L("Gulf classic", "Marble, burgundy and gold", ["#e3d3b6", "marble"], ["#ece0c5", "plain"], ["#6d4a34", "wood"], ["#efe6d0", "plain"], ["#dccdb0", "marble"], ["#6b2430", "weave"], ["#c5a052", "plain"], ["#d1a953", "metal"]),
  luxe: L("Dark luxe", "Walnut, black stone, brass", ["#4b4b4c", "marble"], ["#45474a", "plain"], ["#6d4a34", "wood"], ["#1f1f21", "plain"], ["#232325", "marble"], ["#33343a", "plain"], ["#9c5a33", "plain"], ["#bd9a5a", "metal"], ["#45474a", "plain"]),
  green: L("Fresh green", "Sage, light oak and white", ["#dcc09a", "planks"], ["#f7f7f4", "plain"], ["#9aa68c", "plain"], ["#dcc09a", "wood"], ["#f7f7f4", "plain"], ["#9aa68c", "weave"], ["#1e6a4c", "plain"], ["#232324", "metal"]),
  desert: L("Desert", "Terracotta, sand and clay", ["#b78a58", "planks"], ["#d6c09a", "plain"], ["#b98468", "plain"], ["#d8c7a8", "plain"], ["#d5bd97", "marble"], ["#d6c09a", "weave"], ["#a2502e", "plain"], ["#8a6b3c", "metal"]),
  coast: L("Coastal blue", "White, blue and bleached oak", ["#e0cfb4", "planks"], ["#f7f7f4", "plain"], ["#22304f", "plain"], ["#e0cfb4", "wood"], ["#e4e5e4", "marble"], ["#efeae0", "weave"], ["#2f7794", "plain"], ["#cfd3d6", "metal"]),
  mono: L("Black and white", "Crisp, calm and modern", ["#c2c0bb", "tile"], ["#f7f7f4", "plain"], ["#f7f7f4", "plain"], ["#1f1f21", "plain"], ["#e4e5e4", "marble"], ["#9b9d9e", "weave"], ["#1f1f21", "weave"], ["#232324", "metal"]),
} satisfies Record<string, Look>;
export type LookKey = keyof typeof LOOKS;
export const LOOK_KEYS = Object.keys(LOOKS) as LookKey[];

export type Finisher = (surface: Surface, tone: Tone, level: Level, only?: MaterialKind[]) => string | null;
/** Finds the nearest finish that can be had at a price level. Remembers answers, as eight looks are priced at once. */
export function finisher(mats: Mat[]): Finisher {
  const levels = new Map<string, Map<string, Level>>();
  const known = new Map<string, string | null>();
  return (surface, [colour, pattern], level, only) => {
    const group = `${surface}${only ?? ""}`;
    const key = `${group}${colour}${pattern}${level}`;
    if (known.has(key)) return known.get(key)!;
    if (!levels.has(group)) levels.set(group, levelsOf(only ? mats.filter((m) => only.includes(m.kind)) : mats, surface));
    const of = levels.get(group)!;
    const can = mats.filter((m) => of.has(m.id) && m.status !== "unavailable");
    const here = can.filter((m) => of.get(m.id) === level);
    const like = { colour, pattern } as Mat;
    // A finish we would have to wait for loses against a close one from the shelf.
    const far = (m: Mat) => distance(like, m) + (m.status === "order" ? 12 : 0);
    const best = (here.length ? here : can).reduce<Mat | null>((a, m) => (!a || far(m) < far(a) ? m : a), null);
    known.set(key, best?.id ?? null);
    return best?.id ?? null;
  };
}

/** Rugs and curtains are never leather, and wooden pieces don't turn into stone unless they were. */
const TEXTILE = new Set(["rug", "curtain", "blind", "parasol", "raft", "screen_soft", "wall_panel_soft"]);
const kindsFor = (shape: string, now?: Mat): MaterialKind[] | undefined => {
  if (SHAPES[shape]?.takes === "wood") return now?.kind === "stone" ? ["stone"] : ["board", "laminate", "veneer"];
  return TEXTILE.has(shape) ? ["fabric"] : undefined;
};
const ACCENT_SEATS = new Set(["armchair", "tub_chair", "pouf", "bench", "stool", "salon_chair"]);
/** Puts one look on every surface, cabinet and piece in the room. */
export function applyLook(d: RoomData, look: Look, level: Level, find: Finisher): RoomData {
  return {
    ...d,
    floor: find("floor", look.floor, level) ?? d.floor,
    walls: find("walls", look.walls, level) ?? d.walls,
    ceiling: find("ceiling", look.ceiling, level) ?? d.ceiling ?? null,
    worktop: d.worktop ? (find("worktop", look.worktop, level) ?? d.worktop) : d.worktop,
    units: d.units.map((u) => ({ ...u, finish: find("cabinet", u.kind === "wall" || u.kind === "shelves" ? look.accent : look.front, level) ?? u.finish })),
    items: d.items.map((i) => {
      const takes = SHAPES[i.shape]?.takes;
      // Fridges and ovens stay steel, whatever the taps and lamps are made of.
      if (!takes || STEEL.has(i.shape)) return i;
      const tone = takes === "soft" ? (ACCENT_SEATS.has(i.shape) ? look.softAccent : look.soft) : takes === "metal" ? look.metal : look.front;
      // Cushions chosen for the old covering would clash with the new one. Legs stay.
      return { ...i, finish: find(takes, tone, level, kindsFor(i.shape)) ?? i.finish, ...(i.extras && { extras: { legs: i.extras.legs ?? null } }) };
    }),
  };
}

// Furniture ---------------------------------------------------------------------

/** A product that can stand in for another: same kind of piece, about the same size. */
export type Alt = { id: string; name: string; shape: string; w: number; d: number; h: number; left: number | null } & Price;
export type Alts = Record<string, Alt[]>;

/** Changes a piece for another and keeps its back where it was, so it stays against its wall. */
export function replaceItem(d: RoomData, i: Item, a: Alt): Item {
  const t = (i.turn * Math.PI) / 180;
  const back = { x: i.x - (Math.sin(t) * i.d) / 2, z: i.z - (Math.cos(t) * i.d) / 2 };
  const atWall = Math.min(back.x, back.z, d.room.w - back.x, d.room.d - back.z) < 150;
  const move = atWall ? (a.d - i.d) / 2 : 0;
  const hang = SHAPES[a.shape]?.hang;
  const next = { ...i, productId: a.id, label: a.name, shape: a.shape, w: a.w, d: a.d, h: a.h, x: Math.round(i.x + Math.sin(t) * move), z: Math.round(i.z + Math.cos(t) * move), y: hang === "ceiling" ? Math.max(0, d.room.h - a.h) : i.y };
  return { ...next, ...keepInside(next, d.room) };
}
const swap = (d: RoomData, from: string, to: Alt): RoomData => ({ ...d, items: d.items.map((i) => (i.productId === from ? replaceItem(d, i, to) : i)) });

/** The cheapest, middle or best stand-in for every piece. What is in stock wins between similar prices. */
export function furnitureAt(d: RoomData, alts: Alts, level: Level): RoomData {
  return [...new Set(d.items.map((i) => i.productId))].reduce((room, id) => {
    const list = id ? [...(alts[id] ?? [])].sort((a, b) => a.priceFils - b.priceFils) : [];
    if (!id || list.length < 2) return room;
    const goal = level === "budget" ? 0 : level === "premium" ? list.length - 1 : Math.floor((list.length - 1) / 2);
    const need = room.items.filter((i) => i.productId === id).length;
    const near = list.filter((a) => Math.abs(a.priceFils - list[goal].priceFils) <= list[goal].priceFils * 0.12);
    const pick = near.find((a) => a.left != null && a.left >= need) ?? list[goal];
    return pick.id === id ? room : swap(room, id, pick);
  }, d);
}

/** The same colours at another price level, so the client keeps the room they liked. */
export function sameLookAt(d: RoomData, mats: Mats, level: Level, find: Finisher): RoomData {
  const at = <T extends string | null | undefined>(id: T, surface: Surface, shape?: string): T => {
    const m = id ? mats[id] : undefined;
    return (m ? (find(surface, [m.colour, m.pattern], level, shape ? kindsFor(shape, m) : undefined) ?? id) : id) as T;
  };
  return {
    ...d, floor: at(d.floor, "floor"), walls: at(d.walls, "walls"), ceiling: at(d.ceiling, "ceiling"), worktop: at(d.worktop, "worktop"),
    units: d.units.map((u) => ({ ...u, finish: at(u.finish, "cabinet") })),
    items: d.items.map((i) => ({ ...i, finish: at(i.finish, SHAPES[i.shape]?.takes ?? "wood", i.shape) })),
  };
}

const partsOf = (d: RoomData) => [...Map.groupBy(d.items.filter((i) => i.productId), (i) => i.productId!)];
/**
 * Brings the price under a target by changing as little as possible. Each step
 * takes the one furniture swap that just gets there, or else the one that saves
 * most. Only then do the finishes come down a level, keeping their colours.
 */
export function fitToBudget(d: RoomData, target: number, mats: Mats, alts: Alts, find: Finisher, price: (d: RoomData) => number): { data: RoomData; total: number; ok: boolean } {
  let data = d;
  let total = price(d);
  for (let n = 0; total > target && n < 60; n++) {
    const steps = partsOf(data).flatMap(([id, list]) => {
      const now = alts[id]?.find((a) => a.id === id);
      return now ? alts[id].filter((a) => a.priceFils < now.priceFils).map((a) => ({ from: id, to: a, saves: (now.priceFils - a.priceFils) * list.length })) : [];
    });
    const best = steps.filter((s) => s.saves >= total - target).sort((a, b) => a.saves - b.saves)[0] ?? steps.sort((a, b) => b.saves - a.saves)[0];
    if (!best) break;
    const next = swap(data, best.from, best.to);
    const after = price(next);
    if (after >= total) break;
    [data, total] = [next, after];
  }
  for (const level of ["mid", "budget"] as const) {
    if (total <= target) break;
    const next = sameLookAt(data, mats, level, find);
    const after = price(next);
    if (after < total) [data, total] = [next, after];
  }
  return { data, total, ok: total <= target };
}

/** Changes what isn't on the shelf for the closest thing that is. Pieces with no stand-in stay. */
export function fromStock(d: RoomData, mats: Mat[], alts: Alts, sqm: Record<string, number>): RoomData {
  let data = d;
  for (const [id, list] of partsOf(d)) {
    const now = alts[id]?.find((a) => a.id === id);
    if (!now || (now.left ?? 0) >= list.length) continue;
    const best = alts[id].filter((a) => (a.left ?? 0) >= list.length).sort((a, b) => Math.abs(a.priceFils - now.priceFils) - Math.abs(b.priceFils - now.priceFils))[0];
    if (best) data = swap(data, id, best);
  }
  const has = (m: Mat, need: number) => m.status === "available" && (m.left == null || m.left >= need);
  for (const id of usedMaterials(data)) {
    const m = mats.find((x) => x.id === id);
    const need = sqm[id] ?? 0;
    if (!m || has(m, need)) continue;
    const best = mats.filter((x) => x.kind === m.kind && x.id !== id && has(x, need)).reduce<Mat | null>((a, x) => (!a || distance(m, x) < distance(m, a) ? x : a), null);
    if (best) data = swapMaterial(data, id, best.id);
  }
  return data;
}

export type Need = { key: string; name: string; need: number; unit: string; state: "stock" | "supplier" | "short" | "order" | "gone"; left: number | null; days: number | null; said?: Said };
/** A supplier's last answer about one product or finish, and whether a question is waiting. */
export type Said = { supplier: string; status: "available" | "order" | "unavailable" | null; quantity: number | null; days: number | null; at: string | null; asked: string | null };
/** Older answers may have changed, so they no longer count. */
export const FRESH_DAYS = 14;
/** Can we deliver this room? One line for every product and finish. */
export function availability(d: RoomData, mats: Mats, stock: Record<string, number | null>, sqm: Record<string, number> = {}, parts: PriceLine[] = [], said: Record<string, Said> = {}, now = Date.now()): Need[] {
  const items = [...Map.groupBy(d.items.filter((i) => i.productId), (i) => i.productId!)].map(([id, list]): Need => {
    const left = stock[id] ?? null;
    return { key: id, name: list[0].label, need: list.length, unit: "", left, days: null, state: left == null || left <= 0 ? "order" : left >= list.length ? "stock" : "short" };
  });
  const small = parts.filter((l) => l.key.startsWith("part:")).map((l): Need => {
    const left = stock[l.productId!] ?? null;
    return { key: l.productId!, name: l.name, need: l.quantity, unit: l.unit, left, days: null, state: left == null || left <= 0 ? "order" : left >= l.quantity ? "stock" : "short" };
  });
  const finishes = [...usedMaterials(d)].flatMap((id): Need[] => {
    const m = mats[id];
    if (!m) return [];
    const need = sqm[id] ?? 0;
    const left = m.left ?? null;
    return [{ key: id, name: m.name, need, unit: need ? "sqm" : "", left, days: m.leadDays, state: m.status === "unavailable" ? "gone" : m.status === "order" ? "order" : left != null && (need || 0.01) > left ? "short" : "stock" }];
  });
  // What isn't on our own shelf may be on the supplier's.
  const checked = [...items, ...small, ...finishes].map((n): Need => {
    const s = said[n.key];
    if (!s) return n;
    const fresh = s.at && now - Date.parse(s.at) < FRESH_DAYS * 86_400_000;
    if (!fresh || n.state === "stock" || !s.status) return { ...n, said: s };
    const enough = s.status === "available" && (s.quantity == null || s.quantity + (n.left ?? 0) >= n.need);
    return { ...n, said: s, days: s.days ?? n.days, state: enough ? "supplier" : s.status === "unavailable" ? "gone" : s.status === "available" ? "short" : "order" };
  });
  const rank = { gone: 0, short: 1, order: 2, supplier: 3, stock: 4 };
  return checked.sort((a, b) => rank[a.state] - rank[b.state]);
}
