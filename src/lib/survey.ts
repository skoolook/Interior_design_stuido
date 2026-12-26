/** What a site survey has to hold before it counts as done. No database, so it can be unit-tested. */
import type { ProjectType } from "@/db/schema";
import type { Tongue } from "./say";

// Rooms -------------------------------------------------------------------------------------

/** Kinds of rooms, and the kinds of jobs that usually have them. */
export const ROOM_KINDS = {
  living: { label: "Living room", for: ["villa", "apartment"] }, majlis: { label: "Majlis", for: ["villa", "other"] }, dining: { label: "Dining room", for: ["villa", "apartment"] },
  kitchen: { label: "Kitchen", for: ["villa", "apartment"] }, bedroom: { label: "Bedroom", for: ["villa", "apartment"] }, kids: { label: "Child's room", for: ["villa", "apartment"] },
  dressing: { label: "Dressing room", for: ["villa"] }, study: { label: "Study", for: ["villa", "apartment"] }, bathroom: { label: "Bathroom", for: ["villa", "apartment", "hospitality"] },
  terrace: { label: "Terrace", for: ["villa", "apartment", "f_and_b"] }, reception: { label: "Reception", for: ["office", "hospitality", "other"] }, openoffice: { label: "Open office", for: ["office", "other"] },
  cabin: { label: "Manager's cabin", for: ["office", "other"] }, meeting: { label: "Meeting room", for: ["office", "hospitality", "other"] }, training: { label: "Training room", for: ["office", "other"] },
  pantry: { label: "Pantry", for: ["office", "retail", "other"] }, sales: { label: "Sales floor", for: ["retail"] }, fitting: { label: "Fitting rooms", for: ["retail"] },
  tables: { label: "Dining area", for: ["f_and_b", "hospitality"] }, counter: { label: "Counter or bar", for: ["f_and_b"] }, backkitchen: { label: "Commercial kitchen", for: ["f_and_b", "hospitality"] },
  guest: { label: "Guest room", for: ["hospitality"] }, consult: { label: "Consultation room", for: ["other"] }, treatment: { label: "Treatment room", for: ["other"] }, salon: { label: "Salon floor", for: ["other"] },
  classroom: { label: "Classroom", for: ["other"] }, prayer: { label: "Prayer room", for: ["office", "retail", "hospitality", "other"] }, washroom: { label: "Washroom", for: ["office", "retail", "f_and_b", "other"] },
  store: { label: "Store room", for: ["villa", "office", "retail", "f_and_b", "hospitality", "other"] }, corridor: { label: "Corridor or stairs", for: ["villa", "apartment", "office", "hospitality", "other"] }, room: { label: "Other room", for: ["villa", "apartment", "office", "retail", "f_and_b", "hospitality", "other"] },
} satisfies Record<string, { label: string; for: ProjectType[] }>;
export type SurveyKind = keyof typeof ROOM_KINDS;
export const SURVEY_KINDS = Object.keys(ROOM_KINDS) as SurveyKind[];
export const kindLabel = (k: string) => ROOM_KINDS[k as SurveyKind]?.label ?? "Room";
/** The usual rooms of this kind of job first. */
export const kindsFor = (t: ProjectType) => [...SURVEY_KINDS].sort((a, b) => Number((ROOM_KINDS[b].for as ProjectType[]).includes(t)) - Number((ROOM_KINDS[a].for as ProjectType[]).includes(t)));

export const ROOM_PHOTOS = { door: "From the door", far: "From the far corner", up: "The ceiling" } as const;

// Measurements --------------------------------------------------------------------------------

export const SIDES = { w: "Length", d: "Width", h: "Height" } as const;
export type Side = keyof typeof SIDES;
export const SIDE_KEYS = Object.keys(SIDES) as Side[];
export type Sizes = Record<Side | "w2" | "d2" | "h2", number | null>;
const LIMIT: Record<Side, [number, number]> = { w: [600, 60_000], d: [600, 60_000], h: [1_900, 15_000] };

/** Reads "4.25", "4.25 m", "425 cm", "4250" or "4,250 mm" as millimetres. Null when empty, a message when it can't be right. */
export function readSize(text: string, side: Side): number | null | string {
  const t = text.toLowerCase().replace(/\s/g, "");
  if (!t) return null;
  const [, n, unit] = /^(\d+(?:[.,]\d+)?|\d{1,3}(?:,\d{3})+)(mm|cm|m)?$/.exec(t) ?? [];
  if (!n) return `${SIDES[side]}: write a number, such as 4.25 or 4250`;
  // A comma before three digits groups thousands. Any other comma is a decimal point.
  const v = Number(/^\d{1,3}(,\d{3})+$/.test(n) ? n.replace(/,/g, "") : n.replace(",", "."));
  const mm = Math.round(unit === "m" ? v * 1_000 : unit === "cm" ? v * 10 : unit === "mm" ? v : v < 61 ? v * 1_000 : v);
  const [low, high] = LIMIT[side];
  if (mm < low || mm > high) return `${SIDES[side]}: ${n} doesn't look right. Write metres like 4.25, or millimetres like 4250`;
  return mm;
}
/** How far two readings of the same wall may differ: 10 mm, or half a percent of a long one. */
export const allowed = (mm: number) => Math.max(10, Math.round(mm * 0.005));
export type Reading = "missing" | "once" | "differs" | "ok";
export function reading(a: number | null, b: number | null): Reading {
  if (a == null && b == null) return "missing";
  if (a == null || b == null) return "once";
  return Math.abs(a - b) <= allowed(Math.max(a, b)) ? "ok" : "differs";
}
/** The size to build with: the smaller reading, because furniture that is too big doesn't fit. */
export const sure = (a: number | null, b: number | null) => (reading(a, b) === "ok" ? Math.min(a!, b!) : null);
export const metres = (mm: number) => `${(mm / 1_000).toFixed(2)} m`;
export const areaOf = (r: Sizes) => { const [w, d] = [sure(r.w, r.w2), sure(r.d, r.d2)]; return w && d ? (w * d) / 1e6 : null; };
export const toSqft = (sqm: number) => Math.round(sqm / 0.092903);

// The site ---------------------------------------------------------------------------------------

type Ask = { label: string; why: string; options?: Record<string, string>; photo?: string; /** With these answers there is nothing to take a picture of. */ no?: string[]; only?: ProjectType[] };
export const SITE_ASKS = {
  entrance: { label: "The entrance", why: "So the delivery team finds it", photo: "The front door or shopfront" },
  access: { label: "How do materials get in?", why: "Decides sheet sizes, and what must come in parts", options: { ground: "Ground floor", goods: "Goods lift", lift: "Passenger lift only", stairs: "Stairs only" }, photo: "The lift or the stairs", no: ["ground"] },
  state: { label: "What is there now?", why: "Decides how much has to come out first", options: { shell: "Empty shell", strip: "Old fit-out to remove", lived: "People live or work there" } },
  walls: { label: "What are the walls made of?", why: "Decides what they can carry", options: { block: "Block", gypsum: "Gypsum board", concrete: "Concrete", mixed: "Mixed" } },
  power: { label: "Space on the electrical board?", why: "A new board needs an approval", options: { spare: "Yes, spare ways", full: "No, it is full", unsure: "An electrician must check" }, photo: "The board, with its door open" },
  ac: { label: "Which AC is there?", why: "Decides how low the ceiling comes", options: { chilled: "Building chilled water", ducted: "Ducted units", split: "Split units", none: "None yet" }, photo: "A unit or duct", no: ["none"] },
  water: { label: "Water and drain points", why: "Moving a drain is dear", options: { stay: "They can stay", move: "They must move", none: "None" }, photo: "The points", no: ["none"] },
  fire: { label: "Sprinklers and detectors", why: "Civil Defence asks for their drawings", options: { both: "Both", detectors: "Only detectors", none: "None" }, photo: "One of each on the ceiling", no: ["none"] },
  hours: { label: "When may we work?", why: "Changes the programme and the price", options: { any: "Any time", day: "Office hours only", night: "Nights only" } },
  duct: { label: "Kitchen extraction", why: "Without a duct there is no cooking licence", options: { there: "A duct is there", make: "It has to be made", none: "Not allowed here" }, photo: "Where the duct is, or could go", no: ["none"], only: ["f_and_b"] },
  grease: { label: "Grease trap", why: "The municipality checks it", options: { there: "Yes", none: "No" }, photo: "The grease trap", no: ["none"], only: ["f_and_b"] },
  gas: { label: "Gas", why: "Decides the cooking line", options: { city: "Piped gas", bottles: "Bottles", none: "Electric only" }, only: ["f_and_b"] },
} satisfies Record<string, Ask>;
export type SiteAsk = keyof typeof SITE_ASKS;
export const siteAsk = (k: SiteAsk): Ask => SITE_ASKS[k];
export const asksFor = (t: ProjectType) => (Object.keys(SITE_ASKS) as SiteAsk[]).filter((k) => siteAsk(k).only?.includes(t) ?? true);
/** Does this question need a picture, given its answer? */
export const wantsPhoto = (k: SiteAsk, answers: Record<string, string>) => !!siteAsk(k).photo && !siteAsk(k).no?.includes(answers[k]);

// Is it complete? ----------------------------------------------------------------------------------

export type SurveyRoom = Sizes & { id: string; name: string; doors: number | null; windows: number | null };
export type Gap = { /** A room, or null for the site itself. */ room: string | null; what: string };
/** Everything that still stops this survey. Empty means it can go through. */
export function surveyGaps(type: ProjectType, answers: Record<string, string>, rooms: SurveyRoom[], photos: { roomId: string | null; slot: string }[]): Gap[] {
  const has = (roomId: string | null, slot: string) => photos.some((p) => p.roomId === roomId && p.slot === slot);
  const out: Gap[] = [];
  for (const k of asksFor(type)) {
    const a = siteAsk(k);
    if (a.options && !Object.hasOwn(a.options, answers[k] ?? "")) out.push({ room: null, what: `Answer: ${a.label}` });
    else if (wantsPhoto(k, answers) && !has(null, k)) out.push({ room: null, what: `Photo: ${a.photo!.toLowerCase()}` });
  }
  if (!rooms.length) out.push({ room: null, what: "Add at least one room" });
  for (const r of rooms) {
    for (const s of SIDE_KEYS) {
      const state = reading(r[s], r[`${s}2`]);
      const name = SIDES[s].toLowerCase();
      if (state !== "ok") out.push({ room: r.id, what: state === "missing" ? `Measure the ${name}` : state === "once" ? `Measure the ${name} a second time` : `The two readings of the ${name} differ by ${Math.abs(r[s]! - r[`${s}2`]!)} mm` });
    }
    if (r.doors == null || r.windows == null) out.push({ room: r.id, what: "Count the doors and windows" });
    for (const [slot, label] of Object.entries(ROOM_PHOTOS)) if (!has(r.id, slot)) out.push({ room: r.id, what: `Photo: ${label.toLowerCase()}` });
  }
  return out;
}

/** The same in the reader's language. */
export function gapIn({ lang, t }: Pick<Tongue, "lang" | "t">, what: string) {
  if (lang === "en") return what;
  const [, kind, about] = /^(Answer|Photo): (.*)$/.exec(what) ?? [];
  if (kind) return t(`${kind}: {what}`, { what: t(kind === "Answer" ? about : (PHOTO_NAMES.get(about) ?? about)) });
  const [, side, rest, by] = /^(?:Measure the|The two readings of the) (length|width|height)( a second time| differ by (\d+) mm)?$/.exec(what) ?? [];
  if (!side) return t(what);
  const name = { side: t(side[0].toUpperCase() + side.slice(1)) };
  return by ? t("{side}: the two readings differ by {n} mm", { ...name, n: by }) : rest ? t("Measure a second time: {side}", name) : t("Measure: {side}", name);
}
/** Photos are named inside a sentence, so their capital is gone. */
const PHOTO_NAMES = new Map([...Object.values(ROOM_PHOTOS), ...Object.values(SITE_ASKS as Record<string, Ask>).flatMap((a) => a.photo ?? [])].map((x) => [x.toLowerCase(), x]));

/** What estimation should know from the answers: each adds to the risk allowance. */
export function siteRisks(answers: Record<string, string>): { pct: number; why: string }[] {
  const all: [string, string, number, string][] = [
    ["state", "strip", 2, "Old work has to come out, and can hide surprises"], ["state", "lived", 2, "People stay in the space during the work"], ["access", "stairs", 2, "Everything is carried up the stairs"], ["access", "lift", 1, "Long pieces won't fit in the lift"],
    ["power", "full", 1, "The electrical board is full"], ["power", "unsure", 1, "Nobody has checked the electrical board"], ["water", "move", 1, "Water or drains have to move"], ["hours", "night", 2, "Work only at night"], ["hours", "day", 1, "Work only in office hours"],
    ["duct", "make", 2, "The extraction duct has to be made"],
  ];
  return all.filter(([k, v]) => answers[k] === v).map(([, , pct, why]) => ({ pct, why }));
}
export const BASE_RISK = 3;
/** A starting point for the allowance. Without a survey, everything is a guess. */
export function suggestRisk(survey: { answers: Record<string, string>; done: boolean } | null): { pct: number; why: string[] } {
  if (!survey?.done) return { pct: 8, why: ["The site hasn't been surveyed yet"] };
  const risks = siteRisks(survey.answers);
  return { pct: Math.min(15, BASE_RISK + risks.reduce((s, r) => s + r.pct, 0)), why: risks.map((r) => r.why) };
}
