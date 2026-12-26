/**
 * Several ready sets joined into one space: three cabins, a meeting room and a
 * reception, say. Rooms stand in rows along corridors with walls and doors,
 * and the reception faces the entrance. No
 * database, so the browser can draw it again after every change.
 */
import type { Partition, RoomData, Zone } from "./cabinet";
import type { Level } from "./levels";
import type { Piece, SpaceKind } from "./planner";
import { SET_CODES, choice, setInfo, setRoom, type SetKey } from "./sets";

export type SpaceRow = { key: SetKey; type: string; n: Record<string, number>; name: string; many: number; /** Closed off with its own walls and door. */ walls: boolean };

const WALLS = { solid: "RPT-GYP-3600x3000", glass: "RPT-BLK-3000x3000", door: "DOR-FLS-900x2100" };
export const SPACE_CODES = [...new Set([...SET_CODES, ...Object.values(WALLS)])];

const CLOSED = new Set<SetKey>(["manager", "meeting", "training", "classroom", "consult", "treatment", "bathroom", "prayer", "bed", "suite", "kids", "guest", "wardrobe", "study", "playroom", "nap", "lab", "computers", "library", "art", "lecture", "washrooms"]);
/** Rooms people don't want to be seen in. The others get a glass front. */
const PRIVATE = new Set<SetKey>(["consult", "treatment", "bathroom", "prayer", "bed", "suite", "kids", "guest", "wardrobe", "classroom", "nap", "lab", "lecture", "washrooms"]);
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

/** Sets on their own keep 60 cm free on both sides. Inside four walls these need less. */
const SNUG = new Set<SetKey>(["bathroom", "washrooms", "bed", "suite", "kids", "guest", "consult", "treatment", "nap", "wardrobe", "study"]);
const WALL = 100;
const DOOR = 950;
const MAX = 30_000;
const MAX_PIECES = 450;
/** The corridor every room opens onto, and the way in from the entrance. */
const AISLE = 1_300;
const WAY = 1_800;
type Block = { row: SpaceRow; name: string; data: RoomData; w: number; d: number };
/** Where a block ends up. `flip` = its back is towards the entrance side. */
type Spot = Block & { x: number; z: number; room: { w: number; d: number }; flip: boolean };
type Line = { blocks: Block[]; /** The way in comes after this many blocks. */ way: number | null; used: number; deep: number };
type Bands = { lines: Line[]; w: number; d: number };

const arrives = (b: Block) => setInfo(b.row.key).part === "Arriving and waiting";
/** Better away from the street: nobody needs a view there. */
const SERVICE = new Set<SetKey>(["bathroom", "washrooms", "storage", "counter", "nap"]);
const sum = (l: { w: number }[]) => l.reduce((s, b) => s + b.w, 0);

/**
 * Rooms stand in rows on both sides of a corridor, the way most floors are
 * built: the first row against the back wall, the next one facing it with its
 * back to the front wall or to the row behind. So nothing that belongs on a
 * wall floats, every door opens onto a corridor, and rooms in a row line up.
 */
function band(all: Block[], sorted: Block[], wide: number, n: number, backwards: boolean): Bands | null {
  const lines: Line[] = Array.from({ length: n }, () => ({ blocks: [], way: null, used: 0, deep: 0 }));
  const cap = (r: number) => wide - (r > 0 ? WAY : 0);
  // The welcome desk stands across from the way in.
  const front = n % 2 ? n - 1 : n - 2;
  const first = all.filter(arrives);
  if (sum(first) > cap(front)) return null;
  lines[front].blocks.push(...first);
  let left = sorted;
  const turns = lines.map((_, r) => (backwards ? n - 1 - r : r));
  for (const r of turns) {
    let room = cap(r) - sum(lines[r].blocks);
    const rest: Block[] = [];
    for (const b of left) if (b.w <= room) { lines[r].blocks.push(b); room -= b.w; } else rest.push(b);
    left = rest;
  }
  if (left.length || lines.some((l) => !l.blocks.length)) return null;
  for (const [r, l] of lines.entries()) {
    l.deep = Math.max(...l.blocks.map((b) => b.d));
    l.used = sum(l.blocks) + (r > 0 ? WAY : 0);
    if (r > 0) l.way = 0;
  }
  if (first.length && front === 0 && lines[0].blocks.length > 2) {
    // Rooms on both sides of the welcome desk.
    const others = lines[0].blocks.slice(first.length);
    const k = Math.floor(others.length / 2);
    lines[0].blocks = [...others.slice(0, k), ...first, ...others.slice(k)];
  }
  if (n === 2) {
    // The way in, as close to the middle of the welcome desk as the rooms allow.
    let x = 0;
    const goal = first.length ? sum(lines[0].blocks.slice(0, lines[0].blocks.indexOf(first[0]))) + sum(first) / 2 : lines[1].used / 2;
    let off = Infinity;
    for (let k = 0; k <= lines[1].blocks.length; k++) {
      const gap = Math.abs(x + WAY / 2 - goal);
      if (gap < off) [off, lines[1].way] = [gap, k];
      x += lines[1].blocks[k]?.w ?? 0;
    }
  }
  return { lines, w: Math.max(...lines.map((l) => l.used)), d: lines.reduce((s, l) => s + l.deep, 0) + Math.ceil(n / 2) * AISLE };
}
const cost = (p: Bands) => {
  const area = p.w * p.d;
  // Small rooms in a deep row waste floor, and so does a store room on the street side.
  const lost = p.lines.reduce((s, l, r) => s + l.blocks.reduce((t, b) => t + (b.row.walls ? 0.5 * b.w * Math.max(0, l.deep - b.d * 1.2) : 0) + (r > 0 && r === p.lines.length - 1 && SERVICE.has(b.row.key) ? 0.35 * b.w * b.d : 0), 0), 0);
  return area * (1 + 0.2 * Math.abs(Math.log(p.w / p.d / 1.3))) + lost;
};
function* tries(all: Block[], wide: number): Generator<Bands> {
  const rest = all.filter((b) => !arrives(b));
  const deep = (a: Block, b: Block) => b.d - a.d;
  const shut = (b: Block) => (b.row.walls ? 0 : 1);
  const sorts = [[...rest].sort(deep), [...rest].sort((a, b) => a.d - b.d), [...rest].sort((a, b) => shut(a) - shut(b) || deep(a, b)), [...rest].sort((a, b) => shut(b) - shut(a) || deep(a, b))];
  const least = Math.max(1, Math.ceil(sum(all) / wide));
  for (let n = least; n <= Math.min(6, least + 2, all.length); n++)
    for (const s of sorts) for (const back of [false, true]) { const p = band(all, s, wide, n, back); if (p) yield p; }
}

/** Every block in its place in a space of this size. What is left over makes the rooms larger, open areas first. */
function place(p: Bands, size: { w: number; d: number }): { spots: Spot[]; entry: number; lines: { z: number; deep: number; flip: boolean; end: number; start: number }[] } {
  const n = p.lines.length;
  const spare = Math.max(0, size.d - p.d);
  const deeper = p.lines.map((l) => l.deep + Math.min(l.deep * 0.2, spare / n));
  const extra = size.d - p.d - deeper.reduce((s, v, r) => s + v - p.lines[r].deep, 0);
  const spots: Spot[] = [];
  const lines: ReturnType<typeof place>["lines"] = [];
  let entry = size.w / 2;
  let z = 0;
  p.lines.forEach((l, r) => {
    const flip = r % 2 === 1;
    const deep = deeper[r];
    const open = l.blocks.filter((b) => !b.row.walls);
    const slack = size.w - l.used;
    const share = (b: Block) => {
      if (open.length) return b.row.walls ? 0 : (slack * b.w) / sum(open);
      const each = (slack * b.w) / sum(l.blocks);
      return slack < 1_200 ? each : Math.min(b.w * 0.3, each);
    };
    let x = 0;
    let start = 0;
    l.blocks.forEach((b, k) => {
      if (l.way === k) { if (r === n - 1) entry = x + WAY / 2; x += WAY; if (!k) start = WAY; }
      const w = b.w + share(b);
      // A small room keeps its own size at the back of a deep row.
      const most = b.d * (PRIVATE.has(b.row.key) ? 1.2 : 1.35);
      const own = b.row.walls && (deep - most > 900 || b.data.partitions) ? (b.data.partitions ? b.d : most) : deep;
      const [x0, z0, z1] = [Math.round(x), Math.round(flip ? z + deep - own : z), Math.round(flip ? z + deep : z + own)];
      spots.push({ ...b, x: x0, z: z0, room: { w: Math.round(x + w) - x0, d: z1 - z0 }, flip });
      x += w;
    });
    if (l.way === l.blocks.length && r === n - 1) { entry = x + WAY / 2; x += WAY; }
    lines.push({ z, deep, flip, start, end: x });
    z += deep;
    if (r % 2 === 0) z += AISLE + (r >= n - 2 ? extra : 0);
  });
  if (n % 2) { const first = spots.filter((s) => arrives(s) && !s.flip); if (first.length) entry = first[0].x + first[0].room.w / 2; }
  return { spots, entry: Math.round(entry), lines };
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
    const wide = Math.max(1_600, data.room.w + extra - (row.walls && SNUG.has(row.key) ? 700 : 0));
    return Array.from({ length: row.many }, (_, i) => ({ row, name: row.many > 1 ? `${row.name} ${i + 1}` : row.name, data, w: wide, d: data.room.d + extra }));
  });
  const none = { data: null, walls: null, needs: null, fits: null };
  if (!all.length) return { ...none, why: rows.length ? "Your catalogue doesn't have the pieces of these sets" : "Add a set to start" };
  const widest = Math.max(...all.map((b) => b.w));

  let best: Bands | null = null;
  let score = Infinity;
  for (let wide = widest; wide <= MAX; wide += 500)
    for (const p of tries(all, wide)) {
      if (p.d > MAX) continue;
      const s = cost(p);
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
      if (best.w <= t.w && best.d <= t.d) { [fits, own] = [true, t]; break search; }
      else for (let wide = t.w; wide >= widest; wide -= 250) {
        let good: Bands | null = null;
        for (const p of tries(all, wide)) if (p.d <= t.d && (!good || cost(p) < cost(good))) good = p;
        if (!good) continue;
        [fits, plan, own] = [true, good, t];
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
    if (Math.hypot(path[1][0] - path[0][0], path[1][1] - path[0][1]) < 30) return;
    partitions.push({ id: `w${partitions.length + 1}`, kind, door, path: path.map(([x, z]) => [Math.round(x), Math.round(z)]), productId: p?.id ?? null, name: p?.name ?? "Partition", piece: { w: p?.w ?? 1_000, h: p?.h ?? 3_000 } });
  };
  const { spots, entry, lines } = place(plan, room);
  const items: RoomData["items"] = [];
  const zones: Zone[] = [];
  const inner: Partition[] = [];
  for (const b of spots) {
    const [gapX, gapZ] = [(b.room.w - b.data.room.w) / 2, b.z > 0 && b.z + b.room.d < room.d - 1 ? WALL / 2 : 0];
    for (const i of b.data.items) {
      const [u, v] = [i.x + gapX, i.z + gapZ];
      items.push({ ...i, id: `p${items.length + 1}`, x: Math.round(b.flip ? b.x + b.room.w - u : b.x + u), z: Math.round(b.flip ? b.z + b.room.d - v : b.z + v), turn: b.flip ? (i.turn > 0 ? i.turn - 180 : i.turn + 180) : i.turn });
    }
    // Walls and rooms of its own, such as a bathroom inside a bedroom.
    const [deep, wide] = [b.data.room.d, b.data.room.w];
    const spot = (u: number, v: number): [number, number] => {
      const [p, q] = [u === 0 ? 0 : u === wide ? b.room.w : u + gapX, v === 0 ? 0 : v === deep ? b.room.d : v + gapZ];
      return b.flip ? [Math.round(b.x + b.room.w - p), Math.round(b.z + b.room.d - q)] : [Math.round(b.x + p), Math.round(b.z + q)];
    };
    for (const p of b.data.partitions ?? []) inner.push({ ...p, path: p.path.map(([u, v]) => spot(u, v)) });
    for (const q of b.data.zones?.length ? b.data.zones : [null]) {
      if (zones.length >= 60) break;
      if (!q) { zones.push({ name: b.name, kind: b.row.key, x: b.x, z: b.z, w: b.room.w, d: b.room.d }); continue; }
      const [[x0, z0], [x1, z1]] = [spot(q.x, q.z), spot(q.x + q.w, q.z + q.d)];
      zones.push({ name: q.kind === "bathroom" ? `${b.name}, bathroom` : b.name, kind: q.kind, x: Math.min(x0, x1), z: Math.min(z0, z1), w: Math.abs(x1 - x0), d: Math.abs(z1 - z0) });
    }
    if (!b.row.walls) continue;
    const at = (u: number): [number, number] => [b.flip ? b.x + b.room.w - u : b.x + u, b.flip ? b.z : b.z + b.room.d];
    const front = PRIVATE.has(b.row.key) ? "solid" : "glass";
    wall(front, [at(0), at(b.room.w - DOOR - WALL)]);
    wall(front, [at(b.room.w - DOOR - WALL), at(b.room.w - WALL)], true);
    wall(front, [at(b.room.w - WALL), at(b.room.w)]);
  }
  lines.forEach((l, r) => {
    const here = spots.filter((s) => s.z >= l.z - 1 && s.z + s.room.d <= l.z + l.deep + 1);
    // One wall between neighbours, as long as the deeper of the two rooms.
    for (const x of new Set(here.flatMap((s) => (s.row.walls ? [s.x, s.x + s.room.w] : [])))) {
      if (x < 50 || x > room.w - 50) continue;
      if ([...here].some((s) => s.row.walls && Math.abs(s.x + s.room.w - x) < 4 && s.x + s.room.w !== x)) continue;
      const run = Math.max(...here.filter((s) => s.row.walls && (Math.abs(s.x - x) < 4 || Math.abs(s.x + s.room.w - x) < 4)).map((s) => s.room.d));
      wall("solid", l.flip ? [[x, l.z + l.deep], [x, l.z + l.deep - run]] : [[x, l.z], [x, l.z + run]]);
    }
    // Rows that stand back to back share one wall.
    if (l.flip && r < lines.length - 1) wall("solid", [[Math.min(l.start, lines[r + 1].start), l.z + l.deep], [Math.min(room.w, Math.max(l.end, lines[r + 1].end)), l.z + l.deep]]);
  });
  const base = all[0].data;
  const walls: RoomData = { ...base, zones: undefined, room: { ...room, h: 3_000 }, items: [], partitions, entry };
  if (items.length > MAX_PIECES) return { data: null, walls, needs, fits, why: `${items.length} pieces are too many for one 3D room. The quotation still works.` };
  // Walls inside a set are priced with the set.
  return { data: { ...walls, items, zones, partitions: [...partitions, ...inner.map((p, n) => ({ ...p, id: `w${partitions.length + n + 1}` }))] }, walls, needs, fits, why: null };
}

/** Where to begin for each kind of space: one question, and the sets that usually answer it. */
export const STARTERS: Record<SpaceKind, { ask: string; usual: number; min: number; max: number; rows: (n: number) => SpaceRow[] }> = {
  office: { ask: "People working there", usual: 20, min: 4, max: 60, rows: (n) => { const cabins = Math.ceil(n / 15); return [spaceRow("reception", { type: n > 25 ? "fluted" : "straight", n: { staff: n > 40 ? 2 : 1, seats: Math.min(8, Math.ceil(n / 6)) } }), spaceRow("manager", { many: cabins }), spaceRow("desks", { n: { people: n - cabins } }), spaceRow("meeting", { n: { people: n > 30 ? 10 : 6 }, many: Math.ceil(n / 25) }), ...(n >= 30 ? [spaceRow("quiet", { n: { many: Math.floor(n / 30) } })] : []), spaceRow("pantry", { n: { seats: Math.round(n / 3) } })]; } },
  restaurant: { ask: "Seats", usual: 40, min: 10, max: 120, rows: (n) => { const booths = Math.min(10, Math.floor(n / 16)); return [spaceRow("counter", { type: "coffee", n: { metres: n > 60 ? 5 : 3 } }), ...(booths ? [spaceRow("booths", { n: { many: booths } })] : []), spaceRow("dining", { type: "four", n: { tables: Math.ceil((n - booths * 4) / 4) } }), spaceRow("waiter", { n: { stations: Math.ceil(n / 30) } }), spaceRow("bathroom", { type: "guest", many: n > 50 ? 2 : 1, name: "Guest washroom" })]; } },
  shop: { ask: "Metres of wall display", usual: 10, min: 3, max: 40, rows: (n) => [spaceRow("display", { n: { metres: Math.min(20, n) }, many: Math.ceil(n / 20) }), spaceRow("floor", { n: { many: Math.round(n * 0.6) } }), spaceRow("cash", { n: { many: n > 20 ? 2 : 1 } }), spaceRow("storage", { n: { metres: Math.max(2, Math.round(n / 4)) }, name: "Stock storage" })] },
  clinic: { ask: "Consulting rooms", usual: 3, min: 1, max: 12, rows: (n) => [spaceRow("reception", { type: "access", n: { staff: n > 4 ? 2 : 1, seats: 0 } }), spaceRow("waiting", { n: { seats: n * 4 } }), spaceRow("consult", { many: n }), spaceRow("treatment", { many: Math.ceil(n / 4) }), spaceRow("bathroom", { type: "guest" })] },
  home: { ask: "Bedrooms", usual: 2, min: 1, max: 6, rows: (n) => [spaceRow("tv", { name: "Living room" }), spaceRow("family", { n: { people: Math.min(12, 2 + n * 2) } }), spaceRow("kitchen", { n: { metres: n > 2 ? 5 : 4 } }), spaceRow("suite", { name: "Master bedroom" }), ...(n > 1 ? [spaceRow("bed", { many: n - 1, name: "Bedroom" }), spaceRow("bathroom", { type: "shower", many: Math.ceil((n - 1) / 2), name: "Bathroom" })] : [spaceRow("bathroom", { type: "guest", name: "Guest washroom" })])] },
  hotel: { ask: "Rooms", usual: 2, min: 1, max: 8, rows: (n) => [spaceRow("suite", { many: n, n: { wardrobe: 1, dresser: 1 }, name: "Guest room" })] },
  nursery: { ask: "Children", usual: 45, min: 15, max: 120, rows: (n) => { const rooms = Math.ceil(n / 15); return [spaceRow("reception", { type: "compact", n: { staff: 1, seats: 4 } }), spaceRow("playroom", { many: rooms, n: { children: Math.ceil(n / rooms) } }), spaceRow("nap", { n: { children: Math.min(24, Math.ceil(n / 3)) }, many: Math.ceil(n / 72) }), spaceRow("consult", { name: "Nurse's room" }), spaceRow("washrooms", { n: { cubicles: Math.max(2, Math.min(10, Math.ceil(n / 15))) }, name: "Children's washroom" }), spaceRow("pantry", { n: { seats: 4 }, name: "Staff pantry" })]; } },
  school: { ask: "Classrooms", usual: 4, min: 1, max: 12, rows: (n) => [spaceRow("reception", { n: { staff: 1, seats: 4 } }), spaceRow("classroom", { many: n }), ...(n >= 4 ? [spaceRow("lab")] : []), ...(n >= 3 ? [spaceRow("library", { n: { readers: Math.min(24, n * 4), shelves: Math.min(8, n + 2) } })] : []), spaceRow("meeting", { name: "Staff room", type: "table", n: { people: Math.min(12, 4 + n) } }), spaceRow("consult", { name: "Nurse's room" }), spaceRow("washrooms", { many: 2, n: { cubicles: Math.min(6, 1 + Math.ceil(n / 2)) }, name: "Washroom" })] },
  college: { ask: "Teaching rooms", usual: 3, min: 1, max: 10, rows: (n) => [spaceRow("reception", { type: "fluted", n: { staff: 2, seats: 6 } }), ...(n >= 3 ? [spaceRow("lecture", { n: { seats: Math.min(100, n * 20) } })] : []), spaceRow("training", { many: Math.max(1, n - 1), n: { people: 20 } }), spaceRow("computers"), spaceRow("library", { type: "lounge", n: { readers: 8, shelves: 5 } }), spaceRow("study", { type: "simple", name: "Lecturers' office", many: Math.ceil(n / 3) }), spaceRow("washrooms", { many: 2, n: { cubicles: 3 }, name: "Washroom" })] },
  community: { ask: "Guests", usual: 30, min: 8, max: 120, rows: (n) => [spaceRow("majlis", { n: { people: Math.min(30, n) }, many: Math.ceil(n / 30) }), spaceRow("dining", { type: "round", n: { tables: Math.min(24, Math.ceil(n / 4)) }, name: "Dining area" }), spaceRow("prayer", { n: { people: Math.max(4, Math.round(n / 4)) } }), spaceRow("pantry", { n: { seats: 0 }, name: "Service pantry" })] },
};
