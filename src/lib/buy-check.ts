/**
 * What has to be known about a thing before a supplier is asked for it. An order that doesn't say the slip rating or the
 * steel standard brings the wrong goods, or comes back as a question. The words people already wrote are read, so nobody
 * fills in a form for what is there. No database, so it can be unit-tested.
 */
import { isAbout, itemWords } from "./buy-plan";
import { makeOf } from "./made-to-order";
import { roundQty } from "./procurement";
import { ENGLISH, type Tongue } from "./say";
import { readSpec, type Point } from "./spec-check";

export type ParamKey = "size" | "thickness" | "finish" | "colour" | "slip" | "fire" | "ip" | "power" | "light" | "material" | "code" | "standard" | "grade" | "density" | "pack" | "type" | "core" | "rating";
/** How it is called, an example, and how it is recognised where `readSpec` doesn't know it. */
export const PARAMS: Record<ParamKey, { label: string; example: string; point?: Point; is?: RegExp }> = {
  size: { label: "Size", example: "600 x 600 mm", point: "size", is: /\b\d+(\.\d+)? ?(mm|cm|m) (wide|long|high|deep|dia\w*)\b|\bø ?\d+|\bdia\w* ?\d+|\bm\d{1,2}\b/i },
  thickness: { label: "Thickness", example: "10 mm", point: "thickness", is: /\b\d+(\.\d+)? ?(mm )?(thk|thick)\b|\b\d{1,2} ?(ga|gauge)\b/i },
  finish: { label: "Surface finish", example: "matt", point: "finish", is: /\b(galvani[sz]ed|powder[- ]?coat(ed)?|anodi[sz]ed|chrome|nickel|primed|mill finish|eggshell|sheen|lacquer(ed)?|oiled|hairline|mirror|raw|2b|no\.? ?4)\b/i },
  colour: { label: "Colour or shade", example: "RAL 9010", point: "colour", is: /\b(ncs|shade|colou?r)\b ?\S+|\b(chrome|clear|natural)\b/i },
  slip: { label: "Slip rating", example: "R10", point: "slip", is: /\b(ptv|cof|dcof)\b/i },
  fire: { label: "Fire rating", example: "60 minutes", point: "fire", is: /\bclass (a1?|b|0|1)\b|\bbs ?476\b|\ba2-s1\b|\bb-s\d\b/i },
  ip: { label: "Protection from water", example: "IP44", point: "ip" },
  power: { label: "Power", example: "12 W", point: "power" },
  light: { label: "Light colour", example: "3000 K", point: "light" },
  material: { label: "Material", example: "stainless steel 304", point: "material", is: /\b(solid wood|oak|walnut|teak|zinc|steel|ceramic|glass|stone|rattan|linen|cotton|polyester|nylon|wool)\b/i },
  code: { label: "Maker's code", example: "model or article number", point: "code", is: /\b(model|art(icle)?|ref|code|sku)\b[ .:#-]*\S*\d/i },
  standard: { label: "Norm or standard", example: "ASTM A36 or EN 10025", is: /\b(astm|en|bs|iso|din|jis|aisi|api|ul|iec)[ -]?[a-z]?[ -]?\d{2,}/i },
  grade: { label: "Grade", example: "S275 or 304", is: /\b(s ?(235|275|355)|a36|304l?|316l?|grade|gr\.?) ?\w*\b/i },
  density: { label: "Density", example: "50 kg/m³", is: /\d+ ?kg ?\/? ?(per )?(m3|m³|cbm|cum)/i },
  pack: { label: "Pack size", example: "18 litre drum", is: /\b\d+(\.\d+)? ?(l|ltr|litres?|liters?|kg|ml|g)\b/i },
  type: { label: "Type", example: "water based, C2TE", is: /\b(emulsion|epoxy|acrylic|alkyd|enamel|primer|latex|solvent|water[- ]?based|c[12](te?|f|e)?\w*|s[12]|silicone|polyurethane|pu|cementitious|tempered|toughened|laminated|double[- ]glazed|clear|frosted|low[- ]?e)\b/i },
  core: { label: "Core size", example: "3 x 2.5 mm²", is: /\d+(\.\d+)? ?(sq\.? ?mm|mm2|mm²)|\b(cat ?[5-8]\w?)\b/i },
  rating: { label: "Electrical rating", example: "13 A", is: /\b\d+ ?(a|amps?|v|volts?)\b/i },
};
export type Paper = "approval" | "test";
export const PAPER_LABEL: Record<Paper, string> = { approval: "Material approval", test: "Test report" };

type Kind = { key: string; label: string; is: RegExp; not?: RegExp; needs: ParamKey[]; papers: Paper[] };
const BOTH: Paper[] = ["approval", "test"], YES: Paper[] = ["approval"];
/** The first that fits counts, so what is narrower stands first. */
export const KINDS: Kind[] = [
  { key: "fixing", label: "Screws and fixings", is: /\b(screws?|bolts?|nuts?|anchors?|rivets?|nails?|washers?|spacers?)\b/, needs: ["size"], papers: [] },
  { key: "adhesive", label: "Glue, grout and sealant", is: /\b(adhesive|glue|grout|sealant|silicone|mastic|putty|screed|thinner|epoxy resin)\b/, needs: ["type", "pack"], papers: YES },
  { key: "paint", label: "Paint and varnish", is: /\b(paint|primer|varnish|lacquer|emulsion|top ?coat|stucco)\b/, not: /\b(painted|panel|door|mdf)\b/, needs: ["type", "finish", "colour"], papers: BOTH },
  { key: "door", label: "Doors", is: /\b(doors?|shutter)\b/, not: /\b(handle|hinge|lock|closer|stopper|seal|cabinet|wardrobe)s?\b/, needs: ["size", "fire", "finish"], papers: BOTH },
  { key: "hardware", label: "Handles, hinges and locks", is: /\b(hinges?|handles?|locks?|door closers?|runners?|knobs?|castors?|stoppers?|ironmongery)\b/, needs: ["material", "code"], papers: YES },
  { key: "tile", label: "Tiles", is: /\b(tiles?|tiling|mosaic)\b/, not: /\b(carpet|ceiling|vinyl|acoustic|adhesive|grout)\b/, needs: ["size", "slip", "finish"], papers: BOTH },
  { key: "stone", label: "Stone", is: /\b(marble|granite|quartz|travertine|onyx|limestone|terrazzo|sintered|solid surface|corian)\b/, not: /\b(tables?|desks?|look|effect)\b/, needs: ["thickness", "finish"], papers: YES },
  { key: "ceiling", label: "Ceiling tiles and panels", is: /\bceiling (tiles?|panels?|system)\b|\bacoustic (tiles?|panels?|baffles?)\b/, needs: ["size", "fire"], papers: BOTH },
  { key: "insulation", label: "Insulation", is: /\b(insulation|rock ?wool|glass ?wool|mineral wool|foam board)\b/, needs: ["thickness", "density", "fire"], papers: BOTH },
  { key: "plasterboard", label: "Gypsum and cement boards", is: /\b(gypsum|plaster ?board|drywall|cement board|calcium silicate)\b/, needs: ["size", "thickness"], papers: BOTH },
  { key: "laminate", label: "Laminate and veneer", is: /\b(laminate|hpl|veneer|melamine|formica|edge ?band\w*)\b/, not: /\b(floor\w*|desk|table|cabinet|wardrobe|counter)\b/, needs: ["code", "thickness", "finish"], papers: YES },
  { key: "board", label: "Wood boards", is: /\b(mdf|hdf|ply ?wood|chip ?board|particle ?board|block ?board|osb)\b/, not: /\b(desk|table|cabinet|wardrobe|counter|unit)s?\b/, needs: ["size", "thickness"], papers: BOTH },
  { key: "glass", label: "Glass and mirrors", is: /\b(glass|glazing|mirrors?)\b/, not: /\b(tables?|wool|pendants?|lamps?|lights?|fib(re|er))\b/, needs: ["thickness", "type"], papers: BOTH },
  { key: "steel", label: "Steel and aluminium", is: /\b(ms|mild steel|stainless|ss|gi|galvani[sz]ed|steel|alumini?um)\b.*\b(sheets?|plates?|sections?|pipes?|tubes?|angles?|channels?|beams?|bars?|studs?|profiles?|rhs|shs)\b|\b(sheets?|plates?|pipes?|tubes?|angles?)\b.*\b(ms|mild steel|stainless|gi|steel)\b/, needs: ["standard", "size", "thickness"], papers: BOTH },
  { key: "cable", label: "Cables", is: /\b(cables?|wires?|wiring)\b/, not: /\b(tray|railing|trunking)\b/, needs: ["core", "standard"], papers: BOTH },
  { key: "electrical", label: "Sockets and switches", is: /\b(sockets?|switch(es)?|breakers?|mcb|rcd|db)\b/, needs: ["rating", "finish"], papers: YES },
  { key: "light", label: "Lights", is: /\b(lights?|lighting|lamps?|pendants?|downlights?|spotlights?|luminaires?|led|chandeliers?|sconces?)\b/, not: /\b(oak|switch|weight)\b/, needs: ["power", "light", "code"], papers: YES },
  { key: "sanitary", label: "Bathroom fittings", is: /\b(basins?|mixers?|taps?|faucets?|wc|toilets?|bidets?|showers?|bath ?tubs?|urinals?|sinks?)\b/, not: /\b(cabinet|vanity|glass|screen)\b/, needs: ["code", "finish"], papers: YES },
  { key: "floor", label: "Vinyl, carpet and wood floors", is: /\b(vinyl|lvt|spc|carpets?|parquet|linoleum|raised floor|(laminate|wood|engineered) floor\w*|skirting)\b/, needs: ["thickness", "colour"], papers: BOTH },
  { key: "textile", label: "Fabrics and curtains", is: /\b(fabrics?|curtains?|upholstery|blinds?|leather|sheers?)\b/, not: /\b(sofa|chair|bed|bench|headboard)s?\b/, needs: ["code", "colour", "fire"], papers: YES },
  { key: "furniture", label: "Loose furniture", is: /\b(sofas?|(arm)?chairs?|tables?|desks?|stools?|beds?|bench(es)?|workstations?|ottomans?|credenzas?)\b/, needs: ["size", "finish"], papers: YES },
];
export type Thing = { name: string; spec: string | null; trade?: string | null };
const textOf = (i: Thing) => `${i.name} ${i.spec ?? ""}`;
export function kindOf(i: Thing): Kind | null {
  if (makeOf(i) === "work") return null;
  const name = i.name.toLowerCase();
  return KINDS.find((k) => k.is.test(name) && !k.not?.test(name)) ?? null;
}
/** As the studio set it, or as it comes. */
export const papersOf = (i: Thing, own?: Record<string, Paper[]> | null): Paper[] => { const k = kindOf(i); return k ? own?.[k.key] ?? k.papers : []; };

const FINE: Partial<Record<ParamKey, ParamKey[]>> = { finish: ["colour", "material"], colour: ["finish"], standard: ["grade"] };
function given(p: ParamKey, text: string, said: ReturnType<typeof readSpec>): boolean {
  const { label, point, is } = PARAMS[p];
  return text.toLowerCase().includes(`${label.toLowerCase()}: `) || !!(point && said[point]?.length) || !!is?.test(text);
}
/** What isn't written down yet, without what someone said doesn't matter here. */
export function missingOf(i: Thing, skips: readonly string[] = []): ParamKey[] {
  const kind = kindOf(i), text = textOf(i), said = readSpec(text);
  // A named grade fixes the standard, a coloured laminate its finish, and so on.
  return (kind?.needs ?? []).filter((p) => !skips.includes(p) && !given(p, text, said) && !FINE[p]?.some((x) => (kind?.key === "furniture" || x === "grade") && given(x, text, said)));
}
/** Nothing is known about it but its name, and it is no kind that says what is needed. */
export const isBare = (i: Thing, skips: readonly string[] = []) => makeOf(i) !== "work" && !kindOf(i) && !i.spec?.trim() && !skips.includes("spec");

/** Adds the answers to a specification so that they are found again. */
export const withAnswers = (spec: string | null, answers: Partial<Record<ParamKey, string>>) =>
  [spec?.trim(), ...(Object.entries(answers) as [ParamKey, string][]).filter(([, v]) => v.trim()).map(([k, v]) => `${PARAMS[k].label}: ${v.trim()}`)].filter(Boolean).join(", ");

/** What a supplier really sells: whole packs, and not less than their smallest order. */
export function packed(need: number, p: { packSize: number | null; minQty: number | null }): number {
  if (need <= 0) return need;
  const n = Math.max(need, p.minQty ?? 0);
  return p.packSize ? roundQty(Math.ceil(roundQty(n / p.packSize)) * p.packSize) : roundQty(n);
}

export const OLD_LIST_DAYS = 30;
export type Facts = {
  toOrder: number; unit: string; requiredOn: string | null; budgetRateFils: number | null; mockup?: boolean;
  product: { packSize: number | null; minQty: number | null; onHand: number; status: string | null; /** Their own list has it, with their word on it. */ known: boolean; confirmedDays: number | null } | null;
  /** Things in the store that nobody has touched for months. */
  idle?: { name: string; onHand: number; unit: string }[];
};
export type BuyGap = { key: string; /** A request without it waits, or says why it can't. */ must: boolean; say: string; param?: ParamKey; /** The quantity that fits their packs. */ make?: number };

export function gapsOf(i: Thing & { skips?: readonly string[] }, f: Facts, { t, qty }: Pick<Tongue, "t" | "qty"> = ENGLISH): BuyGap[] {
  const out: BuyGap[] = [];
  if (f.toOrder <= 0) return out;
  // The exact thing in a supplier's confirmed list says it all by itself.
  const known = !!f.product?.known;
  if (!known) for (const p of missingOf(i, i.skips)) out.push({ key: `param:${p}`, must: true, param: p, say: t("{what} isn't written down", { what: t(PARAMS[p].label) }) });
  if (!known && isBare(i, i.skips)) out.push({ key: "spec", must: true, say: t("Only a name, no specification") });
  const p = f.product;
  if (p) {
    if (p.status === "none") out.push({ key: "gone", must: true, say: t("The supplier says it isn't available") });
    else if (p.confirmedDays != null && p.confirmedDays > OLD_LIST_DAYS) out.push({ key: "old", must: false, say: t("The supplier hasn't confirmed it for {n} days", { n: p.confirmedDays }) });
    const whole = packed(f.toOrder, p);
    // A sample comes as it comes.
    if (!f.mockup && p.onHand < f.toOrder && whole !== f.toOrder) out.push({ key: "pack", must: true, make: whole, say: p.packSize ? t("Sold in packs of {pack}: ask for {n}, not {m}", { pack: qty(p.packSize, f.unit), n: qty(whole, f.unit), m: qty(f.toOrder, f.unit) }) : t("They sell {n} at least, and you ask for {m}", { n: qty(whole, f.unit), m: qty(f.toOrder, f.unit) }) });
    if (p.onHand > 0) out.push({ key: "stock", must: p.onHand >= f.toOrder, say: t("{n} in your store already", { n: qty(p.onHand, f.unit) }) });
  } else {
    const words = itemWords(i.name.toLowerCase()), same = words ? f.idle?.find((x) => isAbout(x.name, words)) : undefined;
    if (same) out.push({ key: "idle", must: false, say: t("Something like it has been in your store for months: {what}, {n}", { what: same.name, n: qty(same.onHand, same.unit) }) });
  }
  if (!f.requiredOn && !f.mockup) out.push({ key: "day", must: false, say: t("No day when the site needs it") });
  if (f.budgetRateFils == null && !f.mockup) out.push({ key: "budget", must: false, say: t("No budget to hold a price against") });
  return out;
}
/** For the history, which is kept in English. */
export const gapsText = (name: string, gaps: BuyGap[]) => `${name}, still open: ${gaps.map((g) => g.say).join("; ")}`;

export const SIDES = {
  design: { label: "Design", asks: "Sizes, finishes and codes are what was drawn and approved", roles: ["owner", "designer", "project_manager"] },
  estimation: { label: "Estimation", asks: "Quantities and budgets are what was sold", roles: ["owner", "sales_manager", "estimator"] },
  buying: { label: "Procurement", asks: "Codes are in the suppliers' latest lists, and the packs are right", roles: ["owner", "buyer", "project_manager"] },
} as const;
export type Side = keyof typeof SIDES;
export const SIDE_KEYS = Object.keys(SIDES) as Side[];
