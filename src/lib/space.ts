/**
 * Several ready sets joined into one space: three cabins, a meeting room and a
 * reception, say. Closed rooms stand along the back with walls and doors, open
 * areas come in front of them, and the reception ends up by the entrance. No
 * database, so the browser can draw it again after every change.
 */
import type { Partition, RoomData, Zone } from "./cabinet";
import type { Level } from "./levels";
import type { Piece, SpaceKind } from "./planner";
import { SET_CODES, choice, setInfo, setRoom, type SetKey } from "./sets";

export type SpaceRow = { key: SetKey; type: string; n: Record<string, number>; name: string; many: number; /** Closed off with its own walls and door. */ walls: boolean };

const WALLS = { solid: "RPT-GYP-3600x3000", glass: "RPT-BLK-3000x3000", door: "DOR-FLS-900x2100" };
export const SPACE_CODES = [...new Set([...SET_CODES, ...Object.values(WALLS)])];

const CLOSED = new Set<SetKey>(["manager", "meeting", "training", "classroom", "consult", "treatment", "bathroom", "prayer", "bed", "kids", "guest", "wardrobe", "study"]);
/** Rooms people don't want to be seen in. The others get a glass front. */
const PRIVATE = new Set<SetKey>(["consult", "treatment", "bathroom", "prayer", "bed", "kids", "guest", "wardrobe", "classroom"]);
/** Sets that aren't rooms: they stand on the open floor. */
export const canClose = (k: SetKey) => !["reception", "waiting", "booths", "waiter", "floor", "cash", "partition", "outdoor", "quiet"].includes(k);

/** A row with the usual answers. */
export function spaceRow(key: SetKey, given: { type?: string; n?: Record<string, number>; many?: number; name?: string } = {}): SpaceRow {
  const { type, n } = choice(key, given);
  return { key, type, n, name: given.name ?? setInfo(key).label, many: Math.max(1, Math.min(50, Math.round(given.many ?? 1))), walls: CLOSED.has(key) };
}
/** The name, or the name with the first free number after it. */
export function freeName(name: string, taken: string[]): string {
  const used = new Set(taken.map((t) => t.toLowerCase()));
  for (let n = 1; ; n++) {
    const next = n === 1 ? name : `${name} (${n})`;
    if (!used.has(next.toLowerCase())) return next;
  }
}

const WALL = 100;
const DOOR = 950;
const MAX = 30_000;
const MAX_PIECES = 450;
type Block = { row: SpaceRow; name: string; data: RoomData; w: number; d: number; x: number; z: number };

/** A corridor in front of every door. Open areas have free floor of their own. */
const AISLE = 1_200;
/** Each block as far back as it goes, then as far left: what stands behind decides how deep a place starts. */
function pack(order: Block[], wide: number): { blocks: Block[]; w: number; d: number } {
  // The front line of what stands so far, as steps from left to right.
  let line = [{ x: 0, w: wide, z: 0 }];
  let [w, d] = [0, 0];
  const blocks = order.map((b) => {
    const deep = b.d + (b.row.walls ? AISLE : 0);
    let [x, z] = [0, Infinity];
    for (const s of line) {
      if (s.x + b.w > wide + 1) break;
      const from = Math.max(...line.filter((t) => t.x < s.x + b.w - 1 && t.x + t.w > s.x + 1).map((t) => t.z));
      if (from < z) [x, z] = [s.x, from];
    }
    const end = x + b.w;
    line = [
      ...line.flatMap((t) => [{ ...t, w: Math.min(t.w, x - t.x) }, { x: Math.max(t.x, end), w: t.x + t.w - Math.max(t.x, end), z: t.z }]).filter((t) => t.w > 1),
      { x, w: b.w, z: z + deep },
    ].sort((m, n) => m.x - n.x);
    w = Math.max(w, end);
    d = Math.max(d, z + deep);
    return { ...b, x, z };
  });
  return { blocks, w, d };
}

export type Joined = {
  /** Null when it can't be drawn as one room; `why` then says so. */ data: RoomData | null; why: string | null;
  /** Only the walls and doors, to price them on their own. */ walls: RoomData | null;
  /** The floor it needs, in mm. */ needs: { w: number; d: number } | null;
  /** Whether it fits the client's space, when that is known. */ fits: boolean | null;
};
export function joinSets(rows: SpaceRow[], level: Level, pieces: Piece[], size: { w: number; d: number } | null = null): Joined {
  const all = rows.flatMap((row): Block[] => {
    const { data } = setRoom(choice(row.key, { ...row, level }), pieces);
    if (!data.items.length) return [];
    const extra = row.walls ? WALL : 0;
    return Array.from({ length: row.many }, (_, i) => ({ row, name: row.many > 1 ? `${row.name} ${i + 1}` : row.name, data, w: data.room.w + extra, d: data.room.d + extra, x: 0, z: 0 }));
  });
  const none = { data: null, walls: null, needs: null, fits: null };
  if (!all.length) return { ...none, why: rows.length ? "Your catalogue doesn't have the pieces of these sets" : "Add a set to start" };
  const deepest = (a: Block, b: Block) => b.d - a.d;
  const arrives = (b: Block) => setInfo(b.row.key).part === "Arriving and waiting";
  const turnOf = (b: Block) => (b.row.walls ? 0 : arrives(b) ? 2 : 1);
  const order = [...all].sort((a, b) => turnOf(a) - turnOf(b) || deepest(a, b));
  const widest = Math.max(...all.map((b) => b.w));

  let best: ReturnType<typeof pack> | null = null;
  let score = Infinity;
  for (let wide = widest; wide <= MAX; wide += 500) {
    const p = pack(order, wide);
    if (p.d > MAX) continue;
    const s = p.w * p.d * (1 + 0.2 * Math.abs(Math.log(p.w / p.d / 1.3)));
    if (s < score) [best, score] = [p, s];
  }
  if (!best) return { ...none, why: "This needs more than one 3D room of 30 × 30 m can hold. The quotation still works, but without the walls between rooms." };
  let fits: boolean | null = null;
  let plan = best;
  let own = size;
  if (size) {
    fits = false;
    // Every width up to the client's, then the same with the space turned round.
    search: for (const t of [size, { w: size.d, d: size.w }])
      for (let wide = t.w; wide >= widest; wide -= 250) {
        const p = pack(order, wide);
        if (p.d > t.d) continue;
        [fits, plan, own] = [true, p, t];
        break search;
      }
  }
  const up = (v: number) => Math.max(2_400, Math.ceil(v / 100) * 100);
  const needs = { w: up(best.w), d: up(best.d) };
  const room = own && fits ? own : needs;

  const byCode = new Map(pieces.map((p) => [p.code, p]));
  const partitions: Partition[] = [];
  const wall = (kind: "solid" | "glass", path: [number, number][], door = false) => {
    const p = byCode.get(door ? WALLS.door : WALLS[kind]);
    partitions.push({ id: `w${partitions.length + 1}`, kind, door, path, productId: p?.id ?? null, name: p?.name ?? "Partition", piece: { w: p?.w ?? 1_000, h: p?.h ?? 3_000 } });
  };
  const items: RoomData["items"] = [];
  const zones: Zone[] = [];
  const shut: Block[] = [];
  for (const b of plan.blocks) {
    for (const i of b.data.items) items.push({ ...i, id: `p${items.length + 1}`, x: i.x + b.x, z: i.z + b.z + (b.row.walls && b.z > 0 ? WALL / 2 : 0) });
    if (zones.length < 60) zones.push({ name: b.name, kind: b.row.key, x: b.x, z: b.z, w: b.w, d: b.d });
    if (!b.row.walls) continue;
    const [x1, z1] = [b.x + b.w, b.z + b.d];
    const front = PRIVATE.has(b.row.key) ? "solid" : "glass";
    // A wall that a room before this one already put there, or the outside of the space, isn't built twice.
    const shared = (x: number) => x < 50 || x > room.w - 50 || shut.some((o) => (Math.abs(o.x + o.w - x) < 5 || Math.abs(o.x - x) < 5) && o.z <= b.z + 5 && o.z + o.d >= z1 - 5);
    if (b.z > 50) wall("solid", [[b.x, b.z], [x1, b.z]]);
    if (!shared(b.x)) wall("solid", [[b.x, b.z], [b.x, z1]]);
    if (!shared(x1)) wall("solid", [[x1, b.z], [x1, z1]]);
    shut.push(b);
    wall(front, [[b.x, z1], [x1 - DOOR - WALL, z1]]);
    wall(front, [[x1 - DOOR - WALL, z1], [x1 - WALL, z1]], true);
    wall(front, [[x1 - WALL, z1], [x1, z1]]);
  }
  const base = all[0].data;
  const walls: RoomData = { ...base, room: { ...room, h: 3_000 }, items: [], partitions };
  if (items.length > MAX_PIECES) return { data: null, walls, needs, fits, why: `${items.length} pieces are too many for one 3D room. The quotation still works.` };
  return { data: { ...walls, items, zones }, walls, needs, fits, why: null };
}

/** Where to begin for each kind of space: one question, and the sets that usually answer it. */
export const STARTERS: Record<SpaceKind, { ask: string; usual: number; min: number; max: number; rows: (n: number) => SpaceRow[] }> = {
  office: { ask: "People working there", usual: 20, min: 4, max: 60, rows: (n) => { const cabins = Math.ceil(n / 15); return [spaceRow("reception", { type: n > 25 ? "fluted" : "straight", n: { staff: n > 40 ? 2 : 1, seats: Math.min(8, Math.ceil(n / 6)) } }), spaceRow("manager", { many: cabins }), spaceRow("desks", { n: { people: n - cabins } }), spaceRow("meeting", { n: { people: n > 30 ? 10 : 6 }, many: Math.ceil(n / 25) }), ...(n >= 30 ? [spaceRow("quiet", { n: { many: Math.floor(n / 30) } })] : []), spaceRow("pantry", { n: { seats: Math.round(n / 3) } })]; } },
  restaurant: { ask: "Seats", usual: 40, min: 10, max: 120, rows: (n) => { const booths = Math.min(10, Math.floor(n / 16)); return [spaceRow("counter", { type: "coffee", n: { metres: n > 60 ? 5 : 3 } }), ...(booths ? [spaceRow("booths", { n: { many: booths } })] : []), spaceRow("dining", { type: "four", n: { tables: Math.ceil((n - booths * 4) / 4) } }), spaceRow("waiter", { n: { stations: Math.ceil(n / 30) } }), spaceRow("bathroom", { type: "guest", many: n > 50 ? 2 : 1, name: "Guest washroom" })]; } },
  shop: { ask: "Metres of wall display", usual: 10, min: 3, max: 40, rows: (n) => [spaceRow("display", { n: { metres: Math.min(20, n) }, many: Math.ceil(n / 20) }), spaceRow("floor", { n: { many: Math.round(n * 0.6) } }), spaceRow("cash", { n: { many: n > 20 ? 2 : 1 } }), spaceRow("storage", { n: { metres: Math.max(2, Math.round(n / 4)) }, name: "Stock storage" })] },
  clinic: { ask: "Consulting rooms", usual: 3, min: 1, max: 12, rows: (n) => [spaceRow("reception", { type: "access", n: { staff: n > 4 ? 2 : 1, seats: 0 } }), spaceRow("waiting", { n: { seats: n * 4 } }), spaceRow("consult", { many: n }), spaceRow("treatment", { many: Math.ceil(n / 4) }), spaceRow("bathroom", { type: "guest" })] },
  home: { ask: "Bedrooms", usual: 2, min: 1, max: 6, rows: (n) => [spaceRow("tv", { name: "Living room" }), spaceRow("family", { n: { people: Math.min(12, 2 + n * 2) } }), spaceRow("kitchen", { n: { metres: n > 2 ? 5 : 4 } }), spaceRow("bed", { many: n, name: "Bedroom" }), spaceRow("bathroom", { type: "shower", many: n, name: "Bathroom" })] },
  hotel: { ask: "Rooms", usual: 2, min: 1, max: 8, rows: (n) => [spaceRow("bed", { many: n, n: { wardrobe: 1, dresser: 1 }, name: "Guest room" }), spaceRow("bathroom", { type: "shower", many: n, name: "Bathroom" })] },
  school: { ask: "Classrooms", usual: 3, min: 1, max: 8, rows: (n) => [spaceRow("reception", { n: { staff: 1, seats: 4 } }), spaceRow("classroom", { many: n }), spaceRow("study", { name: "Staff office", type: "simple" }), spaceRow("bathroom", { type: "guest", many: Math.ceil(n / 2), name: "Washroom" })] },
  community: { ask: "Guests", usual: 30, min: 8, max: 120, rows: (n) => [spaceRow("majlis", { n: { people: Math.min(30, n) }, many: Math.ceil(n / 30) }), spaceRow("dining", { type: "round", n: { tables: Math.min(24, Math.ceil(n / 4)) }, name: "Dining area" }), spaceRow("prayer", { n: { people: Math.max(4, Math.round(n / 4)) } }), spaceRow("pantry", { n: { seats: 0 }, name: "Service pantry" })] },
};
