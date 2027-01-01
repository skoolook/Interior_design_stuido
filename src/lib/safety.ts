/**
 * Site safety papers: how a job is done (method statement) and what could go wrong (risk assessment).
 * A starting draft only: someone competent checks it against the real site, corrects it and approves it.
 * The columns and the 3 by 3 scale follow Dubai Municipality's risk assessment guideline.
 * No database, so it can be unit-tested.
 */
export type Score = 1 | 2 | 3;
export type Hazard = { hazard: string; who: string; /** What protects people now. */ now: string; p: Score; s: Score; /** What still has to be done. */ more: string; person: string; by: string | null };
export type Paper = { scope: string; steps: string[]; tools: string[]; ppe: string[]; permits: string[]; hazards: Hazard[] };
export type Briefing = { on: string; by: string; names: string[]; rev: number };
export type SitePeople = { lead: string | null; leadPhone: string | null; firstAider: string | null; assembly: string | null; hospital: string | null };

export const P_SAYS = { 1: "Unlikely", 2: "Possible", 3: "Likely" } as const;
export const S_SAYS = { 1: "Minor injury", 2: "Serious injury", 3: "Death or lasting harm" } as const;
export type Level = "low" | "medium" | "high";
export const LEVEL_SAYS: Record<Level, string> = { low: "Low", medium: "Medium", high: "High" };
export const levelOf = (h: { p: number; s: number }): Level => (h.p * h.s >= 6 ? "high" : h.p * h.s >= 3 ? "medium" : "low");

const all = "Everyone on site", crew = "The people doing the work", others = "Other trades, neighbours and visitors";
type Seed = [hazard: string, who: string, now: string, p: Score, s: Score, more: string];
const H = {
  height: ["Falling from a ladder, podium or tower", crew, "Podium steps or a mobile tower instead of ladders where possible\nTower put up by a trained person and checked before each shift\nGuard rails on, wheels locked, nobody on it while it moves", 1, 3, "Check the tower's tag before the first shift"],
  drop: ["Tools or material falling on someone below", others, "Area below closed off with barriers and signs\nHard hats on\nTools kept in a bag or on a lanyard", 1, 3, "Close off the area before work starts"],
  shock: ["Electric shock", crew, "Supply switched off, locked and tagged by an electrician\nTested dead before work starts\nSite power through a 30 mA residual current device", 1, 3, "Name the person who holds the key to the lock"],
  tools: ["Cuts from power tools and sharp edges", crew, "Guards on, damaged tools taken off site\nOnly trained people use power tools\nCut-resistant gloves and eye protection", 1, 2, ""],
  dust: ["Breathing in dust", all, "Cutting with extraction or water\nFFP2 masks at least\nWork area sealed off, floor cleaned with a vacuum", 2, 1, ""],
  silica: ["Breathing in silica dust from tile, stone or concrete", crew, "Wet cutting or a grinder with extraction\nFFP3 masks\nCutting in one closed-off place", 1, 3, "Set up the cutting place before the material arrives"],
  noise: ["Noise", all, "Noisy work only in the hours the building allows\nEar protection near the machine", 2, 1, ""],
  lift: ["Back injury from lifting heavy pieces", crew, "Trolleys and panel lifters\nTwo people or more above 25 kg\nRoute cleared first", 1, 2, ""],
  fume: ["Vapour from paint, glue and thinner", all, "Low-odour products\nWindows open or a fan running\nSafety data sheets on site, containers closed", 1, 2, ""],
  fire: ["Fire", all, "No smoking\nFlammable material kept outside the work area, only a day's worth inside\nExtinguisher next to the work, exits clear", 1, 3, "Show everyone the nearest exit and extinguisher"],
  hot: ["Fire from welding, soldering or grinding", all, "Hot work permit for the day\nMaterial that can burn moved away or covered\nExtinguisher and a fire watcher during the work and after it", 1, 3, "Get the hot work permit from the building"],
  hidden: ["Hitting hidden cables, pipes or sprinkler lines", all, "Drawings checked and walls scanned before drilling\nServices marked on the wall\nBuilding told who to call to shut off water and power", 1, 3, "Ask the building for its services drawings"],
  fall_in: ["A wall or ceiling coming down the wrong way", crew, "Checked that nothing load-bearing is touched\nTaken down from the top, in small pieces\nNobody else in the room", 1, 3, "Get the engineer's or building's confirmation in writing"],
  asbestos: ["Harmful old material such as asbestos", all, "Age of the building and its records checked before anything is opened\nWork stops if something suspicious is found", 1, 3, "Ask the building for its records"],
  slip: ["Slips and trips", all, "Walkways clear, cables overhead or covered\nWaste taken out every day\nEnough light", 1, 2, ""],
  water: ["Water damage and wet floors", others, "Main valve located and tested first\nPipes pressure-tested before walls close\nWet floor signs", 1, 2, ""],
  glass: ["Breaking glass", crew, "Safety glass only\nSuction lifters and cut-resistant gloves\nEnough people for the weight of the pane", 1, 3, "Work out how many people each pane needs"],
  alarm: ["Fire alarm or sprinklers out of use during the work", all, "Building told before anything is isolated\nOnly the licensed fire company works on it\nBack in use at the end of every day, fire watch until then", 1, 3, "Agree the hours with the building"],
  truck: ["Being hit by a vehicle or load", all, "Unloading only in the loading bay, with someone guiding\nHigh-visibility vests\nNobody under a raised load", 1, 3, "Book the loading bay and service lift"],
  heat: ["Heat illness", crew, "Water and shade close by, more breaks on hot days\nNo outdoor work in the hours the summer midday break forbids\nNew people start with lighter work", 1, 3, "Check the dates and hours of the midday break"],
} satisfies Record<string, Seed>;

const BASE = ["Hard hat", "Safety shoes", "High-visibility vest"];
const HEIGHT = "Work at height", HOT = "Hot work", POWER = "Electrical isolation", FIRE_OFF = "Isolating the fire system";
type Work = { name: string; scope: string; steps: string[]; tools: string[]; ppe: string[]; permits: string[]; risks: (keyof typeof H)[] };
const W = <T extends Record<string, Work>>(x: T): Record<keyof T, Work> => x;
export const WORKS = W({
  strip: { name: "Strip-out and demolition", scope: "Taking out existing partitions, ceilings, floor finishes and fittings.", steps: ["Agree with the building what stays and what goes", "Have power, water and AC in the area isolated and confirmed", "Protect lifts, corridors and floors that stay", "Close off the area and put up signs", "Take down ceilings first, then partitions from the top, then floors", "Bag waste and take it out by the agreed route every day", "Leave the area swept and make sure nothing is loose"], tools: ["Demolition hammer", "Hand tools", "Mobile tower", "Dust extractor", "Waste bags and trolley"], ppe: ["Eye protection", "FFP3 mask", "Cut-resistant gloves", "Ear protection"], permits: [HEIGHT, POWER, "Noisy work hours"], risks: ["fall_in", "hidden", "asbestos", "shock", "height", "drop", "dust", "noise"] },
  partition: { name: "Partitions and ceilings", scope: "Building gypsum partitions and suspended ceilings.", steps: ["Set out from the approved drawings and mark hidden services", "Fix the frame and hangers", "Close one side, then let electrical, AC and fire works be checked", "Close the other side and the ceiling", "Tape, fill and sand with extraction", "Clean up and hand the area to the next trade"], tools: ["Laser level", "Drills and screwdrivers", "Board lifter", "Mobile tower", "Sander with extraction"], ppe: ["Eye protection", "FFP2 mask", "Cut-resistant gloves"], permits: [HEIGHT], risks: ["height", "drop", "hidden", "tools", "lift", "dust"] },
  power: { name: "Electrical works and lighting", scope: "Wiring, sockets, distribution board and light fittings.", steps: ["Check the approved load schedule and drawings", "Switch off, lock, tag and test dead", "Run conduits, trays and cables", "Have the wiring inspected before walls and ceilings close", "Fit sockets, switches and lights", "Test, label the board and switch on with the building's agreement"], tools: ["Insulated tools", "Voltage tester", "Lock and tag set", "Mobile tower"], ppe: ["Insulated gloves", "Eye protection"], permits: [POWER, HEIGHT], risks: ["shock", "height", "hidden", "tools", "fire", "slip"] },
  water: { name: "Plumbing and sanitary works", scope: "Water supply, drainage and sanitary fittings.", steps: ["Find the main valve and agree the shut-off with the building", "Run pipes to the approved drawings", "Pressure-test before walls and floors close and record it", "Waterproof wet areas and flood-test", "Fit sanitary ware and mixers", "Turn the water on, check every joint and leave the area dry"], tools: ["Pipe cutters", "Press or fusion tool", "Pressure pump", "Drill"], ppe: ["Eye protection", "Gloves"], permits: ["Water shut-off", HOT], risks: ["water", "hidden", "hot", "tools", "lift", "slip"] },
  ac: { name: "AC and ventilation works", scope: "Ducts, grilles, fan coil units and controls.", steps: ["Check the approved drawings and the building's limits", "Isolate power and chilled water with the building", "Put up supports and ducts", "Connect units, insulate and seal", "Test for leaks and balance the air", "Fit grilles and hand over the test sheets"], tools: ["Duct lifter", "Mobile tower", "Drills", "Pressure gauge"], ppe: ["Eye protection", "Cut-resistant gloves"], permits: [HEIGHT, POWER, HOT], risks: ["height", "drop", "shock", "hot", "lift", "tools", "water"] },
  fire: { name: "Fire alarm and sprinkler changes", scope: "Moving and adding detectors, sprinklers, exit signs and emergency lights.", steps: ["Confirm the approved fire drawings are on site", "Tell the building and isolate only the part you need", "Licensed company moves or adds the devices", "Put the system back in use at the end of each day", "Pressure-test and test the alarm with the building", "Hand over the test reports"], tools: ["Mobile tower", "Pipe tools", "Test kit"], ppe: ["Eye protection", "Gloves"], permits: [FIRE_OFF, HEIGHT], risks: ["alarm", "height", "drop", "water", "shock"] },
  tile: { name: "Tiling and stone", scope: "Laying floor and wall tiles and stone, with grout and silicone.", steps: ["Check the floor is level, dry and clean", "Set out and agree the pattern", "Cut in the closed-off cutting place", "Lay, level and let it set with the area closed", "Grout, seal and clean", "Protect the finished floor"], tools: ["Wet tile cutter", "Grinder with extraction", "Suction lifters", "Mixer"], ppe: ["FFP3 mask", "Eye protection", "Ear protection", "Knee pads", "Gloves"], permits: ["Noisy work hours"], risks: ["silica", "tools", "lift", "slip", "shock", "noise"] },
  floor: { name: "Wood, vinyl and carpet floors", scope: "Preparing the base and laying wood, vinyl or carpet.", steps: ["Check the base for moisture and level", "Prime and level, and let it dry", "Let the material get used to the room", "Cut and lay", "Fit skirting and trims", "Clean and protect"], tools: ["Saw with extraction", "Roller", "Knives"], ppe: ["Knee pads", "Cut-resistant gloves", "FFP2 mask"], permits: [], risks: ["fume", "tools", "dust", "lift", "fire", "slip"] },
  joinery: { name: "Joinery and furniture fixing", scope: "Bringing in and fixing cabinets, doors, panels and furniture.", steps: ["Check the wall can carry the load and mark hidden services", "Bring pieces in by the agreed route", "Fix carcasses level and secure them to the wall", "Hang doors and drawers and adjust", "Finish edges and scribe pieces", "Clean and protect"], tools: ["Drills", "Track saw with extraction", "Trolleys and lifting straps"], ppe: ["Eye protection", "FFP2 mask", "Gloves"], permits: [], risks: ["lift", "tools", "hidden", "dust", "drop"] },
  paint: { name: "Painting and wall finishes", scope: "Preparing, painting and papering walls and ceilings.", steps: ["Protect floors, glass and fittings", "Fill and sand with extraction", "Prime and let it dry", "Apply the coats with the room aired", "Touch up and take off the protection", "Take leftover paint away as the label says"], tools: ["Sander with extraction", "Rollers or sprayer", "Podium steps"], ppe: ["Mask for vapour when spraying", "Eye protection", "Gloves"], permits: [HEIGHT], risks: ["height", "fume", "fire", "dust", "slip"] },
  glass: { name: "Glass and metal works", scope: "Bringing in and fixing glass partitions, doors, mirrors and metal frames.", steps: ["Check sizes, weights and the route in", "Fix frames and channels", "Close off the area", "Lift panes in with suction lifters", "Fix, seal and mark the glass so people see it", "Check doors and handles"], tools: ["Suction lifters", "Glass trolley", "Drills", "Welding set, only with a permit"], ppe: ["Cut-resistant gloves and sleeves", "Eye protection"], permits: [HOT, HEIGHT], risks: ["glass", "lift", "hot", "height", "drop", "tools", "heat"] },
  move: { name: "Deliveries, lifting and waste", scope: "Unloading, moving material through the building and taking waste away.", steps: ["Book the loading bay, service lift and gate passes", "Protect lifts, corridors and corners", "Unload with someone guiding", "Move by trolley along the agreed route", "Store flat and low, never in front of exits", "Take waste out every day to an approved place"], tools: ["Trolleys", "Lifting straps", "Barriers"], ppe: ["Gloves"], permits: ["Gate pass", "Service lift booking"], risks: ["truck", "lift", "slip", "drop", "fire", "heat"] },
});
export type WorkKey = keyof typeof WORKS;
export const WORK_KEYS = Object.keys(WORKS) as WorkKey[];
export const isWork = (k: unknown): k is WorkKey => typeof k === "string" && Object.hasOwn(WORKS, k);

const FROM_TRADE: Record<string, WorkKey[]> = { demolition: ["strip"], partitions: ["partition"], ceilings: ["partition"], flooring: ["floor"], joinery: ["joinery"], painting: ["paint"], mep: ["power", "water", "ac", "fire"], lighting: ["power"], sanitary: ["water"], stone_tile: ["tile"], glass_metal: ["glass"], furniture: ["joinery"], soft_furnishings: ["joinery"], appliances: ["power"] };
/** The works a job needs papers for, from the trades in its quotation. Material always has to come in. */
export function worksFor(trades: string[]): WorkKey[] {
  const found = new Set(trades.flatMap((t) => FROM_TRADE[t] ?? []));
  if (!found.size) for (const k of ["partition", "power", "paint"] as const) found.add(k);
  return WORK_KEYS.filter((k) => found.has(k) || k === "move");
}

export function draftPaper(key: WorkKey, person: string, by: string): Paper {
  const w = WORKS[key];
  return {
    scope: w.scope, steps: [...w.steps], tools: [...w.tools], ppe: [...BASE, ...w.ppe], permits: [...w.permits],
    hazards: w.risks.map((r) => { const [hazard, who, now, p, s, more] = H[r] as Seed; return { hazard, who, now, p, s, more, person: more ? person : "", by: more ? by : null }; }),
  };
}

/** Why a paper can't be approved yet, or null. */
export function paperProblem(p: Paper): string | null {
  if (!p.scope.trim()) return "Say what the work is";
  if (p.steps.length < 2) return "Write the steps, one on each line";
  if (!p.hazards.length) return "Add what could go wrong";
  for (const h of p.hazards) {
    if (!h.who.trim() || !h.now.trim()) return `${h.hazard}: say who could be harmed and what protects them`;
    const level = levelOf(h);
    if (level === "high") return `${h.hazard}: the risk is still high. Find a safer way before anyone starts.`;
    if (level === "medium" && (!h.more.trim() || !h.person.trim() || !h.by)) return `${h.hazard}: a medium risk needs something more to be done, by whom and by when`;
  }
  return null;
}
export function peopleProblem(s: SitePeople): string | null {
  if (!s.lead?.trim() || !s.leadPhone?.trim()) return "Add who runs the site, with a phone number";
  if (!s.firstAider?.trim()) return "Add who gives first aid";
  if (!s.assembly?.trim()) return "Add where everyone meets in an emergency";
  if (!s.hospital?.trim()) return "Add the nearest hospital";
  return null;
}
/** One item on each line, without bullets and empty lines. */
export const linesOf = (text: string) => text.split("\n").map((l) => l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, "").trim()).filter(Boolean);
export const SAFETY_DOC = "Method statements and risk assessments";
