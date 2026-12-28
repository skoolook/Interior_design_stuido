/**
 * Ready-made or made to measure? Every department works differently for the two. A chair is on a shelf somewhere:
 * its live price and stock decide, and it can be ordered today. A reception desk has to be measured, drawn, approved,
 * priced and made, usually against an advance. No database, so it can be unit-tested.
 */
export type Make = "ready" | "custom" | "work";
export const MAKE_LABEL: Record<Make, string> = { ready: "Ready-made", custom: "Made to measure", work: "Work on site" };

const READY = /\b(ready[- ]?made|off[- ]the[- ]shelf|stock (item|size)|standard size|flat[- ]?pack)\b/;
const CUSTOM = /\b(custom|bespoke|made[- ]to[- ](measure|order)|built[- ]?in|fitted|joinery|cabinetry|(kitchen|storage|base|wall|tall|media|tv) (cabinets?|units?)|wardrobes?|vanit(y|ies)|reception (desk|counter|table)|counter ?tops?|work ?tops?|bar counter|wall panel(l?ing|s)?|cladding|curtains?|drapes?|sheers|blinds?|banquettes?|booth seating|signage|sign ?boards?|logo wall|glass partitions?|glazed partitions?|balustrades?|handrails?|stair(s|case)?|shower (screens?|enclosures?)|display (unit|joinery)|headboards?|upholster(y|ed) (wall|panel))\b/;
const WORK = /\b(install(ation|ing)?|remov(e|al|ing)|demolish|demolition|dismantl\w+|disposal|labou?r|making good|testing|commissioning|site protection|cleaning)\b/;
/** Trades whose goods are normally made for the job. */
const MADE = new Set(["joinery", "glass_metal"]), DONE = new Set(["demolition"]);

export function makeOf(i: { name: string; spec?: string | null; trade?: string | null }): Make {
  const name = i.name.toLowerCase(), all = `${name} ${(i.spec ?? "").toLowerCase()}`;
  if (READY.test(all)) return "ready";
  if (WORK.test(name) || DONE.has(i.trade ?? "")) return "work";
  if (/\b(custom|bespoke|made[- ]to[- ](measure|order))\b/.test(all) || CUSTOM.test(name)) return "custom";
  // Screws and hinges belong to joinery, but nobody makes them for one job.
  if (MADE.has(i.trade ?? "")) return /\b(screws?|hinges?|handles?|locks?|hardware|boards?|sheets?|plywood|mdf|laminates?|veneers?|edge ?band\w*|glue|adhesive|runners?|sealants?|profiles?|standard)\b/.test(name) ? "ready" : "custom";
  return "ready";
}
export const isCustom = (i: { name: string; spec?: string | null; trade?: string | null }) => makeOf(i) !== "ready";
/** Is a size written anywhere? "2400 x 600", "2.4 m", "60 cm". */
export const hasSize = (i: { name: string; spec?: string | null }) => /\d\s*(x|×|by)\s*\d|\d\s*(mm|cm|m)\b/i.test(`${i.name} ${i.spec ?? ""}`);

/** The way from the wish to the site, for each kind. Sales, design, buying, the workshop and the site read the same list. */
export const WAY: Record<Make, string[]> = {
  ready: ["Choose it", "Check stock and price", "Order it", "Deliver it"],
  custom: ["Measure on site", "Draw it", "Client approves the drawing", "Compare quotes", "Order with an advance", "Check it in the workshop", "Deliver and fit it"],
  work: ["Agree what is included", "Compare quotes", "Do it on site", "Check it together"],
};
