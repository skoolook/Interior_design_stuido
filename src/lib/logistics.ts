/**
 * Which truck, which day, which orders together, and in what order to drive. Weights, sizes and
 * driving times are working figures to plan with, never exact. No database, so it can be unit-tested.
 */
import { western } from "./digits";
import { addDays } from "./procurement";

// Where things are ------------------------------------------------------------------------------------

/** The middle of an area, roughly. Close enough to group stops, not to find a door. */
const AREAS: Record<string, [lat: number, lon: number]> = {
  "Jebel Ali Free Zone": [25.0, 55.09], "Jebel Ali Industrial": [24.99, 55.12], "Jebel Ali": [25.01, 55.11], "National Industries Park": [24.98, 55.17], "Dubai Investment Park": [24.99, 55.17], "Dubai Industrial City": [24.86, 55.09], "Dubai South": [24.9, 55.15],
  "Al Quoz": [25.14, 55.23], "Ras Al Khor": [25.18, 55.35], "Al Qusais": [25.28, 55.38], "Umm Ramool": [25.23, 55.37], "Al Warsan": [25.16, 55.42], "Dragon Mart": [25.17, 55.42], "International City": [25.16, 55.41], "Deira": [25.27, 55.32], "Naif": [25.27, 55.31], "Bur Dubai": [25.26, 55.29], "Karama": [25.25, 55.3], "Oud Metha": [25.24, 55.31], "Al Barsha": [25.11, 55.2],
  "Dubai Marina": [25.08, 55.14], "Jumeirah Beach Residence": [25.08, 55.13], "JBR": [25.08, 55.13], "Bluewaters": [25.08, 55.12], "Palm Jumeirah": [25.11, 55.14], "Jumeirah Lake Towers": [25.07, 55.14], "JLT": [25.07, 55.14], "Internet City": [25.09, 55.16], "Media City": [25.09, 55.15], "Knowledge Park": [25.1, 55.16],
  "Business Bay": [25.19, 55.27], "Downtown": [25.2, 55.27], "DIFC": [25.21, 55.28], "City Walk": [25.21, 55.26], "Dubai Creek Harbour": [25.2, 55.34], "Creek Harbour": [25.2, 55.34], "Umm Suqeim": [25.15, 55.2], "Jumeirah": [25.2, 55.24], "Meydan": [25.16, 55.3], "Mohammed Bin Rashid City": [25.17, 55.31], "MBR City": [25.17, 55.31], "Nad Al Sheba": [25.15, 55.34], "Dubai Hills": [25.1, 55.25], "Al Barari": [25.09, 55.32],
  "Jumeirah Village Circle": [25.06, 55.21], "JVC": [25.06, 55.21], "Jumeirah Village Triangle": [25.05, 55.19], "JVT": [25.05, 55.19], "Al Furjan": [25.03, 55.15], "Discovery Gardens": [25.04, 55.14], "Jumeirah Golf Estates": [25.02, 55.2], "Jumeirah Park": [25.05, 55.16], "Jumeirah Islands": [25.06, 55.16], "Emirates Hills": [25.07, 55.17], "The Springs": [25.06, 55.18], "The Meadows": [25.07, 55.16], "The Lakes": [25.08, 55.17], "The Greens": [25.1, 55.17],
  "Sports City": [25.04, 55.22], "Motor City": [25.05, 55.24], "Arabian Ranches": [25.05, 55.27], "Mudon": [25.02, 55.27], "Damac Hills": [25.03, 55.25], "Damac Lagoons": [25.01, 55.24], "Tilal Al Ghaf": [25.02, 55.22], "Town Square": [25.0, 55.29], "Silicon Oasis": [25.12, 55.38], "Mirdif": [25.22, 55.42], "Al Nahda": [25.29, 55.37], "Al Warqa": [25.19, 55.41], "Al Khawaneej": [25.24, 55.48], "Palm Jebel Ali": [25.0, 54.99],
  "Sharjah Industrial": [25.32, 55.41], "SAIF Zone": [25.33, 55.5], "Al Sajaa": [25.32, 55.62], "Aljada": [25.31, 55.47], "Al Majaz": [25.32, 55.38], "Al Khan": [25.32, 55.37], "Sharjah": [25.34, 55.41], "Ajman": [25.4, 55.48], "Umm Al Quwain": [25.55, 55.55], "Ras Al Khaimah": [25.78, 55.95], "Al Marjan Island": [25.67, 55.74], "Mina Al Arab": [25.72, 55.84], "Al Hamra": [25.69, 55.78], "Fujairah": [25.12, 56.33],
  "Mussafah": [24.36, 54.5], "ICAD": [24.32, 54.5], "KIZAD": [24.71, 54.75], "Khalifa City": [24.42, 54.58], "Masdar City": [24.43, 54.62], "Yas Island": [24.49, 54.6], "Saadiyat": [24.54, 54.43], "Reem Island": [24.49, 54.4], "Al Raha": [24.45, 54.6], "Al Maryah Island": [24.5, 54.39], "Mohammed Bin Zayed City": [24.35, 54.55], "Al Reef": [24.46, 54.67], "Abu Dhabi": [24.47, 54.37], "Al Ain": [24.21, 55.74], "Dubai": [25.2, 55.27],
};
export const AREA_NAMES = Object.keys(AREAS).sort();
const BY_LENGTH = Object.keys(AREAS).sort((a, b) => b.length - a.length);
/** "Shed 4, Al Quoz Industrial 3, Dubai" is Al Quoz: the longest name wins, and an area beats its city. */
export function areaOf(...texts: (string | null | undefined)[]): string | null {
  for (const t of texts) {
    const s = ` ${(t ?? "").toLowerCase().replace(/[^\p{L}\d]+/gu, " ")} `;
    const hit = s.includes(" jafza ") ? "Jebel Ali Free Zone" : BY_LENGTH.find((a) => s.includes(` ${a.toLowerCase()} `));
    if (hit) return hit;
  }
  return null;
}
/** Only the city is known, so a trip can't be planned from it. */
export const isVague = (area: string | null) => !area || ["Dubai", "Abu Dhabi", "Sharjah"].includes(area);
/** Stops on a small sheet of 100 by 100, north up, for a sketch of the way. */
export function sketch(areas: (string | null)[]): ([number, number] | null)[] {
  const pts = areas.map((a) => (a ? AREAS[a] ?? null : null));
  const ok = pts.filter((p) => !!p);
  if (!ok.length) return pts.map(() => null);
  const [lat, lon] = [ok.map((p) => p[0]), ok.map((p) => p[1])];
  const [midLat, midLon] = [(Math.min(...lat) + Math.max(...lat)) / 2, (Math.min(...lon) + Math.max(...lon)) / 2];
  const span = Math.max(Math.max(...lat) - Math.min(...lat), (Math.max(...lon) - Math.min(...lon)) * 0.9, 0.04);
  return pts.map((p) => p && [Math.round(50 + ((p[1] - midLon) * 0.9 * 72) / span), Math.round(50 - ((p[0] - midLat) * 72) / span)]);
}
/** Straight line, plus a third for roads. */
export function kmBetween(a: string | null, b: string | null): number {
  if (!a || !b || !AREAS[a] || !AREAS[b]) return 0;
  if (a === b) return 3;
  const [p, q] = [AREAS[a], AREAS[b]];
  const rad = Math.PI / 180;
  const x = (q[1] - p[1]) * rad * Math.cos(((p[0] + q[0]) / 2) * rad), y = (q[0] - p[0]) * rad;
  return Math.max(3, Math.round(Math.hypot(x, y) * 6371 * 1.33));
}
/** Town driving with a truck: 40 km an hour, plus getting in and out. */
export const minutesFor = (km: number) => (km ? Math.round(km * 1.3 + 8) : 0);

// How much it is ----------------------------------------------------------------------------------------

export type Line = { name: string; unit: string; quantity: number };
export type Load = { kg: number; m3: number; /** The longest piece, in cm. */ cm: number; /** False when something had to be guessed. */ sure: boolean };
type Per = [words: RegExp, unit: RegExp | null, kg: number, m3: number, cm: number];
const SQM = /^(sqm|m2|m²|sq ?m)/i, PCS = /^(pcs?|nos?|pieces?|each|sets?|units?)/i, SHEET = /^(sheets?|boards?|pcs?|nos?)/i, BAG = /^(bags?|pcs?|nos?)/i, METER = /^(m|lm|rm|metres?|meters?|running)$/i;
/** One unit of the thing. Usual trade sizes: a board is 1220 × 2440 mm, a bag 20 or 25 kg. */
const WEIGHTS: Per[] = [
  [/adhesive|grout|plaster|cement|screed|putty|joint (filler|compound)/i, BAG, 25, 0.018, 60],
  [/adhesive|grout|glue|sealant|silicone/i, null, 5, 0.006, 30],
  [/(marble|granite|quartz|stone|terrazzo).*(slab|top)|slab/i, SQM, 55, 0.025, 300],
  [/marble|granite|quartz|stone|terrazzo/i, SQM, 50, 0.022, 120],
  [/tile|porcelain|ceramic|mosaic/i, SQM, 23, 0.012, 120],
  [/gypsum|plasterboard|drywall|cement board/i, SHEET, 26, 0.037, 244], [/gypsum|plasterboard|drywall|partition|ceiling/i, SQM, 14, 0.03, 300],
  [/plywood|\bply\b|block ?board/i, SHEET, 33, 0.054, 244], [/mdf|melamine|laminated board|particle|chipboard|\bhdf\b/i, SHEET, 40, 0.054, 244], [/laminate|veneer|formica/i, SHEET, 4.5, 0.004, 305], [/acrylic/i, SHEET, 20, 0.02, 244],
  [/glass|mirror/i, SQM, 27, 0.03, 260], [/parquet|wood floor|engineered|oak floor|spc|vinyl|laminate floor|floor/i, SQM, 10, 0.016, 220], [/carpet|rug/i, SQM, 3, 0.02, 400], [/wall ?panel|cladding|acoustic/i, SQM, 9, 0.03, 280], [/wallpaper/i, null, 1.5, 0.004, 60],
  [/paint|primer|varnish|emulsion/i, /^(l|lit|ltr)/i, 1.4, 0.0014, 40], [/paint|primer|varnish|emulsion/i, /^(gal|drum|bucket|tin|pcs)/i, 24, 0.024, 40], [/paint|primer|varnish|emulsion/i, SQM, 0.3, 0.0003, 40],
  [/door/i, PCS, 38, 0.12, 230], [/wardrobe|closet/i, PCS, 130, 1.3, 260], [/kitchen/i, PCS, 350, 5, 260], [/reception|counter|bar\b/i, PCS, 180, 2.4, 300], [/workstation|desk|table/i, PCS, 45, 0.5, 220], [/sofa|bed\b|majlis/i, PCS, 65, 1.7, 230], [/armchair/i, PCS, 25, 0.8, 100], [/chair|stool/i, PCS, 10, 0.3, 100], [/cabinet|shelf|shelv|tv unit|sideboard|storage|pedestal/i, PCS, 45, 0.5, 200],
  [/light|lamp|pendant|chandelier|spot|led/i, PCS, 3, 0.04, 60], [/light|led|profile|skirting|moulding|trim|cornice/i, METER, 0.7, 0.002, 300], [/basin|toilet|wc\b|shower|tap|mixer|sanitary/i, PCS, 18, 0.12, 80], [/fridge|oven|hob|hood|washer|dishwasher|appliance/i, PCS, 55, 0.5, 180], [/hinge|handle|knob|runner|screw|lock|hardware|accessor/i, null, 0.2, 0.0005, 40], [/fabric|curtain|blind/i, null, 1, 0.006, 300],
];
const GUESS: [RegExp, number, number, number][] = [[SQM, 15, 0.02, 240], [PCS, 20, 0.2, 150], [/^(sheets?|boards?)/i, 35, 0.05, 244], [/^bags?/i, 25, 0.02, 60], [METER, 2, 0.005, 300], [/^kg/i, 1, 0.001, 60]];

export function loadOf(lines: Line[]): Load {
  const out: Load = { kg: 0, m3: 0, cm: 0, sure: true };
  for (const l of lines) {
    const known = WEIGHTS.find(([w, u]) => w.test(l.name) && (!u || u.test(l.unit.trim())));
    const [kg, m3, cm] = known ? known.slice(2) as [number, number, number] : (GUESS.find(([u]) => u.test(l.unit.trim()))?.slice(1) as [number, number, number] | undefined) ?? [20, 0.1, 150];
    out.kg += kg * l.quantity; out.m3 += m3 * l.quantity; out.cm = Math.max(out.cm, cm);
    if (!known) out.sure = false;
  }
  return { ...out, kg: Math.round(out.kg), m3: Math.round(out.m3 * 10) / 10 };
}
export const addLoads = (a: Load, b: Load): Load => ({ kg: a.kg + b.kg, m3: Math.round((a.m3 + b.m3) * 10) / 10, cm: Math.max(a.cm, b.cm), sure: a.sure && b.sure });

/** What they carry in practice, not what is on the plate. */
export const TRUCKS = {
  pickup: { label: "1-ton pickup", kg: 1_000, m3: 4, cm: 300 },
  three: { label: "3-ton truck", kg: 3_000, m3: 15, cm: 430 },
  seven: { label: "7-ton truck", kg: 7_000, m3: 32, cm: 600 },
  ten: { label: "10-ton truck", kg: 10_000, m3: 42, cm: 720 },
  trailer: { label: "Flatbed trailer, 12 m", kg: 24_000, m3: 65, cm: 1_200 },
} as const;
export type TruckKey = keyof typeof TRUCKS;
export const TRUCK_KEYS = Object.keys(TRUCKS) as TruckKey[];
/** Leave a tenth free: packing is never perfect. */
export const fits = (l: Load, t: TruckKey) => l.kg <= TRUCKS[t].kg * 0.9 && l.m3 <= TRUCKS[t].m3 * 0.9 && l.cm <= TRUCKS[t].cm;
/** The smallest that takes it, and how many times it has to go when nothing does. */
export function truckFor(l: Load): { truck: TruckKey; loads: number } {
  const one = TRUCK_KEYS.find((t) => fits(l, t));
  if (one) return { truck: one, loads: 1 };
  return { truck: "trailer", loads: Math.ceil(Math.max(l.kg / (TRUCKS.trailer.kg * 0.9), l.m3 / (TRUCKS.trailer.m3 * 0.9))) };
}
export const fullness = (l: Load, t: TruckKey) => Math.min(100, Math.round(Math.max(l.kg / TRUCKS[t].kg, l.m3 / TRUCKS[t].m3) * 100));

// The way ----------------------------------------------------------------------------------------------

/** One order to fetch at `from` and bring to `to`. */
export type Haul = { id: string; from: string; to: string; fromKey: string; toKey: string; load: Load; ready: string; /** The day it is needed there. */ by: string | null };
export type Stop = { key: string; area: string; pick: string[]; drop: string[] };
/** Pick-ups before their drops, the shortest way found. Exact up to eight stops, nearest-first beyond that. */
export function routeOf(hauls: Haul[], start: string | null): { stops: Stop[]; km: number } {
  const nodes = new Map<string, Stop>();
  const node = (key: string, area: string) => { const n = nodes.get(key) ?? { key, area, pick: [], drop: [] }; nodes.set(key, n); return n; };
  for (const h of hauls) { node(h.fromKey, h.from).pick.push(h.id); node(h.toKey, h.to).drop.push(h.id); }
  const all = [...nodes.values()];
  const from = new Map(hauls.map((h) => [h.id, h.fromKey]));
  const open = (n: Stop, seen: Set<string>) => n.drop.every((id) => seen.has(from.get(id)!) || from.get(id) === n.key);
  let best: { stops: Stop[]; km: number } | null = null;
  const go = (path: Stop[], seen: Set<string>, at: string | null, km: number) => {
    if (best && km >= best.km) return;
    if (path.length === all.length) { best = { stops: path, km }; return; }
    let next = all.filter((n) => !seen.has(n.key) && open(n, seen)).map((n) => ({ n, d: kmBetween(at, n.area) })).sort((a, b) => a.d - b.d || a.n.key.localeCompare(b.n.key));
    if (all.length > 8) next = next.slice(0, 1);
    for (const { n, d } of next) go([...path, n], new Set([...seen, n.key]), n.area, km + d);
  };
  go([], new Set(), start, 0);
  // A place that both gives and takes in a circle can't be ordered; go the way it came.
  return best ?? { stops: all, km: all.reduce((s, n, i) => s + kmBetween(i ? all[i - 1].area : start, n.area), 0) };
}
/** When the truck is where, leaving at eight. Half an hour to load, three quarters to unload. */
export function timesOf(stops: Stop[], start: string | null, leave = 8 * 60) {
  let at = leave, here = start;
  return stops.map((s) => {
    at += minutesFor(kmBetween(here, s.area));
    here = s.area;
    const arrive = at;
    at += (s.pick.length ? 30 : 0) + (s.drop.length ? 45 : 0);
    return { ...s, arrive, leave: at };
  });
}
export const clock = (min: number) => { const h = Math.floor(min / 60) % 24, m = min % 60; return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

/** Suppliers and sites rest on Sunday. */
export const workDay = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() !== 0;
export function nextWorkDay(day: string) { let d = day; while (!workDay(d)) d = addDays(d, 1); return d; }

export type Trip = { day: string; hauls: Haul[] };
const MOST_STOPS = 7, LONGEST = 9 * 60;
const roundTrip = (h: Haul[], start: string | null) => { const r = routeOf(h, start); return r.km + kmBetween(r.stops.at(-1)?.area ?? start, start); };
/**
 * Puts orders on trips. Each goes on the first good day it is ready; it joins another
 * trip when that saves driving, the truck still takes it, nothing comes late and the day isn't too long.
 */
export function planTrips(hauls: Haul[], given: Trip[], start: string | null, now: string): Trip[] {
  const trips = given.map((t) => ({ day: t.day, hauls: [...t.hauls] }));
  const first = nextWorkDay(addDays(now, 1));
  for (const h of [...hauls].sort((a, b) => (a.by ?? "9999").localeCompare(b.by ?? "9999") || a.ready.localeCompare(b.ready) || a.id.localeCompare(b.id))) {
    const from = nextWorkDay(h.ready > first ? h.ready : first);
    // Material may wait at the supplier for a shared truck, but no more than a week.
    const until = [h.by && h.by > from ? h.by : from, addDays(from, 6)].sort()[0];
    const alone = roundTrip([h], start);
    const join = trips
      .filter((t) => t.day >= from && t.day <= until)
      .map((t) => {
        const all = [...t.hauls, h];
        const load = all.map((x) => x.load).reduce(addLoads);
        const route = routeOf(all, start);
        const end = timesOf(route.stops, start).at(-1)!.leave;
        return { t, ok: fits(load, "ten") && route.stops.length <= MOST_STOPS && end - 8 * 60 <= LONGEST, saves: roundTrip(t.hauls, start) + alone - roundTrip(all, start) };
      })
      .filter((x) => x.ok && x.saves > 0)
      .sort((a, b) => b.saves - a.saves || a.t.day.localeCompare(b.t.day))[0];
    if (join) join.t.hauls.push(h);
    else trips.push({ day: from, hauls: [h] });
  }
  return trips;
}
/** What driving each order by itself would have added. */
export const savedKm = (hauls: Haul[], start: string | null) => (hauls.length < 2 ? 0 : Math.max(0, hauls.reduce((s, h) => s + roundTrip([h], start), 0) - roundTrip(hauls, start)));

/** Raw boards and their finishes go to the workshop, when there is one. */
export const forFactory = (lines: { name: string }[]) => lines.length > 0 && lines.every((l) => /\b(mdf|plywood|ply|block ?board|melamine|laminate|veneer|edge ?band|chipboard|particle|hdf|acrylic sheet|hinge|runner)/i.test(l.name) && !/floor/i.test(l.name));

// A salesperson's day -----------------------------------------------------------------------------------

export type Visit = { id: string; name: string; area: string | null; at: Date };
/** The visits of a day with the drive between them, and which can't be reached in time. An hour each. */
export function visitRoute(visits: Visit[], start: string | null) {
  let here = start, free: number | null = null, km = 0;
  const rows = [...visits].sort((a, b) => a.at.getTime() - b.at.getTime()).map((v) => {
    const drive = kmBetween(here, v.area), min = minutesFor(drive);
    const short = free == null ? 0 : Math.max(0, Math.round((free + min * 60_000 - v.at.getTime()) / 60_000));
    km += drive;
    here = v.area ?? here;
    free = v.at.getTime() + 60 * 60_000;
    return { ...v, km: drive, min, leaveBy: new Date(v.at.getTime() - (min + 10) * 60_000), /** Minutes missing to be there on time. */ short };
  });
  return { rows, km };
}

const UNIT_AR: Record<string, string> = { "قطعة": "pcs", "قطع": "pcs", "حبة": "pcs", "حبات": "pcs", "صندوق": "box", "صناديق": "box", "كيس": "bag", "أكياس": "bag", "لوح": "sheet", "ألواح": "sheet", "لفة": "roll", "لفات": "roll", "طقم": "set", "أطقم": "set", "متر": "m", "كغ": "kg", "كجم": "kg", "لتر": "ltr" };
/** "12 pcs Chairs" or just "Tool box", one on each line. In Arabic too, with either kind of numbers. */
export const readItems = (text: string) => text.split(/\r?\n/).map((l) => western(l).trim()).filter(Boolean).slice(0, 100).map((l) => {
  const m = /^(\d+(?:[.,]\d+)?)\s*(pcs?|nos?|sets?|boxes|box|bags?|sqm|m2|m|sheets?|kg|litres?|l|rolls?|pallets?|loads?|x)?\.?\s+(.+)$/i.exec(l);
  if (!m) return { quantity: 1, unit: "pcs", name: l.slice(0, 200) };
  const [first, ...rest] = m[3].split(/\s+/), ar = !m[2] && rest.length ? UNIT_AR[first] : undefined;
  return { quantity: Number(m[1].replace(",", ".")), unit: ar ?? (!m[2] || m[2].toLowerCase() === "x" ? "pcs" : m[2].toLowerCase()), name: (ar ? rest.join(" ") : m[3]).slice(0, 200) };
}).filter((i) => i.quantity > 0);
