/**
 * The library of ready sets: one small part of a space each, such as a
 * manager's cabin, a meeting room, a television wall or a row of booths. Most
 * parts turn up in many kinds of space, so each set says where it fits. A few
 * answers (which type, how many people) decide the pieces and the size. No
 * database, so the browser can redraw it with every answer.
 */
import { keepInside, newItem, type RoomData } from "./cabinet";
import type { Level } from "./levels";
import { dining, round, type Bit, type Group, type Piece, type Shelf, type SpaceKind } from "./planner";

type Ask = { label: string; /** What one step is called. A question with a maximum of 1 is a tick box. */ min: number; max: number; usual: number; step?: number };
type Answers = Record<string, number>;
type Make = { f: Shelf; type: string; n: Answers; /** The code for the chosen price level. */ at: (budget: string, mid: string, premium: string) => string[] };
export type SetInfo = {
  label: string; hint: string; part: PartName; fits: SpaceKind[]; types: Record<string, { label: string; hint: string }>; asks: Record<string, Ask>;
  /** Free floor in front of the set, in mm. */ front?: number; make: (m: Make) => Group;
};
export const PARTS = ["Arriving and waiting", "Working", "Meeting and training", "Teaching and learning", "Eating and serving", "Living", "Sleeping and dressing", "Selling", "Care and beauty", "Dividing and storing", "Prayer, washing and outdoors"] as const;
export type PartName = (typeof PARTS)[number];

// Putting groups together ------------------------------------------------------------

const NOTHING: Group = { w: 0, d: 0, bits: [] };
const move = (g: Group, u: number, v: number): Bit[] => g.bits.map(([c, x, z, ...rest]) => [c, x + u, z + v, ...rest] as Bit);
const isEmpty = (g: Group) => g.w <= 1;
/** Side by side, backs in line. */
function beside(gap: number, ...groups: Group[]): Group {
  const bits: Bit[] = [];
  let [w, d] = [0, 0];
  for (const g of groups.filter((x) => !isEmpty(x))) {
    if (w) w += gap;
    bits.push(...move(g, w, 0));
    w += g.w;
    d = Math.max(d, g.d);
  }
  return { w, d, bits };
}
/** One in front of the other, on the same middle line. */
function before(gap: number, ...groups: Group[]): Group {
  const list = groups.filter((x) => !isEmpty(x));
  const w = Math.max(0, ...list.map((g) => g.w));
  const bits: Bit[] = [];
  let d = 0;
  for (const g of list) {
    if (d) d += gap;
    bits.push(...move(g, (w - g.w) / 2, d));
    d += g.d;
  }
  return { w, d, bits };
}
/** Rows, like words on a page, as square as they go. */
function rows(groups: Group[], gap: number, aisle = gap): Group {
  const list = groups.filter((x) => !isEmpty(x));
  if (!list.length) return NOTHING;
  let best = NOTHING;
  let score = Infinity;
  for (let each = 1; each <= Math.min(12, list.length); each++) {
    const g = before(aisle, ...Array.from({ length: Math.ceil(list.length / each) }, (_, n) => beside(gap, ...list.slice(n * each, (n + 1) * each))));
    const off = Math.abs(Math.log((g.w + 800) / (g.d + 800) / 1.35));
    if (off < score && g.w <= 27_000 && g.d <= 27_000) [best, score] = [g, off];
  }
  return best;
}
const times = (n: number, g: Group) => Array.from({ length: n }, () => g);
/** The group turned on the spot: 90 looks right, -90 looks left, 180 looks back. */
function turned(g: Group, turn: 90 | -90 | 180): Group {
  const at = (u: number, v: number) => (turn === 90 ? [v, g.w - u] : turn === -90 ? [g.d - v, u] : [g.w - u, g.d - v]);
  return { w: turn === 180 ? g.w : g.d, d: turn === 180 ? g.d : g.w, bits: g.bits.map(([c, u, v, t = 0, ...y]) => [c, ...at(u, v), t + turn, ...y] as Bit) };
}
function one(f: Shelf, ...codes: string[]): Group {
  const p = f.piece(...codes);
  return p ? { w: p.w, d: p.d, bits: [[p.code, p.w / 2, p.d / 2]] } : NOTHING;
}
/** Hung pieces and rugs on the middle line. They take no floor. */
const over = (g: Group, bits: Bit[]): Group => (isEmpty(g) ? g : { ...g, bits: [...g.bits, ...bits] });
const mid = (g: Group, codes: string | string[], v = g.d / 2, turn = 0): Bit => [codes, g.w / 2, v, turn];
/** The fewest pieces that make up a length, never leaving a gap a smaller piece could fill. Metres in, pieces side by side out. */
function run(f: Shelf, metres: number, ...codes: string[]): Group {
  const sizes = codes.flatMap((c) => f.piece(c) ?? []).sort((a, b) => b.w - a.w);
  if (!sizes.length) return NOTHING;
  let left = metres * 1_000 + 50;
  const out: Piece[] = [];
  for (const p of sizes) for (; p.w <= left && out.length < 40; left -= p.w) out.push(p);
  return beside(0, ...(out.length ? out : [sizes.at(-1)!]).map((p) => one(f, p.code)));
}
/** Splits people over tables or benches of fixed sizes: 14 with 10, 6 and 4 is 10 + 4. */
function split(n: number, sizes: number[]): number[] {
  const small = Math.min(...sizes);
  const out: number[] = [];
  for (let left = n; left > 0; ) {
    const s = sizes.filter((x) => x <= left).sort((a, b) => b - a)[0] ?? small;
    out.push(s);
    left -= s;
  }
  return out;
}

// Pieces used in many sets ---------------------------------------------------------------

const PLANT = ["PLN-TRE-700", "PLN-OLV-600", "PLN-PLM-800"];
const VISITOR = ["CHR-VIS", "CHR-STK"];
const task = (m: Make) => m.at("CHR-TSN", "CHR-TSK", "CHR-ERG").concat("CHR-TSK");
const diner = (m: Make) => m.at("DCH-STK", "DCH-UPH", "DCH-VLV").concat("DCH-UPH");
/** A desk with a chair behind it, facing the room. */
function desk(f: Shelf, codes: string[], chair: string[], back = 850): Group {
  const p = f.piece(...codes);
  return p ? { w: p.w, d: back + p.d, bits: [[chair, p.w / 2, back / 2 + 20], [p.code, p.w / 2, back + p.d / 2]] } : NOTHING;
}
const chairs = (f: Shelf, n: number, codes: string[], gap = 150): Group => beside(gap, ...times(n, one(f, ...codes)));

const teaching: SpaceKind[] = ["nursery", "school", "college"];
const everyone: SpaceKind[] = ["office", "restaurant", "shop", "clinic", "home", "hotel", ...teaching, "community"];
const count = (label: string, usual: number, max: number, min = 1, step = 1): Ask => ({ label, usual, max, min, step });
const tick = (label: string, usual = 1): Ask => ({ label, usual, min: 0, max: 1 });

/** Bed, side tables, lamps, and what stands along the side wall. */
function sleeping(m: Make): Group {
  const { f, n, type } = m;
  const bed = one(f, { king: "BED-KG-1900", queen: "BED-QN", twin: "BED-SG", storage: "BED-STO-1900", wing: "BED-WNG-1950" }[type]!, "BED-KG-1900");
  if (isEmpty(bed)) return bed;
  const side = one(f, "BDR-SID");
  const sleep = beside(50, side, bed, ...(type === "twin" ? [side, bed] : []), side);
  const lamps = [side.w / 2, sleep.w - side.w / 2].map((u): Bit => ["LGT-DOM-400", u, 220]);
  const g = before(120, over(sleep, lamps), n.bench ? one(f, "ARM-BEN-1600", "ARM-BEN-1200") : NOTHING);
  const laid = n.rug ? { ...g, bits: [["DEC-RUG-3000", g.w / 2, 1_600] as Bit, ...g.bits] } : g;
  const robe = n.wardrobe ? run(f, n.wardrobe, ...m.at("BDR-WRD-2000", "BDR-SLD-2000x2400", "BDR-GLS-2000x2400"), ...m.at("BDR-WRD-1000", "BDR-WRD-1000", "BDR-GLS-1000x2400")) : NOTHING;
  const dress: Group = n.dresser ? { w: 1_200, d: 1_100, bits: [["BDR-DLT-1200", 600, 225], [["ARM-POF-500"], 600, 750]] } : NOTHING;
  return beside(800, laid, isEmpty(robe) && isEmpty(dress) ? NOTHING : turned(beside(250, robe, dress), -90));
}

// The sets -------------------------------------------------------------------------------

export const SETS = {
  reception: {
    label: "Reception desk", hint: "Counter, staff chairs and seats for visitors", part: "Arriving and waiting", fits: ["office", "clinic", "hotel", ...teaching, "shop", "community"],
    types: {
      straight: { label: "Straight", hint: "Plain front, fits most offices" }, fluted: { label: "Fluted", hint: "Ribbed front, warmer look" }, curved: { label: "Curved", hint: "Round front for a wide lobby" }, stone: { label: "Stone", hint: "Stone face, for hotels and head offices" },
      access: { label: "With a low section", hint: "One part at wheelchair height" }, compact: { label: "Compact", hint: "One person, small shops and clinics" },
    },
    asks: { staff: count("People at the desk", 2, 3), seats: count("Seats for visitors", 4, 12, 0), table: tick("Coffee table"), plant: tick("Plants") },
    make(m) {
      const { f, n, type } = m;
      const size = Math.min(3, n.staff) - 1;
      const code = ({ straight: ["REC-STR-1600", "REC-STR-2400", "REC-STR-3000"], fluted: ["REC-FLU-1600", "REC-FLU-2400", "REC-FLU-3200"], curved: ["REC-CUR-2400", "REC-CUR-2400", "REC-CUR-3200"], stone: ["REC-STN-1800", "REC-STN-2600", "REC-STN-3600"], access: ["REC-ACC-2400", "REC-ACC-2800", "REC-ACC-3600"], compact: ["REC-CMP-1200", "REC-CMP-1400", "REC-CMP-1400"] } as Record<string, string[]>)[type][size];
      const p = f.piece(code);
      if (!p) return NOTHING;
      const staff = type === "compact" ? 1 : n.staff;
      const counter: Group = { w: p.w, d: 950 + p.d, bits: [...Array.from({ length: staff }, (_, i): Bit => [task(m), ((i + 0.5) * p.w) / staff, 480]), [p.code, p.w / 2, 950 + p.d / 2]] };
      const front = over(counter, [-1, 0, 1].map((i): Bit => ["LGT-DOM-400", p.w / 2 + i * (p.w / 3.2), 950 + p.d / 2]));
      const guests = seating(m, n.seats, type === "compact" ? "links" : "tubs", n.table > 0);
      return before(1_500, n.plant ? beside(350, one(f, ...PLANT), front, one(f, ...PLANT)) : front, guests);
    },
  },
  waiting: {
    label: "Waiting area", hint: "Seats, tables and plants for visitors", part: "Arriving and waiting", fits: everyone,
    types: { links: { label: "Linked seats", hint: "Rows on one frame, easy to clean" }, tubs: { label: "Tub chairs", hint: "Around a low table" }, sofas: { label: "Sofas", hint: "Two facing sides, softer look" } },
    asks: { seats: count("Seats", 8, 30, 2, 1), table: tick("Tables"), plant: tick("Plants") },
    make: (m) => { const g = seating(m, m.n.seats, m.type, m.n.table > 0); return m.n.plant ? beside(300, one(m.f, ...PLANT), g) : g; },
  },

  manager: {
    label: "Manager's cabin", hint: "Desk, chair, visitors and storage", part: "Working", fits: ["office", "shop", "clinic", ...teaching, "hotel", "restaurant"],
    types: { manager: { label: "Manager", hint: "Straight desk, 1.6 to 1.8 m" }, executive: { label: "Director", hint: "Executive desk with a side unit" }, lshape: { label: "L-shaped", hint: "Desk with a return for a second screen" }, leather: { label: "Chairman", hint: "Leather-topped desk and a wall unit" } },
    asks: { visitors: count("Visitor chairs", 2, 4, 0), sofa: tick("Sofa corner", 0), storage: tick("Storage behind the desk"), plant: tick("Plant") },
    make(m) {
      const { f, n, type, at } = m;
      const p = f.piece(...(type === "manager" ? at("EXE-MGR-1400", "EXE-MGR-1600", "EXE-MGR-1800") : type === "executive" ? at("EXE-DSK-1800", "EXE-DSK-1800", "EXE-DSK-2200") : type === "lshape" ? at("EXE-RET-1800", "EXE-RET-2000", "EXE-RET-2400") : at("EXE-LTH-1800", "EXE-LTH-2200", "EXE-LTH-2800")));
      if (!p) return NOTHING;
      const visitors = n.visitors ? turned(chairs(f, n.visitors, type === "manager" ? VISITOR : at("CHR-VIS", "CHR-MTG", "CHR-CNF"), 200), 180) : NOTHING;
      const behind = n.storage ? (type === "leather" ? one(f, ...at("EXE-WAL-2400x2100", "EXE-WAL-3000x2400", "EXE-WAL-3600x2400")) : one(f, ...at("STO-LOW-1200", "EXE-CRD-1600", "EXE-CDR-2000"))) : NOTHING;
      const place = before(150, before(100, behind, desk(f, [p.code], type === "manager" ? at("CHR-TSH", "CHR-EXM", "CHR-EXE") : ["CHR-EXE", "CHR-EXM"], 950)), visitors);
      const lit = over(place, [mid(place, "LGT-LIN-1200", place.d * 0.6)]);
      const sofa = n.sofa ? turned(over(before(350, one(f, "SOF-2", "SOF-LOB-1500"), one(f, "COF-RND-800")), []), -90) : NOTHING;
      return beside(500, n.plant ? one(f, ...PLANT) : NOTHING, lit, sofa);
    },
  },
  desks: {
    label: "Workstations", hint: "Desks and chairs for a team of any size", part: "Working", fits: ["office", ...teaching, "clinic", "community"],
    types: { bench: { label: "Shared benches", hint: "2 to 10 people face each other" }, own: { label: "Own desks", hint: "One desk each" }, sitstand: { label: "Sit-stand", hint: "Desks that go up and down" }, corner: { label: "Corner desks", hint: "More surface for each person" }, calls: { label: "Call centre", hint: "Rows of four with high screens" } },
    asks: { people: count("People", 8, 60), drawers: tick("Drawers for each person"), lights: tick("Lights above") },
    make(m) {
      const { f, n, type, at } = m;
      const seat = type === "calls" ? at("CHR-TSK", "CHR-TSH", "CHR-ERG") : task(m);
      const lamp = (g: Group, v: number) => (n.lights ? over(g, [mid(g, "LGT-LIN-1200", v)]) : g);
      const mob = (u: number, v: number): Bit[] => (n.drawers ? [[["STO-PED", "STO-MOB"], u, v]] : []);
      const single = (codes: string[]) => { const g = desk(f, codes, seat, 850); return isEmpty(g) ? g : lamp({ ...g, bits: [...g.bits, ...mob(260, g.d - 330)] }, g.d - 300); };
      const facing = (code: string, side: number): Group => {
        const p = f.piece(code);
        if (!p) return NOTHING;
        const g: Group = { w: p.w, d: p.d + 1_500, bits: [[p.code, p.w / 2, p.d / 2 + 750]] };
        for (let i = 0; i < side; i++) {
          const u = ((i + 0.5) * p.w) / side;
          g.bits.push([seat, u, 420], [seat, u, p.d + 1_080, 180], ...mob(u + 430, 750 + 300), ...mob(u - 430, 750 + p.d - 300));
        }
        return lamp(g, g.d / 2);
      };
      if (type === "own") return rows(times(n.people, single(at("WKS-L1-1200", "WKS-L1-1400", "WKS-L1-1600"))), 700, 600);
      if (type === "corner") return rows(times(n.people, single(at("WKS-COR-1400", "WKS-COR-1600", "WKS-COR-1800"))), 700, 600);
      if (type === "calls") {
        const p = f.piece(...at("WKS-CC4-3600", "WKS-CC4-4000", "WKS-CC4-4800"));
        return p ? rows(split(n.people, [4]).map((_, i, all) => { const here = i === all.length - 1 ? n.people - i * 4 : 4; return lamp({ w: p.w, d: p.d + 850, bits: [...Array.from({ length: here }, (_x, k): Bit => [seat, ((k + 0.5) * p.w) / 4, 420]), [p.code, p.w / 2, 850 + p.d / 2]] }, 850 + p.d / 2); }), 900, 500) : NOTHING;
      }
      if (type === "sitstand") return rows(split(n.people, [2, 1]).map((s) => (s === 2 ? facing(at("WKS-SB2-1400", "WKS-SB2-1600", "WKS-SB2-1800")[0], 1) : single(at("WKS-SIT-1400", "WKS-SIT-1400", "WKS-SIT-1600")))), 500, 500);
      const bench: Record<number, string[]> = { 10: at("WKS-10-7000", "WKS-10-7000", "WKS-10-8000"), 8: at("WKS-8-5600", "WKS-8-5600", "WKS-8-6400"), 6: at("WKS-6-4200", "WKS-6-4200", "WKS-6-4800"), 4: at("WKS-4-2800", "WKS-4-2800", "WKS-4-3200"), 2: at("WKS-2-1400", "WKS-2-1400", "WKS-2-1600") };
      const most = n.people > 24 ? [10, 8, 6, 4, 2, 1] : n.people > 12 ? [6, 4, 2, 1] : [4, 2, 1];
      return rows(split(n.people, most).map((s) => (s === 1 ? single(["WKS-1-1400", "WKS-L1-1400"]) : facing(bench[s][0], s / 2))), 1_000, 400);
    },
  },
  study: {
    label: "Study or home office", hint: "One desk, chair, shelves and a reading chair", part: "Working", fits: ["home", "hotel", "office"],
    types: { simple: { label: "Simple", hint: "Straight desk" }, sitstand: { label: "Sit-stand", hint: "Desk that goes up and down" }, corner: { label: "Corner", hint: "Uses the corner of the room" } },
    asks: { shelves: count("Shelf units", 1, 3, 0), reading: tick("Reading chair and lamp") },
    make(m) {
      const { f, n, at, type } = m;
      const work = desk(f, type === "corner" ? at("WKS-COR-1400", "WKS-COR-1600", "WKS-COR-1800") : type === "sitstand" ? at("WKS-SIT-1400", "WKS-SIT-1400", "WKS-SIT-1600") : at("WKS-1-1200", "WKS-1-1400", "EXE-MGR-1600"), task(m));
      const shelf = beside(0, ...times(n.shelves, one(f, "STO-SHL-900")));
      return beside(350, shelf, work, n.reading ? reading(m) : NOTHING);
    },
  },
  quiet: {
    label: "Phone booths and pods", hint: "Quiet places for calls and small talks", part: "Working", fits: ["office", "hotel", ...teaching, "community"],
    types: { one: { label: "Booth for 1", hint: "Closed, for calls" }, two: { label: "Booth for 2", hint: "Closed, two seats" }, four: { label: "Pod for 4", hint: "Closed meeting box" }, sofa: { label: "High-back sofas", hint: "Two facing sofas and a table" } },
    asks: { many: count("How many", 2, 6) },
    make({ f, n, type, at }) {
      if (type === "sofa") { const s = one(f, ...at("ACO-SOF-1600", "ACO-SOF-1600", "ACO-SOF-2000")); return rows(times(n.many, before(250, s, one(f, "COF-REC-1100"), turned(s, 180))), 500); }
      return rows(times(n.many, one(f, { one: "ACO-ONE", two: "ACO-TWO", four: "ACO-FOUR" }[type]!)), 200, 900);
    },
  },

  meeting: {
    label: "Meeting room", hint: "Table, chairs and screen for 4 to 20 people", part: "Meeting and training", fits: ["office", "hotel", ...teaching, "clinic", "community", "home"],
    types: { straight: { label: "Straight table", hint: "The usual choice" }, boat: { label: "Boardroom", hint: "Boat-shaped, everyone sees the screen" }, round: { label: "Round table", hint: "Up to 6, for easy talks" }, stone: { label: "Stone-look table", hint: "For board and client rooms" }, high: { label: "High table", hint: "Short meetings on stools" } },
    asks: { people: count("People", 8, 20, 2), screen: tick("Screen"), side: tick("Side cabinet", 0) },
    make(m) {
      const { f, type, at } = m;
      const n = m.n.people;
      const chair = type === "boat" || type === "stone" ? at("CHR-MTG", "CHR-CNF", "CHR-EXM") : at("CHR-STK", "CHR-MTG", "CHR-CNF");
      let g: Group;
      if (type === "round") {
        const k = Math.ceil(n / 6);
        g = rows(Array.from({ length: k }, (_, i) => { const here = Math.floor(n / k) + (i < n % k ? 1 : 0); return round(f, [here > 4 ? "DIN-RND-1500" : "MTG-RND-1200", "MTG-RND-1200"], chair, here); }), 700);
      } else if (type === "high") {
        const t = f.piece(n <= 4 ? "MTG-HGH-1600" : "MTG-HGH-2400");
        const each = n <= 4 ? 4 : 8;
        g = t ? rows(split(n, [each]).map((_, i, all) => around(f, t, ["CAF-STL"], i === all.length - 1 ? n - i * each : each, 500)), 900) : NOTHING;
      } else {
        const sizes = type === "boat" ? [[8, "MTG-BOT-2400"], [10, "MTG-BOT-3000"], [12, "MTG-BOT-3600"], [14, "MTG-BOT-4200"], [16, "MTG-BOT-4800"], [20, "MTG-BOT-6000"]] as const
          : type === "stone" ? [[8, "MTG-STN-2400"], [10, "MTG-STN-3200"], [14, "MTG-STN-4000"]] as const : [[6, "MTG-REC-2000"], [8, "MTG-REC-2400"], [12, "MTG-REC-3600"], [16, "MTG-REC-4800"]] as const;
        const code = sizes.find(([max]) => n <= max)?.[1];
        const long = code ? null : sizes.at(-1)!;
        // More people than the longest table holds sit at two tables end to end.
        const t = f.piece(code ?? sizes.find(([max]) => Math.ceil(n / 2) + 2 <= max)?.[1] ?? long![1]);
        g = !t ? NOTHING : code ? around(f, t, chair, n, 600, true) : joined(f, t, chair, n);
      }
      if (isEmpty(g)) return g;
      const lit = over(g, [mid(g, "LGT-LIN-1800")]);
      const side = m.n.side ? one(f, ...at("EXE-CRD-1600", "EXE-CDR-1600", "EXE-CDR-2000")) : NOTHING;
      const all = before(850, isEmpty(side) ? { w: 100, d: 50, bits: [] } : side, lit);
      return m.n.screen ? over(all, [[n > 8 ? ["APL-TVS-1900", "APL-TVS-1670"] : ["APL-TVS-1670", "APL-TVS-1450"], all.w / 2, 30]]) : all;
    },
  },
  training: {
    label: "Training room", hint: "Tables in rows, trainer's desk and board", part: "Meeting and training", fits: ["office", ...teaching, "hotel", "community"],
    types: { tables: { label: "Fixed tables", hint: "Two people at each table" }, folding: { label: "Folding tables", hint: "Clear the room for events" }, tablet: { label: "Writing-tablet chairs", hint: "No tables, most seats" } },
    asks: { people: count("People", 16, 48, 4), screen: tick("Screen") },
    make(m) {
      const { f, n, type } = m;
      const trainer = desk(f, ["EDU-TCH-1400", "EDU-TCH-1200"], task(m), 800);
      const pair = (here: number): Group => { const p = f.piece(...(type === "folding" ? ["MTG-FLD-1400"] : ["MTG-TRN-1400"])); return p ? { w: p.w, d: p.d + 620, bits: [[p.code, p.w / 2, p.d / 2], ...Array.from({ length: here }, (_, i): Bit => [["CHR-STK", "CHR-VIS"], ((i + 0.5) * p.w) / here, p.d + 260, 180])] } : NOTHING; };
      const list = type === "tablet" ? times(n.people, turned(one(f, "CHR-TAB"), 180)) : Array.from({ length: Math.ceil(n.people / 2) }, (_, i) => pair(Math.min(2, n.people - i * 2)));
      const all = before(1_300, trainer, rows(list, type === "tablet" ? 200 : 350, 550));
      return over(all, [[n.screen ? ["APL-TVS-1900"] : ["EDU-WBD-2400x1200"], all.w / 2, 30]]);
    },
  },
  classroom: {
    label: "Classroom", hint: "Student desks, teacher's desk, board and shelves", part: "Teaching and learning", fits: [...teaching, "community"],
    types: { rows: { label: "Desks in rows", hint: "Two at each desk, facing the board" }, groups: { label: "Group tables", hint: "Five children at each round table" }, lab: { label: "Science lab", hint: "Lab benches with stools" } },
    asks: { students: count("Students", 20, 40, 4), shelves: count("Shelf units", 2, 5, 0) },
    make(m) {
      const { f, n, type } = m;
      const teacher = beside(600, desk(f, ["EDU-TCH-1400"], ["CHR-TSK"], 800), run(f, n.shelves * 1.2, ...(n.shelves ? ["EDU-LIB-1200x1200"] : [])));
      const two = (here: number): Group => ({ w: 1_200, d: 900, bits: [["EDU-DS2-1200", 600, 250], ...Array.from({ length: here }, (_, i): Bit => ["EDU-CHR", here === 1 ? 600 : 300 + i * 600, 680, 180])] });
      const per = type === "groups" ? 5 : type === "lab" ? 3 : 2;
      const list = Array.from({ length: Math.ceil(n.students / per) }, (_, i) => {
        const here = Math.min(per, n.students - i * per);
        if (type === "groups") return round(f, ["EDU-NUR-1200"], ["EDU-CHR"], here);
        if (type === "lab") { const p = f.piece("EDU-LAB-1800"); return p ? { w: p.w, d: p.d + 520, bits: [[p.code, p.w / 2, p.d / 2], ...Array.from({ length: here }, (_x, k): Bit => [["CAF-LOW", "CAF-650"], ((k + 0.5) * p.w) / here, p.d + 260, 180])] as Bit[] } : NOTHING; }
        return two(here);
      });
      const all = before(1_200, n.shelves ? teacher : desk(f, ["EDU-TCH-1400"], ["CHR-TSK"], 800), rows(list, type === "groups" ? 500 : 600, 450));
      return over(all, [["EDU-WBD-3000x1200", all.w / 2, 25]]);
    },
  },

  playroom: {
    label: "Nursery room", hint: "Low tables, play corners, mat and cubbies", part: "Teaching and learning", fits: ["nursery", "community"],
    types: { mixed: { label: "Tables and play", hint: "Half for sitting, half for playing" }, play: { label: "Mostly play", hint: "For the youngest children" } },
    asks: { children: count("Children", 16, 24, 6), reading: tick("Reading corner"), sand: tick("Sand and water table") },
    make({ f, n, type }) {
      const back = beside(150, run(f, Math.min(4.5, n.children * 0.2), "EDU-CUB-1500", "EDU-CUB-1200"), one(f, "KID-TOY-1600x800", "KID-TOY-1200x800"), n.reading ? before(250, one(f, "EDU-LIB-1200x1200"), one(f, "KID-RDG-1200")) : NOTHING);
      const mat = one(f, "EDU-MAT-3000", "DEC-RUG-3000");
      const play = before(500, over(mat, [["KID-PUF-450", mat.w * 0.3, mat.d * 0.35], ["KID-PUF-350", mat.w * 0.68, mat.d * 0.6]]), beside(500, n.sand ? one(f, "EDU-SND") : NOTHING, one(f, "EDU-EAS")));
      const sit = Math.ceil((type === "play" ? n.children / 2 : n.children) / 5);
      return before(650, back, beside(650, play, rows(Array.from({ length: sit }, () => round(f, ["EDU-NUR-1000", "EDU-NUR-1200"], ["EDU-CHR"], 5)), 450, 450)));
    },
  },
  nap: {
    label: "Sleeping room", hint: "Low cots in rows for the afternoon nap", part: "Teaching and learning", fits: ["nursery"],
    types: { cots: { label: "Stacking cots", hint: "From about two years" }, baby: { label: "Baby cots", hint: "With rails, for babies" } },
    asks: { children: count("Children", 12, 24, 4), store: tick("Bedding cupboard") },
    make({ f, n, type }) {
      return beside(500, rows(times(n.children, one(f, type === "baby" ? "KID-COT" : "EDU-NAP")), 450, 600), n.store ? one(f, "STO-TAL-800") : NOTHING);
    },
  },
  lab: {
    label: "Science lab", hint: "Benches with stools, a wet bench and storage", part: "Teaching and learning", fits: ["school", "college"],
    types: { islands: { label: "Island benches", hint: "Groups of four around a bench" }, rows: { label: "Benches in rows", hint: "Everyone faces the teacher" } },
    asks: { students: count("Students", 24, 32, 8), wet: count("Wall bench in metres", 5, 10, 0) },
    make({ f, n, type }) {
      const p = f.piece("EDU-LAB-1800");
      if (!p) return NOTHING;
      const stool = (k: number, v: number, turn: number): Bit => [["CAF-LOW", "CAF-650"], ((k + 0.5) * p.w) / 2, v, turn];
      const island: Group = { w: p.w, d: 2 * p.d + 1_000, bits: [[p.code, p.w / 2, 500 + p.d / 2, 180], [p.code, p.w / 2, 500 + p.d * 1.5], stool(0, 240, 0), stool(1, 240, 0), stool(0, 2 * p.d + 760, 180), stool(1, 2 * p.d + 760, 180)] };
      const line: Group = { w: p.w, d: p.d + 520, bits: [[p.code, p.w / 2, p.d / 2], stool(0, p.d + 260, 180), stool(1, p.d + 260, 180)] };
      const all = before(1_200, beside(700, desk(f, ["EDU-TCH-1400"], ["CHR-TSK"], 800), run(f, n.wet, "EDU-LAB-1800", "EDU-LAB-1500"), one(f, "STO-TAL-800")), rows(times(Math.ceil(n.students / (type === "rows" ? 2 : 4)), type === "rows" ? line : island), 900, type === "rows" ? 500 : 900));
      return over(all, [["EDU-WBD-2400x1200", 1_200, 25]]);
    },
  },
  computers: {
    label: "Computer lab", hint: "Computer desks facing the front, with a screen", part: "Teaching and learning", fits: ["school", "college", "office"],
    types: { rows: { label: "Rows", hint: "Everyone sees the screen" }, pairs: { label: "Back to back", hint: "Shorter cables, easier to help" } },
    asks: { seats: count("Computers", 20, 30, 6, 2) },
    make({ f, n, type }) {
      const p = f.piece("EDU-CMP-1200", "WKS-1-1200");
      if (!p) return NOTHING;
      const place = (turn: 0 | 180): Group => { const g: Group = { w: p.w, d: p.d + 650, bits: [[p.code, p.w / 2, p.d / 2], [["CHR-TSN", "CHR-TSK"], p.w / 2, p.d + 300, 180]] }; return turn ? turned(g, 180) : g; };
      const line = (k: number, turn: 0 | 180) => beside(0, ...times(k, place(turn)));
      const each = 5;
      const list = Array.from({ length: Math.ceil(n.seats / each) }, (_, i) => Math.min(each, n.seats - i * each));
      const desks = type === "pairs" ? before(700, ...Array.from({ length: Math.ceil(list.length / 2) }, (_, i) => before(0, line(list[i * 2], 180), list[i * 2 + 1] ? line(list[i * 2 + 1], 0) : NOTHING))) : before(450, ...list.map((k) => line(k, 0)));
      const all = before(1_100, desk(f, ["EDU-TCH-1400"], ["CHR-TSK"], 800), desks);
      return over(all, [["APL-TVS-1900", all.w / 2, 30]]);
    },
  },
  library: {
    label: "Library", hint: "Book shelves, reading tables and soft seats", part: "Teaching and learning", fits: ["school", "college", "nursery", "community"],
    types: { reading: { label: "Reading tables", hint: "Four at each table" }, lounge: { label: "Soft seating", hint: "Low chairs between the shelves" } },
    asks: { readers: count("Readers", 16, 40, 4, 4), shelves: count("Shelf units", 6, 14, 2), desk: tick("Librarian's desk") },
    make({ f, n, type }) {
      const shelves = beside(0, ...times(n.shelves, one(f, "EDU-LIB-1200x1800", "EDU-LIB-1200x1200")));
      const seats = type === "lounge" ? rows(times(Math.ceil(n.readers / 4), before(350, beside(150, ...times(2, one(f, "ARM-TUB"))), one(f, "COF-RND-800"), turned(beside(150, ...times(2, one(f, "ARM-TUB"))), 180))), 800) : rows(times(Math.ceil(n.readers / 4), (() => { const t = f.piece("DIN-REC-1600", "MTG-REC-2000"); return t ? around(f, t, ["CHR-STK", "EDU-CHR"], 4, 600) : NOTHING; })()), 900);
      return before(1_200, shelves, beside(900, n.desk ? desk(f, ["EDU-TCH-1400"], ["CHR-TSK"], 800) : NOTHING, seats));
    },
  },
  art: {
    label: "Art and craft room", hint: "Big tables, a wash trough and drying shelves", part: "Teaching and learning", fits: ["school", "nursery", "college", "community"],
    types: { tables: { label: "Shared tables", hint: "Six around each table" } },
    asks: { students: count("Students", 18, 30, 6, 6), easels: count("Easels", 3, 8, 0) },
    make({ f, n }) {
      const t = f.piece("EDU-ART-1800", "EDU-ART-1500");
      if (!t) return NOTHING;
      return before(900, beside(400, one(f, "EDU-WSH-1800"), run(f, 2.4, "EDU-LIB-1200x1200"), beside(250, ...times(n.easels, one(f, "EDU-EAS")))), rows(times(Math.ceil(n.students / 6), around(f, t, ["CAF-LOW", "EDU-CHR"], 6, 600)), 800));
    },
  },
  lecture: {
    label: "Lecture hall or auditorium", hint: "Fixed seats in rows, stage side, screen and lectern", part: "Teaching and learning", fits: ["college", "school", "community", "hotel"],
    types: { fixed: { label: "Fixed seats", hint: "Tip-up seats with a middle aisle" }, tablet: { label: "Writing-tablet chairs", hint: "Seats with a small table, easy to clear" } },
    asks: { seats: count("Seats", 60, 160, 20, 10), lectern: tick("Lectern") },
    make({ f, n, type }) {
      const s = type === "tablet" ? "CHR-TAB" : "EDU-AUD";
      const p = f.piece(s);
      if (!p) return NOTHING;
      // Two blocks with a 1.2 m aisle, never more than eight seats from it.
      const half = Math.min(8, Math.max(3, Math.round(Math.sqrt(n.seats * 0.42))));
      const row = beside(1_200, ...times(2, turned(beside(20, ...times(half, one(f, s))), 180)));
      const seats = before(p.d > 600 ? 350 : 420, ...times(Math.ceil(n.seats / (2 * half)), row));
      const all = before(2_200, beside(1_500, n.lectern ? one(f, "EDU-LCT") : NOTHING, one(f, "EDU-LAB-1800", "EDU-TCH-1400")), seats);
      return over(all, [["EDU-WBD-3000x1200", all.w / 2, 25]]);
    },
  },
  canteen: {
    label: "Canteen", hint: "Long tables with benches and a serving counter", part: "Eating and serving", fits: [...teaching, "office", "community"],
    types: { benches: { label: "Benches", hint: "Most seats, easy to clean under" }, chairs: { label: "Chairs", hint: "Easier for small children and guests" } },
    asks: { seats: count("Seats", 48, 160, 12, 6), counter: count("Serving counter in metres", 4, 8, 0) },
    make({ f, n, type }) {
      const t = f.piece("EDU-CAN-1800", "DIN-REC-2000");
      if (!t) return NOTHING;
      const b = f.piece("EDU-BNC-1800");
      const table: Group = type === "chairs" || !b ? around(f, t, ["CHR-STK", "EDU-CHR"], 6, 600) : { w: t.w, d: t.d + 2 * (b.d + 60), bits: [[b.code, t.w / 2, b.d / 2], [t.code, t.w / 2, b.d + 60 + t.d / 2], [b.code, t.w / 2, b.d * 1.5 + 120 + t.d]] };
      return before(1_500, run(f, n.counter, "CAF-CNT-3000", "CAF-CNT-2000"), rows(times(Math.ceil(n.seats / 6), table), 900, 750));
    },
  },

  dining: {
    label: "Restaurant tables", hint: "Tables and chairs, as many as fit the floor", part: "Eating and serving", fits: ["restaurant", "hotel", "office", ...teaching, "community"],
    types: { two: { label: "For 2, square", hint: "Join two for a table of four" }, four: { label: "For 4, stone top", hint: "The usual restaurant table" }, round: { label: "For 4, round", hint: "Softer look, needs more floor" }, long: { label: "Shared table", hint: "Eight people on stools" }, high: { label: "High table", hint: "Two people, standing height" } },
    asks: { tables: count("Tables", 6, 24), lamps: tick("Lamp above each table", 0) },
    make(m) {
      const { f, n, type, at } = m;
      const chair = diner(m);
      const long = f.piece(...at("CAF-COM-2400", "CAF-COM-2400", "CAF-COM-3000"));
      const high = f.piece(...at("CAF-HGT-600", "CAF-HGT-700", "CAF-HGT-800"));
      const g = type === "two" ? dining(f, at("CAF-SQ", "CAF-STN-700", "CAF-STN-800"), chair, 1) : type === "round" ? round(f, ["CAF-RND-900"], chair, 4) : type === "long" ? (long ? around(f, long, ["CAF-STL"], 8, 500) : NOTHING) : type === "high" ? (high ? around(f, high, ["CAF-STL"], 2, 500) : NOTHING) : dining(f, at("CAF-STN-1200x700", "CAF-STN-1200x800", "CAF-STN-1200x800"), chair, 2);
      return rows(times(n.tables, n.lamps ? over(g, [mid(g, "LGT-DOM-400")]) : g), 750, type === "two" ? 650 : 850);
    },
  },
  booths: {
    label: "Booths and banquettes", hint: "Fixed soft seats with tables", part: "Eating and serving", fits: ["restaurant", "hotel", "office", "community"],
    types: { booth: { label: "Booth for 4", hint: "Two benches back to back, table between" }, banquette: { label: "Wall banquette", hint: "Bench on the wall, chairs opposite" }, curved: { label: "Curved banquette", hint: "Rounded, for corners" } },
    asks: { many: count("How many", 3, 10) },
    make(m) {
      const { f, n, type, at } = m;
      const soft = type === "booth" ? f.piece(...at("CAF-DBL-1200", "CAF-DBL-1400", "CAF-DBL-1600")) : f.piece(...(type === "curved" ? at("CAF-CRV-2000", "CAF-CRV-2600", "CAF-CRV-3200") : at("CAF-BNQ-1800", "CAF-BNQ-2400", "CAF-BNQ-3000")));
      if (!soft) return NOTHING;
      if (type === "booth") {
        // Each double bench serves the table on both sides, so a row needs one more bench than tables.
        const bench = turned(one(f, soft.code), 90);
        const t = turned(one(f, "CAF-STN-1200x700", "CAF-STN-1200x800"), 90);
        return beside(-60, ...Array.from({ length: n.many }, () => [bench, t]).flat(), bench);
      }
      const k = Math.max(1, Math.floor(soft.w / 850));
      const g: Group = { w: soft.w + 100, d: 1_950, bits: [[soft.code, soft.w / 2 + 50, soft.d / 2], ...Array.from({ length: k }, (_, i): Bit[] => { const u = 50 + ((i + 0.5) * soft.w) / k; return [[["CAF-SQ"], u, soft.d + 340], [diner(m), u, soft.d + 960, 180]]; }).flat()] };
      return n.many > 4 ? rows(times(n.many, g), 200, 900) : beside(200, ...times(n.many, g));
    },
  },
  counter: {
    label: "Service counter or bar", hint: "Counter, glass display and stools", part: "Eating and serving", fits: ["restaurant", "hotel", "office", "shop", "community"],
    types: { service: { label: "Order counter", hint: "Till and hand-over" }, coffee: { label: "Coffee bar", hint: "With a glass cake display" }, juice: { label: "Juice counter", hint: "For juice, tea and shisha" }, bar: { label: "Lobby bar", hint: "Tall front, stools before it" } },
    asks: { metres: count("Length in metres", 3, 8, 2), stools: count("Stools", 0, 10, 0), shelf: tick("Shelves behind") },
    make(m) {
      const { f, n, type } = m;
      const g = type === "service" ? run(f, n.metres, "CAF-CNT-3000", "CAF-CNT-2000") : type === "coffee" ? run(f, n.metres, "CAF-DSP-2400", "CAF-DSP-1800", "CAF-DSP-1200") : type === "juice" ? run(f, n.metres, "CAF-JUC-3000", "CAF-JUC-2400", "CAF-JUC-1800") : run(f, n.metres, "REC-BAR-3600", "REC-BAR-2400");
      if (isEmpty(g)) return g;
      const lamps = Math.max(2, Math.round(g.w / 1_100));
      const lit = over(g, Array.from({ length: lamps }, (_, i): Bit => ["LGT-DOM-400", ((i + 0.5) * g.w) / lamps, g.d / 2]));
      const stools = n.stools ? turned(chairs(f, Math.min(n.stools, Math.floor(g.w / 550)), ["CAF-STL"], 120), 180) : NOTHING;
      const back = n.shelf ? run(f, g.w / 1_000, "STO-SHL-2100", "STO-SHL-1400", "STO-SHL-900") : NOTHING;
      return before(1_100, back, before(60, lit, stools));
    },
  },
  waiter: {
    label: "Host and waiter stations", hint: "Stand at the door and stations on the floor", part: "Eating and serving", fits: ["restaurant", "hotel"],
    types: { low: { label: "Low stations", hint: "Cutlery and trays under a worktop" }, high: { label: "High stations", hint: "Taller, hides used plates" } },
    asks: { host: tick("Host stand"), stations: count("Waiter stations", 2, 6) },
    make: ({ f, n, type, at }) => beside(700, n.host ? one(f, "CAF-HST") : NOTHING, ...times(n.stations, one(f, ...(type === "low" ? at("CAF-WTR-800x950", "CAF-WTR-1000x950", "CAF-WTR-1200x950") : at("CAF-WTR-800x1200", "CAF-WTR-1000x1200", "CAF-WTR-1200x1200"))))),
  },
  family: {
    label: "Dining room", hint: "One table with chairs, lamp and sideboard", part: "Eating and serving", fits: ["home", "hotel", "restaurant", "community"],
    types: { straight: { label: "Straight", hint: "Wood top" }, round: { label: "Round", hint: "Everyone faces each other" }, stone: { label: "Stone-look", hint: "Marble-look top" }, extending: { label: "Extending", hint: "Small every day, long for guests" } },
    asks: { people: count("People", 6, 12, 2, 1), side: tick("Sideboard"), rug: tick("Rug", 0) },
    make(m) {
      const { f, type, at } = m;
      const n = m.n.people;
      const chair = at("DCH-UPH", "DCH-VLV", "DCH-WSH");
      const pick = (list: [number, string][]) => f.piece(list.find(([max]) => n <= max)?.[1] ?? list.at(-1)![1]);
      const t = type === "round" ? pick([[4, "DIN-RND-1200"], [6, "DIN-RND-1500"], [8, "DIN-RLG-1800"], [12, "DIN-RLG-2000"]]) : type === "stone" ? pick([[4, "DIN-STN-1600"], [6, "DIN-STN-2000"], [8, "DIN-STN-2400"], [12, "DIN-STN-2800"]]) : type === "extending" ? pick([[4, "DIN-EXT-1400"], [6, "DIN-EXT-1600"], [8, "DIN-EXT-2000"], [12, "DIN-EXT-2000"]]) : pick([[4, "DIN-REC-1600"], [6, "DIN-REC-2000"], [8, "DIN-REC-2400"], [12, "DIN-REC-3000"]]);
      if (!t) return NOTHING;
      const g = type === "round" ? round(f, [t.code], chair, n) : around(f, t, chair, n, 540, true);
      const table = over(g, [...(m.n.rug ? [mid(g, "DEC-RUG-4000", g.d / 2, 0)] : []), mid(g, "LGT-DOM-600")]);
      return before(900, m.n.side ? one(f, ...at("SID-FLU-1200", "SID-FLU-1500", "SID-FLU-1800")) : NOTHING, table);
    },
  },
  pantry: {
    label: "Pantry or break room", hint: "Small kitchen with tables", part: "Eating and serving", fits: ["office", ...teaching, "clinic", "community", "shop"],
    types: { tables: { label: "Round tables", hint: "Three or four at each" }, high: { label: "High table", hint: "Quick coffee, less floor" } },
    asks: { metres: count("Kitchen units in metres", 3, 6, 1), seats: count("Seats", 8, 24, 0), fridge: tick("Fridge") },
    make(m) {
      const { f, n, type } = m;
      const units = beside(0, n.fridge ? one(f, "APL-FRG-600x1750", "APL-FRG-700x1900") : NOTHING, run(f, n.metres, "KIT-BAS-900", "KIT-BAS-600"));
      const t = f.piece("MTG-HGH-2400");
      const tables = !n.seats ? NOTHING : type === "high" ? (t ? rows(split(n.seats, [8]).map((_, i, all) => around(f, t, ["CAF-STL"], i === all.length - 1 ? n.seats - i * 8 : 8, 500)), 800) : NOTHING) : rows(split(n.seats, [4]).map((_, i, all) => round(f, ["CAF-RND-900"], diner(m), i === all.length - 1 ? n.seats - i * 4 : 4)), 600);
      return before(1_200, units, tables);
    },
  },
  kitchen: {
    label: "Kitchen", hint: "Units, oven, sink, hood and an island", part: "Eating and serving", fits: ["home", "hotel"],
    types: { straight: { label: "One wall", hint: "Everything in one line" }, lshape: { label: "L-shaped", hint: "Two walls" }, ushape: { label: "U-shaped", hint: "Three walls, most storage" } },
    asks: { metres: count("Metres on the long wall", 4, 7, 3), island: tick("Island with stools"), wall: tick("Wall units") },
    make(m) {
      const { f, n, type } = m;
      const cook = beside(0, one(f, "APL-FRG-700x1900"), one(f, "KIT-OVN-600x2100", "KIT-TAL"), one(f, "KIT-SNK-800"));
      const hob = one(f, "KIT-DRW-900");
      const rest = n.metres * 1_000 - cook.w - hob.w;
      const long = beside(0, cook, hob, rest >= 580 ? run(f, rest / 1_000, "KIT-BAS-900", "KIT-BAS-600") : NOTHING);
      const h = f.piece("KIT-DRW-900");
      const bits: Bit[] = h ? [["APL-HOB-780", cook.w + h.w / 2, 300, 0, 870], ["APL-HOD-900", cook.w + h.w / 2, 250, 0, 1_750]] : [];
      const uppers = n.wall ? run(f, Math.max(0.6, rest / 1_000), "KIT-WAL-900", "KIT-WAL-600") : NOTHING;
      const line = over(long, [...bits, ...(rest >= 580 ? move(uppers, cook.w + hob.w, 0).map(([c, u, v]) => [c, u, v, 0, 1_450] as Bit) : [])]);
      const arm = turned(run(f, 2.4, "KIT-BAS-900", "KIT-BAS-600"), 90);
      const both = type === "straight" ? line : { w: Math.max(line.w, type === "ushape" ? arm.d + 1_800 : 0), d: 650 + arm.d, bits: [...line.bits, ...move(arm, 0, 650), ...(type === "ushape" ? move(turned(run(f, 2.4, "KIT-BAS-900", "KIT-BAS-600"), -90), line.w - 600, 650) : [])] };
      if (!n.island) return both;
      const isl = f.piece("KIT-ISL-1800");
      const g: Group = isl ? { w: isl.w, d: isl.d + 520, bits: [[isl.code, isl.w / 2, isl.d / 2], ...[0.25, 0.75].map((k): Bit => ["CAF-650", isl.w * k, isl.d + 260, 180])] } : NOTHING;
      return type === "straight" ? before(1_100, both, g) : { w: both.w, d: Math.max(both.d, 1_750 + g.d), bits: [...both.bits, ...move(g, (both.w - g.w) / 2, 1_750)] };
    },
  },

  sofas: {
    label: "Living room seating", hint: "Sofa, armchairs, coffee table, rug and lamp", part: "Living", fits: ["home", "hotel", "office", "clinic"],
    types: { straight: { label: "Straight sofa", hint: "Two to four seats" }, corner: { label: "Corner sofa", hint: "Best use of a corner" }, ushape: { label: "U-shaped sofa", hint: "For large families" }, curved: { label: "Curved sofa", hint: "Rounded, stands free" }, facing: { label: "Two facing sofas", hint: "For guests and talks" }, recliner: { label: "Recliner sofa", hint: "For watching films" } },
    asks: { armchairs: count("Armchairs", 1, 4, 0), rug: tick("Rug"), lamp: tick("Floor lamp") },
    make(m) {
      const { f, n, type, at } = m;
      const s = f.piece(...({ straight: at("SOF-SLM-2000", "SOF-3-2500", "SOF-CHS-2500"), corner: at("SOF-L-2800", "SOF-L-3300", "SOF-LXL-3800"), ushape: at("SOF-U-3200", "SOF-U-3600", "SOF-U-4200"), curved: at("SOF-CRV-2200", "SOF-CRV-2600", "SOF-CRV-3000"), facing: at("SOF-2", "SOF-3-2200", "SOF-MOD-2700"), recliner: at("SOF-RCL-1700", "SOF-RCL-2300", "SOF-RCL-2300") } as Record<string, string[]>)[type]);
      if (!s) return NOTHING;
      const table = one(f, ...(type === "curved" ? ["COF-RND-1000"] : at("COF-REC-1100", "COF-REC-1300", "COF-MRB-1200")));
      const chair = at("ARM-TUB", "ARM-LNG", "ARM-SWV");
      // An L or a U wraps around its table.
      const wraps = type === "corner" || type === "ushape";
      const core: Group = wraps ? { w: s.w, d: Math.max(s.d, 1_050 + 350 + table.d), bits: [[s.code, s.w / 2, s.d / 2], ...move(table, (type === "corner" ? (s.w + 1_000) / 2 : s.w / 2) - table.w / 2, 1_400)] } : before(400, one(f, s.code), table);
      const front = type === "facing" ? turned(one(f, s.code), 180) : n.armchairs ? turned(chairs(f, n.armchairs, chair, 350), 180) : NOTHING;
      let g = before(400, core, front);
      if (type === "facing" && n.armchairs) g = beside(300, g, before(300, ...times(n.armchairs, turned(one(f, ...chair), -90))));
      if (n.rug) g = { ...g, bits: [[at("DEC-RUG-3000", "DEC-RUG-3000", "DEC-WOL-3500"), g.w / 2, g.d * 0.55], ...g.bits] };
      return n.lamp ? beside(200, g, one(f, "LGT-FLR", "LGT-TRI")) : g;
    },
  },
  tv: {
    label: "TV unit or TV wall", hint: "Unit or wall panel. The screen shown is not in the price", part: "Living", fits: ["home", "hotel", "office", "clinic", "community"],
    types: { stand: { label: "TV stand", hint: "Stands on the floor" }, floating: { label: "Floating unit", hint: "Hung on the wall, easy to clean under" }, fluted: { label: "Fluted wall", hint: "Ribbed panels up to the ceiling" }, marble: { label: "Marble-look wall", hint: "Large panels behind the screen" }, shelves: { label: "Wall with shelves", hint: "Storage on both sides" }, fire: { label: "With fireplace", hint: "Electric fire under the screen" } },
    asks: { metres: count("Width in metres", 3, 5, 2), lights: tick("Wall lights", 0), sofa: tick("Sofa opposite") },
    make(m) {
      const { f, n, type } = m;
      const sizes: Record<string, string[]> = { stand: ["TVU-DRW-1800", "TVU-DRW-2200", "TVU-DRW-2600"], floating: ["TVU-FLT-1500", "TVU-FLT-1800", "TVU-FLT-2100", "TVU-FLT-2400", "TVU-FLT-2700", "TVU-FLT-3000"], fluted: ["TVW-FLT-3000", "TVW-FLT-3600", "TVW-FLT-4200"], marble: ["TVW-MRB-2400x2400", "TVW-MRB-3000x2700", "TVW-MRB-3600x2700", "TVW-MRB-4200x2700"], shelves: ["TVW-SHL-3200x2700", "TVW-SHL-3800x2700", "TVW-SHL-4400x2700", "TVW-SHL-5000x2700"], fire: ["TVW-FIR-3600x2700", "TVW-FIR-4200x2700"] };
      const list = sizes[type].flatMap((c) => f.piece(c) ?? []);
      const p = list.filter((x) => x.w <= n.metres * 1_000 + 50).at(-1) ?? list[0];
      if (!p) return NOTHING;
      const loose = type === "stand" || type === "floating";
      const g = over(one(f, p.code), [...(n.lights && loose ? [-1, 1].map((k): Bit => ["LGT-WBD", p.w / 2 + k * (p.w / 2 + 250), 100]) : [])]);
      return n.sofa ? before(2_300, g, turned(one(f, ...m.at("SOF-SLM-2000", "SOF-3-2500", "SOF-4")), 180)) : g;
    },
  },
  majlis: {
    label: "Majlis seating", hint: "Seats on the walls, coffee table and chandelier", part: "Living", fits: ["home", "community", "hotel", "office"],
    types: { classic: { label: "Classic", hint: "High arms, patterned fabric" }, modern: { label: "Modern", hint: "Low and clean" }, tufted: { label: "Tufted", hint: "Buttoned backs, formal" }, floor: { label: "Floor seating", hint: "Traditional, close to the floor" } },
    asks: { people: count("People", 14, 30, 4, 1), tables: tick("Side tables"), coffee: tick("Coffee service console", 0), rug: tick("Rug") },
    make(m) {
      const { f, n, type } = m;
      const codes = { classic: ["MAJ-STR-4000", "MAJ-STR-3200", "MAJ-STR-2400"], modern: ["MAJ-MOD-4000", "MAJ-MOD-3200", "MAJ-MOD-2400"], tufted: ["MAJ-TUF-4400", "MAJ-TUF-3600", "MAJ-TUF-2800", "MAJ-TUF-2000"], floor: ["MAJ-FLR-3600", "MAJ-FLR-3000", "MAJ-FLR-2400", "MAJ-FLR-1800"] }[type]!;
      const deep = f.piece(...codes)?.d;
      if (!deep) return NOTHING;
      // One wall for a few people, three walls for many. Long pieces rarely add up exactly, so it grows until everyone has 60 cm.
      const sides = n.people > 8;
      let [back, side, people] = [NOTHING, NOTHING, 0];
      for (let need = n.people * 0.6; people < n.people && need < 40; need += 0.4) {
        back = run(f, sides ? need * 0.4 : need, ...codes);
        side = sides ? run(f, need * 0.3, ...codes) : NOTHING;
        people = [...back.bits, ...side.bits, ...side.bits].reduce((sum, [c]) => sum + Math.floor(f.piece(...[c].flat())!.w / 600), 0);
      }
      const gap = 250;
      const small = f.piece("MAJ-TBL");
      const w = back.w + (sides ? 2 * (deep + gap) : 0);
      const d = Math.max(deep + 1_700, sides ? deep + gap + side.w : 0);
      const x = (w - back.w) / 2;
      const cz = deep + (d - deep) / 2;
      return { w, d, bits: [
        ...(n.rug ? [[back.w > 4_200 ? "DEC-RUG-4000" : "DEC-RUG-3000", w / 2, cz] as Bit] : []), ...move(back, x, 0),
        ...(sides ? [...move(turned(side, 90), 0, deep + gap), ...move(turned(side, -90), w - deep, deep + gap)] : []),
        [["COF-REC-1300", "COF-RND-1000"], w / 2, cz], ["LGT-CHN-1200", w / 2, cz],
        ...(n.tables && small && sides ? [[small.code, deep / 2, deep / 2] as Bit, [small.code, w - deep / 2, deep / 2] as Bit] : []),
        ...(n.coffee ? [["MAJ-CNS-1200", w / 2, d + 900, 180] as Bit] : []),
      ], ...(n.coffee && { d: d + 1_150 }) };
    },
  },
  reading: {
    label: "Reading corner", hint: "Armchair, lamp, side table and shelves", part: "Living", fits: everyone,
    types: { lounge: { label: "Lounge chair", hint: "Low and soft" }, wing: { label: "Wing chair", hint: "High back" }, recliner: { label: "Recliner", hint: "Leans back, with a foot rest" } },
    asks: { chairs: count("Chairs", 1, 4), shelf: tick("Book shelf") },
    make: (m) => beside(300, m.n.shelf ? one(m.f, "STO-SHL-900") : NOTHING, ...times(m.n.chairs, reading(m, { lounge: "ARM-LNG", wing: "ARM-WNG", recliner: "ARM-RCL" }[m.type]))),
  },

  bed: {
    label: "Bedroom set", hint: "Bed, side tables, lamps and wardrobe", part: "Sleeping and dressing", fits: ["home", "hotel"],
    types: { king: { label: "King", hint: "180 cm mattress" }, queen: { label: "Queen", hint: "160 cm mattress" }, twin: { label: "Two singles", hint: "For guests and hotels" }, storage: { label: "King with storage", hint: "Mattress lifts up" }, wing: { label: "Wingback king", hint: "Tall padded headboard" } },
    asks: { wardrobe: count("Wardrobe in metres", 2, 5, 0), bench: tick("Bench at the foot", 0), rug: tick("Rug"), dresser: tick("Dressing table", 0) },
    make: sleeping,
  },
  suite: {
    label: "Bedroom with bathroom", hint: "Bed, wardrobe, and its own bathroom by the door", part: "Sleeping and dressing", fits: ["hotel", "home"],
    types: { king: { label: "King", hint: "180 cm mattress" }, queen: { label: "Queen", hint: "160 cm mattress" }, twin: { label: "Two singles", hint: "For guests and hotels" } },
    asks: { wardrobe: count("Wardrobe in metres", 2, 4, 1), bench: tick("Bench at the foot", 0), rug: tick("Rug"), dresser: tick("Dressing table", 0) },
    make(m) {
      const bed = sleeping(m);
      const v = m.f.piece(...m.at("BTH-VFL-800", "BTH-VAN-800", "BTH-VFL-1000"));
      if (isEmpty(bed) || !v) return bed;
      const wet = beside(150, over(one(m.f, v.code), [["BTH-MRD-800", v.w / 2, 25, 0, 1_150]]), one(m.f, ...m.at("BTH-CCW", "BTH-WHC", "BTH-WHC")), one(m.f, ...m.at("BTH-SCR-800", "BTH-SCR-900", "BTH-SHW-1200")));
      const across = 1_350;
      const w = Math.max(bed.w, wet.w + across + 100);
      const [back, right, d] = [bed.d + 750, wet.w + 250, bed.d + 750 + 2_150];
      const far = Infinity;
      return {
        w, d, bits: [...move(bed, w - bed.w, 0), ...move(turned(wet, 180), 100, d - wet.d)],
        inner: [{ path: [[-far, back], [right, back]] }, { path: [[right, back], [right, back + 150]] }, { path: [[right, back + 150], [right, back + 950]], door: true }, { path: [[right, back + 950], [right, far]] }],
        zones: [{ name: "Bedroom", kind: "bed", x: -far, z: 0, w: far, d: back }, { name: "Bathroom", kind: "bathroom", x: -far, z: back, w: right, d: far }],
      };
    },
  },
  wardrobe: {
    label: "Wardrobe or dressing room", hint: "Fitted cupboards by the metre", part: "Sleeping and dressing", fits: ["home", "hotel", "shop"],
    types: { hinged: { label: "Hinged doors", hint: "Opens fully" }, sliding: { label: "Sliding doors", hint: "Saves the floor in front" }, glass: { label: "Glass doors", hint: "Smoked glass with lights" }, walkin: { label: "Walk-in", hint: "Open rails and shelves" }, abaya: { label: "For abayas", hint: "Long hanging space" } },
    asks: { metres: count("Length in metres", 3, 8, 1), both: tick("On two facing walls", 0), island: tick("Island with drawers", 0), mirror: tick("Tall mirror") },
    make(m) {
      const { f, n, type } = m;
      const g = run(f, n.metres, ...{ hinged: ["BDR-WRD-2000", "BDR-WRD-1500", "BDR-WRD-1000"], sliding: ["BDR-SLD-3000x2400", "BDR-SLD-2400x2400", "BDR-SLD-1800x2400", "BDR-SLD-1600x2400"], glass: ["BDR-GLS-3000x2400", "BDR-GLS-2000x2400", "BDR-GLS-1500x2400", "BDR-GLS-1000x2400"], walkin: ["BDR-WIC-3000x2400", "BDR-WIC-2400x2400", "BDR-WIC-1800x2400", "BDR-WIC-1200x2400"], abaya: ["BDR-ABY-1200x2400", "BDR-ABY-1000x2400", "BDR-ABY-800x2400"] }[type]!);
      const isle = n.island ? one(f, ...m.at("BDR-ISL-1200", "BDR-ISL-1500", "BDR-ISL-1800")) : NOTHING;
      const all = before(1_000, g, isle, n.both ? turned(g, 180) : NOTHING);
      return n.mirror ? beside(250, all, one(f, "DEC-MAR-900x2100")) : all;
    },
  },
  kids: {
    label: "Child's room", hint: "Bed, desk, wardrobe and toy storage", part: "Sleeping and dressing", fits: ["home"],
    types: { single: { label: "Single beds", hint: "One for each child" }, bunk: { label: "Bunk beds", hint: "Two children in the floor of one" }, loft: { label: "Loft beds", hint: "Desk or play space under the bed" }, toddler: { label: "Toddler beds", hint: "Low, up to about five years" } },
    asks: { children: count("Children", 2, 4), desks: tick("Desk for each child"), toys: tick("Toy storage") },
    make(m) {
      const { f, n, type } = m;
      const bed = one(f, { single: "BED-SG", bunk: "BED-BNK-1000", loft: "KID-LFT", toddler: "KID-TOD" }[type]!);
      const beds = type === "bunk" ? Math.ceil(n.children / 2) : n.children;
      const work: Group = { w: 1_000, d: 1_100, bits: [["KID-DSK-1000", 500, 275], [["DCH-UPH"], 500, 780, 180]] };
      return beside(500, beside(700, ...times(beds, bed)), n.desks ? before(300, ...times(n.children > 2 ? 2 : 1, beside(200, ...times(Math.min(2, n.children), work)))) : NOTHING, before(400, one(f, "KID-WRD-1000x2100"), n.toys ? one(f, "KID-TOY-1200x800") : NOTHING));
    },
  },
  guest: {
    label: "Hotel room furniture", hint: "Desk, wardrobe, minibar and luggage bench", part: "Sleeping and dressing", fits: ["hotel"],
    types: { standard: { label: "Standard", hint: "1.2 m wardrobe and low minibar" }, large: { label: "Large", hint: "1.5 m wardrobe and tall minibar" } },
    asks: { chair: tick("Lounge chair and table"), screen: tick("Screen") },
    make({ f, n, type }) {
      const big = type === "large";
      const work: Group = { w: 1_300, d: 1_150, bits: [[[big ? "HTL-DSK-1400" : "HTL-DSK-1200"], 650, 275], ["HTL-CHR", 650, 760, 180]] };
      const g = beside(100, one(f, big ? "HTL-WRD-1500x2400" : "HTL-WRD-1200x2100"), one(f, big ? "HTL-MIN-1000x1800" : "HTL-MIN-1000x900"), one(f, "HTL-LUG-1000"), work, n.chair ? before(100, one(f, "ARM-TUB"), one(f, "COF-SID")) : NOTHING);
      return n.screen ? over(g, [["APL-TVS-1450", g.w * 0.55, 30]]) : g;
    },
  },

  display: {
    label: "Wall display", hint: "Shelves along the wall, by the metre", part: "Selling", fits: ["shop", "clinic", "hotel"],
    types: { open: { label: "Open shelves", hint: "For any goods" }, shoes: { label: "Shoes and bags", hint: "Shallow, sloped shelves" }, pharmacy: { label: "Pharmacy", hint: "Narrow shelves and drawers" }, perfume: { label: "Perfume", hint: "Lit cabinets" } },
    asks: { metres: count("Length in metres", 5, 20, 1) },
    make: ({ f, n, type }) => run(f, n.metres, ...{ open: ["RET-WAL-2400", "RET-WAL-1800", "RET-WAL-1200"], shoes: ["RET-SHO-2400x2100", "RET-SHO-1800x2100", "RET-SHO-1200x2100"], pharmacy: ["RET-PHR-1500x2100", "RET-PHR-1200x2100", "RET-PHR-900x2100"], perfume: ["RET-PRF-1500x2100", "RET-PRF-1200x2100", "RET-PRF-900x2100"] }[type]!),
  },
  floor: {
    label: "Sales floor", hint: "Rails, tables, shelves or showcases in the middle", part: "Selling", fits: ["shop"],
    types: { rails: { label: "Clothes rails", hint: "Abayas, dresses and shirts" }, tables: { label: "Display tables", hint: "Folded clothes and gifts" }, aisles: { label: "Shelf aisles", hint: "Groceries and pharmacy" }, jewels: { label: "Glass counters", hint: "Jewellery, watches and phones" } },
    asks: { many: count("How many", 6, 24), figures: count("Mannequin plinths", 0, 4, 0) },
    make({ f, n, type, at }) {
      const g = one(f, ...{ rails: at("RET-RAL-1200", "RET-RAL-1500", "RET-RAL-1800"), tables: at("RET-TBL-1400", "RET-TBL-1800", "RET-TBL-1800"), aisles: at("RET-GND-1500x1400", "RET-GND-2000x1400", "RET-GND-2000x1800"), jewels: at("RET-JWL-1000", "RET-JWL-1500", "RET-JWL-1800") }[type]!);
      return beside(900, rows(times(n.many, g), type === "aisles" ? 0 : 900, 1_200), before(400, ...times(n.figures, one(f, "RET-PLN-900"))));
    },
  },
  cash: {
    label: "Cash desk", hint: "Till counter with a place to stand", part: "Selling", fits: ["shop", "restaurant", "clinic", "hotel"],
    types: { desk: { label: "Cash desk", hint: "For shops and boutiques" }, checkout: { label: "Checkout", hint: "With a belt, for supermarkets" } },
    asks: { many: count("How many", 1, 8), stool: tick("Stool behind") },
    make({ f, n, type, at }) {
      const p = f.piece(...(type === "desk" ? ["RET-CSH"] : at("RET-CHK-1800", "RET-CHK-2200", "RET-CHK-2600")));
      return p ? beside(type === "desk" ? 200 : 900, ...times(n.many, { w: p.w, d: 850 + p.d, bits: [...(n.stool ? [[["CHR-DRF", "CHR-TSK"], p.w / 2, 420] as Bit] : []), [p.code, p.w / 2, 850 + p.d / 2]] })) : NOTHING;
    },
  },

  consult: {
    label: "Doctor's room", hint: "Desk, visitors, couch and medical cabinet", part: "Care and beauty", fits: ["clinic", ...teaching, "hotel"],
    types: { doctor: { label: "Doctor", hint: "L-shaped desk and an examination couch" }, simple: { label: "Advice room", hint: "Desk and visitors only" } },
    asks: { visitors: count("Visitor chairs", 2, 4, 1), cabinet: tick("Medical cabinet") },
    make(m) {
      const { f, n, type } = m;
      const g = before(250, desk(f, type === "doctor" ? m.at("CLN-DOC-1600", "CLN-DOC-1600", "CLN-DOC-1800") : ["EXE-MGR-1400"], task(m)), turned(chairs(f, n.visitors, VISITOR), 180));
      return beside(700, g, beside(250, type === "doctor" ? one(f, ...m.at("CLN-CCH-650", "CLN-CCH-750", "CLN-CCH-750")) : NOTHING, n.cabinet ? turned(one(f, ...m.at("CLN-MED-1200", "CLN-MED-1200", "CLN-MED-1800")), -90) : NOTHING));
    },
  },
  salon: {
    label: "Salon stations", hint: "Mirror, chair and shelf for each stylist", part: "Care and beauty", fits: ["clinic", "hotel"],
    types: { hair: { label: "Hair", hint: "Styling chairs" }, barber: { label: "Barber", hint: "Heavy reclining chairs" }, nails: { label: "Nails", hint: "Tables with two chairs" } },
    asks: { stations: count("Stations", 4, 16), wash: count("Washing chairs", 1, 6, 0) },
    make({ f, n, type, at }) {
      const g: Group = type === "nails" ? { w: 1_100, d: 1_650, bits: [["CHR-TSK", 550, 350], [at("CLN-MNC-900", "CLN-MNC-1100", "CLN-MNC-1300"), 550, 900], [VISITOR, 550, 1_350, 180]] } : { w: 1_300, d: 1_700, bits: [[at("CLN-STN-900", "CLN-STN-900", "CLN-STN-1200"), 650, 200], [[type === "hair" ? "CLN-STY" : "CLN-BRB"], 650, 1_100, 180]] };
      return beside(900, n.stations > 6 ? rows(times(n.stations, g), 200, 900) : beside(200, ...times(n.stations, g)), beside(150, ...times(n.wash, one(f, "CLN-SHM"))));
    },
  },
  treatment: {
    label: "Treatment room", hint: "Couch, stool and cabinet", part: "Care and beauty", fits: ["clinic", "hotel"],
    types: { one: { label: "For one", hint: "One couch in the middle" }, couple: { label: "For two", hint: "Two couches, for spas" } },
    asks: { cabinets: count("Cabinets", 1, 3, 0) },
    make({ f, n, type, at }) {
      const couch = one(f, ...at("CLN-CCH-650", "CLN-CCH-750", "CLN-CCH-750"));
      return beside(700, couch, type === "couple" ? couch : NOTHING, before(300, ...times(n.cabinets, turned(one(f, "CLN-MED-1200"), -90)), one(f, "CHR-TSK")));
    },
  },

  partition: {
    label: "Room partition", hint: "Divide a living room, office or restaurant", part: "Dividing and storing", fits: everyone,
    types: {
      black: { label: "Black-framed glass", hint: "Light passes, sound is less" }, clear: { label: "Frameless glass", hint: "Almost invisible" }, reeded: { label: "Reeded glass", hint: "Light without a clear view" }, mashrabiya: { label: "Mashrabiya", hint: "Carved pattern, half open" }, slats: { label: "Wood slats", hint: "Between living and dining" },
      plants: { label: "Living plants", hint: "Green wall on a base" }, shelves: { label: "Planter shelves", hint: "Shelves with green on top" }, folding: { label: "Folding", hint: "Opens for events" }, gypsum: { label: "Gypsum wall", hint: "Solid, painted" }, door: { label: "Gypsum with a door", hint: "Closes a room" }, acoustic: { label: "Acoustic", hint: "Keeps sound out" }, laminate: { label: "Laminate panels", hint: "Any laminate colour" },
    },
    asks: { metres: count("Length in metres", 4, 16, 1) }, front: 1_200,
    make({ f, n, type }) {
      const g = type === "door" ? beside(0, one(f, "RPT-DOR-2400x2700"), n.metres > 3 ? run(f, n.metres - 2.4, "RPT-GYP-3600x2700", "RPT-GYP-2400x2700", "RPT-GYP-1200x2700") : NOTHING)
        : run(f, n.metres, ...{ black: ["RPT-BLK-4000x2700", "RPT-BLK-3000x2700", "RPT-BLK-2000x2700"], clear: ["RPT-FRM-4000x2700", "RPT-FRM-3000x2700", "RPT-FRM-2000x2700"], reeded: ["RPT-REE-3000x2700", "RPT-REE-2000x2700", "RPT-REE-1200x2700"], mashrabiya: ["RPT-MSH-2400x2700", "RPT-MSH-1800x2700", "RPT-MSH-1200x2700"], slats: ["ACO-SCR-1800", "ACO-SCR-1200"], plants: ["RPT-PLN-1800x2100", "RPT-PLN-1200x2100"], shelves: ["PLN-DIV-1800x2000", "PLN-DIV-1200x2000"], folding: ["RPT-FLD-4800", "RPT-FLD-3600", "RPT-FLD-2400"], gypsum: ["RPT-GYP-4800x2700", "RPT-GYP-3600x2700", "RPT-GYP-2400x2700", "RPT-GYP-1200x2700"], acoustic: ["RPT-ACO-4800x2700", "RPT-ACO-3600x2700", "RPT-ACO-2400x2700"], laminate: ["RPT-LAM-3600x2700", "RPT-LAM-2400x2700", "RPT-LAM-1200x2700"] }[type]!);
      return isEmpty(g) ? g : { ...g, d: g.d + 1_200, bits: move(g, 0, 1_200) };
    },
  },
  storage: {
    label: "Storage wall", hint: "Cupboards, shelves or lockers by the metre", part: "Dividing and storing", fits: everyone,
    types: { low: { label: "Low cabinets", hint: "Also a surface for a printer" }, tall: { label: "Tall cabinets", hint: "Doors, two metres high" }, wall: { label: "Full wall", hint: "Up to the ceiling" }, open: { label: "Open shelves", hint: "Books, files and display" }, glass: { label: "Glass doors", hint: "Shows awards and samples" }, lockers: { label: "Lockers", hint: "For staff bags and phones" } },
    asks: { metres: count("Length in metres", 3, 15, 1) },
    make: ({ f, n, type }) => run(f, n.metres, ...{ low: ["STO-SLD-1600x760", "STO-SLD-1200x760", "STO-SLD-1000x760", "STO-LOW-800"], tall: ["STO-TAL-1000", "STO-TAL-800"], wall: ["STO-WLL-3200x2400", "STO-WLL-2400x2400", "STO-WLL-1600x2400"], open: ["STO-SHL-2100", "STO-SHL-1400", "STO-SHL-900"], glass: ["STO-GLS-1200x2100", "STO-GLS-1000x2100", "STO-GLS-800x2100"], lockers: ["STO-LCK-1400", "STO-LCK-1050"] }[type]!),
  },

  prayer: {
    label: "Prayer room", hint: "Carpet, Quran shelf and shoe rack", part: "Prayer, washing and outdoors", fits: everyone,
    types: { open: { label: "Open", hint: "One space" }, screened: { label: "With a screen", hint: "A carved screen divides the space" } },
    asks: { people: count("People", 8, 40, 2), shoes: tick("Shoe rack"), wash: count("Ablution seats", 0, 6, 0) },
    make({ f, n, type }) {
      // A place to pray is about 60 by 120 cm.
      const carpets = n.people <= 4 ? times(1, one(f, "PRY-CPT-2400")) : n.people <= 6 ? times(1, one(f, "PRY-CPT-3600")) : n.people <= 16 ? times(1, one(f, "PRY-CPT-4800")) : times(Math.ceil(n.people / 30), one(f, "PRY-CPT-6000"));
      const shelf = one(f, n.people > 8 ? "PRY-SHL-1200x1200" : "PRY-SHL-800x1200");
      return before(350, before(300, before(400, ...carpets), type === "screened" ? run(f, 2.4, "PRY-SCR-2400x2100") : NOTHING), beside(400, shelf, n.shoes ? one(f, n.people > 8 ? "PRY-SHO-1800x900" : "PRY-SHO-1200x900") : NOTHING, beside(250, ...times(n.wash, one(f, "PRY-ABL-450")))));
    },
  },
  bathroom: {
    label: "Bathroom", hint: "Basin, mirror, toilet, shower or bath", part: "Prayer, washing and outdoors", fits: everyone,
    types: { guest: { label: "Guest toilet", hint: "Basin and toilet" }, shower: { label: "With shower", hint: "Glass shower" }, bath: { label: "With bath", hint: "Free-standing bath" }, full: { label: "Shower and bath", hint: "For master bedrooms" } },
    asks: { basins: count("Basins", 1, 4) },
    make({ f, n, type, at }) {
      const v = f.piece(...at("BTH-VFL-800", "BTH-VAN-800", "BTH-VFL-1000"));
      if (!v) return NOTHING;
      const basins = over(beside(100, ...times(n.basins, one(f, v.code))), Array.from({ length: n.basins }, (_, i): Bit => ["BTH-MRD-800", i * (v.w + 100) + v.w / 2, 25, 0, 1_150]));
      return beside(250, basins, one(f, ...at("BTH-CCW", "BTH-WHC", "BTH-WHC")), type === "shower" || type === "full" ? one(f, ...at("BTH-SCR-800", "BTH-SCR-900", "BTH-SHW-1200")) : NOTHING, type === "bath" || type === "full" ? one(f, ...at("BTH-TUB-1500", "BTH-TUB-1700", "BTH-TUB-1700")) : NOTHING);
    },
  },
  washrooms: {
    label: "Washroom with cubicles", hint: "A row of cubicles and a wash trough", part: "Prayer, washing and outdoors", fits: ["office", "restaurant", "shop", "clinic", "hotel", ...teaching, "community"],
    types: { cubicles: { label: "Cubicles", hint: "One wash trough across from them" } },
    asks: { cubicles: count("Cubicles", 3, 10, 1), mirror: tick("Mirrors") },
    make({ f, n }) {
      const c = beside(0, ...times(n.cubicles, one(f, "EDU-WCC")));
      const t = run(f, Math.max(1.2, n.cubicles * 0.65), "EDU-WSH-2400", "EDU-WSH-1800", "EDU-WSH-1200");
      return beside(1_100, c, turned(over(t, n.mirror ? Array.from({ length: Math.max(1, Math.floor(t.w / 900)) }, (_, i, ): Bit => ["BTH-MRD-800", (t.w / Math.max(1, Math.floor(t.w / 900))) * (i + 0.5), 25, 0, 1_150]) : []), -90));
    },
  },
  outdoor: {
    label: "Terrace or garden", hint: "Sofas, dining or sunbeds outside", part: "Prayer, washing and outdoors", fits: ["home", "restaurant", "hotel", "community", "office"],
    types: { lounge: { label: "Sofas", hint: "Sofa, chairs and a low table" }, dining: { label: "Dining", hint: "Table, chairs and a parasol" }, pool: { label: "Pool side", hint: "Sunbeds and parasols" }, majlis: { label: "Outdoor majlis", hint: "Facing seats around a fire table" } },
    asks: { people: count("People", 6, 24, 2, 1), shade: tick("Parasols"), plants: tick("Plants") },
    make(m) {
      const { f, n, type, at } = m;
      const shade = (g: Group): Group => (n.shade && !isEmpty(g) ? { ...g, bits: [...g.bits, mid(g, "OUT-PAR")] } : g);
      const plant = n.plants ? one(f, "PLN-OLV-800", ...PLANT) : NOTHING;
      if (type === "dining") return beside(400, plant, rows(split(n.people, [6]).map((_, i, all) => { const t = f.piece(...at("OUT-TBL", "OUT-TLG-2000", "OUT-TLG-2400")); return t ? shade(around(f, t, ["OUT-CHR"], i === all.length - 1 ? n.people - i * 6 : 6, 560)) : NOTHING; }), 900));
      if (type === "pool") { const bed = one(f, ...at("OUT-SUN-700", "OUT-SUN-800", "OUT-SUN-800")); return beside(400, plant, rows(split(n.people, [2]).map((_, i, all) => shade(beside(500, ...times(i === all.length - 1 && n.people % 2 ? 1 : 2, bed)))), 900)); }
      if (type === "majlis") { const s = run(f, Math.max(1.8, n.people * 0.3), "MAJ-OUT-3000", "MAJ-OUT-2400", "MAJ-OUT-1800"); return beside(400, plant, before(500, s, one(f, ...at("OUT-FIR-800", "OUT-FIR-1000", "OUT-FIR-1200")), turned(s, 180))); }
      const place = (here: number) => { const sofa = one(f, here > 3 ? "OUT-SOF-2200" : "OUT-SOF-1500"); const rest = here - (here > 3 ? 3 : 2); return shade(before(350, sofa, one(f, ...at("OUT-COF-900", "OUT-COF-1100", "OUT-COF-1300")), rest > 0 ? turned(chairs(f, rest, ["OUT-LNG"], 200), 180) : NOTHING)); };
      return beside(400, plant, rows(split(n.people, [6]).map((_, i, all) => place(i === all.length - 1 ? n.people - i * 6 : 6)), 900));
    },
  },
} satisfies Record<string, SetInfo>;
export type SetKey = keyof typeof SETS;
export const SET_KEYS = Object.keys(SETS) as SetKey[];
export const setInfo = (k: SetKey): SetInfo => SETS[k];
export const isSet = (k: string): k is SetKey => Object.hasOwn(SETS, k);

/** People around a table of any size: the ends first when there are enough, the rest shared by both sides. */
function around(f: Shelf, t: Piece, chair: string[], n: number, pitch: number, ends = false): Group {
  const c = f.piece(...chair);
  const [cw, cd] = [c?.w ?? 500, c?.d ?? 550];
  const reach = cd - 130;
  const heads = ends && n > 2 && n % 2 === 0 ? 2 : 0;
  const [top, bottom] = [Math.ceil((n - heads) / 2), Math.floor((n - heads) / 2)];
  const step = Math.max(cw + 20, Math.min(t.w / Math.max(1, top), pitch * 1.6));
  const w = Math.max(t.w, top * step) + (heads ? reach * 2 : 0);
  const d = t.d + reach * 2;
  const line = (k: number, v: number, turn: number) => Array.from({ length: k }, (_, i): Bit => [chair, w / 2 + (i - (k - 1) / 2) * step, v, turn]);
  return { w, d, bits: [[t.code, w / 2, d / 2], ...line(top, cd / 2, 0), ...line(bottom, d - cd / 2, 180), ...(heads ? ([[chair, w / 2 - t.w / 2 - reach + cd / 2, d / 2, 90], [chair, w / 2 + t.w / 2 + reach - cd / 2, d / 2, -90]] as Bit[]) : [])] };
}
/** Two tables end to end. */
function joined(f: Shelf, t: Piece, chair: string[], n: number): Group {
  const g = around(f, { ...t, w: t.w * 2 }, chair, n, 600, true);
  const [, u, v] = g.bits[0];
  return { ...g, bits: [[t.code, u - t.w / 2, v], [t.code, u + t.w / 2, v], ...g.bits.slice(1)] };
}
/** Seats for people who wait, with a table between them. */
function seating(m: Make, seats: number, type: string, table: boolean): Group {
  const { f, at } = m;
  if (!seats) return NOTHING;
  if (type === "links") {
    // A frame has 2, 3 or 4 seats.
    const bench = split(seats, [4, 3, 2]).map((s) => one(f, { 4: "CHR-LNK-2400", 3: "CHR-LNK-1800", 2: "CHR-LNK-1200" }[s]!));
    return bench.length > 2 ? rows(bench, 300, 1_100) : beside(200, ...bench, table ? one(f, "COF-SID") : NOTHING);
  }
  const low = table ? one(f, "COF-RND-800") : NOTHING;
  const islands = split(seats, type === "sofas" ? [6, 4, 2] : [4]).map((_, i, all) => (i === all.length - 1 ? seats - all.slice(0, -1).reduce((s, x) => s + x, 0) : all[i]));
  return rows(islands.map((here) => {
    if (type === "sofas") {
      const s = one(f, ...at("SOF-LOB-1500", "SOF-2", "SOF-LOB-2000"));
      const loose = Math.max(0, here - 4);
      const g = before(450, s, low, here > 2 ? turned(s, 180) : NOTHING);
      return loose ? beside(250, g, before(250, ...times(loose, turned(one(f, "ARM-TUB"), -90)))) : g;
    }
    const two = (k: number) => beside(200, ...times(k, one(f, ...at("ARM-SLP", "ARM-TUB", "ARM-SWV"))));
    return before(400, two(Math.ceil(here / 2)), low, here > 1 ? turned(two(Math.floor(here / 2)), 180) : NOTHING);
  }), 700);
}
const reading = (m: Make, code?: string): Group => beside(80, one(m.f, ...(code ? [code] : m.at("ARM-SLP", "ARM-LNG", "ARM-WNG"))), before(150, one(m.f, "COF-SID"), one(m.f, "LGT-FLR")));

// One set, ready to show ---------------------------------------------------------------------

export type Choice = { key: SetKey; type: string; level: Level; n: Answers };
/** The usual answers, or the given ones kept within their limits. */
export function choice(key: SetKey, given: { type?: string; level?: Level; n?: Partial<Answers> } = {}): Choice {
  const s = setInfo(key);
  const n = Object.fromEntries(Object.entries(s.asks).map(([k, a]) => { const v = Math.round(Number(given.n?.[k] ?? a.usual)); return [k, Math.min(a.max, Math.max(a.min, Number.isFinite(v) ? v : a.usual))]; }));
  return { key, type: given.type && Object.hasOwn(s.types, given.type) ? given.type : Object.keys(s.types)[0], level: given.level ?? "mid", n };
}
const SIDE = 600;
/** The set in a room of its own: free floor at the sides and in front. `size` is the floor it needs. */
export function setRoom(c: Choice, pieces: Piece[]): { data: RoomData; size: { w: number; d: number } } {
  const s = setInfo(c.key);
  const byCode = new Map(pieces.map((p) => [p.code, p]));
  const f: Shelf = { piece: (...codes) => codes.map((x) => byCode.get(x)).find(Boolean) };
  const g = s.make({ f, type: c.type, n: c.n, at: (b, m, p) => [...new Set([{ budget: b, mid: m, premium: p }[c.level], m, b, p])] });
  const [w, d] = [g.w + 2 * SIDE, g.d + (s.front ?? 900)].map((v) => Math.min(30_000, Math.max(2_400, Math.ceil(v / 100) * 100)));
  const data: RoomData = { room: { w, d, h: 3_000 }, floor: null, walls: null, priceFinishes: false, carcass: null, worktop: null, sheet: { l: 2_800, w: 2_070, kerf: 4, trim: 10 }, units: [], items: [] };
  const dx = (w - g.w) / 2;
  for (const [codes, u, v, turn = 0, y] of g.bits) {
    const p = f.piece(...(typeof codes === "string" ? [codes] : codes));
    if (!p) continue;
    const i = newItem(data, p, { x: u + dx, z: v, turn: ((((Math.round(turn) + 180) % 360) + 360) % 360) - 180, ...(y != null && { y }) });
    data.items.push({ ...i, label: i.label.slice(0, 120), id: `p${data.items.length + 1}` });
  }
  if (g.inner) {
    const at = ([u, v]: [number, number]): [number, number] => [u === -Infinity ? 0 : u === Infinity ? w : Math.round(u + dx), v === Infinity ? d : Math.round(v)];
    data.partitions = g.inner.map(({ path, door = false }, n) => { const p = f.piece(door ? "DOR-FLS-900x2100" : "RPT-GYP-3600x3000"); return { id: `w${n + 1}`, kind: "solid", door, path: path.map(at), productId: p?.id ?? null, name: p?.name ?? "Partition", piece: { w: p?.w ?? 1_000, h: p?.h ?? 3_000 } }; });
    data.zones = g.zones?.map((q) => { const [x, z] = at([q.x, q.z]); return { ...q, x, z, w: q.w === Infinity ? w : Math.round(q.w + dx), d: q.d === Infinity ? d - z : Math.round(q.d) }; });
  }
  return { data, size: { w: Math.round(g.w), d: Math.round(g.d) } };
}

export type Counted = { id: string; name: string; many: number };
/** What is in it: each product once, with its number. */
export function counted(d: RoomData): Counted[] {
  const out = new Map<string, Counted>();
  for (const i of d.items) if (i.productId) out.set(i.productId, { id: i.productId, name: i.label, many: (out.get(i.productId)?.many ?? 0) + 1 });
  return [...out.values()];
}

/** Puts a set into a room that already has things in it: on the first free floor from the back, or in the middle if there is none. */
export function addToRoom(room: RoomData, set: RoomData): { data: RoomData; fits: boolean } {
  const flat = (i: RoomData["items"][number]) => i.h < 30 || i.y > 1_900;
  const box = (i: RoomData["items"][number]) => { const a = (i.turn * Math.PI) / 180; const [p, q] = [(Math.abs(i.w * Math.cos(a)) + Math.abs(i.d * Math.sin(a))) / 2, (Math.abs(i.d * Math.cos(a)) + Math.abs(i.w * Math.sin(a))) / 2]; return { x0: i.x - p, x1: i.x + p, z0: i.z - q, z1: i.z + q }; };
  const own = set.items.map(box);
  const [x0, z0] = [Math.min(...own.map((b) => b.x0)), Math.min(...own.map((b) => b.z0))];
  const [w, d] = [Math.max(...own.map((b) => b.x1)) - x0, Math.max(...own.map((b) => b.z1)) - z0];
  const walls = (room.partitions ?? []).flatMap((p) => p.path.slice(1).map((b, n) => ({ x0: Math.min(b[0], p.path[n][0]) - 60, x1: Math.max(b[0], p.path[n][0]) + 60, z0: Math.min(b[1], p.path[n][1]) - 60, z1: Math.max(b[1], p.path[n][1]) + 60 })));
  const units = room.units.map((u) => (u.wall === "left" ? { x0: 0, x1: u.d, z0: u.x, z1: u.x + u.w } : u.wall === "right" ? { x0: room.room.w - u.d, x1: room.room.w, z0: u.x, z1: u.x + u.w } : u.wall === "back" ? { x0: u.x, x1: u.x + u.w, z0: 0, z1: u.d } : { x0: u.x, x1: u.x + u.w, z0: room.room.d / 2 - u.d, z1: room.room.d / 2 + u.d }));
  const cut = room.room.cut ? [{ x0: room.room.cut.side === "left" ? 0 : room.room.w - room.room.cut.w, x1: room.room.cut.side === "left" ? room.room.cut.w : room.room.w, z0: room.room.d - room.room.cut.d, z1: room.room.d }] : [];
  const taken = [...room.items.filter((i) => !flat(i)).map(box), ...walls, ...units, ...cut];
  let spot: [number, number] | null = null;
  const step = 200;
  for (let z = 0; z + d <= room.room.d + 1 && !spot; z += step)
    for (let x = 0; x + w <= room.room.w + 1; x += step)
      if (!taken.some((t) => x < t.x1 && t.x0 < x + w && z < t.z1 && t.z0 < z + d)) { spot = [x, z]; break; }
  const [px, pz] = spot ?? [Math.max(0, (room.room.w - w) / 2), Math.max(0, (room.room.d - d) / 2)];
  let last = Math.max(0, ...[...room.units, ...room.items].map((x) => Number(x.id.slice(1)) || 0));
  const items = set.items.map((i) => { const moved = { ...i, id: `p${++last}`, x: Math.round(i.x - x0 + px), z: Math.round(i.z - z0 + pz), y: i.y > 1_900 ? Math.max(0, room.room.h - i.h) : i.y }; return { ...moved, ...keepInside(moved, room.room) }; });
  return { data: { ...room, items: [...room.items, ...items] }, fits: !!spot };
}

/** Every catalogue code the sets may use. A test keeps this list complete. */
export const SET_CODES = `
ACO-FOUR ACO-ONE ACO-SCR-1200 ACO-SCR-1800 ACO-SOF-1600 ACO-SOF-2000 ACO-TWO APL-FRG-600x1750 APL-FRG-700x1900 APL-HOB-780 APL-HOD-900 APL-TVS-1450 APL-TVS-1670 APL-TVS-1900 ARM-BEN-1200
ARM-BEN-1600 ARM-LNG ARM-POF-500 ARM-RCL ARM-SLP ARM-SWV ARM-TUB ARM-WNG BDR-ABY-1000x2400 BDR-ABY-1200x2400 BDR-ABY-800x2400 BDR-DLT-1200 BDR-GLS-1000x2400 BDR-GLS-1500x2400
BDR-GLS-2000x2400 BDR-GLS-3000x2400 BDR-ISL-1200 BDR-ISL-1500 BDR-ISL-1800 BDR-SID BDR-SLD-1600x2400 BDR-SLD-1800x2400 BDR-SLD-2000x2400 BDR-SLD-2400x2400 BDR-SLD-3000x2400 BDR-WIC-1200x2400
BDR-WIC-1800x2400 BDR-WIC-2400x2400 BDR-WIC-3000x2400 BDR-WRD-1000 BDR-WRD-1500 BDR-WRD-2000 BED-BNK-1000 BED-KG-1900 BED-QN BED-SG BED-STO-1900 BED-WNG-1950 BTH-CCW BTH-MRD-800 BTH-SCR-800
BTH-SCR-900 BTH-SHW-1200 BTH-TUB-1500 BTH-TUB-1700 BTH-VAN-800 BTH-VFL-1000 BTH-VFL-800 BTH-WHC CAF-650 CAF-BNQ-1800 CAF-BNQ-2400 CAF-BNQ-3000 CAF-CNT-2000 CAF-CNT-3000 CAF-COM-2400
CAF-COM-3000 CAF-CRV-2000 CAF-CRV-2600 CAF-CRV-3200 CAF-DBL-1200 CAF-DBL-1400 CAF-DBL-1600 CAF-DSP-1200 CAF-DSP-1800 CAF-DSP-2400 CAF-HGT-600 CAF-HGT-700 CAF-HGT-800 CAF-HST CAF-JUC-1800
CAF-JUC-2400 CAF-JUC-3000 CAF-LOW CAF-RND-900 CAF-SQ CAF-STL CAF-STN-1200x700 CAF-STN-1200x800 CAF-STN-700 CAF-STN-800 CAF-WTR-1000x1200 CAF-WTR-1000x950 CAF-WTR-1200x1200 CAF-WTR-1200x950
CAF-WTR-800x1200 CAF-WTR-800x950 CHR-CNF CHR-DRF CHR-ERG CHR-EXE CHR-EXM CHR-LNK-1200 CHR-LNK-1800 CHR-LNK-2400 CHR-MTG CHR-STK CHR-TAB CHR-TSH CHR-TSK CHR-TSN CHR-VIS CLN-BRB CLN-CCH-650
CLN-CCH-750 CLN-DOC-1600 CLN-DOC-1800 CLN-MED-1200 CLN-MED-1800 CLN-MNC-1100 CLN-MNC-1300 CLN-MNC-900 CLN-SHM CLN-STN-1200 CLN-STN-900 CLN-STY COF-MRB-1200 COF-REC-1100 COF-REC-1300
COF-RND-1000 COF-RND-800 COF-SID DCH-STK DCH-UPH DCH-VLV DCH-WSH DEC-MAR-900x2100 DEC-RUG-3000 DEC-RUG-4000 DEC-WOL-3500 DIN-EXT-1400 DIN-EXT-1600 DIN-EXT-2000 DIN-REC-1600 DIN-REC-2000
DIN-REC-2400 DIN-REC-3000 DIN-RLG-1800 DIN-RLG-2000 DIN-RND-1200 DIN-RND-1500 DIN-STN-1600 DIN-STN-2000 DIN-STN-2400 DIN-STN-2800 EDU-CHR EDU-DS2-1200 EDU-LAB-1800 EDU-LIB-1200x1200
EDU-NUR-1200 EDU-NUR-1000 EDU-TCH-1200 EDU-TCH-1400 EDU-WBD-2400x1200 EDU-WBD-3000x1200 EXE-CDR-1600 EXE-CDR-2000 EXE-CRD-1600 EXE-DSK-1800 EXE-DSK-2200 EXE-LTH-1800 EXE-LTH-2200 EXE-LTH-2800
EXE-MGR-1400 EXE-MGR-1600 EXE-MGR-1800 EXE-RET-1800 EXE-RET-2000 EXE-RET-2400 EXE-WAL-2400x2100 EXE-WAL-3000x2400 EXE-WAL-3600x2400 HTL-CHR HTL-DSK-1200 HTL-DSK-1400 HTL-LUG-1000
HTL-MIN-1000x1800 HTL-MIN-1000x900 HTL-WRD-1200x2100 HTL-WRD-1500x2400 KID-DSK-1000 KID-LFT KID-TOD KID-TOY-1200x800 KID-WRD-1000x2100 KIT-BAS-600 KIT-BAS-900 KIT-DRW-900 KIT-ISL-1800
KIT-OVN-600x2100 KIT-SNK-800 KIT-TAL KIT-WAL-600 KIT-WAL-900 LGT-CHN-1200 LGT-DOM-400 LGT-DOM-600 LGT-FLR LGT-LIN-1200 LGT-LIN-1800 LGT-TRI LGT-WBD MAJ-CNS-1200 MAJ-FLR-1800 MAJ-FLR-2400
MAJ-FLR-3000 MAJ-FLR-3600 MAJ-MOD-2400 MAJ-MOD-3200 MAJ-MOD-4000 MAJ-OUT-1800 MAJ-OUT-2400 MAJ-OUT-3000 MAJ-STR-2400 MAJ-STR-3200 MAJ-STR-4000 MAJ-TBL MAJ-TUF-2000 MAJ-TUF-2800 MAJ-TUF-3600
MAJ-TUF-4400 MTG-BOT-2400 MTG-BOT-3000 MTG-BOT-3600 MTG-BOT-4200 MTG-BOT-4800 MTG-BOT-6000 MTG-FLD-1400 MTG-HGH-1600 MTG-HGH-2400 MTG-REC-2000 MTG-REC-2400 MTG-REC-3600 MTG-REC-4800
MTG-RND-1200 MTG-STN-2400 MTG-STN-3200 MTG-STN-4000 MTG-TRN-1400 OUT-CHR OUT-COF-1100 OUT-COF-1300 OUT-COF-900 OUT-FIR-1000 OUT-FIR-1200 OUT-FIR-800 OUT-LNG OUT-PAR OUT-SOF-1500 OUT-SOF-2200
OUT-SUN-700 OUT-SUN-800 OUT-TBL OUT-TLG-2000 OUT-TLG-2400 PLN-DIV-1200x2000 PLN-DIV-1800x2000 PLN-OLV-600 PLN-OLV-800 PLN-PLM-800 PLN-TRE-700 PRY-ABL-450 PRY-CPT-2400 PRY-CPT-3600
PRY-CPT-4800 PRY-CPT-6000 PRY-SCR-2400x2100 PRY-SHL-1200x1200 PRY-SHL-800x1200 PRY-SHO-1200x900 PRY-SHO-1800x900 REC-ACC-2400 REC-ACC-2800 REC-ACC-3600 REC-BAR-2400 REC-BAR-3600 REC-CMP-1200
REC-CMP-1400 REC-CUR-2400 REC-CUR-3200 REC-FLU-1600 REC-FLU-2400 REC-FLU-3200 REC-STN-1800 REC-STN-2600 REC-STN-3600 REC-STR-1600 REC-STR-2400 REC-STR-3000 RET-CHK-1800 RET-CHK-2200
RET-CHK-2600 RET-CSH RET-GND-1500x1400 RET-GND-2000x1400 RET-GND-2000x1800 RET-JWL-1000 RET-JWL-1500 RET-JWL-1800 RET-PHR-1200x2100 RET-PHR-1500x2100 RET-PHR-900x2100 RET-PLN-900
RET-PRF-1200x2100 RET-PRF-1500x2100 RET-PRF-900x2100 RET-RAL-1200 RET-RAL-1500 RET-RAL-1800 RET-SHO-1200x2100 RET-SHO-1800x2100 RET-SHO-2400x2100 RET-TBL-1400 RET-TBL-1800 RET-WAL-1200
RET-WAL-1800 RET-WAL-2400 RPT-ACO-2400x2700 RPT-ACO-3600x2700 RPT-ACO-4800x2700 RPT-BLK-2000x2700 RPT-BLK-3000x2700 RPT-BLK-4000x2700 RPT-DOR-2400x2700 RPT-FLD-2400 RPT-FLD-3600 RPT-FLD-4800
RPT-FRM-2000x2700 RPT-FRM-3000x2700 RPT-FRM-4000x2700 RPT-GYP-1200x2700 RPT-GYP-2400x2700 RPT-GYP-3600x2700 RPT-GYP-4800x2700 RPT-LAM-1200x2700 RPT-LAM-2400x2700 RPT-LAM-3600x2700
RPT-MSH-1200x2700 RPT-MSH-1800x2700 RPT-MSH-2400x2700 RPT-PLN-1200x2100 RPT-PLN-1800x2100 RPT-REE-1200x2700 RPT-REE-2000x2700 RPT-REE-3000x2700 SID-FLU-1200 SID-FLU-1500 SID-FLU-1800 SOF-2
SOF-3-2200 SOF-3-2500 SOF-4 SOF-CHS-2500 SOF-CRV-2200 SOF-CRV-2600 SOF-CRV-3000 SOF-L-2800 SOF-L-3300 SOF-LOB-1500 SOF-LOB-2000 SOF-LXL-3800 SOF-MOD-2700 SOF-RCL-1700 SOF-RCL-2300
SOF-SLM-2000 SOF-U-3200 SOF-U-3600 SOF-U-4200 STO-GLS-1000x2100 STO-GLS-1200x2100 STO-GLS-800x2100 STO-LCK-1050 STO-LCK-1400 STO-LOW-1200 STO-LOW-800 STO-MOB STO-PED STO-SHL-1400
STO-SHL-2100 STO-SHL-900 STO-SLD-1000x760 STO-SLD-1200x760 STO-SLD-1600x760 STO-TAL-1000 STO-TAL-800 STO-WLL-1600x2400 STO-WLL-2400x2400 STO-WLL-3200x2400 TVU-CMP-1000 TVU-CMP-1400
TVU-DRW-1800 TVU-DRW-2200 TVU-DRW-2600 TVU-FLT-1500 TVU-FLT-1800 TVU-FLT-2100 TVU-FLT-2400 TVU-FLT-2700 TVU-FLT-3000 TVW-FIR-3600x2700 TVW-FIR-4200x2700 TVW-FLT-3000 TVW-FLT-3600
TVW-FLT-4200 TVW-MRB-2400x2400 TVW-MRB-3000x2700 TVW-MRB-3600x2700 TVW-MRB-4200x2700 TVW-SHL-3200x2700 TVW-SHL-3800x2700 TVW-SHL-4400x2700 TVW-SHL-5000x2700 WKS-1-1200 WKS-1-1400 WKS-10-7000
WKS-10-8000 WKS-2-1400 WKS-2-1600 WKS-4-2800 WKS-4-3200 WKS-6-4200 WKS-6-4800 WKS-8-5600 WKS-8-6400 WKS-CC4-3600 WKS-CC4-4000 WKS-CC4-4800 WKS-COR-1400 WKS-COR-1600 WKS-COR-1800 WKS-L1-1200
WKS-L1-1400 WKS-L1-1600 WKS-SB2-1400 WKS-SB2-1600 WKS-SB2-1800 WKS-SIT-1400 WKS-SIT-1600
EDU-CMP-1200 EDU-LCT EDU-CAN-1800 EDU-BNC-1800 EDU-ART-1800 EDU-ART-1500 EDU-EAS EDU-SND EDU-NAP EDU-CUB-1200 EDU-CUB-1500 EDU-MAT-3000 EDU-WCC EDU-WSH-1200 EDU-WSH-1800 EDU-WSH-2400
DOR-FLS-900x2100 RPT-GYP-3600x3000 EDU-AUD EDU-LAB-1500 EDU-LIB-1200x1800 KID-COT KID-PUF-350 KID-PUF-450 KID-RDG-1200 KID-TOY-1600x800
`.trim().split(/\s+/);
