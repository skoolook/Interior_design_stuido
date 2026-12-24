import { z } from "zod";
import { FRONTS, LIMITS, UNIT_KINDS, WALLS, type MakingRates, type RoomData } from "./cabinet";
import { SHAPES } from "./shapes";

const mm = (min: number, max: number) => z.number().finite().min(min).max(max).transform(Math.round);
const mat = z.string().uuid().nullable();
const uid = z.string().regex(/^p\d{1,5}$/);
const pid = z.string().uuid().nullable().optional();
const tiling = z.object({ l: mm(20, 3_200), w: mm(20, 3_200), gap: z.number().finite().min(1).max(20), lay: z.enum(["grid", "brick"]), grout: z.string().uuid().nullable() }).optional();
const label = z.string().trim().min(1).max(120);

export const roomSchema: z.ZodType<RoomData> = z
  .object({
    room: z.object({ w: mm(1_500, 30_000), d: mm(1_500, 30_000), h: mm(2_000, 6_000) }),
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
    })).max(200),
  })
  .refine((d) => new Set([...d.units, ...d.items].map((x) => x.id)).size === d.units.length + d.items.length);

const fils = z.number().int().min(0).max(1e9);
export const ratesSchema: z.ZodType<MakingRates> = z.object({
  board: fils, backSheet: fils, edgePerM: fils, hinge: fils, runner: fils, handle: fils, leg: fils, rail: fils, makingPerUnit: fils, markupPct: z.number().int().min(0).max(500),
});
