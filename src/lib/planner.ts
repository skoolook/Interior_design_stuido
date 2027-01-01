/**
 * Plans a whole space from a few answers: what it is for, how big it is, which
 * rooms it needs and how they are divided. It cuts the floor into rooms, keeps
 * doors and walkways free, and furnishes every room from the studio's own
 * catalogue. No database, so the browser can redraw it with every answer.
 */
import type { Corner, Item, Partition, RoomData, Zone } from "./cabinet";
import { insideRoom, roomArea } from "./cabinet";
import type { Segment } from "./segments";
import { SHAPES } from "./shapes";

export type Piece = { id: string; code: string; name: string; shape: string; w: number; d: number; h: number };
export type Dividers = "solid" | "glass" | "slats";
export const DIVIDERS: Record<Dividers, string> = { solid: "Solid walls", glass: "Glass", slats: "Mashrabiya screen" };

// The questions -------------------------------------------------------------------

type Ask = { label: string; many: string; max: number };
export const ROOMS = {
  kitchen: { label: "Kitchen", many: "Kitchens", max: 1 }, private: { label: "Private dining room", many: "Private dining rooms", max: 4 },
  cabin: { label: "Manager's cabin", many: "Manager's cabins", max: 8 }, meeting: { label: "Meeting room", many: "Meeting rooms", max: 4 }, pantry: { label: "Pantry", many: "Pantries", max: 1 },
  fitting: { label: "Fitting room", many: "Fitting rooms", max: 6 }, consult: { label: "Consultation room", many: "Consultation rooms", max: 8 }, treatment: { label: "Treatment room", many: "Treatment rooms", max: 6 },
  bedroom: { label: "Bedroom", many: "Bedrooms", max: 6 }, majlis: { label: "Majlis", many: "Majlis", max: 2 }, homekitchen: { label: "Kitchen", many: "Kitchens", max: 1 }, study: { label: "Study", many: "Studies", max: 2 },
  classroom: { label: "Classroom", many: "Classrooms", max: 6 }, playroom: { label: "Nursery room", many: "Nursery rooms", max: 6 }, nap: { label: "Sleeping room", many: "Sleeping rooms", max: 2 }, lab: { label: "Science lab", many: "Science labs", max: 2 }, computers: { label: "Computer lab", many: "Computer labs", max: 2 }, lecture: { label: "Lecture hall", many: "Lecture halls", max: 2 }, nurse: { label: "Nurse's room", many: "Nurse's rooms", max: 1 }, prayer: { label: "Prayer room", many: "Prayer rooms", max: 1 }, washroom: { label: "Washroom", many: "Washrooms", max: 5 }, store: { label: "Store room", many: "Store rooms", max: 2 },
} satisfies Record<string, Ask>;
export type RoomKind = keyof typeof ROOMS;
type Counts = Partial<Record<RoomKind, number>>;
type SpaceInfo = { label: string; main: string; size: [w: number, d: number]; styles: Record<string, { label: string; hint: string }>; rooms: Counts; share: number };
/** `rooms` gives the usual number of each room, and which ones to ask about. */
export const SPACES = {
  restaurant: {
    label: "Restaurant or café", main: "Dining area", size: [14_000, 10_000], share: 0.45, rooms: { kitchen: 1, private: 0, washroom: 1, store: 0 },
    styles: { dining: { label: "Tables and booths", hint: "Banquettes along the walls, tables in the middle" }, cafe: { label: "Café", hint: "Display counter, small tables, a lounge corner" }, quick: { label: "Quick service", hint: "Order counter, many seats, high tables" }, lounge: { label: "Lounge", hint: "Sofas and low tables, for evenings and shisha" } },
  },
  office: {
    label: "Office", main: "Open office", size: [15_000, 10_000], share: 0.42, rooms: { cabin: 1, meeting: 1, pantry: 1, washroom: 0, store: 0, prayer: 0 },
    styles: { benches: { label: "Shared benches", hint: "Four people at each bench, most seats" }, desks: { label: "Own desks", hint: "Every person has a desk, more quiet" }, lounge: { label: "Benches and lounge", hint: "Fewer desks, with sofas and quiet booths" } },
  },
  shop: {
    label: "Shop or showroom", main: "Sales floor", size: [11_000, 9_000], share: 0.5, rooms: { fitting: 2, store: 1, cabin: 0, washroom: 0 },
    styles: { fashion: { label: "Clothes", hint: "Rails, folded tables and fitting rooms" }, shelves: { label: "Shelves and aisles", hint: "Rows of shelves, for groceries or pharmacy" }, showroom: { label: "Showcases", hint: "Glass counters, for jewellery or perfume" } },
  },
  clinic: {
    label: "Clinic, salon or spa", main: "Reception and waiting", size: [13_000, 9_000], share: 0.32, rooms: { consult: 3, treatment: 1, washroom: 1, store: 0 },
    styles: { clinic: { label: "Clinic", hint: "Reception, waiting seats and doctors' rooms" }, salon: { label: "Salon", hint: "Styling stations on the walls, washing chairs" }, spa: { label: "Spa", hint: "Quiet lounge with treatment rooms" } },
  },
  home: {
    label: "Home", main: "Living and dining", size: [13_000, 11_000], share: 0.32, rooms: { bedroom: 3, homekitchen: 1, majlis: 0, washroom: 2, study: 0, store: 0 },
    styles: { family: { label: "Family living", hint: "Corner sofa, television wall and dining table" }, formal: { label: "Two sitting areas", hint: "One for guests, one for the family" }, compact: { label: "Compact", hint: "Smaller pieces, more free floor" } },
  },
  hotel: {
    label: "Hotel room or suite", main: "Bedroom", size: [8_000, 6_500], share: 0.45, rooms: { washroom: 1, bedroom: 0, store: 0 },
    styles: { room: { label: "Guest room", hint: "Bed, desk, wardrobe and minibar" }, suite: { label: "Suite", hint: "Lounge in the main space, beds in their own rooms" } },
  },
  nursery: {
    label: "Nursery or kindergarten", main: "Play hall", size: [19_000, 14_000], share: 0.24, rooms: { playroom: 3, nap: 1, nurse: 1, cabin: 1, washroom: 2, pantry: 0 },
    styles: { play: { label: "Play hall", hint: "Mats, soft seats and toys in the middle" }, quiet: { label: "Reading hall", hint: "Low shelves, small tables and soft corners" } },
  },
  school: {
    label: "School", main: "Shared hall", size: [22_000, 15_000], share: 0.2, rooms: { classroom: 4, lab: 1, computers: 0, nurse: 1, cabin: 1, washroom: 2, prayer: 0, store: 0 },
    styles: { rows: { label: "Desks in rows", hint: "Everyone faces the board" }, groups: { label: "Group tables", hint: "Children sit together around tables" } },
  },
  college: {
    label: "University or training centre", main: "Student lounge", size: [22_000, 14_000], share: 0.24, rooms: { lecture: 1, classroom: 2, computers: 1, lab: 0, cabin: 2, washroom: 2, prayer: 0, store: 0 },
    styles: { lounge: { label: "Study lounge", hint: "Soft seats and shared tables between classes" }, exam: { label: "Study tables", hint: "Rows of tables for quiet work" } },
  },
  community: {
    label: "Majlis or community hall", main: "Main majlis", size: [13_000, 10_000], share: 0.42, rooms: { meeting: 1, prayer: 1, pantry: 1, washroom: 1, store: 0 },
    styles: { majlis: { label: "Majlis", hint: "Seating along the walls, open middle" }, hall: { label: "Event hall", hint: "Round tables for guests" } },
  },
} satisfies Record<string, SpaceInfo>;
export type SpaceKind = keyof typeof SPACES;
export const SPACE_KEYS = Object.keys(SPACES) as SpaceKind[];
export const spaceInfo = (k: SpaceKind): SpaceInfo => SPACES[k];
export const SPACE_OF: Record<Segment, SpaceKind> = {
  luxury_villa: "home", family_home: "home", apartment: "home", rental: "home", small_office: "office", corporate: "office", shop: "shop", restaurant: "restaurant", hotel: "hotel", clinic: "clinic", nursery: "nursery", school: "school", university: "college", developer: "home", government: "community",
};
/** The kind of space in an address, written as a space or as a kind of customer. */
export const spaceFrom = (word: string): SpaceKind | undefined => SPACE_KEYS.find((k) => k === word) ?? (Object.hasOwn(SPACE_OF, word) ? SPACE_OF[word as Segment] : undefined);

export type Brief = { kind: SpaceKind; style: string; w: number; d: number; h: number; cut: Corner | null; entrance: "left" | "middle" | "right"; rooms: Counts; dividers: Dividers; curved: boolean };
/** How much of a large job one plan covers: a home has floors, a hotel has many rooms. */
export function planArea(segment: Segment, sqm: number): { sqm: number; note: string | null } {
  const kind = SPACE_OF[segment];
  if (kind === "home" && sqm > 270) {
    const floors = Math.ceil(sqm / 270);
    return { sqm: sqm / floors, note: `one of ${floors} floors` };
  }
  if (kind === "hotel" && sqm > 100) return { sqm: 52, note: "one guest room" };
  return sqm > 850 ? { sqm: 850, note: "the first 850 m²" } : { sqm, note: null };
}
/** The usual answers for a kind of customer, at the size of their space when we know it. */
export function briefFor(segment: Segment, areaSqm?: number | null, style?: string): Brief {
  const kind = SPACE_OF[segment];
  const s = spaceInfo(kind);
  let [w, d] = segment === "luxury_villa" ? [18_000, 14_000] : segment === "corporate" ? [18_000, 12_000] : s.size;
  const usual = (w * d) / 1e6;
  if (areaSqm && areaSqm >= 12) {
    // The same proportions, at the real area.
    const k = Math.sqrt((planArea(segment, areaSqm).sqm * 1e6) / (w * d));
    [w, d] = [w, d].map((v) => Math.min(30_000, Math.max(3_000, Math.round((v * k) / 100) * 100)));
  }
  const rooms: Counts = { ...s.rooms };
  if (segment === "luxury_villa") Object.assign(rooms, { majlis: 1, bedroom: 4, washroom: 3 });
  if (segment === "apartment" || segment === "rental" || segment === "developer") Object.assign(rooms, { bedroom: 2 });
  if (segment === "corporate") Object.assign(rooms, { cabin: 3, meeting: 2 });
  // Twice the space usually means twice the meeting rooms, not twice the empty floor.
  const more = (w * d) / 1e6 / usual;
  if (more > 1.25) for (const k of Object.keys(rooms) as RoomKind[]) if (rooms[k] && k !== "bedroom") rooms[k] = Math.min(ROOMS[k].max, Math.round(rooms[k] * more));
  const [first] = Object.keys(s.styles);
  if (style === "suite") Object.assign(rooms, { bedroom: 1 });
  if (style === "suite" && !areaSqm) [w, d] = [10_500, 8_000];
  return { kind, style: style && style in s.styles ? style : first, w, d, h: 3_000, cut: null, entrance: "middle", rooms, dividers: segment === "luxury_villa" || kind === "community" ? "slats" : kind === "office" ? "glass" : "solid", curved: kind === "restaurant" };
}

// Cutting the floor into rooms -------------------------------------------------------

type Need = { area: number; min: number; deep: number; /** Always behind a solid wall. */ shut?: boolean };
const NEEDS: Record<RoomKind, Need> = {
  kitchen: { area: 26, min: 2_800, deep: 2_600, shut: true }, private: { area: 14, min: 3_000, deep: 2_900 }, cabin: { area: 11, min: 2_700, deep: 2_700 }, meeting: { area: 17, min: 3_100, deep: 3_000 }, pantry: { area: 9, min: 2_300, deep: 2_100 },
  fitting: { area: 1.9, min: 1_150, deep: 1_300, shut: true }, consult: { area: 12, min: 2_800, deep: 3_000, shut: true }, treatment: { area: 10, min: 2_500, deep: 2_900, shut: true }, bedroom: { area: 17, min: 3_100, deep: 3_300, shut: true },
  majlis: { area: 24, min: 3_800, deep: 3_800 }, homekitchen: { area: 13, min: 2_500, deep: 2_400 }, study: { area: 9, min: 2_400, deep: 2_500 }, classroom: { area: 40, min: 5_000, deep: 4_800 }, playroom: { area: 38, min: 4_800, deep: 4_800, shut: true }, nap: { area: 18, min: 3_000, deep: 3_400, shut: true }, lab: { area: 48, min: 5_600, deep: 5_600, shut: true }, computers: { area: 42, min: 5_200, deep: 5_200 }, lecture: { area: 70, min: 6_500, deep: 6_500, shut: true }, nurse: { area: 11, min: 2_700, deep: 3_000, shut: true }, prayer: { area: 12, min: 2_700, deep: 2_600 },
  washroom: { area: 4.5, min: 1_600, deep: 1_900, shut: true }, store: { area: 6, min: 1_700, deep: 1_900, shut: true },
};
const WALL = 100;
const DOOR = 900;
type Rect = { x0: number; z0: number; x1: number; z1: number };
type Placed = Rect & { kind: RoomKind; turn: 0 | 90 | -90; /** The middle of the door, along the wall that faces the main space. */ door: number };
const STRIPS = ["back", "left", "right"] as const;
type Strip = (typeof STRIPS)[number];
type Split = { rooms: Placed[]; back: number; left: number; right: number; leftEnd: number; rightEnd: number; backEnd: number; missing: RoomKind[] };

/** Tries many ways to put rooms along the back and the sides, and keeps the best one. */
function divide(b: Brief): Split {
  const s = spaceInfo(b.kind);
  const area = roomArea({ w: b.w, d: b.d, h: b.h, cut: b.cut ?? undefined });
  const wanted = (Object.keys(ROOMS) as RoomKind[]).flatMap((k) => (k in s.rooms ? Array.from({ length: Math.min(ROOMS[k].max, b.rooms[k] ?? 0) }, () => k) : []));
  const empty: Split = { rooms: [], back: 0, left: 0, right: 0, leftEnd: 0, rightEnd: 0, backEnd: 0, missing: wanted };
  if (!wanted.length) return empty;
  // A kitchen and a store grow with the place they serve.
  const size = (k: RoomKind) => (k === "kitchen" ? Math.min(90, Math.max(10, area * 0.24)) : k === "store" ? Math.min(30, Math.max(4, area * 0.06)) : NEEDS[k].area);
  const limit = (side: "left" | "right") => {
    const door = b.entrance === side ? b.d - 2_300 : b.d;
    return b.cut?.side === side ? Math.min(door, b.d - b.cut.d) : door;
  };
  const range = (from: number, to: number, step: number) => Array.from({ length: Math.max(0, Math.floor((to - from) / step) + 1) }, (_, n) => from + n * step);
  const backs = [0, ...range(1_400, b.d * 0.55, 300)];
  const sides = [0, ...range(1_400, Math.min(6_500, b.w * 0.36), 400)];
  let best = empty;
  let top = -Infinity;
  for (const scale of [1.12, 1, 0.88, 0.76, 0.66]) {
    // The same rooms come up in thousands of tries, so each shape is worked out once.
    const shapes = Object.fromEntries(wanted.map((k) => [k, new Map()])) as Record<RoomKind, Map<number, { len: number; off: number } | null>>;
    const shape = (kind: RoomKind, depth: number) => {
      let f = shapes[kind].get(depth);
      if (f === undefined) {
        const n = NEEDS[kind];
        const len = Math.max(n.min, (size(kind) * scale * 1e6) / depth);
        shapes[kind].set(depth, (f = depth - WALL < n.deep * Math.min(1, scale + 0.12) ? null : { len, off: Math.abs(Math.log(len / depth)) }));
      }
      return f;
    };
    for (const back of backs)
      for (const left of sides)
        ways: for (const right of sides) {
          if (!back && !left && !right) continue;
          if (b.w - left - right < Math.max(2_600, b.w * 0.34) || b.d - back < Math.max(2_400, b.d * 0.36)) continue;
          const room = { back: back ? b.w : 0, left: left ? limit("left") - back : 0, right: right ? limit("right") - back : 0 };
          const used = { back: 0, left: 0, right: 0 };
          const lists: Record<Strip, { kind: RoomKind; len: number }[]> = { back: [], left: [], right: [] };
          const missing: RoomKind[] = [];
          let bad = 0;
          for (const kind of wanted) {
            // The strip where the room comes out closest to square. The first one wins a tie.
            let pick: { strip: Strip; len: number; off: number } | null = null;
            for (const strip of STRIPS) {
              const depth = strip === "back" ? back : strip === "left" ? left : right;
              const f = depth ? shape(kind, depth) : null;
              if (f && used[strip] + f.len <= room[strip] + 1 && (!pick || f.off < pick.off)) pick = { strip, len: f.len, off: f.off };
            }
            if (!pick) {
              missing.push(kind);
              // Every room counts more than all the rest together: this one can't win any more.
              if ((wanted.length - missing.length) * 1_000 + 1 < top) continue ways;
              continue;
            }
            used[pick.strip] += pick.len;
            bad += Math.max(0, pick.off - 0.25) * 22;
            lists[pick.strip].push({ kind, len: pick.len });
          }
          if ((back && !lists.back.length) || (left && !lists.left.length) || (right && !lists.right.length)) continue;
          // Beside a side strip the back wall has to run the whole way, or there is a dead corner.
          const stretch = back ? b.w / used.back : 1;
          const full = !!back && (left > 0 || right > 0 || stretch < 1.55);
          if (full && stretch > 1.9) continue;
          const main = area - (back * (full ? b.w : used.back) + left * used.left + right * used.right) / 1e6;
          if (main < area * s.share) continue;
          const score = (wanted.length - missing.length) * 1_000 - bad - Math.abs(1 - scale) * 70 - (full ? (stretch - 1) * 35 : 0) - (left && right ? 6 : 0) - Math.abs(main / area - s.share - 0.1) * 30;
          if (score <= top) continue;
          const rooms: Placed[] = [];
          let x = 0;
          let blocked = false;
          // The smallest rooms go to the corners that a side strip covers.
          const row = lists.back;
          for (const [n, r] of row.entries()) {
            const x1 = full ? (n === row.length - 1 ? b.w : x + r.len * stretch) : x + r.len;
            const [a, z] = [Math.max(x, left), Math.min(x1, b.w - right)];
            if (z - a < DOOR + 300) blocked = true;
            rooms.push({ kind: r.kind, x0: Math.round(x), z0: 0, x1: Math.round(x1), z1: back, turn: 0, door: Math.round(a + DOOR / 2 + 200) });
            x = x1;
          }
          for (const side of ["left", "right"] as const) {
            let z = back;
            for (const r of lists[side]) {
              const z1 = z + r.len;
              rooms.push({ kind: r.kind, x0: side === "left" ? 0 : b.w - right, z0: Math.round(z), x1: side === "left" ? left : b.w, z1: Math.round(z1), turn: side === "left" ? 90 : -90, door: Math.round(z + DOOR / 2 + 200) });
              z = z1;
            }
          }
          if (blocked) continue;
          top = score;
          best = { rooms, back, left, right, leftEnd: left ? back + used.left : 0, rightEnd: right ? back + used.right : 0, backEnd: back ? (full ? b.w : x) : 0, missing };
        }
  }
  return best;
}

// Furnishing ------------------------------------------------------------------------

type Turn = number;
export type Bit = [codes: string | string[], u: number, v: number, turn?: Turn, y?: number];
/** A group that belongs together, measured from its back left corner. */
/** `inner` are walls that belong to the group itself, such as the bathroom of a hotel room. Points at Infinity end at the wall of the room. */
export type Group = { w: number; d: number; bits: Bit[]; inner?: { path: [number, number][]; door?: boolean }[]; zones?: { name: string; kind: string; x: number; z: number; w: number; d: number }[] };
type Face = { x: number; z: number; len: number; turn: 0 | 90 | -90 | 180 };
type Out = { p: Piece; x: number; z: number; turn: number; y?: number };
/** Turned like the furniture: 0 looks to the front, 90 to the right. */
const spin = (x: number, z: number, turn: number, u: number, v: number): [number, number] => {
  const [c, s] = [Math.round(Math.cos((turn * Math.PI) / 180)), Math.round(Math.sin((turn * Math.PI) / 180))];
  return [x + u * c + v * s, z - u * s + v * c];
};

class Floor {
  out: Out[] = [];
  private walls: Rect[] = [];
  private things: Rect[] = [];
  constructor(readonly W: number, readonly V: number, private find: (codes: string | string[]) => Piece | undefined, private inside: (x: number, z: number) => boolean = () => true) {}
  piece = (...codes: string[]) => this.find(codes);
  block(r: Rect) {
    this.walls.push(r);
  }
  free(r: Rect, gap: number) {
    if (r.x0 < -1 || r.z0 < -1 || r.x1 > this.W + 1 || r.z1 > this.V + 1) return false;
    const hit = (o: Rect, g: number) => r.x0 - g < o.x1 - 1 && o.x0 < r.x1 + g - 1 && r.z0 - g < o.z1 - 1 && o.z0 < r.z1 + g - 1;
    if (this.walls.some((o) => hit(o, 0)) || this.things.some((o) => hit(o, gap))) return false;
    const xs = [r.x0, (r.x0 + r.x1) / 2, r.x1];
    const zs = [r.z0, (r.z0 + r.z1) / 2, r.z1];
    return xs.every((x) => zs.every((z) => this.inside(x, z)));
  }
  put(g: Group, x: number, z: number, turn: number, gap: number) {
    const [a, b] = [spin(x, z, turn, 0, 0), spin(x, z, turn, g.w, g.d)];
    const r = { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) };
    if (!this.free(r, gap)) return false;
    this.things.push(r);
    this.add(g.bits, x, z, turn);
    return true;
  }
  /** Lamps, rugs and pictures take no floor. */
  add(bits: Bit[], x = 0, z = 0, turn = 0) {
    for (const [codes, u, v, t = 0, y] of bits) {
      const p = this.find(codes);
      if (!p) continue;
      const [px, pz] = spin(x, z, turn, u, v);
      this.out.push({ p, x: px, z: pz, turn: turn + t, y });
    }
  }
  faces = (): Face[] => [{ x: 0, z: 0, len: this.W, turn: 0 }, { x: 0, z: this.V, len: this.V, turn: 90 }, { x: this.W, z: 0, len: this.V, turn: -90 }, { x: this.W, z: this.V, len: this.W, turn: 180 }];
  /** Along the walls, from one end or from the middle outwards. */
  against(g: Group, faces: Face[], o: { max?: number; gap?: number; middle?: boolean; off?: number; each?: number } = {}) {
    let n = 0;
    for (const f of faces) {
      const room = f.len - g.w;
      let here = 0;
      const spots = Array.from({ length: Math.max(0, Math.floor(room / 100) + 1) }, (_, i) => i * 100);
      if (o.middle) spots.sort((a, b) => Math.abs(a - room / 2) - Math.abs(b - room / 2));
      let skip = -Infinity;
      for (const u of spots) {
        if (n >= (o.max ?? 99) || here >= (o.each ?? 99)) break;
        if (!o.middle && u < skip) continue;
        const [x, z] = spin(f.x, f.z, f.turn, u, o.off ?? 0);
        if (this.put(g, x, z, f.turn, o.gap ?? 0)) {
          n++;
          here++;
          skip = u + g.w + (o.gap ?? 0);
        }
      }
    }
    return n;
  }
  /** Rows over the open floor with walkways between them. */
  fill(g: Group, o: { gap?: number; edge?: number; max?: number; from?: number } = {}) {
    const { gap = 900, edge = 500, max = 99 } = o;
    const last = this.V - Math.min(edge, 300) - g.d + 1;
    const across = (z: number, place: boolean, most: number) => {
      let n = 0;
      for (let x = edge; x + g.w <= this.W - edge + 1 && n < most; ) {
        const hit = place ? this.put(g, x, z, 0, gap) : this.free({ x0: x, z0: z, x1: x + g.w, z1: z + g.d }, gap);
        if (hit) n++;
        x += hit ? g.w + gap : 100;
      }
      return n;
    };
    let n = 0;
    for (let z = Math.max(edge, o.from ?? 0); z <= last && n < max; ) {
      // The row that holds most within the next step, so one odd corner doesn't spoil it.
      let [best, at] = [0, z];
      for (let t = z; t < z + 800 && t <= last; t += 100) {
        const c = across(t, false, max - n);
        if (c > best) [best, at] = [c, t];
      }
      if (best) n += across(at, true, max - n);
      z = best ? at + g.d + gap : z + 800;
    }
    return n;
  }
}

/** Finds the first of these codes that the studio sells. */
export type Shelf = { piece: (...codes: string[]) => Piece | undefined };
/** A table with chairs around it. */
export function dining(f: Shelf, table: string[], chair: string[], perSide: number, ends = false): Group {
  const [t, c] = [f.piece(...table), f.piece(...chair)];
  if (!t) return { w: 1, d: 1, bits: [] };
  const [cw, cd] = [c?.w ?? 500, c?.d ?? 550];
  const reach = cd - 130;
  const side = ends ? reach : 0;
  const w = Math.max(t.w, perSide * (cw + 40)) + side * 2;
  const d = t.d + reach * 2;
  const at = (n: number) => w / 2 + (n - (perSide - 1) / 2) * Math.max(cw + 60, perSide > 1 ? t.w / perSide : 0);
  return { w, d, bits: [
    [t.code, w / 2, d / 2], ...Array.from({ length: perSide }, (_, n): Bit[] => [[chair, at(n), cd / 2, 0], [chair, at(n), d - cd / 2, 180]]).flat(),
    ...(ends ? ([[chair, cd / 2, d / 2, 90], [chair, w - cd / 2, d / 2, -90]] as Bit[]) : []),
  ] };
}
/** A round table with chairs in a ring. */
export function round(f: Shelf, table: string[], chair: string[], seats: number): Group {
  const [t, c] = [f.piece(...table), f.piece(...chair)];
  if (!t) return { w: 1, d: 1, bits: [] };
  const r = t.w / 2 + (c?.d ?? 550) / 2 - 130;
  const w = 2 * r + (c?.d ?? 550);
  return { w, d: w, bits: [[t.code, w / 2, w / 2], ...Array.from({ length: seats }, (_, n): Bit => { const a = (n * 2 * Math.PI) / seats; return [chair, w / 2 - Math.sin(a) * r, w / 2 - Math.cos(a) * r, Math.round((a * 180) / Math.PI)]; })] };
}
const alone = (f: Floor, codes: string[], front = 0): Group => { const p = f.piece(...codes); return p ? { w: p.w, d: p.d + front, bits: [[p.code, p.w / 2, p.d / 2]] } : { w: 1, d: 1, bits: [] }; };
/** Several pieces side by side with their backs to the wall. */
const rowOf = (f: Floor, list: string[][], front = 0): Group => {
  const bits: Bit[] = [];
  let [w, d] = [0, 0];
  for (const codes of list) {
    const p = f.piece(...codes);
    if (!p) continue;
    bits.push([p.code, w + p.w / 2, p.d / 2]);
    w += p.w;
    d = Math.max(d, p.d);
  }
  return { w: Math.max(1, w), d: d + front, bits };
};
const largest = <T extends { w: number }>(list: (T | undefined)[], max: number) => list.filter((p): p is T => !!p && p.w <= max).sort((a, b) => b.w - a.w)[0];

const PLANT = ["PLN-TRE-700", "PLN-OLV-600", "PLN-PLM-800"];
const VISITOR = ["CHR-VIS", "CHR-STK", "CHR-MTG"];
const DINER = ["DCH-UPH", "DCH-CNE", "DCH-WSH"];

/** Every closed room, in its own frame: the back wall at the top, the door at the bottom. */
const FURNISH: Record<RoomKind, (f: Floor, b: Brief) => void> = {
  kitchen(f) {
    const [back, left, right] = f.faces();
    f.against(rowOf(f, [["KIT-DRW-900"], ["KIT-BAS-900"]], 700), [back], { max: 1, middle: true });
    const cook = f.out.find((o) => o.p.code === "KIT-DRW-900");
    if (cook) f.add([["APL-GAS-900", cook.x, cook.z, 0, 870], ["APL-HOD-900", cook.x, cook.z - 50, 0, 1_750]]);
    f.against(alone(f, ["APL-FRG-700x1900", "APL-SBS"], 600), [left, right, back], { max: f.W > 5_000 ? 3 : 1 });
    f.against(alone(f, ["KIT-BAS-900", "KIT-BAS-600"], 600), [back, left, right], { max: Math.max(2, Math.floor((f.W + f.V) / 1_300)) });
    f.fill(alone(f, f.W > 6_400 ? ["KIT-ISL-2400", "KIT-ISL-1800"] : ["KIT-ISL-1800"]), { gap: 380, edge: 1_250, max: 3, from: 1_700 });
    f.add([["FIR-WET-6", f.W - 150, f.V - 150, 180], ["FIR-BLK", 300, 45]]);
  },
  private(f, b) {
    const big = Math.min(f.W, f.V);
    f.fill(b.curved || big > 4_300 ? round(f, big > 4_200 ? ["HTL-BNQ-1800", "HTL-BNQ-1500"] : ["HTL-BNQ-1500", "HTL-BNQ-1200", "DIN-RND-1500"], DINER, big > 4_200 ? 10 : big > 3_300 ? 8 : 6) : dining(f, f.W > 3_900 ? ["DIN-REC-2400", "DIN-REC-2000"] : ["DIN-REC-1600"], DINER, f.W > 3_900 ? 3 : 2), { gap: 400, edge: 300, max: 1, from: Math.max(300, f.V / 2 - 1_300) });
    f.against(alone(f, ["CAF-WTR-1000x950", "SID-FLU-1200"]), f.faces().slice(0, 3), { max: 1, middle: true, gap: 300 });
    f.add([["LGT-CHN-800", f.W / 2, f.V / 2], ["DEC-ART-1200", f.W / 2, 25]]);
  },
  cabin(f) {
    const desk = f.piece("EXE-MGR-1600", "EXE-MGR-1400", "EXE-DSK-1800");
    const full = !!desk && f.against({ w: desk.w + 200, d: 850 + desk.d + 650, bits: [[["CHR-EXE", "CHR-ERG"], desk.w / 2 + 100, 450, 0], [desk.code, desk.w / 2 + 100, 850 + desk.d / 2], [VISITOR, desk.w / 2 - 300, 850 + desk.d + 260, 180], [VISITOR, desk.w / 2 + 500, 850 + desk.d + 260, 180]] }, f.faces().slice(0, 3), { max: 1, middle: true });
    // A small cabin still gets its desk: a shorter one with one visitor's chair, then none.
    const short = f.piece("EXE-MGR-1400", "EXE-MGR-1600");
    if (!full && short) for (const [deep, guest] of [[2_050, true], [1_500, false]] as const) if (f.against({ w: short.w + 60, d: deep, bits: [[["CHR-ERG", "CHR-EXE"], short.w / 2 + 30, 400, 0], [short.code, short.w / 2 + 30, 1_080], ...(guest ? [[VISITOR, short.w / 2 + 30, 1_720, 180] as Bit] : [])] }, f.faces(), { max: 1 })) break;
    f.against(alone(f, ["EXE-CRD-1600", "STO-LOW-1200"]), f.faces().slice(0, 3), { max: 1 });
    f.against(alone(f, PLANT), f.faces(), { max: 1 });
    f.add([["LGT-LIN-1200", f.W / 2, f.V / 2], ["DEC-ART-1200", f.W / 2, 25]]);
  },
  meeting(f) {
    const across = f.V > f.W;
    const t = largest(["MTG-BOT-4800", "MTG-BOT-4200", "MTG-BOT-3600", "MTG-BOT-3000", "MTG-BOT-2400", "MTG-REC-2000"].map((c) => f.piece(c)), Math.max(f.W, f.V) - 1_900);
    const g = t && Math.min(f.W, f.V) > 2_900 ? dining(f, [t.code], ["CHR-CNF", "CHR-MTG"], Math.max(2, Math.floor(t.w / 720)), Math.max(f.W, f.V) - t.w > 2_300) : round(f, ["MTG-RND-1200", "MTG-RND-1000"], ["CHR-MTG", "CHR-CNF"], 4);
    const [w, d] = across ? [g.d, g.w] : [g.w, g.d];
    if (across) {
      if (!f.put(g, (f.W - w) / 2, (f.V + d) / 2, 90, 0)) f.fill(round(f, ["MTG-RND-1200"], ["CHR-MTG"], 4), { edge: 200, max: 1 });
    }
    else if (!f.put(g, (f.W - w) / 2, Math.max(0, (f.V - d) / 2 - 150), 0, 0)) f.fill(round(f, ["MTG-RND-1200"], ["CHR-MTG"], 4), { edge: 200, max: 1 });
    f.add([["APL-TVS-1670", across ? f.W / 2 : 30, across ? 30 : f.V / 2, across ? 0 : 90], ["LGT-LIN-1800", f.W / 2, f.V / 2, across ? 90 : 0]]);
  },
  pantry(f) {
    if (!f.against(rowOf(f, [["APL-FRG-600x1750"], ["KIT-BAS-600"], ["KIT-BAS-900"]], 650), f.faces().slice(0, 3), { max: 1 })) f.against(rowOf(f, [["KIT-BAS-900"]], 600), f.faces().slice(0, 3), { max: 1 });
    if (!f.fill(round(f, ["CAF-RND-900", "CAF-RND-700"], DINER, 4), { gap: 200, edge: 150, max: 2 })) f.fill(round(f, ["CAF-RND-700"], DINER, 2), { gap: 100, edge: 100, max: 1 });
  },
  fitting(f) {
    f.against(alone(f, ["RET-FIT-600", "RET-FIT-900"]), f.faces().slice(1, 3), { max: 1 });
    f.add([["DEC-MIR", f.W / 2, 25]]);
  },
  consult(f) {
    f.against({ w: 1_700, d: 2_750, bits: [[["CHR-ERG", "CHR-TSK"], 850, 420, 0], [["EXE-MGR-1400", "CLN-DOC-1600"], 850, 1_250], [VISITOR, 450, 2_000, 180], [VISITOR, 1_250, 2_000, 180]] }, f.faces().slice(0, 3), { max: 1 });
    f.against({ w: 1_950, d: 700, bits: [[["CLN-CCH-650", "CLN-CCH-750"], 975, 350, 90]] }, f.faces().slice(0, 3), { max: 1, gap: 200 });
    f.against(alone(f, ["CLN-MED-1200"]), f.faces().slice(0, 3), { max: 1, gap: 100 });
    f.against({ w: 500, d: 500, bits: [["BTH-BSN-450", 250, 250, 0, 800]] }, f.faces(), { max: 1 });
  },
  treatment(f) {
    f.put({ w: 800, d: 2_000, bits: [[["CLN-CCH-750", "CLN-CCH-650"], 400, 1_000]] }, (f.W - 800) / 2, 250, 0, 0);
    f.against(alone(f, ["CLN-MED-1200", "CLN-MED-1800"]), f.faces().slice(1, 3), { max: 2, each: 1, gap: 250 });
    f.against({ w: 600, d: 600, bits: [[["CHR-TSK"], 300, 300]] }, f.faces(), { max: 1, gap: 50 });
  },
  bedroom(f, b) {
    const bed = f.piece(Math.min(f.W, f.V) > 3_500 ? "BED-KG-1900" : "BED-QN", "BED-QN");
    if (bed) {
      const w = bed.w + 1_100;
      if (!f.against({ w, d: bed.d + 500, bits: [[bed.code, w / 2, bed.d / 2], ["BDR-SID", 275, 220], ["BDR-SID", w - 275, 220]] }, f.faces().slice(0, 3), { max: 1, middle: true })) f.against({ w: bed.w, d: bed.d + 300, bits: [[bed.code, bed.w / 2, bed.d / 2]] }, f.faces().slice(0, 3), { max: 1 });
      const o = f.out.find((x) => x.p.code === bed.code);
      if (o) {
        const [rx, rz] = spin(o.x, o.z, o.turn, 0, 450);
        f.add([["DEC-RUG-3000", rx, rz, o.turn]]);
        const lamp = (u: number): Bit => { const [x, z] = spin(o.x, o.z, o.turn, u, 220 - bed.d / 2); return ["LGT-DOM-400", x, z]; };
        f.add([lamp(-bed.w / 2 - 275), lamp(bed.w / 2 + 275)]);
      }
    }
    if (!f.against(alone(f, b.kind === "hotel" ? ["HTL-WRD-1500x2400"] : ["BDR-WRD-2000", "BDR-WRD-1500"], 600), f.faces(), { max: 1 })) f.against(alone(f, ["BDR-WRD-1000", "BDR-WRD-1500"], 550), f.faces(), { max: 1 });
    f.against({ w: 1_100, d: 1_150, bits: [[["HTL-DSK-1000", "KID-DSK-1000"], 550, 275], [DINER, 550, 750, 180]] }, f.faces(), { max: 1, gap: 100 });
  },
  majlis(f) {
    majlis(f, f.faces());
  },
  homekitchen(f) {
    const [back, left, right] = f.faces();
    if (!f.against(rowOf(f, [["KIT-BAS-600"], ["KIT-DRW-900"], ["KIT-BAS-900"], ...(f.W > 3_900 ? [["KIT-BAS-900"]] : [])], 800), [back, left, right], { max: 1 })) f.against(rowOf(f, [["KIT-DRW-900"], ["KIT-BAS-600"]], 600), [back, left, right], { max: 1 });
    const cook = f.out.find((o) => o.p.code === "KIT-DRW-900");
    if (cook) f.add([["APL-HOB-780", cook.x, cook.z, cook.turn, 870], ["APL-HOD-900", ...spin(cook.x, cook.z, cook.turn, 0, -50), cook.turn, 1_750]]);
    f.against(rowOf(f, [["APL-FRG-700x1900"], ["KIT-TAL"]], 600), [left, right, back], { max: 1 });
    f.fill({ w: 1_800, d: 1_500, bits: [["KIT-ISL-1800", 900, 450], [["CAF-650"], 450, 1_200, 180], [["CAF-650"], 1_350, 1_200, 180]] }, { gap: 950, edge: 900, max: 1 });
  },
  study(f) {
    f.against({ w: 1_600, d: 1_500, bits: [[["EXE-MGR-1400", "WKS-1-1400"], 800, 400], [["CHR-TSK"], 800, 1_100, 180]] }, f.faces().slice(0, 3), { max: 1, middle: true });
    f.against(alone(f, ["STO-SHL-1400", "STO-SHL-900"]), f.faces(), { max: 1 });
    f.against(alone(f, ["ARM-LNG", "ARM-TUB"]), f.faces(), { max: 1, gap: 100 });
  },
  playroom(f) {
    f.against(alone(f, ["EDU-CUB-1500", "EDU-CUB-1200"], 700), f.faces().slice(1), { max: 1 });
    f.against(alone(f, ["KID-TOY-1600x800", "KID-TOY-1200x800"], 400), f.faces(), { max: 2, each: 1, gap: 100 });
    f.put(alone(f, ["EDU-MAT-3000", "DEC-RUG-3000"]), 300, 700, 0, 0);
    f.fill(round(f, ["EDU-NUR-1000", "EDU-NUR-1200"], ["EDU-CHR"], 5), { gap: 450, edge: 350, max: 3, from: 1_200 });
    f.against(alone(f, ["EDU-LIB-1200x1200"], 300), f.faces(), { max: 1, gap: 100 });
  },
  nap(f) {
    f.fill(alone(f, ["EDU-NAP"]), { gap: 450, edge: 250, max: 16 });
  },
  lab(f) {
    f.add([["EDU-WBD-2400x1200", f.W / 2, 25]]);
    f.put({ w: 1_400, d: 1_200, bits: [[["CHR-TSK"], 700, 300, 0], [["EDU-TCH-1400"], 700, 850]] }, 500, 350, 0, 0);
    f.against(alone(f, ["EDU-LAB-1800", "EDU-LAB-1500"], 600), f.faces().slice(1), { max: 3 });
    f.fill({ w: 1_800, d: 1_270, bits: [[["EDU-LAB-1800"], 900, 375], [["CAF-LOW", "CAF-650"], 450, 1_010, 180], [["CAF-LOW", "CAF-650"], 1_350, 1_010, 180]] }, { gap: 550, edge: 500, max: 12, from: 2_200 });
  },
  computers(f) {
    f.add([["APL-TVS-1670", f.W / 2, 30], ["LGT-LIN-1800", f.W / 2, f.V / 2]]);
    f.put({ w: 1_400, d: 1_200, bits: [[["CHR-TSK"], 700, 300, 0], [["EDU-TCH-1400"], 700, 850]] }, 500, 350, 0, 0);
    f.fill({ w: 2_400, d: 1_350, bits: [["EDU-CMP-1200", 600, 350], ["EDU-CMP-1200", 1_800, 350], [["CHR-TSN", "CHR-TSK"], 600, 1_000, 180], [["CHR-TSN", "CHR-TSK"], 1_800, 1_000, 180]] }, { gap: 350, edge: 500, max: 12, from: 2_100 });
  },
  lecture(f) {
    f.add([["EDU-WBD-3000x1200", f.W / 2, 25]]);
    f.put(alone(f, ["EDU-LCT"]), Math.max(300, f.W / 2 - 2_200), 900, 0, 0);
    f.fill({ w: 2_400, d: 700, bits: [0, 1, 2, 3].map((n): Bit => [["EDU-AUD", "CHR-TAB"], 300 + n * 600, 350, 180]) }, { gap: 420, edge: 700, max: 28, from: 2_400 });
  },
  nurse(f) {
    f.against({ w: 1_500, d: 2_000, bits: [[["CHR-TSK"], 750, 420], [["EXE-MGR-1400"], 750, 1_100], [["CHR-VIS", "CHR-STK"], 750, 1_720, 180]] }, f.faces().slice(0, 3), { max: 1 });
    f.against(alone(f, ["CLN-CCH-650"], 400), f.faces(), { max: 1 });
    f.against(alone(f, ["CLN-MED-1200"], 500), f.faces(), { max: 1 });
  },
  classroom(f, b) {
    f.add([["EDU-WBD-3000x1200", f.W / 2, 25], ["LGT-LIN-1800", f.W / 3, f.V / 2], ["LGT-LIN-1800", (f.W * 2) / 3, f.V / 2]]);
    f.put({ w: 1_400, d: 1_200, bits: [[["CHR-TSK"], 700, 300, 0], [["EDU-TCH-1400"], 700, 850]] }, 500, 350, 0, 0);
    f.against(alone(f, ["EDU-LIB-1800x1200", "KID-TOY-1200x800"]), f.faces().slice(1), { max: 2, each: 1 });
    if (b.style === "groups") f.fill(round(f, ["EDU-NUR-1000", "EDU-NUR-1200"], ["EDU-CHR"], 5), { gap: 650, edge: 450, max: 8, from: 2_250 });
    else f.fill({ w: 1_200, d: 900, bits: [[["EDU-DS2-1200"], 600, 250], [["EDU-CHR"], 300, 680, 180], [["EDU-CHR"], 900, 680, 180]] }, { gap: 380, edge: 450, max: 18, from: 2_000 });
  },
  prayer(f) {
    f.add([[f.W > 5_200 && f.V > 3_200 ? "PRY-CPT-4800" : f.W > 3_800 ? "PRY-CPT-3600" : "PRY-CPT-2400", f.W / 2, f.V / 2 - 200]]);
    f.against(alone(f, ["PRY-SHL-1200x1200", "PRY-SHL-800x1200"]), f.faces().slice(1, 3), { max: 1 });
    f.against(alone(f, ["PRY-SHO-900x900", "PRY-SHO-1200x900"]), [f.faces()[3]], { max: 1 });
  },
  washroom(f, b) {
    const home = b.kind === "home" || b.kind === "hotel";
    if (home) f.against(alone(f, ["BTH-SCR-900", "BTH-SCR-800"]), f.faces().slice(0, 3), { max: 1 });
    f.against({ w: 800, d: 1_050, bits: [["BTH-WHC", 400, 265]] }, f.faces().slice(0, 3), { max: home ? 1 : Math.max(1, Math.floor(f.W / 1_700)) });
    const van = f.W > 2_300 ? ["BTH-VAN-1200", "BTH-VAN-800"] : ["BTH-VAN-800"];
    f.against(alone(f, van, 500), f.faces().slice(0, 3), { max: 1 });
    const v = f.out.find((o) => o.p.shape === "vanity");
    if (v) f.add([["BTH-MRD-800", ...spin(v.x, v.z, v.turn, 0, 25 - v.p.d / 2), v.turn, 1_150]]);
    if (home && f.W * f.V > 6e6) f.against(alone(f, ["BTH-TUB-1700", "BTH-TUB-1500"]), f.faces().slice(0, 3), { max: 1 });
  },
  store(f) {
    if (!f.against(alone(f, ["STO-SHL-1400"], 500), f.faces().slice(0, 3), { max: 6 })) f.against(alone(f, ["STO-SHL-900"], 400), f.faces().slice(0, 3), { max: 4 });
  },
};

/** Seats along the walls and an open middle. */
function majlis(f: Floor, walls: Face[]) {
  for (const w of walls.filter((x) => x.turn !== 180)) {
    for (const code of ["MAJ-STR-4000", "MAJ-STR-3200", "MAJ-STR-2400"])
      f.against(alone(f, [code], 350), [w], { middle: true, max: 2 });
  }
  const [cx, cz] = [f.W / 2, walls.length > 4 ? f.V * 0.6 : f.V / 2 + 200];
  f.add([[f.W > 5_500 ? "DEC-RUG-4000" : "DEC-RUG-3000", cx, cz], ["LGT-CHN-1200", cx, cz]]);
  const t = f.piece("COF-REC-1300", "COF-RND-1000");
  if (t) f.put({ w: t.w, d: t.d, bits: [[t.code, t.w / 2, t.d / 2]] }, cx - t.w / 2, cz - t.d / 2, 0, 200);
}
const lounge = (f: Floor, curved: boolean): Group => ({ w: 3_600, d: 2_900, bits: [["DEC-RUG-3000", 1_800, 1_600], [["SOF-2"], 1_800, 450], [curved ? ["COF-RND-1000", "COF-RND-800"] : ["COF-REC-1100", "COF-RND-800"], 1_800, 1_500], [["ARM-TUB"], 450, 1_600, 90], [["ARM-TUB"], 3_150, 1_600, -90], [["ARM-TUB"], 1_300, 2_500, 180], [["ARM-TUB"], 2_300, 2_500, 180]] });
const welcome = (f: Floor, curved: boolean): Group => {
  const c = curved ? f.piece("REC-CUR-2400", "REC-STR-2400") : f.piece("REC-STR-2400", "REC-STR-2000");
  return c ? { w: c.w, d: c.d + 1_800, bits: [[["CHR-TSK", "CHR-ERG"], c.w / 2 - 350, 480], [c.code, c.w / 2, 900 + c.d / 2]] } : { w: 1, d: 1, bits: [] };
};

const MAIN: Record<SpaceKind, (f: Floor, b: Brief, walls: Face[]) => void> = {
  restaurant(f, b, walls) {
    const open = walls.filter((w) => w.turn !== 180);
    const back = walls.filter((w) => w.turn === 0);
    const four = b.curved ? round(f, ["CAF-RND-900"], DINER, 4) : dining(f, ["CAF-STN-1200x800", "CAF-STN-1200x700"], DINER, 2);
    const two = dining(f, ["CAF-SQ", "CAF-RND-700"], DINER, 1);
    const booth = (w: number, code: string): Group => ({ w: w + 100, d: 1_950, bits: [[code, w / 2 + 50, 330], ...Array.from({ length: Math.max(1, Math.floor(w / 1_000)) }, (_, n, k = Math.max(1, Math.floor(w / 1_000))): Bit[] => { const u = 50 + ((n + 0.5) * w) / k; return [[["CAF-SQ"], u, 960], [DINER, u, 1_580, 180]]; }).flat()] });
    const soft = b.curved ? booth(2_600, "CAF-CRV-2600") : booth(3_000, "CAF-BNQ-3000");
    const small = b.curved ? booth(2_000, "CAF-CRV-2000") : booth(1_800, "CAF-BNQ-1800");
    const counter = (code: string[], front: number): Group => { const p = f.piece(...code); return p ? { w: p.w, d: 850 + p.d + front, bits: [[p.code, p.w / 2, 850 + p.d / 2], ...[-1, 0, 1].map((n): Bit => ["LGT-DOM-400", p.w / 2 + n * (p.w / 3.2), 850 + p.d / 2])] } : { w: 1, d: 1, bits: [] }; };
    if (b.style === "cafe" || b.style === "quick") {
      f.against(counter(["CAF-CNT-3000", "CAF-CNT-2000"], 900), [...back, ...open], { max: 1, middle: true });
      f.against(alone(f, ["CAF-DSP-1800", "CAF-DSP-1500"], 600), back, { max: b.style === "cafe" ? 2 : 1, gap: 100, off: 0 });
    } else f.against(alone(f, ["CAF-WTR-1200x950", "CAF-WTR-1000x950"], 400), back, { max: 1 });
    const [gx] = [b.entrance === "left" ? 2_600 : b.entrance === "right" ? f.W - 3_200 : f.W / 2 + 1_150];
    f.put(alone(f, ["CAF-HST"]), gx, f.V - 1_500, 0, 100);
    if (b.style === "lounge") {
      const seat = (n: number): Group => ({ w: 2_400, d: 2_300, bits: [[n % 2 ? ["SOF-LOB-1500", "SOF-2"] : ["SOF-2"], 1_200, 450], [["COF-RND-800"], 1_200, 1_350], [["ARM-TUB"], 420, 1_800, 135], [["ARM-TUB"], 1_980, 1_800, -135], ["LGT-DOM-400", 1_200, 1_350]] });
      f.against(seat(0), open, { gap: 500 });
      f.fill(seat(1), { gap: 1_000, edge: 700 });
      f.fill(two, { gap: 800, edge: 500 });
      return;
    }
    if (b.style === "quick") {
      f.fill({ w: 2_400, d: 1_800, bits: [[["CAF-COM-2400", "CAF-COM-2000"], 1_200, 900], ...[400, 933, 1_467, 2_000].flatMap((u): Bit[] => [[["CAF-STL"], u, 270], [["CAF-STL"], u, 1_530, 180]])] }, { gap: 1_000, edge: 900, max: 2, from: f.V * 0.45 });
      f.fill(two, { gap: 650, edge: 350 });
    } else if (b.style === "cafe") {
      f.against(small, open.filter((w) => w.turn !== 0), { gap: 150 });
      f.fill(lounge(f, b.curved), { gap: 900, edge: 700, max: f.W * f.V > 6e7 ? 1 : 0, from: f.V * 0.4 });
      f.fill(two, { gap: 750, edge: 450 });
    } else {
      f.against(soft, open, { gap: 150 });
      f.against(small, open, { gap: 150 });
      f.fill(four, { gap: 900, edge: 600 });
      f.fill(two, { gap: 750, edge: 500 });
    }
  },
  office(f, b, walls) {
    const roomy = f.W * f.V > 5.5e7;
    if (roomy) {
      if (!f.against(welcome(f, b.curved), walls.filter((w) => (b.entrance === "left" ? w.turn === 90 : w.turn === -90)).slice(-1), { max: 1, gap: 300 })) f.against(welcome(f, b.curved), walls.filter((w) => w.turn !== 180), { max: 1, gap: 300 });
      f.against({ w: 1_700, d: 1_700, bits: [[["SOF-2"], 850, 450], [["COF-RND-800"], 850, 1_300]] }, [walls.at(-1)!], { max: 1, gap: 500 });
    }
    if (b.style === "lounge") {
      f.fill(lounge(f, b.curved), { gap: 1_000, edge: 700, max: 1 });
      f.against(alone(f, ["ACO-SOF-1600", "ACO-TWO"], 800), walls.filter((w) => w.turn !== 180), { max: 2, each: 1 });
    }
    f.against(alone(f, ["STO-LOW-1200", "STO-SLD-1000x1100"]), walls.filter((w) => w.turn !== 180), { max: 4, each: 2 });
    const bench = (code: string, side: number): Group => { const p = f.piece(code); return p ? { w: p.w, d: p.d + 1_500, bits: [[p.code, p.w / 2, p.d / 2 + 750], ["LGT-LIN-1800", p.w / 2, p.d / 2 + 750], ...Array.from({ length: side }, (_, n): Bit[] => { const u = ((n + 0.5) * p.w) / side; return [[["CHR-TSK", "CHR-ERG"], u, 420, 0], [["CHR-TSK", "CHR-ERG"], u, p.d + 1_080, 180]]; }).flat()] } : { w: 1, d: 1, bits: [] }; };
    if (b.style === "desks") f.fill({ w: 1_400, d: 1_550, bits: [[["CHR-TSK", "CHR-ERG"], 700, 380, 0], [["WKS-1-1400", "WKS-1-1200"], 700, 1_000]] }, { gap: 800, edge: 700 });
    else {
      f.fill(bench("WKS-6-4200", 3), { gap: 850, edge: 700, max: f.W > 12_000 ? 6 : 0 });
      f.fill(bench("WKS-4-2800", 2), { gap: 850, edge: 600 });
      f.fill(bench("WKS-2-1400", 1), { gap: 800, edge: 600 });
    }
  },
  shop(f, b, walls) {
    const sides = walls.filter((w) => w.turn !== 180);
    const cash = f.piece(b.style === "shelves" ? "RET-CHK-1800" : "RET-CSH", "RET-CSH");
    const pay: Group = cash ? { w: cash.w, d: cash.d + 850, bits: [[cash.code, cash.w / 2, 850 + cash.d / 2], [["CHR-DRF", "CHR-TSK"], cash.w / 2, 400]] } : { w: 1, d: 1, bits: [] };
    if (!f.against(pay, sides.filter((w) => (b.entrance === "left" ? w.turn === 90 : w.turn === -90)).slice(-1), { max: b.style === "shelves" && f.W > 9_000 ? 2 : 1, gap: 300 })) f.against(pay, sides, { max: 1, gap: 300 });
    for (const code of ["RET-WAL-2400", "RET-WAL-1800", "RET-WAL-1200"]) f.against(alone(f, [code], b.style === "shelves" ? 0 : 200), sides);
    if (b.style === "shelves") f.fill({ w: 2_000, d: 800, bits: [["RET-GND-2000x1400", 1_000, 400]] }, { gap: 1_150, edge: 1_550 });
    else if (b.style === "showroom") {
      f.fill({ w: 3_600, d: 600, bits: [[["RET-JWL-1800"], 900, 300], [["RET-JWL-1800"], 2_700, 300]] }, { gap: 1_300, edge: 1_800, max: 4 });
      f.fill(alone(f, ["RET-JWL-1000"]), { gap: 1_100, edge: 1_500, max: 4 });
    } else {
      f.fill({ w: 1_800, d: 900, bits: [["RET-TBL-1800", 900, 450], ["LGT-DOM-400", 450, 450], ["LGT-DOM-400", 1_350, 450]] }, { gap: 1_300, edge: 1_500, max: 6 });
      f.fill(alone(f, ["RET-RAL-1500", "RET-RAL-1200"]), { gap: 1_000, edge: 1_300, max: 8 });
    }
  },
  clinic(f, b, walls) {
    const sides = walls.filter((w) => w.turn !== 180);
    f.against(welcome(f, b.curved), [...walls.filter((w) => (b.entrance === "left" ? w.turn === -90 : w.turn === 90)), ...sides], { max: 1, middle: true, gap: 300 });
    if (b.style === "salon") {
      f.against({ w: 1_300, d: 1_700, bits: [["CLN-STN-900", 650, 200], [["CLN-STY", "CLN-BRB"], 650, 1_050, 180]] }, sides, { max: 12 });
      f.fill(alone(f, ["CLN-SHM"]), { gap: 500, edge: 600, max: 3 });
      f.fill({ w: 1_100, d: 1_350, bits: [["CLN-MNC-1100", 550, 680], [["CHR-TSK"], 550, 250], [VISITOR, 550, 1_150, 180]] }, { gap: 800, edge: 600, max: 4 });
    } else if (b.style === "spa") {
      f.fill(lounge(f, b.curved), { gap: 700, edge: 350, max: 3 });
      f.against(alone(f, ["CLN-SOF-1900", "CLN-SOF-1400"], 600), sides, { max: 3, each: 1, gap: 300 });
    }
    else {
      f.against(alone(f, ["CHR-LNK-2400", "CHR-LNK-1800"], 700), walls, { max: 4, each: 2 });
      f.fill({ w: 2_400, d: 1_900, bits: [["CHR-LNK-2400", 1_200, 325], ["CHR-LNK-2400", 1_200, 1_575, 180]] }, { gap: 1_100, edge: 800, max: 2 });
    }
    f.against(alone(f, PLANT), walls, { max: 3, each: 1 });
  },
  home(f, b, walls) {
    const sides = walls.filter((w) => w.turn !== 180);
    const sofa = b.style === "compact" ? "SOF-2" : b.style === "family" ? "SOF-3-2500" : "SOF-3-2200";
    const tv = f.piece(b.style === "compact" ? "TVU-FLT-2100" : "TVW-FLT-3600", "TVU-FLT-2100");
    const s = f.piece(sofa, "SOF-2");
    if (tv && s) {
      const [w, d] = [Math.max(tv.w, 3_400), b.style === "compact" ? 3_300 : 4_300];
      f.against({ w, d, bits: [[tv.code, w / 2, tv.d / 2], ...(b.style === "compact" ? ([["APL-TVS-1450", w / 2, 30]] as Bit[]) : []), ["DEC-RUG-3000", w / 2, d - 1_600], [b.curved ? ["COF-RND-1000"] : ["COF-REC-1300", "COF-RND-1000"], w / 2, d - 1_700], [s.code, w / 2, d - s.d / 2, 180], ...(b.style === "compact" ? [] : ([[["ARM-LNG", "ARM-TUB"], 480, d - 1_900, 90]] as Bit[]))] }, [...sides].sort((p, q) => q.len - p.len), { max: 1, middle: true, gap: 300 });
    }
    if (b.style === "formal" || f.W * f.V > 1.9e8) f.fill(lounge(f, b.curved), { gap: 700, edge: 400, max: 1 });
    const table = b.curved ? round(f, ["DIN-RND-1500", "DIN-RND-1200"], DINER, 6) : dining(f, b.style === "compact" ? ["DIN-REC-1600"] : ["DIN-REC-2400", "DIN-REC-2000"], DINER, b.style === "compact" ? 2 : 3);
    const lamp: Group = { ...table, bits: [...table.bits, ["LGT-DOM-600", table.w / 2, table.d / 2]] };
    if (!f.fill(lamp, { gap: 600, edge: 400, max: 1 })) f.fill(dining(f, ["DIN-REC-1600"], DINER, 2), { gap: 400, edge: 250, max: 1 });
    f.against(alone(f, ["SID-FLU-1800", "SID-FLU-1500"]), sides, { max: 1, gap: 200 });
    f.against(alone(f, PLANT), walls, { max: 2, each: 1, gap: 100 });
  },
  hotel(f, b, walls) {
    const sides = walls.filter((w) => w.turn !== 180);
    if (b.style === "suite") {
      MAIN.home(f, { ...b, style: "family" }, walls);
      f.against(rowOf(f, [["HTL-MIN-1000x900"]]), sides, { max: 1 });
      return;
    }
    FURNISH.bedroom(f, b);
    f.against({ w: 1_300, d: 1_300, bits: [["HTL-DSK-1200", 650, 275], ["HTL-CHR", 650, 900, 180]] }, sides, { max: 1 });
    f.against(rowOf(f, [["HTL-MIN-1000x900"], ["HTL-LUG-1000"]], 300), sides, { max: 1 });
    f.fill({ w: 1_900, d: 900, bits: [["ARM-TUB", 400, 450, 90], ["COF-SID", 950, 450], ["ARM-TUB", 1_500, 450, -90]] }, { gap: 300, edge: 200, max: 1 });
  },
  nursery(f, b, walls) {
    const sides = walls.filter((w) => w.turn !== 180);
    f.against(welcome(f, true), sides, { max: 1, middle: true });
    f.against(alone(f, ["EDU-CUB-1500", "EDU-CUB-1200"], 700), sides, { max: 4, gap: 50 });
    f.against(alone(f, ["EDU-LIB-1200x1200"], 500), sides, { max: 2 });
    if (b.style === "play") f.fill({ w: 3_000, d: 2_000, bits: [[["EDU-MAT-3000", "DEC-RUG-3000"], 1_500, 1_000], ["KID-PUF-450", 700, 700], ["KID-PUF-350", 1_700, 1_300], ["KID-PUF-450", 2_300, 650]] }, { gap: 1_200, edge: 900, max: 3 });
    f.fill(round(f, ["EDU-NUR-1000", "EDU-NUR-1200"], ["EDU-CHR"], 5), { gap: 1_100, edge: 900, max: b.style === "play" ? 2 : 6 });
    f.against(alone(f, PLANT), walls, { max: 3, each: 1 });
  },
  college(f, b, walls) {
    const sides = walls.filter((w) => w.turn !== 180);
    f.against(welcome(f, true), sides, { max: 1, middle: true });
    f.against(alone(f, ["EDU-LIB-1200x1800", "EDU-LIB-1200x1500"], 600), sides, { max: 5 });
    if (b.style === "lounge") f.fill({ w: 2_400, d: 2_100, bits: [["ARM-TUB", 500, 450], ["ARM-TUB", 1_900, 450], ["COF-RND-800", 1_200, 1_050], ["ARM-TUB", 500, 1_650, 180], ["ARM-TUB", 1_900, 1_650, 180]] }, { gap: 1_100, edge: 800, max: 3 });
    f.fill(dining(f, ["DIN-REC-1600", "DIN-REC-2000"], ["CHR-STK", "CHR-VIS"], 2), { gap: 900, edge: 700, max: 6 });
    f.against(alone(f, PLANT), walls, { max: 3, each: 1 });
  },
  school(f, _b, walls) {
    const sides = walls.filter((w) => w.turn !== 180);
    f.against(welcome(f, true), sides, { max: 1, middle: true });
    f.against(alone(f, ["EDU-LIB-1800x1500", "EDU-LIB-1200x1500"], 500), sides, { max: 4 });
    f.fill(round(f, ["EDU-NUR-1200", "EDU-NUR-1000"], ["EDU-CHR"], 5), { gap: 1_100, edge: 900, max: 6 });
    f.against(alone(f, PLANT), walls, { max: 3, each: 1 });
  },
  community(f, b, walls) {
    if (b.style === "hall") f.fill(round(f, ["HTL-BNQ-1800", "HTL-BNQ-1500"], ["HTL-BCH", ...DINER], 10), { gap: 900, edge: 500, max: 20 });
    else majlis(f, walls);
    f.against(alone(f, PLANT), walls, { max: 4, each: 1 });
  },
};

// Putting it together ----------------------------------------------------------------

/** Enough for a large hall and still quick to draw on a phone. */
const MOST = 420;
const arc = (cx: number, cz: number, r: number, from: number, to: number, steps = 8): [number, number][] => Array.from({ length: steps + 1 }, (_, n) => { const a = from + ((to - from) * n) / steps; return [Math.round(cx + r * Math.cos(a)), Math.round(cz + r * Math.sin(a))]; });

export type Plan = { data: RoomData; missing: RoomKind[] };
export function planSpace(b: Brief, pieces: Piece[]): Plan {
  const byCode = new Map(pieces.map((p) => [p.code, p]));
  const find = (codes: string | string[]) => (typeof codes === "string" ? byCode.get(codes) : codes.map((c) => byCode.get(c)).find(Boolean));
  const s = spaceInfo(b.kind);
  const room = { w: b.w, d: b.d, h: b.h, ...(b.cut && { cut: b.cut }) };
  const split = divide(b);
  const { back, left, right, leftEnd, rightEnd, backEnd } = split;
  const out: Out[] = [];
  const zones: Zone[] = [];
  const seen: Counts = {};

  const main = new Floor(b.w, b.d, find, (x, z) => insideRoom(room, x, z));
  const partitions: Partition[] = [];
  const wall = (kind: Partition["kind"], path: [number, number][], door = false) => {
    if (path.length < 2 || path.every(([x, z]) => Math.hypot(x - path[0][0], z - path[0][1]) < 30)) return;
    const h = b.h;
    const p = door ? find(["DOR-FLS-900x2100", "DOR-PNL-900x2100"]) : kind === "solid" ? find(h > 2_700 ? ["RPT-GYP-3600x3000", "RPT-GYP-2400x3000"] : ["RPT-GYP-3600x2700"]) : kind === "glass" ? find(h > 2_700 ? ["RPT-BLK-3000x3000", "RPT-FRM-3000x3000"] : ["RPT-BLK-3000x2700"]) : find(["RPT-MSH-2400x2700"]);
    partitions.push({ id: `w${partitions.length + 1}`, kind, door, path, productId: p?.id ?? null, name: p?.name ?? "Partition", piece: { w: p?.w ?? 1_000, h: p?.h ?? h } });
  };
  const type = (r: Placed) => (NEEDS[r.kind].shut ? "solid" : b.dividers);
  const bend = b.curved ? 700 : 0;
  // Seating runs along these walls, so only their corners are rounded.
  const bows = bend > 0 && b.kind !== "community";
  for (const r of split.rooms) {
    seen[r.kind] = (seen[r.kind] ?? 0) + 1;
    const label = r.kind === "washroom" && (b.kind === "home" || b.kind === "hotel") ? "Bathroom" : ROOMS[r.kind].label;
    const total = split.rooms.filter((x) => x.kind === r.kind).length;
    zones.push({ name: total > 1 ? `${label} ${seen[r.kind]}` : label, kind: r.kind, x: r.x0, z: r.z0, w: r.x1 - r.x0, d: r.z1 - r.z0 });
    const [W, V] = r.turn === 0 ? [r.x1 - r.x0, r.z1 - r.z0] : [r.z1 - r.z0, r.x1 - r.x0];
    // The free floor starts at the face of the walls.
    const t = WALL / 2 + 20;
    const f = new Floor(W - 2 * t, V - 2 * t, find);
    const door = (r.turn === 0 ? r.door - r.x0 : r.turn === 90 ? r.z1 - r.door : r.door - r.z0) - t;
    f.block({ x0: door - DOOR / 2 - 60, x1: door + DOOR / 2 + 60, z0: f.V - Math.min(950, f.V * 0.45), z1: f.V });
    FURNISH[r.kind](f, b);
    const origin = r.turn === 0 ? [r.x0, r.z0] : r.turn === 90 ? [r.x0, r.z1] : [r.x1, r.z0];
    for (const o of f.out) {
      const [x, z] = spin(origin[0], origin[1], r.turn, o.x + t, o.z + t);
      out.push({ ...o, x, z, turn: o.turn + r.turn });
    }
    // The wall that faces the main space, with its door. Long pieces bow out when the client likes curves.
    const at = (u: number, v: number): [number, number] => (r.turn === 0 ? [u, back + v] : r.turn === 90 ? [left + v, u] : [b.w - right - v, u]);
    const [from, to] = r.turn === 0 ? [r.x0, r.x1] : [r.z0, r.z1];
    const [a, z] = r.turn === 0 ? [Math.max(from, left), Math.min(to, b.w - right)] : [from, to];
    const line = (p: number, q: number) => {
      const len = q - p;
      if (!bows || len < 1_800) return [at(p, 0), at(q, 0)];
      const sag = Math.min(420, len * 0.13);
      const [m0, m1] = r.turn === 0 ? [at(p, 0), at(q, sag)] : [at(p, 0), at(q, sag)];
      main.block({ x0: Math.min(m0[0], m1[0]), x1: Math.max(m0[0], m1[0]), z0: Math.min(m0[1], m1[1]), z1: Math.max(m0[1], m1[1]) });
      return Array.from({ length: 13 }, (_, n) => { const k = n / 12; return at(p + len * k, Math.sin(Math.PI * k) * sag); });
    };
    const round = (v: [number, number][]) => v.map(([p, q]): [number, number] => [Math.round(p), Math.round(q)]);
    if (a > from) wall("solid", [at(from, 0), at(a, 0)]);
    wall(type(r), round([at(a, 0), at(r.door - DOOR / 2, 0)]));
    wall(type(r), [at(r.door - DOOR / 2, 0), at(r.door + DOOR / 2, 0)], true);
    const last = r.turn !== 0 && Math.abs(to - (r.turn === 90 ? leftEnd : rightEnd)) < 2 && to < b.d - 50;
    const corner = last && bend ? Math.min(bend, (r.turn === 90 ? left : right) / 2, to - r.door - DOOR / 2) : 0;
    wall(type(r), round(line(r.door + DOOR / 2, z - corner)));
    if (last) {
      const [edge, out0] = r.turn === 90 ? [0, left] : [b.w, b.w - right];
      const dir = r.turn === 90 ? 1 : -1;
      const c = corner ? arc(out0 - dir * corner, to - corner, corner, dir > 0 ? 0 : Math.PI, Math.PI / 2) : [[out0, to] as [number, number]];
      wall(type(r), [...c, [edge, to]]);
    }
    if (z < to) wall("solid", [at(z, 0), at(to, 0)]);
    // The wall to the next room.
    const next = split.rooms.find((n) => n.turn === r.turn && n !== r && Math.abs((r.turn === 0 ? n.x0 : n.z0) - to) < 3);
    if (next) wall(type(r) === "solid" || type(next) === "solid" ? "solid" : type(r), r.turn === 0 ? [[to, 0], [to, back]] : r.turn === 90 ? [[0, to], [left, to]] : [[b.w - right, to], [b.w, to]]);
    else if (r.turn === 0 && to < b.w - 50) wall(type(r), [[to, 0], [to, back]]);
    // Nobody can stand furniture in front of a door.
    const [d0, d1] = [at(r.door - DOOR / 2 - 100, 0), at(r.door + DOOR / 2 + 100, 1_100)];
    main.block({ x0: Math.min(d0[0], d1[0]), x1: Math.max(d0[0], d1[0]), z0: Math.min(d0[1], d1[1]), z1: Math.max(d0[1], d1[1]) });
  }

  if (back) main.block({ x0: 0, x1: backEnd, z0: 0, z1: back + WALL / 2 });
  if (left) main.block({ x0: 0, x1: left + WALL / 2, z0: back, z1: leftEnd + WALL / 2 });
  if (right) main.block({ x0: b.w - right - WALL / 2, x1: b.w, z0: back, z1: rightEnd + WALL / 2 });
  const door = b.entrance === "middle" ? (b.cut ? (b.cut.side === "left" ? (b.w + b.cut.w) / 2 : (b.w - b.cut.w) / 2) : b.w / 2) : b.entrance === "left" ? (b.cut?.side === "left" ? b.cut.w : 0) + 1_200 : b.w - (b.cut?.side === "right" ? b.cut.w : 0) - 1_200;
  main.block({ x0: door - 900, x1: door + 900, z0: b.d - Math.min(1_800, b.d * 0.3), z1: b.d });

  const [t, floorBack] = [WALL / 2 + 10, back ? back + WALL / 2 + 10 : 0];
  const sideEnd = (side: "left" | "right") => (b.cut?.side === side ? b.d - b.cut.d : b.d);
  const faces: Face[] = [
    { x: back ? left + (left ? t : 0) : 0, z: floorBack, len: (back ? Math.min(backEnd, b.w - right) : b.w) - (back ? left : 0), turn: 0 },
    ...(back && backEnd < b.w - 50 ? [{ x: backEnd + t, z: 0, len: b.w - backEnd - t, turn: 0 as const }] : []),
    ...(left ? [{ x: left + t, z: leftEnd, len: leftEnd - back, turn: 90 as const }] : []), { x: 0, z: sideEnd("left"), len: sideEnd("left") - (left ? leftEnd + t : floorBack), turn: 90 },
    ...(right ? [{ x: b.w - right - t, z: back, len: rightEnd - back, turn: -90 as const }] : []), { x: b.w, z: right ? rightEnd + t : floorBack, len: sideEnd("right") - (right ? rightEnd + t : floorBack), turn: -90 },
    { x: b.w - (b.cut?.side === "right" ? b.cut.w : 0), z: b.d, len: b.w - (b.cut?.w ?? 0), turn: 180 },
  ];
  MAIN[b.kind](main, b, faces.filter((f) => f.len > 400));
  main.against(alone(main, PLANT), faces.filter((f) => f.len > 400), { max: 2, each: 1, gap: 200 });
  main.add([["FIR-EXT", door, b.d - 30, 180], ["FIR-DCP-6", door + 1_000, b.d - 130, 180]]);
  out.push(...main.out);
  zones.push({ name: s.styles[b.style] && b.kind === "hotel" && b.style === "suite" ? "Lounge" : s.main, kind: "main", x: left, z: back, w: b.w - left - right, d: b.d - back });
  for (const z of zones) {
    const p = find("FIR-SMK");
    if (p) for (let n = 0, k = Math.max(1, Math.ceil((z.w * z.d) / 6e7)); n < k; n++) out.push({ p, x: z.x + (z.w * (n + 0.5)) / k, z: z.z + z.d * 0.45, turn: 0 });
  }

  const items = out.slice(0, MOST).map((o, n): Item => {
    const hang = SHAPES[o.p.shape]?.hang;
    const y = o.y ?? (hang === "ceiling" ? Math.max(0, b.h - o.p.h) : hang === "wall" ? Math.max(0, Math.min(o.p.shape === "exit_sign" ? 2_300 : 1_500 - o.p.h / 2, b.h - o.p.h)) : 0);
    const turn = ((((Math.round(o.turn) + 180) % 360) + 360) % 360) - 180;
    return { id: `p${n + 1}`, productId: o.p.id, label: o.p.name.slice(0, 120), shape: o.p.shape, w: o.p.w, d: o.p.d, h: o.p.h, x: Math.round(Math.min(b.w, Math.max(0, o.x))), z: Math.round(Math.min(b.d, Math.max(0, o.z))), turn, y, finish: null };
  });
  return {
    missing: split.missing,
    data: { room, floor: null, walls: null, priceFinishes: true, carcass: null, worktop: null, sheet: { l: 2_800, w: 2_070, kerf: 4, trim: 10 }, units: [], items, partitions, zones, brief: b },
  };
}

// What the plan gives ------------------------------------------------------------------

/** People who can sit, by kind of piece. */
export const seatsOf = (i: Pick<Item, "shape" | "w" | "d">) =>
  ["chair", "tub_chair", "office_chair", "stool", "armchair", "salon_chair", "recliner"].includes(i.shape) ? 1 : ["banquette", "majlis", "bench"].includes(i.shape) ? Math.max(1, Math.floor(i.w / 600)) * (i.shape === "banquette" && i.d > 1_000 ? 2 : 1) : i.shape === "sofa" ? Math.max(1, Math.round((i.w - 300) / 700)) : 0;
export type Facts = { sqm: number; mainSqm: number; seats: number; perSeat: number | null; zones: { name: string; sqm: number; seats: number }[]; free: number };
export function planFacts(d: RoomData): Facts {
  const sqm = roomArea(d.room);
  const zones = d.zones ?? [];
  const inside = (z: Zone, i: Item) => i.x >= z.x && i.x <= z.x + z.w && i.z >= z.z && i.z <= z.z + z.d;
  const closed = zones.filter((z) => z.kind !== "main");
  const seats = (list: Item[]) => list.reduce((s, i) => s + seatsOf(i), 0);
  const rows = closed.map((z) => ({ name: z.name, sqm: (z.w * z.d) / 1e6, seats: seats(d.items.filter((i) => inside(z, i))) }));
  const main = zones.find((z) => z.kind === "main");
  const mainSqm = sqm - rows.reduce((s, z) => s + z.sqm, 0);
  const mainItems = d.items.filter((i) => !closed.some((z) => inside(z, i)));
  const all = seats(d.items);
  const stood = d.items.filter((i) => i.y < 100 && i.h > 50).reduce((s, i) => s + i.w * i.d, 0) / 1e6;
  return { sqm, mainSqm, seats: all, perSeat: all ? sqm / all : null, zones: [...(main ? [{ name: main.name, sqm: mainSqm, seats: seats(mainItems) }] : []), ...rows], free: Math.max(0, 1 - stood / sqm) };
}

/** Every catalogue code the planner may use. A test keeps this list complete. */
export const PLANNER_CODES = `
ACO-SOF-1600 ACO-TWO APL-FRG-600x1750 APL-FRG-700x1900 APL-GAS-900 APL-HOB-780 APL-HOD-900 APL-SBS APL-TVS-1450 APL-TVS-1670 ARM-LNG ARM-TUB BDR-SID BDR-WRD-1000 BDR-WRD-1500 BDR-WRD-2000
BED-KG-1900 BED-QN BTH-BSN-450 BTH-MRD-800 BTH-SCR-800 BTH-SCR-900 BTH-TUB-1500 BTH-TUB-1700 BTH-VAN-1200 BTH-VAN-800 BTH-WHC CAF-650 CAF-BNQ-1800 CAF-BNQ-3000 CAF-CNT-2000 CAF-CNT-3000
CAF-COM-2000 CAF-COM-2400 CAF-CRV-2000 CAF-CRV-2600 CAF-DSP-1500 CAF-DSP-1800 CAF-HST CAF-RND-700 CAF-RND-900 CAF-SQ CAF-STL CAF-STN-1200x700 CAF-STN-1200x800 CAF-WTR-1000x950
CAF-WTR-1200x950 CHR-CNF CHR-DRF CHR-ERG CHR-EXE CHR-LNK-1800 CHR-LNK-2400 CHR-MTG CHR-STK CHR-TSK CHR-VIS CLN-BRB CLN-CCH-650 CLN-CCH-750 CLN-DOC-1600 CLN-MED-1200 CLN-MED-1800 CLN-MNC-1100
CLN-SHM CLN-SOF-1400 CLN-SOF-1900 CLN-STN-900 CLN-STY COF-REC-1100 COF-REC-1300 COF-RND-1000 COF-RND-800 COF-SID DCH-CNE DCH-UPH DCH-WSH DEC-ART-1200 DEC-MIR DEC-RUG-3000 DEC-RUG-4000
DIN-REC-1600 DIN-REC-2000 DIN-REC-2400 DIN-RND-1200 DIN-RND-1500 DOR-FLS-900x2100 DOR-PNL-900x2100 EDU-CHR EDU-DS2-1200 EDU-CUB-1200 EDU-CUB-1500 EDU-MAT-3000 EDU-NAP EDU-LAB-1500 EDU-LAB-1800 EDU-CMP-1200 EDU-LCT EDU-AUD EDU-WBD-2400x1200 EDU-LIB-1200x1200 EDU-LIB-1200x1800 KID-TOY-1600x800 KID-PUF-350 KID-PUF-450 CHR-TAB CHR-TSN CLN-CCH-650 CLN-MED-1200 CAF-LOW COF-RND-800 APL-TVS-1670 EDU-LIB-1200x1500 EDU-LIB-1800x1200 EDU-LIB-1800x1500 EDU-NUR-1000
EDU-NUR-1200 EDU-TCH-1400 EDU-WBD-3000x1200 EXE-CRD-1600 EXE-DSK-1800 EXE-MGR-1400 EXE-MGR-1600 FIR-BLK FIR-DCP-6 FIR-EXT FIR-SMK FIR-WET-6 HTL-BCH HTL-BNQ-1200 HTL-BNQ-1500 HTL-BNQ-1800
HTL-CHR HTL-DSK-1000 HTL-DSK-1200 HTL-LUG-1000 HTL-MIN-1000x900 HTL-WRD-1500x2400 KID-DSK-1000 KID-TOY-1200x800 KIT-BAS-600 KIT-BAS-900 KIT-DRW-900 KIT-ISL-1800 KIT-ISL-2400 KIT-TAL
LGT-CHN-1200 LGT-CHN-800 LGT-DOM-400 LGT-DOM-600 LGT-LIN-1200 LGT-LIN-1800 MAJ-STR-2400 MAJ-STR-3200 MAJ-STR-4000 MTG-BOT-2400 MTG-BOT-3000 MTG-BOT-3600 MTG-BOT-4200 MTG-BOT-4800 MTG-REC-2000
MTG-RND-1000 MTG-RND-1200 PLN-OLV-600 PLN-PLM-800 PLN-TRE-700 PRY-CPT-2400 PRY-CPT-3600 PRY-CPT-4800 PRY-SHL-1200x1200 PRY-SHL-800x1200 PRY-SHO-1200x900 PRY-SHO-900x900 REC-CUR-2400
REC-STR-2000 REC-STR-2400 RET-CHK-1800 RET-CSH RET-FIT-600 RET-FIT-900 RET-GND-2000x1400 RET-JWL-1000 RET-JWL-1800 RET-RAL-1200 RET-RAL-1500 RET-TBL-1800 RET-WAL-1200 RET-WAL-1800
RET-WAL-2400 RPT-BLK-3000x2700 RPT-BLK-3000x3000 RPT-FRM-3000x3000 RPT-GYP-2400x3000 RPT-GYP-3600x2700 RPT-GYP-3600x3000 RPT-MSH-2400x2700 SID-FLU-1200 SID-FLU-1500 SID-FLU-1800 SOF-2
SOF-3-2200 SOF-3-2500 SOF-LOB-1500 STO-LOW-1200 STO-SHL-1400 STO-SHL-900 STO-SLD-1000x1100 TVU-FLT-2100 TVW-FLT-3600 WKS-1-1200 WKS-1-1400 WKS-2-1400 WKS-4-2800 WKS-6-4200
`.trim().split(/\s+/);
