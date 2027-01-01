/** A first price from what is known: the brief, the measured rooms and what the studio charged before. No database, so it can be unit-tested. */
import type { ProjectType, Trade } from "@/db/schema";
import type { SetKey } from "./sets";

export type Scope = "full_fit_out" | "renovation" | "joinery" | "furniture" | "design_only";
export type DraftLine = {
  productId: string | null; room: string | null; name: string; spec: string | null; trade: Trade; labour: boolean; optional: boolean;
  unit: string; quantity: number; costFils: number; priceFils: number; /** Where the number comes from, for the estimator. */ why: string;
};
/** Kept with the quotation. Only people who price ever see it. */
export type DraftNote = { at: string; by: string; lines: { name: string; room: string | null; why: string }[]; /** The furniture rooms the draft made up from the brief. */ rooms: string[]; ask: string[] };

export type Want = { key: SetKey; name: string; type?: string; n: Record<string, number>; many: number; why: string };
export const WORKS = "Whole job";

// Reading the brief -----------------------------------------------------------------

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const NUM = `(\\d{1,3}|${WORDS.slice(1).join("|")})`;
const num = (t: string | undefined) => (t ? (/^\d+$/.test(t) ? Number(t) : WORDS.indexOf(t)) : 0);
const HOME: ProjectType[] = ["villa", "apartment"];

/** The rooms and furniture a brief asks for. A thing named with "no" or "without" is left out. */
export function readBrief(brief: string | null, type: ProjectType): Want[] {
  const text = ` ${(brief ?? "").toLowerCase().replace(/(^|\n)add [^\n]*/g, " ").replace(/\b(?:no|without|not|except|excluding|keep the|existing)\s+(?:the\s+|a\s+|any\s+)?[a-z-]+(?:\s(?:room|area|desk|table)s?)?/g, " ")} `;
  const out: Want[] = [];
  const find = (re: string) => new RegExp(re).exec(text);
  const add = (key: SetKey, name: string, n: Record<string, number> = {}, many = 1, type?: string) => { if (many > 0) out.push({ key, name, n, many: Math.min(30, many), ...(type && { type }), why: "From the brief" }); };
  /** "3 meeting rooms", "a meeting room for 8", "meeting room". */
  const rooms = (words: string, key: SetKey, name: string, seat?: string) => {
    const m = find(`(?:${NUM}\\s+(?:[a-z-]+\\s+)?)?\\b(?:${words})(s)?\\b(?:\\s+(?:for|of|with)\\s+${NUM}(?!\\d|\\s*(?:sq|m\\b|m²)))?`);
    if (!m) return;
    const plural = !!m[2];
    const before = num(m[1]);
    const people = num(m[3]) || (seat && !plural && before > 1 ? before : 0);
    add(key, name, seat && people ? { [seat]: people } : {}, plural || !people ? Math.max(1, before) : 1);
  };
  const desks = find(`${NUM}\\s+(?:[a-z-]+\\s+)?(?:work ?stations?|desks?|staff|employees)\\b`);
  if (desks && !HOME.includes(type)) add("desks", "Open office", { people: num(desks[1]) });
  if (type !== "f_and_b") rooms("meeting room|board ?room|conference room", "meeting", "Meeting room", "people");
  if (!HOME.includes(type)) {
    rooms("manager'?s? (?:cabin|office|room)|cabin|private office", "manager", "Manager's cabin");
    if (/\breception\b/.test(text)) add("reception", "Reception");
    rooms("phone booth|pod", "quiet", "Phone booths");
    const q = out.find((w) => w.key === "quiet");
    if (q) Object.assign(q, { n: { many: q.many }, many: 1 });
    if (/\b(?:pantry|break room)\b/.test(text)) add("pantry", "Pantry");
    rooms("training room", "training", "Training room", "people");
    rooms("classroom", "classroom", "Classroom", "students");
    rooms("treatment room", "treatment", "Treatment room");
    rooms("consulting room|doctor'?s room|clinic room", "consult", "Doctor's room");
    rooms("guest room|hotel room", "guest", "Guest room");
    if (/\bprayer room\b/.test(text)) add("prayer", "Prayer room");
    if (/\bdisplay walls?|wall display|shelving walls?\b/.test(text)) add("display", "Sales floor");
    if (/\b(?:cash desk|till|checkout)\b/.test(text)) add("cash", "Cash desk");
  }
  if (type === "f_and_b") {
    const covers = num(find(`${NUM}\\s+(?:covers|seats|guests|diners)`)?.[1]);
    const bench = /\bbanquettes?\b/.test(text);
    if (bench) add("booths", "Banquette", { many: 3 }, 1, "banquette");
    if (covers) add("dining", "Dining area", { tables: Math.max(1, Math.ceil((covers - (bench ? 6 : 0)) / 4)) }, 1, "four");
    if (/\b(?:counter|bar)\b/.test(text)) add("counter", "Counter");
  }
  if (HOME.includes(type)) {
    rooms("child(?:ren)?'?s? (?:bed)?room|kids'? (?:bed)?room", "kids", "Child's room");
    const beds = find(`(?:${NUM}\\s+(?:[a-z-]+\\s+)?)?\\b(?:bed ?rooms?|bhk|br)\\b`);
    if (beds) add("bed", "Bedroom", {}, Math.max(1, num(beds[1])));
    if (/\b(?:living|lounge|family room|sitting room)\b/.test(text)) { add("sofas", "Living room"); }
    rooms("majlis", "majlis", "Majlis", "people");
    rooms("dining(?: room| table)?", "family", "Dining room", "people");
    if (/\bkitchen\b/.test(text)) add("kitchen", "Kitchen");
    if (/\b(?:study|home office)\b/.test(text)) add("study", "Study");
    if (/\b(?:dressing room|walk-in|wardrobe)/.test(text)) add("wardrobe", "Dressing room");
    if (/\btv (?:unit|wall)\b/.test(text)) add("tv", "TV wall", { sofa: 0 });
  }
  return out;
}

const KIND_SET: Record<string, [SetKey, string?]> = { living: ["sofas"], majlis: ["majlis"], dining: ["family"], kitchen: ["kitchen"], bedroom: ["bed"], kids: ["kids"], reception: ["reception"], meeting: ["meeting"], cabin: ["manager"], guest: ["guest"] };
/** Rooms somebody measured, when the brief says nothing about them. An open office gets a desk for every 8 m². */
export function fromSurvey(rooms: { name: string; kind: string; sqm: number }[], have: Want[]): Want[] {
  return rooms.flatMap((r): Want[] => {
    const key = r.kind === "openoffice" ? "desks" : KIND_SET[r.kind]?.[0];
    if (!key || have.some((w) => w.key === key)) return [];
    return [{ key, name: r.name, n: key === "desks" ? { people: Math.max(1, Math.round(r.sqm / 8)) } : {}, many: 1, why: "A measured room" }];
  });
}

// The works -------------------------------------------------------------------------

export type Site = { type: ProjectType; scope: Scope; sqm: number; /** Walls to paint, when the rooms are measured. */ wallSqm: number | null; measured: boolean; budget: boolean; weeks: number; desks: number; pieces: number; strip: boolean };
export type Work = { /** The first one the studio sells is used. */ codes: string[]; quantity: number; why: string; what: string };
const up = (n: number, step = 1) => Math.max(step, Math.ceil(n / step - 1e-9) * step);

export function worksFor(s: Site): Work[] {
  const from = s.measured ? "Measured" : "From the size on the lead";
  if (s.scope === "design_only") return [{ codes: ["SRV-INTERIOR-DESIGN-FULL-PACKAGE", "SRV-CONCEPT-DESIGN"], quantity: s.sqm, why: `${from}: ${s.sqm} m²`, what: "the design work" }];
  const out: Work[] = [];
  const add = (what: string, codes: string[], quantity: number, why: string) => { if (quantity > 0) out.push({ what, codes, quantity, why }); };
  if (s.scope === "furniture" || s.scope === "joinery") {
    if (s.pieces) {
      add("delivery", ["SRV-FURNITURE-DELIVERY-AND-PLACEMENT"], up(s.pieces / 20), `One trip for every 20 of ${s.pieces} pieces`);
      add("assembly", ["SRV-FURNITURE-ASSEMBLY"], up(s.pieces * 0.4), `About 25 minutes for each of ${s.pieces} pieces`);
    }
    return out;
  }
  const home = HOME.includes(s.type);
  const floor = home ? (s.budget ? ["FLR-SPC", "FLR-OAK"] : ["FLR-OAK", "FLR-SPC"]) : s.type === "office" ? ["FLR-CPT", "FLR-SPC"] : ["TIL-6060", "FLR-SPC"];
  const lay: Record<string, string[]> = { FLR: ["SRV-WOOD-FLOOR-LAYING", "SRV-VINYL-FLOOR-LAYING"], CPT: ["SRV-CARPET-LAYING"], TIL: ["LAB-TIL", "SRV-FLOOR-TILING"] };
  const walls = s.wallSqm ?? Math.round(s.sqm * 2.4);
  if (s.scope === "renovation" || s.strip) {
    add("taking out the old work", home ? ["SRV-TILE-REMOVAL", "SRV-STRIP-OUT-OF-AN-OFFICE"] : ["SRV-STRIP-OUT-OF-AN-OFFICE"], s.sqm, `Old work comes out: ${s.sqm} m²`);
    add("waste", ["SRV-DEBRIS-SKIP"], up(s.sqm / 40), "One load for every 40 m²");
  }
  add("the floor", floor, up(s.sqm * 1.08), `${from}: ${s.sqm} m², with 8% for cutting`);
  add("laying the floor", lay[floor[0].startsWith("TIL") ? "TIL" : floor[0] === "FLR-CPT" ? "CPT" : "FLR"], s.sqm, `${from}: ${s.sqm} m²`);
  add("paint", ["PNT-EMU"], walls, s.wallSqm ? "Measured walls, without doors and windows" : "About 2.4 m² of wall for each m² of floor");
  add("painting", ["SRV-INTERIOR-PAINTING"], walls, "The same walls");
  if (s.scope === "full_fit_out") {
    add("the ceiling", s.type === "office" ? ["CLG-TIL", "CLG-GYP"] : ["CLG-GYP", "CLG-TIL"], s.sqm, `${from}: ${s.sqm} m²`);
    add("fixing the ceiling", ["SRV-GYPSUM-CEILING-INSTALLATION"], s.sqm, "The same ceiling");
    add("power points", ["SRV-POWER-POINT", "LAB-ELE"], up(s.sqm / 8) + s.desks, `One for every 8 m²${s.desks ? " and one at each desk" : ""}`);
    if (s.desks) add("data points", ["SRV-DATA-POINT"], s.desks, "One at each desk");
  }
  add("lights", ["LGT-DWN"], up(s.sqm / 5), "One for every 5 m²");
  add("light points", ["SRV-LIGHT-POINT", "LAB-ELE"], up(s.sqm / 5), "One for each light");
  add("protecting the floors", ["SRV-FLOOR-PROTECTION"], s.sqm, `${from}: ${s.sqm} m²`);
  if (!home) add("the permit", ["SRV-FIT-OUT-PERMIT-APPLICATION"], 1, "Usual for this kind of place. Authority fees are extra.");
  if (s.type === "f_and_b") add("the food approval", ["SRV-FOOD-PREMISES-APPROVAL"], 1, "Needed before food is served");
  add("site supervision", ["LAB-SUP", "SRV-SITE-SUPERVISOR"], s.weeks * 3, `Three days a week for ${s.weeks} weeks`);
  add("the last cleaning", ["SRV-DEEP-CLEANING-AFTER-WORKS"], s.sqm, `${from}: ${s.sqm} m²`);
  return out;
}
/** Weeks on site when nobody has said: four, and one more for every 60 m². */
export const weeksFor = (sqm: number) => Math.min(52, 4 + Math.round(sqm / 60));

// What the studio did before --------------------------------------------------------

export type Past = { sqm: number; netFils: number; lines: Omit<DraftLine, "why">[] };
const keyOf = (l: Pick<DraftLine, "productId" | "name" | "unit">) => l.productId ?? `${l.name.trim().toLowerCase()}|${l.unit.toLowerCase()}`;
const median = (list: number[]) => { const s = [...list].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/**
 * Work that is in at least half of the studio's similar jobs, and in two of them, but not in the draft yet.
 * Furniture is left out: it belongs to that client's rooms.
 */
export function usuallyToo(past: Past[], have: DraftLine[], sqm: number): DraftLine[] {
  const seen = new Set(have.map(keyOf));
  const trades = new Set(have.filter((l) => !l.labour).map((l) => l.trade));
  const found = new Map<string, { line: Past["lines"][number]; per: number[] }>();
  for (const job of past)
    for (const [key, same] of Map.groupBy(job.lines.filter((l) => !l.optional && l.trade !== "furniture"), keyOf)) {
      const e = found.get(key) ?? { line: same[0], per: [] };
      e.per.push(same.reduce((n, l) => n + l.quantity, 0) / job.sqm);
      found.set(key, e);
    }
  return [...found.entries()].flatMap(([key, { line, per }]) => {
    // Another floor or paint would be the same job twice.
    if (seen.has(key) || per.length < 2 || per.length * 2 < past.length || (!line.labour && trades.has(line.trade))) return [];
    const quantity = Math.max(1, Math.round(median(per) * sqm));
    return [{ ...line, room: WORKS, quantity, why: `In ${per.length} of your ${past.length} similar jobs, about this much for the size` }];
  });
}
/** Net price for each square metre in similar jobs. Null when there are fewer than two. */
export const usualPerSqm = (past: Past[]) => (past.length >= 2 ? median(past.map((p) => p.netFils / p.sqm)) : null);

/** A newer purchase price replaces the saved cost. The selling price keeps its margin, and never goes down by itself. */
export function atTodaysCost(l: DraftLine, paid: { rateFils: number; supplier: string } | undefined): DraftLine {
  if (!paid || !paid.rateFils || paid.rateFils === l.costFils) return l;
  const priceFils = l.costFils && paid.rateFils > l.costFils ? Math.ceil((l.priceFils * paid.rateFils) / l.costFils / 100) * 100 : l.priceFils;
  return { ...l, costFils: paid.rateFils, priceFils, why: `${l.why}. Cost from your last order with ${paid.supplier}` };
}

const FINISHES = ["wood", "terrazzo", "marble", "walnut", "oak", "ash", "brass", "bouclé", "boucle", "velvet", "leather", "travertine", "microcement", "wallpaper", "reeded glass", "limewash", "herringbone", "onyx", "bronze"];
/** What a person has to decide before this price can go out. */
export function openPoints(i: { brief: string | null; type: ProjectType; scope: Scope; measured: boolean; sqm: number; netFils: number; budgetAed: number | null; perSqm: number | null; wants: Want[]; missing: string[]; marginPct: number | null; minPct: number }): string[] {
  const out: string[] = [];
  const text = (i.brief ?? "").toLowerCase();
  const aed = (fils: number) => `AED ${Math.round(fils / 100).toLocaleString("en-US")}`;
  if (!i.measured && i.scope !== "furniture" && i.scope !== "joinery") out.push(`Nobody has measured the rooms. The works use ${i.sqm} m² from the lead.`);
  const named = FINISHES.filter((f) => new RegExp(`\\b${f}(?![a-z])`).test(text));
  if (named.length) out.push(`The brief asks for ${named.join(", ").replace(/, ([^,]+)$/, " and $1")}. Check that the lines match.`);
  const part = /[^.\n]*\b(?:only|except|excluding|phase)\b[^.\n]*/.exec(i.brief ?? "")?.[0].trim();
  if (part) out.push(`The brief says “${part}”. Check the size against it.`);
  if (!i.wants.length && i.scope !== "design_only") out.push("The brief names no rooms or furniture, so none are priced.");
  if (i.scope === "full_fit_out") out.push("Cooling, fire systems and water points aren't priced. Add them if they change.");
  if (i.missing.length) out.push(`Your catalogue has no price for ${i.missing.join(", ").replace(/, ([^,]+)$/, " or $1")}.`);
  if (i.budgetAed && i.netFils > i.budgetAed * 100) out.push(`This is ${aed(i.netFils - i.budgetAed * 100)} above the client's budget.`);
  if (i.budgetAed && i.scope === "full_fit_out" && i.netFils < i.budgetAed * 50) out.push(`This is ${Math.round(i.netFils / i.budgetAed)}% of the client's budget. Ask what else they expect, or offer better finishes.`);
  if (i.perSqm && i.sqm) {
    const pct = Math.round((i.netFils / i.sqm / i.perSqm - 1) * 100);
    if (Math.abs(pct) >= 30) out.push(`For its size it is ${Math.abs(pct)}% ${pct > 0 ? "above" : "below"} your similar jobs.`);
  }
  if (i.marginPct != null && i.marginPct < i.minPct) out.push(`It leaves ${i.marginPct}%, below your minimum of ${i.minPct}%.`);
  return out;
}
