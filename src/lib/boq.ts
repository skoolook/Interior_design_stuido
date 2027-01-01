/**
 * The pre-filled bill of quantities: which work a job like this needs, how much of it, and which numbers are still
 * assumed. It holds no prices. Those are the studio's own. No database, so it can be unit-tested and runs in the browser.
 */
import type { ProjectType, Trade } from "@/db/schema";
import type { Level } from "./levels";
import type { Segment } from "./segments";
import { MARKET_RATES } from "./uae";

export const KINDS = { office: "Office", shop: "Shop or showroom", restaurant: "Restaurant or café", clinic: "Clinic, salon or spa", school: "School or nursery", home: "Home or hotel rooms", warehouse: "Warehouse office" } as const;
export type Kind = keyof typeof KINDS;
export const KIND_KEYS = Object.keys(KINDS) as Kind[];
export function kindOf(type: ProjectType, segment: Segment): Kind {
  if (segment === "clinic") return "clinic";
  if (["school", "nursery", "university"].includes(segment)) return "school";
  if (type === "retail" || segment === "shop") return "shop";
  if (type === "f_and_b" || segment === "restaurant") return "restaurant";
  return ["villa", "apartment", "hospitality"].includes(type) ? "home" : "office";
}

export const AUTHORITIES = {
  dm: { label: "Dubai Municipality", words: /dubai municipality|\bdm\b/i }, trakhees: { label: "Trakhees or JAFZA", words: /trakhees|jafza|\bced\b|\bcoc\b/i }, dda: { label: "Dubai Development Authority", words: /development authority|\bdda\b|tecom/i },
  dso: { label: "Dubai Silicon Oasis", words: /silicon oasis|\bdso\b/i }, dhcc: { label: "Dubai Healthcare City", words: /health ?care city|\bdhcc\b/i }, dafza: { label: "Dubai Airport Freezone", words: /airport free ?zone|\bdafza\b/i },
  sharjah: { label: "Sharjah Municipality", words: /sharjah/i }, other: { label: "Another authority", words: /fit-?out permit/i },
} as const;
export type Authority = keyof typeof AUTHORITIES;
export const AUTHORITY_KEYS = Object.keys(AUTHORITIES) as Authority[];

// What has to be known -----------------------------------------------------------------------

type Fact = { label: string; unit: string; /** Where the real number comes from. */ get: string; for?: Kind[]; max: number };
const CLOSED: Kind[] = ["office", "clinic", "school", "warehouse"];
export const FACTS = {
  sqft: { label: "Floor area", unit: "sq ft", get: "Measure the unit, or read it on the lease plan", max: 1_000_000 },
  ceil: { label: "Ceiling height", unit: "m", get: "Measure from the floor to the new ceiling", max: 20 },
  slab: { label: "Floor to slab", unit: "m", get: "Open a ceiling tile and measure to the concrete", max: 30 },
  people: { label: "People", unit: "", get: "Ask the client, with room to grow", for: ["office", "warehouse", "clinic"], max: 5_000 },
  rooms: { label: "Closed rooms", unit: "", get: "Count them on the approved layout", max: 500 },
  meet: { label: "Meeting rooms", unit: "", get: "Count them on the approved layout", for: ["office", "warehouse"], max: 100 },
  store: { label: "Store and back rooms", unit: "", get: "Count them on the approved layout", max: 100 },
  wc: { label: "Toilets to build", unit: "", get: "Count them on the approved layout", max: 200 },
  pantry: { label: "Kitchen or pantry run", unit: "m", get: "Measure the wall that carries the units", max: 200 },
  part: { label: "New partitions", unit: "m", get: "Measure them on the approved layout", max: 5_000 },
  glass: { label: "Glass fronts and shopfront", unit: "m", get: "Measure them on the approved layout", max: 2_000 },
  walls: { label: "Existing walls to paint", unit: "m²", get: "Measure the walls, without doors and windows", max: 100_000 },
  hard: { label: "Hard floor", unit: "%", get: "Colour the floor plan by finish", for: ["office"], max: 100 },
  gypsum: { label: "Plain gypsum ceiling", unit: "%", get: "Colour the ceiling plan by type", for: CLOSED, max: 100 },
  blinds: { label: "Windows with blinds", unit: "m²", get: "Measure each window", for: ["office", "clinic", "school", "home"], max: 20_000 },
  sockets: { label: "Double sockets", unit: "", get: "Count them on the power plan", max: 20_000 },
  data: { label: "Data points", unit: "", get: "Count them on the power plan", max: 20_000 },
  heads: { label: "Sprinklers to move", unit: "", get: "Lay the ceiling plan over the sprinkler plan", max: 20_000 },
  smoke: { label: "Detectors to move or add", unit: "", get: "Lay the ceiling plan over the alarm plan", max: 20_000 },
  units: { label: "AC units there now", unit: "", get: "Count them on site and photograph each nameplate", max: 1_000 },
  tons: { label: "New cooling", unit: "tons", get: "Ask for a heat load calculation", max: 5_000 },
  mezz: { label: "Mezzanine", unit: "m²", get: "Take it from the structural drawing", for: ["warehouse", "shop"], max: 50_000 },
  weeks: { label: "Weeks on site", unit: "", get: "Take it from the programme, with the building's working hours", max: 208 },
} satisfies Record<string, Fact>;
export type FactKey = keyof typeof FACTS;
export const FACT_KEYS = Object.keys(FACTS) as FactKey[];
export const fact = (k: FactKey): Fact => FACTS[k];
export const factsFor = (kind: Kind) => FACT_KEYS.filter((k) => fact(k).for?.includes(kind) ?? true);

export type Given = Partial<Record<FactKey, number>>;
/** What the lead, the brief or the survey already says. Only what was measured is sure. */
export type Hints = Partial<Record<FactKey, { n: number; from: string; sure: boolean }>>;
export type Job = { kind: Kind; authority: Authority; strip: boolean; furniture: boolean };
export type Values = Record<FactKey, number> & { sqm: number };

/** Kept with the quotation, so the next version starts where this one stopped. */
export type BoqNote = Job & { given: Given; /** Quantities typed over ours. */ counted: Record<string, number>; left: string[]; at: string; by: string };

const r1 = (n: number) => Math.round(n * 10) / 10;
/** Every number the job needs. What nobody has given is worked out from the rest. */
export function valuesOf(job: Job, given: Given, hints: Hints = {}): Values {
  const k = job.kind;
  const v = {} as Values;
  const fits = new Set(factsFor(k));
  const set = (key: FactKey, guess: number) => { v[key] = fits.has(key) ? (given[key] ?? hints[key]?.n ?? Math.max(0, guess)) : 0; };
  set("sqft", 0);
  const sqm = (v.sqm = v.sqft * 0.092903);
  set("ceil", k === "shop" || k === "restaurant" ? 3.2 : 2.7); set("slab", v.ceil + 0.9);
  set("people", Math.round(sqm / (k === "clinic" ? 20 : 12)));
  set("rooms", k === "shop" || k === "restaurant" ? 0 : Math.round(sqm / (k === "home" ? 25 : k === "clinic" ? 30 : k === "school" ? 60 : 90)));
  set("meet", Math.round(v.people / 25)); set("store", sqm ? 1 + Math.floor(sqm / 400) : 0);
  set("wc", k === "home" ? Math.max(1, Math.round(sqm / 60)) : k === "restaurant" ? 2 : 0);
  set("pantry", k === "home" ? 5 : k === "restaurant" ? 6 : sqm ? 3 : 0);
  set("part", r1((v.rooms * (k === "home" ? 0 : 6.5)) + v.meet * 9 + v.store * 5));
  set("glass", k === "shop" || k === "restaurant" ? r1(Math.sqrt(sqm) * 0.7) : k === "office" ? r1(v.rooms * 3 + v.meet * 5) : 0);
  set("walls", Math.round(4 * Math.sqrt(sqm) * v.ceil * (k === "home" ? 2.2 : 1)));
  set("hard", 30); set("gypsum", 30); set("blinds", Math.round(sqm * 0.1));
  set("sockets", Math.ceil(v.people + (v.rooms + v.meet) * 2 + sqm / 20)); set("data", k === "home" ? v.rooms : k === "shop" || k === "restaurant" ? 3 : Math.ceil(v.people + v.rooms + v.meet * 2));
  set("heads", k === "home" ? 0 : Math.ceil(sqm / 10)); set("smoke", k === "home" ? 0 : Math.ceil(sqm / 45) + v.rooms + v.meet + v.store);
  set("tons", 0); set("units", v.tons ? 0 : Math.ceil(sqm / 90)); set("mezz", 0);
  set("weeks", Math.min(52, 4 + Math.round(sqm / 60)));
  return v;
}

// The work --------------------------------------------------------------------------------------

export type UnitKind = "m²" | "m" | "no." | "job" | "month" | "sq ft";
const UNIT_WORDS: [UnitKind, RegExp][] = [["sq ft", /^(sq\.? ?ft|sft|ft2|ft²)\.?$/], ["m²", /^(m2|m²|sqm|sq\.? ?m|sq\.? ?mt?r?s?)\.?$/], ["m", /^(m|lm|rm|l\.?m|r\.?m|rmt|ln\.? ?m|mtr|metre|meter|running metre|linear metre)\.?$/], ["month", /^months?$/], ["job", /^(ls|l\.s|lump ?sum|job|item|sum|lot)\.?$/], ["no.", /^(nos?|pcs?|pieces?|each|ea|units?|points?|sets?|doors?|boards?|cameras?|person|units? no|loads?|bathroom|window|sign)\.?$/]];
export const unitKind = (u: string): UnitKind | null => UNIT_WORDS.find(([, w]) => w.test(u.trim().toLowerCase()))?.[0] ?? null;

type Row = {
  key: string; section: string; name: string; unit: UnitKind; trade: Trade; quantity: (v: Values, j: Job) => number;
  /** The facts it rests on. */ on: FactKey[]; how: string;
  /** Every one has to be in the name of the studio's rate, and none of `not`. `best` breaks a tie. */
  words: RegExp[]; not?: RegExp; best?: RegExp;
  /** Ready-made library items that together make up the work, the first one that has a price in each group. */
  parts?: string[][];
  /** The name of a published UAE range in lib/uae. */ usual?: string;
};
const is = (j: Job, ...k: Kind[]) => k.includes(j.kind);
const RAW = /\bpaint|emulsion|relocat|remov|re-?fix|dismantl|\bfilm\b|rectif|repair|supply of|\bhire\b/i;
const FIXED = /relocat|remov|re-?fix|modif|rectif|repair|supply of/i;
const [APPROVAL, FEES, SITE, OUT, MEZZ, WALLS, GLASS, FLOOR, CEILING, BLINDS, WET, POWER, SAFE, COOL, FIRE, SIGNS, LOOSE, END] = ["Approvals", "Authority fees, at cost", "Site set-up", "Strip-out", "Mezzanine", "Walls and partitions", "Glass and doors", "Flooring", "Ceiling", "Blinds", "Kitchen, toilets and plumbing", "Lighting, power and data", "Security", "Air conditioning", "Fire systems", "Signs", "Furniture", "Handover"];

const fee = (key: string, name: string, authority: Authority, ...words: RegExp[]): Row => ({ key, section: FEES, name, unit: "job", trade: "other", quantity: (_, j) => (j.authority === authority ? 1 : 0), on: [], how: "The authority's fee, charged at cost", words, not: /deposit/i });
export const ROWS: Row[] = [
  { key: "fire-approval", section: APPROVAL, name: "Civil Defence drawings and approval", unit: "job", trade: "other", quantity: (_, j) => (is(j, "home") ? 0 : 1), on: [], how: "Needed when sprinklers, alarms or exits change", words: [/civil defen[cs]e|fire (and life )?safety approval/i], not: /fee|certificate|inspection|warranty/i, parts: [["SRV-FIRE-AND-LIFE-SAFETY-APPROVAL"]] },
  ...AUTHORITY_KEYS.map((a): Row => ({ key: `permit-${a}`, section: APPROVAL, name: a === "other" ? "Fit-out permit, drawings and submission" : `${AUTHORITIES[a].label} approval`, unit: "job", trade: "other", quantity: (_, j) => (j.authority === a ? 1 : 0), on: [], how: "Drawings, submission and follow-up", words: [AUTHORITIES[a].words], not: /\bfees?\b|split|inspection|status report|modification permit|final|\bced \/ ehs|building authority/i, parts: [["SRV-FIT-OUT-PERMIT-APPLICATION"]] })),
  { key: "drawings", section: APPROVAL, name: "Shop drawings and as-built drawings", unit: "m²", trade: "other", quantity: (v) => v.sqm, on: ["sqft"], how: "Floor area", words: [/shop drawing|as-?built/i] },
  { key: "heat-load", section: APPROVAL, name: "Heat load calculation", unit: "job", trade: "mep", quantity: (v) => (v.tons ? 1 : 0), on: ["tons"], how: "With new cooling", words: [/heat ?load/i], best: /^heat load calculation$/i },
  { key: "food-approval", section: APPROVAL, name: "Food safety approval", unit: "job", trade: "other", quantity: (_, j) => (is(j, "restaurant") ? 1 : 0), on: [], how: "Before food is served", words: [/food (safety|premises)/i], parts: [["SRV-FOOD-PREMISES-APPROVAL"]] },
  { key: "health-approval", section: APPROVAL, name: "Health authority approval", unit: "job", trade: "other", quantity: (_, j) => (is(j, "clinic") ? 1 : 0), on: [], how: "Clinic layout and finishes", words: [/health (authority|facility)|\bdha\b/i], parts: [["SRV-HEALTH-FACILITY-APPROVAL"]] },
  { key: "sign-permit", section: APPROVAL, name: "Shop sign permit", unit: "no.", trade: "other", quantity: (_, j) => (is(j, "shop", "restaurant") ? 1 : 0), on: [], how: "Before an outside sign goes up", words: [/sign(age)? permit/i], parts: [["SRV-SIGNAGE-PERMIT"]] },
  { ...fee("fee-fire", "Civil Defence approval fee", "dm", /civil defen[cs]e/i, /\bfee/i), quantity: (_, j) => (is(j, "home") || j.authority === "sharjah" ? 0 : 1), not: /final|inspection/i },
  { ...fee("fee-fire-final", "Civil Defence final inspection fee", "dm", /civil defen[cs]e/i, /final|inspection/i), quantity: (_, j) => (is(j, "home") || j.authority === "sharjah" ? 0 : 1) },
  { ...fee("fee-dm", "Dubai Municipality fee", "dm", /dubai municipality/i, /\bfee/i), not: /inspection/i }, fee("fee-dm-visit", "Dubai Municipality inspection fee", "dm", /dubai municipality/i, /inspection/i),
  { ...fee("fee-ced", "CED, EHS and COC fee", "trakhees", /\bced\b|\behs\b|\bcoc\b|trakhees/i, /approval|fee/i), not: /final|inspection|\bnoc\b/i }, fee("fee-modification", "Modification permit fee", "trakhees", /modification permit/i), fee("fee-status", "Status report fee", "trakhees", /status report/i), fee("fee-ced-final", "CED, EHS and COC final inspection fee", "trakhees", /\bced\b|\behs\b|\bcoc\b|trakhees/i, /final|inspection/i),
  fee("fee-dda", "Development Authority fee", "dda", AUTHORITIES.dda.words, /\bfee/i), fee("fee-dafza", "Airport Freezone fee", "dafza", AUTHORITIES.dafza.words, /\bfee/i), fee("fee-sharjah", "Sharjah Municipality fee", "sharjah", /sharjah/i, /\bfee/i),
  { ...fee("fee-dhcc", "Healthcare City approval fee, by area", "dhcc", AUTHORITIES.dhcc.words, /approval fee/i), unit: "sq ft", quantity: (v, j) => (j.authority === "dhcc" ? v.sqft : 0), on: ["sqft"] },

  { key: "mobilise", section: SITE, name: "Mobilization and demobilization", unit: "job", trade: "other", quantity: () => 1, on: [], how: "One job", words: [/mobili[sz]ation|site preparation/i], parts: [["SRV-TEMPORARY-POWER-AND-WATER"]] },
  { key: "supervisor", section: SITE, name: "Site supervisor", unit: "month", trade: "other", quantity: (v) => v.weeks / 4.33, on: ["weeks"], how: "Months on site", words: [/supervis|site engineer|project manage/i] , best: /supervisor/i, parts: [["LAB-SUP", "SRV-SITE-SUPERVISOR"]] },
  { key: "protect", section: SITE, name: "Floor and lift protection", unit: "m²", trade: "other", quantity: (v) => v.sqm, on: ["sqft"], how: "Floor area", words: [/protection/i, /floor|lift/i], not: /fire|corner|wall/i, parts: [["SRV-FLOOR-PROTECTION"]] },
  { key: "insurance", section: SITE, name: "Project insurance", unit: "job", trade: "other", quantity: () => 1, on: [], how: "One job", words: [/insurance/i], not: /liability|indemnity/i }, { key: "liability", section: SITE, name: "Public liability insurance", unit: "job", trade: "other", quantity: () => 1, on: [], how: "One job", words: [/liability/i, /insurance/i] },

  { key: "strip", section: OUT, name: "Taking out the old fit-out", unit: "m²", trade: "demolition", quantity: (v, j) => (j.strip ? v.sqm : 0), on: ["sqft"], how: "Floor area", words: [/demoli|strip-?out|dismantl/i], not: /mobili|fee/i, parts: [["SRV-STRIP-OUT-OF-AN-OFFICE", "LAB-STR"]] },
  { key: "skip", section: OUT, name: "Debris skip and disposal", unit: "no.", trade: "demolition", quantity: (v, j) => (j.strip ? v.sqm / 40 : 1), on: ["sqft"], how: "One load for every 40 m² of old fit-out", words: [/debris|\bskip\b|waste/i], not: /demoli|opening|permit|toilet/i, parts: [["SRV-DEBRIS-SKIP"]] },

  { key: "mezzanine", section: MEZZ, name: "Mezzanine steel structure", unit: "m²", trade: "glass_metal", quantity: (v) => v.mezz, on: ["mezz"], how: "Mezzanine area", words: [/mezzanine/i], not: /coating|protection|deck|rail|up to|consult/i, parts: [["SRV-MEZZANINE-FLOOR"]] },
  { key: "mezz-engineer", section: MEZZ, name: "Structural consultant for the mezzanine", unit: "job", trade: "other", quantity: (v) => (v.mezz ? 1 : 0), on: ["mezz"], how: "Design and certificate", words: [/structural|mezzanine up to|professional in?demnity/i] },
  { key: "mezz-stair", section: MEZZ, name: "Steel stair", unit: "job", trade: "glass_metal", quantity: (v) => (v.mezz ? 1 : 0), on: ["mezz"], how: "One stair", words: [/stair/i], not: /carpet|plywood|cladding|handrail,|tread/i, best: /staircase/i },

  { key: "partition", section: WALLS, name: "Gypsum partitions, insulated", unit: "m²", trade: "partitions", quantity: (v, j) => (is(j, "clinic", "restaurant") ? 0 : v.part * v.ceil), on: ["part", "ceil"], how: "Length × ceiling height", words: [/gypsum|drywall|plasterboard/i, /partition/i], not: new RegExp(`${RAW.source}|moisture|fire|barr?ier|cement|cladding|ceiling (only|works)|block`, "i"), best: /insulat|wool|100/i, parts: [["PRT-GYP"], ["SRV-GYPSUM-PARTITION-INSTALLATION"]], usual: "Gypsum partition" },
  { key: "partition-wet", section: WALLS, name: "Moisture-resistant partitions", unit: "m²", trade: "partitions", quantity: (v, j) => (is(j, "clinic", "restaurant") ? v.part * v.ceil : 0), on: ["part", "ceil"], how: "Length × ceiling height", words: [/gypsum|drywall|plasterboard/i, /partition/i, /moisture|\bmr\b/i], not: RAW, best: /moisture resistant$/i, parts: [["PRT-MR"], ["SRV-GYPSUM-PARTITION-INSTALLATION"]] },
  { key: "barrier", section: WALLS, name: "Sound barrier above the ceiling", unit: "m²", trade: "partitions", quantity: (v, j) => (is(j, "office", "clinic") ? (v.part + v.glass) * Math.max(0, v.slab - v.ceil) : 0), on: ["part", "glass", "slab"], how: "Above closed rooms, up to the slab", words: [/sound barr?ier|above (the )?(false )?ceiling/i], not: /rockwool|wooden support/i, parts: [["PRT-AC"], ["SRV-GYPSUM-PARTITION-INSTALLATION"]] },
  { key: "paint-new", section: WALLS, name: "Paint on new partitions", unit: "m²", trade: "painting", quantity: (v) => v.part * v.ceil * 2, on: ["part", "ceil"], how: "Both sides", words: [/\bpaint|emulsion/i], not: /ceiling|bulkhead|slab|epoxy|existing|exterior|glass|\bdoors?\b|spray|floor/i, best: /partition|new/i, parts: [["PNT-EMU"], ["SRV-INTERIOR-PAINTING"]], usual: "Interior painting" },
  { key: "paint-old", section: WALLS, name: "Paint on existing walls", unit: "m²", trade: "painting", quantity: (v) => v.walls, on: ["walls"], how: "Existing walls", words: [/\bpaint|emulsion/i], not: /ceiling|bulkhead|slab|epoxy|cladding|exterior|glass|\bdoors?\b|spray|floor/i, best: /existing/i, parts: [["PNT-EMU"], ["SRV-INTERIOR-PAINTING"]], usual: "Interior painting" },
  { key: "acoustic", section: WALLS, name: "Acoustic wall panels", unit: "m²", trade: "partitions", quantity: (v) => v.meet * 12, on: ["meet"], how: "12 m² a meeting room", words: [/acoustic/i, /panel/i], not: /hanging|ceiling|partition/i, parts: [["PET-LIGR-9-PL", "PET-LIGR-9-GR"]] },
  { key: "corner", section: WALLS, name: "Wall and corner protection", unit: "m", trade: "partitions", quantity: (v, j) => (is(j, "clinic", "school") ? v.rooms * 4 : 0), on: ["rooms"], how: "4 m a room", words: [/corner guard|wall protection/i] },

  { key: "glass", section: GLASS, name: "Glass partitions", unit: "m²", trade: "glass_metal", quantity: (v, j) => (is(j, "office") ? Math.max(0, v.glass - 0.9 * (v.rooms + v.meet)) * v.ceil : is(j, "shop", "restaurant") ? Math.max(0, v.glass - 1.8) * v.ceil : 0), on: ["glass", "ceil"], how: "Glass length without the doors × height", words: [/glass partition|glazed partition|shopfront glass/i], not: /low height|double glazed|remov|re-?fix|support|film|existing/i, best: /10 ?mm|single/i, parts: [["PRT-GLS"], ["SRV-GLASS-PARTITION-INSTALLATION"]], usual: "Glass partition, single glass" },
  { key: "glass-door", section: GLASS, name: "Glass doors", unit: "no.", trade: "glass_metal", quantity: (v, j) => (is(j, "office") ? v.rooms + v.meet : 0), on: ["rooms", "meet"], how: "One a room", words: [/glass door/i], not: /double|automatic|revolving|slid|remov|re-?fix|film|existing/i, best: /single|swing/i, parts: [["DOR-GLS-1000x2100"], ["SRV-DOOR-INSTALLATION"]] },
  { key: "entrance", section: GLASS, name: "Double glass entrance door", unit: "no.", trade: "glass_metal", quantity: (_, j) => (is(j, "shop", "restaurant") ? 1 : 0), on: [], how: "One entrance", words: [/glass door/i, /double/i], not: /remov|re-?fix|film/i, parts: [["DOR-GLS-1800x2100"], ["SRV-DOOR-INSTALLATION"]] },
  { key: "film", section: GLASS, name: "Frosted film on glass", unit: "m²", trade: "glass_metal", quantity: (v, j) => (is(j, "office") ? v.glass * 1.2 : 0), on: ["glass"], how: "A band 1.2 m high", words: [/film/i, /frost|glass|window/i], parts: [["SRV-WINDOW-FILM-FITTING"]] },
  { key: "door", section: GLASS, name: "Wooden doors with ironmongery", unit: "no.", trade: "joinery", quantity: (v, j) => v.store + (is(j, "office") ? 0 : v.rooms + v.meet) + (is(j, "home") ? v.wc : 0), on: ["store", "rooms"], how: "One a room without a glass front", words: [/door/i, /wood|mdf|veneer|flush/i], not: /fire|double|slid|glass|window|3 ?m high|remov|re-?fix/i, best: /900|single/i, parts: [["DOR-INT"], ["SRV-DOOR-INSTALLATION"]] },
  { key: "fire-door", section: GLASS, name: "Fire-rated door", unit: "no.", trade: "joinery", quantity: (_, j) => (is(j, "home") ? 0 : 1), on: [], how: "One on the escape route. Check the approved drawing", words: [/fire/i, /door/i], not: /double|relocat|install(ation)?$/i, best: /wood|veneer/i, parts: [["DOR-FR"], ["SRV-FIRE-DOOR-INSTALLATION"]] },

  { key: "prepare", section: FLOOR, name: "Floor grinding and preparation", unit: "m²", trade: "flooring", quantity: (v) => v.sqm, on: ["sqft"], how: "Floor area", words: [/grind|floor preparation|floor levelling/i] },
  { key: "level", section: FLOOR, name: "Self-levelling compound", unit: "m²", trade: "flooring", quantity: (v, j) => (is(j, "restaurant") ? 0 : is(j, "office") ? (v.sqm * v.hard) / 100 : v.sqm), on: ["sqft", "hard"], how: "Under vinyl and other thin floors", words: [/self-?level/i], not: /grind/i, parts: [["SRV-SELF-LEVELLING-SCREED"]] },
  { key: "carpet", section: FLOOR, name: "Carpet tiles", unit: "m²", trade: "flooring", quantity: (v, j) => (is(j, "office") ? v.sqm * (1 - v.hard / 100) * 1.05 : 0), on: ["sqft", "hard"], how: "Carpet share, with 5% for cutting", words: [/carpet/i, /tile/i], not: /stair|remov|clean/i, parts: [["FLR-CPT"], ["SRV-CARPET-LAYING"]] },
  { key: "vinyl", section: FLOOR, name: "Vinyl plank floor (LVT or SPC)", unit: "m²", trade: "flooring", quantity: (v, j) => (is(j, "office") ? (v.sqm * v.hard) / 100 : is(j, "shop", "warehouse", "home") ? v.sqm - (is(j, "home") ? v.wc * 4 : 0) : 0) * 1.08, on: ["sqft", "hard"], how: "Hard floor area, with 8% for cutting", words: [/\blvt\b|\bspc\b|vinyl plank/i], not: /skirting|remov/i, parts: [["FLR-SPC"], ["SRV-VINYL-FLOOR-LAYING"]], usual: "SPC click floor" },
  { key: "vinyl-sheet", section: FLOOR, name: "Hygienic vinyl floor, welded", unit: "m²", trade: "flooring", quantity: (v, j) => (is(j, "clinic", "school") ? v.sqm * 1.08 : 0), on: ["sqft"], how: "Floor area, with 8% for cutting", words: [/vinyl|homogeneous/i, /floor/i], not: /skirting|plank|\blvt\b|\bspc\b|click|wall|remov/i, parts: [["VSH-HC-LIGR"], ["SRV-VINYL-FLOOR-LAYING"]] },
  { key: "tiles", section: FLOOR, name: "Porcelain floor tiles", unit: "m²", trade: "stone_tile", quantity: (v, j) => (is(j, "restaurant") ? v.sqm : v.wc * (is(j, "home") ? 4 : 3)) * 1.08, on: ["sqft", "wc"], how: "Floor area, with 8% for cutting", words: [/porcelain/i, /floor|60 ?x ?60/i], not: /skirting|wall|remov/i, parts: [["TIL-6060"], ["LAB-TIL", "SRV-FLOOR-TILING"]] },
  { key: "skirting", section: FLOOR, name: "Skirting", unit: "m", trade: "flooring", quantity: (v, j) => (is(j, "clinic") ? 0 : 4 * Math.sqrt(v.sqm) + 2 * v.part), on: ["sqft", "part"], how: "Outside walls, and both sides of new partitions", words: [/skirting/i], not: /ceramic|porcelain|coved|remov/i, best: /mdf|100/i, parts: [["SKT-MDF-100-PUWH"], ["SRV-SKIRTING-INSTALLATION"]] },
  { key: "coved", section: FLOOR, name: "Coved vinyl skirting", unit: "m", trade: "flooring", quantity: (v, j) => (is(j, "clinic") ? 4 * Math.sqrt(v.sqm) + 2 * v.part : 0), on: ["sqft", "part"], how: "Every wall, with sealed corners", words: [/skirting/i, /cove/i] },

  { key: "ceiling-tile", section: CEILING, name: "Ceiling tiles 60 × 60", unit: "m²", trade: "ceilings", quantity: (v, j) => (is(j, ...CLOSED) ? v.sqm * (1 - v.gypsum / 100) : 0), on: ["sqft", "gypsum"], how: "Tile share of the ceiling", words: [/ceiling/i, /60 ?(cm)? ?[x×] ?60|600 ?[x×] ?600|tile/i], not: /rockwool|insulation|access|paint|metal|alumin|warehouse|plain gypsum/i, best: /gypsum|mineral/i, parts: [["CLG-TIL"], ["SRV-GYPSUM-CEILING-INSTALLATION"]] },
  { key: "ceiling-gypsum", section: CEILING, name: "Plain gypsum ceiling", unit: "m²", trade: "ceilings", quantity: (v, j) => (is(j, "home") ? v.sqm : is(j, ...CLOSED) ? (v.sqm * v.gypsum) / 100 : 0), on: ["sqft", "gypsum"], how: "Plain share of the ceiling", words: [/gypsum|plasterboard/i, /ceiling/i], not: /tile|60 ?(cm)? ?[x×] ?60|paint|emulsion|barr?ier|warehouse|bulkhead|partition|access|insulation/i, best: /plain|flat/i, parts: [["CLG-GYP"], ["SRV-GYPSUM-CEILING-INSTALLATION"]], usual: "Flat gypsum ceiling" },
  { key: "ceiling-paint", section: CEILING, name: "Paint on the gypsum ceiling", unit: "m²", trade: "painting", quantity: (v, j) => (is(j, "home") ? v.sqm : is(j, ...CLOSED) ? (v.sqm * v.gypsum) / 100 : 0), on: ["sqft", "gypsum"], how: "The same ceiling", words: [/\bpaint|emulsion/i, /ceiling/i], not: /open|spray|slab|warehouse|bulkhead|access|above/i, parts: [["PNT-EMU"], ["SRV-INTERIOR-PAINTING"]], usual: "Interior painting" },
  { key: "ceiling-open", section: CEILING, name: "Open ceiling, sprayed", unit: "m²", trade: "painting", quantity: (v, j) => (is(j, "shop", "restaurant") ? v.sqm : 0), on: ["sqft"], how: "Floor area", words: [/spray|slab/i, /paint|ceiling/i], not: /mezzanine|steel|access/i, parts: [["PNT-EMU"], ["SRV-INTERIOR-PAINTING"]] },
  { key: "cove", section: CEILING, name: "Bulkhead with a light cove", unit: "m", trade: "ceilings", quantity: (v, j) => (is(j, "office") ? v.meet * 14 + 4 : is(j, "home") ? v.rooms * 8 : 0), on: ["meet", "rooms"], how: "Around meeting rooms and the reception", words: [/bulkhead|\bcoves?\b/i], not: /paint|light(s|ing)? with|skirting|^cove light|vinyl/i, parts: [["CLG-COV"]] },
  { key: "hatch", section: CEILING, name: "Ceiling access panels", unit: "no.", trade: "ceilings", quantity: (v, j) => (is(j, "home") ? v.sqm / 25 : is(j, ...CLOSED) ? (v.sqm * v.gypsum) / 2_500 : 0), on: ["sqft", "gypsum"], how: "One for every 25 m² of plain ceiling", words: [/access panel/i], parts: [["ACP-600-GH"]] },

  { key: "blind", section: BLINDS, name: "Roller blinds", unit: "m²", trade: "soft_furnishings", quantity: (v) => v.blinds, on: ["blinds"], how: "Window area", words: [/roller blind|roller shade/i], not: /motor|black-?out|remote/i, parts: [["SFT-BLD"]] },

  { key: "base", section: WET, name: "Kitchen or pantry base units", unit: "m", trade: "joinery", quantity: (v, j) => (is(j, "restaurant") ? 0 : v.pantry), on: ["pantry"], how: "Length of the run", words: [/base (cabinet|unit)|kitchen cabinet/i], not: /wall/i, best: /melamine/i },
  { key: "upper", section: WET, name: "Kitchen or pantry wall units", unit: "m", trade: "joinery", quantity: (v, j) => (is(j, "restaurant") ? 0 : v.pantry), on: ["pantry"], how: "Length of the run", words: [/wall (cabinet|unit)/i], best: /melamine/i },
  { key: "sink", section: WET, name: "Sink with mixer and trap", unit: "no.", trade: "mep", quantity: (v) => (v.pantry ? 1 : 0), on: ["pantry"], how: "One sink", words: [/\bsink\b/i], not: /basin/i, parts: [["KIT-SNK-600"], ["SRV-KITCHEN-SINK-FITTING"]] },
  { key: "water", section: WET, name: "Water points", unit: "no.", trade: "mep", quantity: (v, j) => (v.pantry ? 2 : 0) + v.wc * 3 + (is(j, "restaurant") ? 8 : 0) + (is(j, "clinic") ? v.rooms * 2 : 0), on: ["wc", "rooms"], how: "Two at the sink, three a toilet, and the equipment", words: [/water point/i], parts: [["SRV-WATER-POINT", "LAB-PLB"]] },
  { key: "drain", section: WET, name: "Drain points", unit: "no.", trade: "mep", quantity: (v, j) => (v.pantry ? 1 : 0) + v.wc * 3 + (is(j, "restaurant") ? 6 : 0) + (is(j, "clinic") ? v.rooms : 0), on: ["wc", "rooms"], how: "One at the sink, three a toilet, and the equipment", words: [/drain point/i], parts: [["SRV-DRAIN-POINT", "LAB-PLB"]] },
  { key: "waterproof", section: WET, name: "Waterproofing", unit: "m²", trade: "stone_tile", quantity: (v, j) => v.wc * 6 + (is(j, "restaurant") ? v.sqm * 0.35 : 0), on: ["wc", "sqft"], how: "Toilets, and 35% of a restaurant for its kitchen", words: [/water ?-?proof/i], not: /isolator|floor(ing)? mat|vinyl/i, parts: [["SRV-WATERPROOFING-WORKS"]] },
  { key: "wall-tile", section: WET, name: "Wall tiles", unit: "m²", trade: "stone_tile", quantity: (v, j) => v.wc * 16 + (is(j, "restaurant") ? v.pantry * 6 : 0), on: ["wc", "pantry"], how: "16 m² a toilet, and both sides of a restaurant kitchen", words: [/tile/i, /wall/i], not: /carpet|remov|ceiling|skirting/i, parts: [["CER-300X600-PUWH-G"], ["LAB-TIL", "SRV-FLOOR-TILING"]] },
  { key: "toilet", section: WET, name: "WC with fittings", unit: "no.", trade: "mep", quantity: (v) => v.wc, on: ["wc"], how: "One each", words: [/\bw\/?c\b|water closet/i], not: /holder|cubicle/i, parts: [["BTH-WC"]] },
  { key: "basin", section: WET, name: "Wash basin with fittings", unit: "no.", trade: "mep", quantity: (v, j) => v.wc + (is(j, "clinic") ? v.rooms : 0), on: ["wc", "rooms"], how: "One a toilet, and one a treatment room", words: [/basin/i], not: /mixer|counter|granite/i, parts: [["WBS-WH-400-CE-PUWH"]] },
  { key: "tap", section: WET, name: "Basin mixer", unit: "no.", trade: "mep", quantity: (v, j) => v.wc + (is(j, "clinic") ? v.rooms : 0), on: ["wc", "rooms"], how: "One a basin", words: [/mixer/i], not: /shower|sink/i, parts: [["SAN-MIX"]] },
  { key: "exhaust", section: WET, name: "Toilet exhaust fan", unit: "no.", trade: "mep", quantity: (v) => v.wc, on: ["wc"], how: "One a toilet", words: [/exhaust|extract fan/i], not: /kitchen|hood/i },
  { key: "trap", section: WET, name: "Grease trap", unit: "no.", trade: "mep", quantity: (_, j) => (is(j, "restaurant") ? 1 : 0), on: [], how: "One kitchen", words: [/grease trap/i], parts: [["WPM-GT-L"], ["SRV-GREASE-TRAP-INSTALLATION"]] },

  { key: "panel-light", section: POWER, name: "LED panel lights 60 × 60", unit: "no.", trade: "mep", quantity: (v, j) => (is(j, ...CLOSED) ? (v.sqm * (1 - v.gypsum / 100)) / 7 : 0), on: ["sqft", "gypsum"], how: "One for every 7 m² of tiles", words: [/panel light|led panel/i], not: FIXED },
  { key: "downlight", section: POWER, name: "LED downlights", unit: "no.", trade: "mep", quantity: (v, j) => (is(j, "home") ? v.sqm / 5 : is(j, ...CLOSED) ? (v.sqm * v.gypsum) / 400 : 0), on: ["sqft", "gypsum"], how: "One for every 4 to 5 m² of plain ceiling", words: [/down ?light/i], not: FIXED, parts: [["LGT-DWN"], ["SRV-LIGHT-POINT", "LAB-ELE"]] },
  { key: "track", section: POWER, name: "Track lights", unit: "no.", trade: "mep", quantity: (v, j) => (is(j, "shop", "restaurant") ? v.sqm / 4 : 0), on: ["sqft"], how: "One for every 4 m²", words: [/track/i, /light/i], not: FIXED, parts: [["TRK-20-30-24-PUWH-3C"], ["SRV-LIGHT-POINT", "LAB-ELE"]] },
  { key: "cove-light", section: POWER, name: "Cove lighting", unit: "m", trade: "mep", quantity: (v, j) => (is(j, "office") ? v.meet * 14 + 4 : is(j, "home") ? v.rooms * 8 : 0), on: ["meet", "rooms"], how: "The length of the coves", words: [/cove|led strip/i, /light|led/i], not: /bulkhead|gypsum|trunking/i, parts: [["LGT-STR"], ["SRV-LED-STRIP-INSTALLATION"]] },
  { key: "switch", section: POWER, name: "Light switches", unit: "no.", trade: "mep", quantity: (v) => v.rooms + v.meet + v.store + v.wc + v.sqm / 50, on: ["rooms", "meet"], how: "One a room, and one for every 50 m²", words: [/switch/i], not: /data|network|\bpoe\b|dali|sensor|port/i, parts: [["SWT-1S-PUWH"], ["SRV-LIGHT-POINT", "LAB-ELE"]] },
  { key: "socket", section: POWER, name: "Double sockets", unit: "no.", trade: "mep", quantity: (v) => v.sockets, on: ["sockets"], how: "One a person, two a room, and one for every 20 m²", words: [/socket|power point/i], not: /data|voice|15 ?a|floor box|pod|conduit/i, best: /twin|double/i, parts: [["SWT-13T-PUWH"], ["SRV-POWER-POINT", "LAB-ELE"]] },
  { key: "data", section: POWER, name: "Data points", unit: "no.", trade: "mep", quantity: (v) => v.data, on: ["data"], how: "One a person, and one or two a room", words: [/data/i, /point|socket|outlet/i], not: /patch|conduit/i, parts: [["SWT-D2-PUWH"], ["SRV-DATA-POINT"]] },
  { key: "floor-box", section: POWER, name: "Floor boxes", unit: "no.", trade: "mep", quantity: (v, j) => (is(j, "office") ? v.people / 4 : 0), on: ["people"], how: "One for every four people", words: [/floor box/i], not: FIXED, parts: [["FBX-HL-22-STST"], ["SRV-POWER-POINT", "LAB-ELE"]] },
  { key: "patch", section: POWER, name: "Patch panel, 24 port", unit: "no.", trade: "mep", quantity: (v) => (v.data >= 6 ? v.data / 24 : 0), on: ["data"], how: "24 data points each", words: [/patch panel/i] }, { key: "rack", section: POWER, name: "Data rack", unit: "no.", trade: "mep", quantity: (v) => (v.data >= 6 ? 1 : 0), on: ["data"], how: "One rack", words: [/\brack\b/i], not: /shelf|shoe|coat|display/i },
  { key: "wifi", section: POWER, name: "Wi-Fi access points", unit: "no.", trade: "mep", quantity: (v) => v.sqm / 100, on: ["sqft"], how: "One for every 100 m²", words: [/wi-?fi|access point/i] },
  { key: "board", section: POWER, name: "Changes to the distribution board", unit: "job", trade: "mep", quantity: () => 1, on: [], how: "The existing board", words: [/distribution board|\bdb\b/i], not: /for ac|new (electrical )?(distribution )?|air/i, best: /modif/i, parts: [["SRV-DISTRIBUTION-BOARD-INSTALLATION"]] },

  { key: "access", section: SAFE, name: "Door access with attendance", unit: "no.", trade: "mep", quantity: (_, j) => (is(j, ...CLOSED) ? 1 : 0), on: [], how: "The entrance", words: [/attendance|access control/i], best: /face/i, parts: [["SRV-ACCESS-CONTROL-INSTALLATION"]] },
  { key: "camera", section: SAFE, name: "Cameras", unit: "no.", trade: "mep", quantity: (v, j) => (is(j, "home") ? 0 : 2 + v.sqm / 70), on: ["sqft"], how: "Two at the entrance, and one for every 70 m²", words: [/camera/i], parts: [["CAM-DM-4-NV-PUWH"], ["SRV-CAMERA-INSTALLATION"]] }, { key: "recorder", section: SAFE, name: "Camera recorder", unit: "no.", trade: "mep", quantity: (_, j) => (is(j, "home") ? 0 : 1), on: [], how: "One recorder", words: [/\bnvr\b|\bdvr\b|recorder/i], best: /16/i },

  { key: "duct", section: COOL, name: "Duct changes for the AC units there", unit: "no.", trade: "mep", quantity: (v) => v.units, on: ["units"], how: "One a unit", words: [/duct/i, /modif|existing/i], not: /isolator|board/i, parts: [["LAB-AC"]] },
  { key: "diffuser", section: COOL, name: "Moving diffusers", unit: "no.", trade: "mep", quantity: (v) => (v.rooms + v.meet + v.store) * 2, on: ["rooms", "meet"], how: "Two a room", words: [/diffuser|grill?e?/i, /relocat|mov/i], parts: [["SRV-DIFFUSER-RELOCATION"]] },
  { key: "fresh", section: COOL, name: "Fresh air to closed rooms", unit: "no.", trade: "mep", quantity: (v, j) => (is(j, "home") ? 0 : v.rooms + v.meet), on: ["rooms", "meet"], how: "One a closed room", words: [/fresh air/i] },
  { key: "cooling", section: COOL, name: "New ducted AC units, 5 ton", unit: "no.", trade: "mep", quantity: (v) => v.tons / 5, on: ["tons"], how: "5 tons each", words: [/ducted|\bdx\b|package/i, /5 ?(tr|ton)/i], not: /ductwork|1\.5|2\.5|duct for|isolator/i, best: /ducted/i, parts: [["ACU-DS-5-FX-50"], ["SRV-AC-INSTALLATION-DUCTED"]] },
  { key: "ductwork", section: COOL, name: "Ductwork with grilles", unit: "no.", trade: "mep", quantity: (v) => v.tons / 5, on: ["tons"], how: "One a new unit", words: [/duct ?work|ducting/i], not: /modif|existing/i, best: /5 ?tr|grill/i },
  { key: "balance", section: COOL, name: "AC testing and air balancing", unit: "job", trade: "mep", quantity: () => 1, on: [], how: "One job", words: [/balanc/i] },
  { key: "hood", section: COOL, name: "Kitchen hood, duct and fan", unit: "m", trade: "mep", quantity: (v, j) => (is(j, "restaurant") ? v.pantry / 2 : 0), on: ["pantry"], how: "Half of the kitchen run", words: [/hood|kitchen extract/i], not: /fire|suppress/i, parts: [["SRV-KITCHEN-EXTRACTION-SYSTEM"]] },

  { key: "sprinkler", section: FIRE, name: "Moving sprinklers", unit: "no.", trade: "mep", quantity: (v) => v.heads, on: ["heads"], how: "One for every 10 m²", words: [/sprinkler/i, /relocat|mov/i], parts: [["SRV-SPRINKLER-RELOCATION"]] },
  { key: "detector", section: FIRE, name: "Moving or adding smoke detectors", unit: "no.", trade: "mep", quantity: (v) => v.smoke, on: ["smoke"], how: "One a room, and one for every 45 m²", words: [/smoke|detector/i], not: /base|assembly|remote|sensor sounder|optical/i, best: /new|^smoke detector/i, parts: [["SRV-SMOKE-DETECTOR-RELOCATION"]] },
  { key: "emergency", section: FIRE, name: "Emergency lights", unit: "no.", trade: "mep", quantity: (v, j) => (is(j, "home") ? 0 : v.sqm / 40), on: ["sqft"], how: "One for every 40 m²", words: [/emergency light/i], not: /test/i, parts: [["FIR-EML"], ["SRV-LIGHT-POINT", "LAB-ELE"]] }, { key: "exit", section: FIRE, name: "Exit lights", unit: "no.", trade: "mep", quantity: (_, j) => (is(j, "home") ? 0 : 2), on: [], how: "Two exits. Check the approved drawing", words: [/exit (light|sign)/i], not: /emergency light/i, parts: [["FIR-EXT"], ["SRV-LIGHT-POINT", "LAB-ELE"]] },
  { key: "extinguisher", section: FIRE, name: "Fire extinguishers", unit: "no.", trade: "mep", quantity: (v) => 1 + v.sqm / 200, on: ["sqft"], how: "One set, and one more for every 200 m²", words: [/exting/i], not: /servic/i, best: /and co2|\bset\b/i, parts: [["FIR-DCP-6"]] },
  { key: "fire-panel", section: FIRE, name: "Fire alarm integration and testing", unit: "job", trade: "mep", quantity: (_, j) => (is(j, "home") ? 0 : 1), on: [], how: "The building's own system", words: [/fire (alarm|panel|control)|integration/i, /integrat|interface|programm/i], not: /dali|sensor/i, parts: [["SRV-FIRE-ALARM-INTERFACE"]] },
  { key: "fire-certificate", section: FIRE, name: "Civil Defence completion certificate", unit: "job", trade: "mep", quantity: (_, j) => (is(j, "home") ? 0 : 1), on: [], how: "From the approved fire contractor", words: [/civil defen[cs]e|\bdcd\b/i, /certificate/i] },
  { key: "hood-fire", section: FIRE, name: "Hood fire suppression", unit: "no.", trade: "mep", quantity: (_, j) => (is(j, "restaurant") ? 1 : 0), on: [], how: "One hood", words: [/hood/i, /fire|suppress/i], parts: [["SRV-HOOD-FIRE-SUPPRESSION"]] },

  { key: "logo", section: SIGNS, name: "Reception sign", unit: "job", trade: "other", quantity: (_, j) => (is(j, "office", "clinic") ? 1 : 0), on: [], how: "One sign", words: [/reception/i, /sign/i], not: /sticker/i },
  { key: "shop-sign", section: SIGNS, name: "Illuminated shop sign", unit: "no.", trade: "other", quantity: (_, j) => (is(j, "shop", "restaurant") ? 1 : 0), on: [], how: "Price it for the size of the frontage", words: [/illuminated|3d/i, /sign|letters/i], not: /non[- ]?illuminated/i },
  { key: "safety-sign", section: SIGNS, name: "Evacuation plan and safety signs", unit: "no.", trade: "other", quantity: (_, j) => (is(j, "home") ? 0 : 1), on: [], how: "One set", words: [/evacuation|safety sign/i], not: /speaker/i },

  { key: "desk", section: LOOSE, name: "Workstations with chair and drawers", unit: "no.", trade: "furniture", quantity: (v, j) => (j.furniture && is(j, "office", "warehouse") ? v.people : 0), on: ["people"], how: "One a person", words: [/workstation/i], parts: [["WKS-L1-1400"]], usual: "Workstation with chair and drawers" },
  { key: "chair", section: LOOSE, name: "Visitor and meeting chairs", unit: "no.", trade: "furniture", quantity: (v, j) => (j.furniture && is(j, "office", "clinic") ? v.rooms * 3 + v.meet * 8 : 0), on: ["rooms", "meet"], how: "Three a room, and eight a meeting room", words: [/chair/i], not: /workstation|table with/i, best: /visitor|meeting/i, parts: [["CHR-VIS"]] },
  { key: "reception", section: LOOSE, name: "Reception desk", unit: "no.", trade: "furniture", quantity: (_, j) => (j.furniture && is(j, "office", "clinic", "school") ? 1 : 0), on: [], how: "One desk", words: [/reception/i, /desk|counter|table/i], parts: [["REC-STR-2400"]], usual: "Reception desk, made to order" },
  { key: "table", section: LOOSE, name: "Meeting tables", unit: "no.", trade: "furniture", quantity: (v, j) => (j.furniture ? v.meet : 0), on: ["meet"], how: "One a meeting room", words: [/meeting table|boardroom table|conference table/i], parts: [["MTG-REC-2000"]] },

  { key: "clean", section: END, name: "Final cleaning", unit: "job", trade: "other", quantity: () => 1, on: [], how: "One job", words: [/clean/i], not: /carpet|duct|curtain|epoxy|facade|tank/i, best: /final|deep/i },
  { key: "touch-up", section: END, name: "Snagging and touch-up", unit: "m²", trade: "other", quantity: (v) => v.sqm, on: ["sqft"], how: "Floor area", words: [/snag|touch-?up/i], parts: [["SRV-SNAGGING-INSPECTION"]] },
];
export const SECTIONS = [...new Set(ROWS.map((r) => r.section))];

export type Line = { key: string; section: string; name: string; unit: UnitKind; quantity: number; how: string; /** How many facts it rests on, and the ones nobody has given yet. */ facts: number; assumed: FactKey[] };
const up = (n: number) => Math.ceil(Math.round(n * 100) / 100);
/** The lines this job needs, in the order the work is done. */
export function linesFor(job: Job, given: Given, hints: Hints = {}): Line[] {
  const v = valuesOf(job, given, hints);
  if (!v.sqft) return [];
  const fits = new Set(factsFor(job.kind));
  return ROWS.flatMap((r) => {
    const quantity = up(r.quantity(v, job));
    return quantity > 0 ? [{ key: r.key, section: r.section, name: r.name, unit: r.unit, quantity, how: r.how, facts: r.on.filter((f) => fits.has(f)).length, assumed: r.on.filter((f) => fits.has(f) && given[f] == null && !hints[f]?.sure) }] : [];
  });
}

// The studio's own rates ------------------------------------------------------------------------

/** `times` turns the rate's own unit into the row's: a supervisor's day into a month. */
export type Rate = { ids: string[]; times: number; name: string; unit: string; costFils: number; priceFils: number; /** Put together from the ready-made library. */ library: boolean };
type Own = { id: string; code: string; name: string; unit: string; costFils: number; priceFils: number };
/** How well a rate of the studio fits a row. Null when it is something else. */
export function fit(row: Row, p: Pick<Own, "name" | "unit">): number | null {
  if (unitKind(p.unit) !== row.unit || !row.words.every((w) => w.test(p.name)) || row.not?.test(p.name)) return null;
  // A short name that says just this is a better match than a long one that mentions it.
  return (row.best?.test(p.name) ? 100 : 0) - Math.min(60, p.name.length / 10);
}

const MOST = 12;
/** The rates to choose from for each row, the one to start with first. */
export function ratesFor(own: Own[], library: Own[], remembered: Record<string, string>, level: Level): Record<string, Rate[]> {
  const out: Record<string, Rate[]> = {};
  const byCode = new Map(library.filter((p) => p.priceFils > 0).map((p) => [p.code, p]));
  for (const row of ROWS) {
    const fits = own.filter((p) => p.priceFils > 0).flatMap((p) => { const score = fit(row, p); return score == null && p.id !== remembered[row.key] ? [] : [{ p, score: score ?? 0 }]; });
    const top = Math.max(...fits.map((f) => f.score));
    // Among the ones that fit equally well, the client's price level decides.
    const good = fits.filter((f) => f.score > top - 50).sort((a, b) => a.p.priceFils - b.p.priceFils);
    const first = fits.find((f) => f.p.id === remembered[row.key]) ?? good[level === "budget" ? 0 : level === "premium" ? good.length - 1 : Math.floor((good.length - 1) / 2)];
    const rates: Rate[] = [...(first ? [first] : []), ...fits.filter((f) => f !== first).sort((a, b) => b.score - a.score || a.p.priceFils - b.p.priceFils)].slice(0, MOST)
      .map(({ p }) => ({ ids: [p.id], times: 1, name: p.name, unit: p.unit, costFils: p.costFils, priceFils: p.priceFils, library: false }));
    const parts = row.parts?.map((codes) => codes.map((c) => byCode.get(c)).find((x) => x && (unitKind(x.unit) === row.unit || row.key === "supervisor")));
    // A supervisor is sold by the day in the library: 26 working days make a month.
    const times = row.key === "supervisor" ? 26 : 1;
    if (parts?.every((x) => x)) rates.push({ ids: parts.map((x) => x!.id), times, name: parts.map((x) => x!.name).join(" + "), unit: row.unit, costFils: parts.reduce((n, x) => n + x!.costFils, 0) * times, priceFils: parts.reduce((n, x) => n + x!.priceFils, 0) * times, library: true });
    if (rates.length) out[row.key] = rates;
  }
  return out;
}

/** The same thing twice in the price list at two prices: "Isolator (first rate)" and "Isolator (second rate)". */
export function twoPrices(rates: Rate[], chosen: Rate): Rate | null {
  const plain = (n: string) => n.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return rates.find((r) => r !== chosen && !r.library && !chosen.library && plain(r.name) === plain(chosen.name) && r.priceFils !== chosen.priceFils) ?? null;
}

// How sure is this price? -----------------------------------------------------------------------

export type Priced = { line: Line; fils: number; /** The price is the studio's own, not the library's guide price. */ own: boolean; /** Somebody typed the quantity itself. */ counted: boolean };
/** The share of the price that rests on numbers somebody has given (a row with one of its two facts known counts half), and what to find out next, dearest first. */
export function surety(priced: Priced[]) {
  const total = priced.reduce((n, p) => n + p.fils, 0);
  const open = priced.filter((p) => !p.counted && p.line.assumed.length);
  const sums = new Map<FactKey, number>();
  // A line that waits for two facts counts for both: each of them can move it.
  for (const p of open) for (const f of p.line.assumed) sums.set(f, (sums.get(f) ?? 0) + p.fils);
  return { own: total ? Math.floor((priced.reduce((n, p) => n + (p.own ? p.fils : 0), 0) / total) * 100) : 0, known: total ? Math.floor((1 - open.reduce((n, p) => n + (p.fils * p.line.assumed.length) / p.line.facts, 0) / total) * 100) : 0, next: [...sums].filter(([, fils]) => fils > 0).sort((a, b) => b[1] - a[1]).map(([key, fils]) => ({ key, fils })) };
}

/** Rows with a published UAE price for the same work, supplied and fitted, in AED. */
export function usualFor(key: string): [number, number] | null {
  const name = ROWS.find((r) => r.key === key)?.usual;
  const m = name && MARKET_RATES.find((r) => r.name === name && (r.fitted || r.group === "Furniture"));
  return m ? [m.from, m.to] : null;
}
