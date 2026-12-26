import { z } from "zod";
import { FRONTS, LIMITS, UNIT_KINDS, WALLS, type MakingRates, type RoomData } from "./cabinet";
import { DIVIDERS, ROOMS, SPACES, spaceInfo, type Brief, type Dividers, type RoomKind, type SpaceKind } from "./planner";
import { SHAPES } from "./shapes";

const mm = (min: number, max: number) => z.number().finite().min(min).max(max).transform(Math.round);
const mat = z.string().uuid().nullable();
const uid = z.string().regex(/^p\d{1,5}$/);
const pid = z.string().uuid().nullable().optional();
const tiling = z.object({ l: mm(20, 3_200), w: mm(20, 3_200), gap: z.number().finite().min(1).max(20), lay: z.enum(["grid", "brick"]), grout: z.string().uuid().nullable() }).optional();
const label = z.string().trim().min(1).max(120);

const cut = z.object({ side: z.enum(["left", "right"]), w: mm(300, 20_000), d: mm(300, 20_000), round: z.boolean() });
/** The answers in the space planner. */
export const briefSchema: z.ZodType<Brief> = z
  .object({
    kind: z.enum(Object.keys(SPACES) as [SpaceKind, ...SpaceKind[]]), style: z.string().max(20), w: mm(3_000, 30_000), d: mm(3_000, 30_000), h: mm(2_400, 6_000), cut: cut.nullable(),
    entrance: z.enum(["left", "middle", "right"]), rooms: z.partialRecord(z.enum(Object.keys(ROOMS) as [RoomKind, ...RoomKind[]]), z.number().int().min(0).max(8)), dividers: z.enum(Object.keys(DIVIDERS) as [Dividers, ...Dividers[]]), curved: z.boolean(),
  })
  .refine((b) => b.style in spaceInfo(b.kind).styles, "Choose a layout")
  .refine((b) => !b.cut || (b.cut.w <= b.w * 0.6 && b.cut.d <= b.d * 0.6), "The missing corner can be at most 60% of each side");
const at = z.number().finite().min(-1_000).max(31_000);

export const roomSchema: z.ZodType<RoomData> = z
  .object({
    room: z.object({ w: mm(1_500, 30_000), d: mm(1_500, 30_000), h: mm(2_000, 6_000), cut: cut.optional() }).refine((r) => !r.cut || (r.cut.w < r.w && r.cut.d < r.d)),
    entry: z.number().min(0).max(100_000).optional(),
    partitions: z.array(z.object({ id: z.string().regex(/^w\d{1,4}$/), kind: z.enum(["solid", "glass", "slats"]), door: z.boolean(), path: z.array(z.tuple([at, at])).min(2).max(40), productId: z.string().uuid().nullable(), name: label, piece: z.object({ w: mm(100, 10_000), h: mm(500, 6_000) }) })).max(150).optional(),
    zones: z.array(z.object({ name: label, kind: z.string().max(20), x: at, z: at, w: at, d: at })).max(60).optional(),
    brief: briefSchema.optional(),
    floor: mat, walls: mat, ceiling: mat.optional(), carcass: mat, worktop: mat,
    priceFinishes: z.boolean(),
    tiling: z.object({ floor: tiling, walls: tiling }).optional(),
    parts: z.object({ handle: pid, skirting: pid, cornice: pid }).optional(),
    sheet: z.object({ l: mm(1_000, 6_000), w: mm(500, 3_000), kerf: mm(0, 10), trim: mm(0, 50) }),
    units: z.array(z.object({
      id: uid, label, kind: z.enum(UNIT_KINDS), wall: z.enum(WALLS), front: z.enum(FRONTS), x: mm(0, 30_000), w: mm(...LIMITS.w), h: mm(...LIMITS.h), d: mm(...LIMITS.d),
      fronts: z.number().int().min(0).max(8), shelves: z.number().int().min(0).max(12), finish: mat,
    })).max(80),
    items: z.array(z.object({
      id: uid, label, productId: z.string().uuid().nullable(), shape: z.string().refine((s) => s in SHAPES), w: mm(1, 20_000), d: mm(1, 20_000), h: mm(1, 6_000), x: mm(0, 30_000), z: mm(0, 30_000), y: mm(0, 6_000),
      turn: z.number().finite().min(-360).max(360), finish: mat,
      extras: z.object({ cushion: mat.optional(), second: mat.optional(), legs: mat.optional() }).optional(),
    })).max(450),
  })
  .refine((d) => new Set([...d.units, ...d.items].map((x) => x.id)).size === d.units.length + d.items.length);

const fils = z.number().int().min(0).max(1e9);
export const ratesSchema: z.ZodType<MakingRates> = z.object({
  board: fils, backSheet: fils, edgePerM: fils, hinge: fils, runner: fils, handle: fils, leg: fils, rail: fils, makingPerUnit: fils, markupPct: z.number().int().min(0).max(500),
});
