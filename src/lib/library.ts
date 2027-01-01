/**
 * The starter library: products commonly fitted in Gulf homes, offices,
 * restaurants and shops, by category. Everything is generic. Names and
 * descriptions are our own, and the rates are samples to be replaced.
 */
import type { Trade } from "@/db/schema";
import { MORE } from "./library-more";
import type { ProductInput } from "./studio-service";

/** Name, code, shape, sizes as w × d × h in mm with a cost in AED, description. */
export type Model = [name: string, code: string, shape: string, sizes: [w: number, d: number, h: number, aed: number][], description: string];
export type Range = [category: string, trade: Trade, models: Model[]];
const L: Range[] = [
  ["Reception tables", "joinery", [
    ["Reception counter, straight", "REC-STR", "reception", [[1600, 750, 1100, 2400], [2000, 750, 1100, 2900], [2400, 800, 1100, 3500], [3000, 800, 1100, 4400]], "A clean front with a raised guest ledge, a shadow line of light and room behind for two screens. Cables run inside, so visitors only see the finish."],
    ["Reception counter, curved ends", "REC-CUR", "reception_curved", [[2400, 900, 1100, 6200], [3200, 900, 1100, 8200]], "Rounded ends soften a busy lobby and leave no sharp corners in the walkway. Suits clinics, salons and hotels."],
    ["Lobby bar counter", "REC-BAR", "counter", [[2400, 700, 1100, 5200], [3600, 700, 1100, 7400]], "Fluted front, solid top and a foot rail. Works as a welcome point by day and a serving counter at events."],
  ]],
  ["Workstations", "furniture", [
    ["Bench workstation, 2 people", "WKS-2", "workstation", [[1400, 1400, 1100, 1350], [1600, 1400, 1100, 1480]], "Two people face to face with a fabric screen between them. Shared legs keep the floor clear and the price down."],
    ["Bench workstation, 4 people", "WKS-4", "workstation", [[2800, 1400, 1100, 2450], [3200, 1600, 1100, 2780]], "The most flexible layout for an open office. Rows join end to end as the team grows."],
    ["Bench workstation, 6 people", "WKS-6", "workstation", [[4200, 1400, 1100, 3600], [4800, 1600, 1100, 4100]], "Six places with cable trays and fabric screens, for teams that sit together."],
    ["Sit-stand desk", "WKS-SIT", "desk", [[1400, 700, 750, 1150], [1600, 800, 750, 1290]], "Electric height adjustment with memory. Good for posture and shared desks."],
    ["Single desk with modesty panel", "WKS-1", "desk", [[1200, 600, 750, 420], [1400, 700, 750, 480]], "A simple desk for back offices, study rooms and training."],
  ]],
  ["Executive desks", "furniture", [
    ["Executive desk with drawers", "EXE-DSK", "exec_desk", [[1800, 900, 760, 2600], [2200, 1000, 760, 3400]], "A deep top, built-in drawers and a full front panel. Made to match the storage wall behind it."],
    ["Executive credenza", "EXE-CRD", "sideboard", [[1600, 450, 760, 1450], [2000, 450, 760, 1780]], "Low storage behind the desk for files, a printer and display pieces."],
  ]],
  ["Meeting tables", "furniture", [
    ["Meeting table", "MTG-REC", "meeting_table", [[2000, 1000, 750, 1100], [2400, 1200, 750, 1600], [3600, 1200, 750, 2900], [4800, 1400, 750, 4600]], "Seats 6 to 16 depending on length, with a power and cable box in the centre."],
    ["Round meeting table", "MTG-RND", "round_table", [[1000, 1000, 750, 620], [1200, 1200, 750, 780]], "Everyone sits as equals. A single base means nobody straddles a leg."],
    ["Training table", "MTG-TRN", "table", [[1400, 600, 750, 460], [1800, 600, 750, 540]], "Light tables that go in rows for training and push together for workshops."],
  ]],
  ["Office chairs", "furniture", [
    ["Task chair, mesh back", "CHR-TSK", "office_chair", [[640, 640, 1000, 290]], "Breathable back, height and tilt adjustment. The everyday chair for open offices."],
    ["Ergonomic chair with lumbar support", "CHR-ERG", "office_chair", [[680, 680, 1180, 720]], "Adjustable lower back, arms and seat depth, for people who sit all day."],
    ["Executive chair, high back", "CHR-EXE", "office_chair", [[700, 720, 1240, 1150]], "Upholstered high back with a synchronised tilt. Best in leather."],
    ["Meeting chair", "CHR-MTG", "chair", [[560, 580, 860, 310]], "Comfortable for an hour, light enough to move."],
    ["Visitor chair", "CHR-VIS", "chair", [[520, 560, 830, 190]], "Compact seat for waiting areas and in front of desks."],
  ]],
  ["Office storage", "joinery", [
    ["Tall storage cabinet", "STO-TAL", "cabinet", [[800, 420, 1800, 780], [1000, 420, 2000, 960]], "Lockable doors and adjustable shelves for files and supplies."],
    ["Low storage cabinet", "STO-LOW", "cabinet", [[800, 420, 760, 480], [1200, 420, 760, 660]], "Storage that doubles as a printer stand or a room divider."],
    ["Mobile drawer unit", "STO-MOB", "drawers", [[400, 550, 600, 290]], "Three locking drawers that roll under a desk."],
    ["Personal lockers", "STO-LCK", "lockers", [[1050, 450, 1900, 1650], [1400, 450, 1900, 2150]], "Lockers for hybrid teams and staff rooms, in any laminate."],
    ["Open shelving", "STO-SHL", "bookcase", [[900, 350, 1900, 620], [1400, 350, 1900, 880], [2100, 350, 2100, 1350]], "Shows samples, books and plants, or splits a large room without closing it."],
  ]],
  ["Acoustic and privacy", "furniture", [
    ["Phone booth, 1 person", "ACO-ONE", "booth", [[1000, 950, 2250, 32000]], "A quiet place for calls with light, power and a fan. Arrives in parts and needs no ceiling work."],
    ["Meeting pod, 4 people", "ACO-FOUR", "booth", [[2200, 1500, 2250, 56000]], "A closed meeting room without building one. Moves with you if you change office."],
    ["High-back acoustic sofa", "ACO-SOF", "pod", [[1600, 800, 1400, 2300], [2000, 800, 1400, 2750]], "High sides soak up noise. Two facing each other make an informal meeting spot."],
    ["Slatted partition screen", "ACO-SCR", "screen", [[1200, 80, 2400, 950], [1800, 80, 2400, 1350]], "Divides a space while light and air still pass."],
    ["Framed glass partition", "ACO-GLS", "glass_partition", [[2000, 80, 2700, 2600], [3000, 80, 2700, 3900], [4000, 80, 2700, 5200]], "Slim metal frame with clear glass, for meeting rooms and studies that keep the daylight."],
  ]],
  ["Sofas", "furniture", [
    ["Two-seater sofa", "SOF-2", "sofa", [[1700, 900, 800, 1900]], "A deep, soft two-seater for apartments, bedrooms and lobbies."],
    ["Three-seater sofa", "SOF-3", "sofa", [[2200, 920, 800, 2400], [2500, 950, 800, 2750]], "The centre of the living room. Loose back cushions keep their shape and unzip for cleaning."],
    ["Four-seater sofa", "SOF-4", "sofa", [[3100, 980, 800, 3500]], "Long and low, made for villas and family evenings."],
    ["Corner sofa with chaise", "SOF-L", "corner_sofa", [[2800, 1700, 800, 3900], [3300, 1800, 800, 4700]], "Fits a corner and gives someone the best seat in the house."],
  ]],
  ["Armchairs and poufs", "furniture", [
    ["Lounge armchair", "ARM-LNG", "armchair", [[850, 880, 800, 1150]], "Full-size comfort beside a sofa or alone by a window."],
    ["Tub chair", "ARM-TUB", "tub_chair", [[720, 700, 760, 780]], "A rounded shell that suits lobbies, bedrooms and cafés."],
    ["Round pouf", "ARM-POF", "pouf", [[500, 500, 420, 280], [800, 800, 400, 460]], "An extra seat, a footrest, or a table with a tray on it."],
    ["Upholstered bench", "ARM-BEN", "bench", [[1200, 450, 460, 540], [1600, 450, 460, 640]], "For the end of a bed, an entrance or a fitting room."],
  ]],
  ["Majlis seating", "furniture", [
    ["Majlis seating, straight", "MAJ-STR", "majlis", [[2400, 850, 850, 3100], [3200, 850, 850, 3950], [4000, 850, 850, 4800]], "Traditional low seating with bolsters, built to the wall. Guests sit comfortably for hours."],
    ["Majlis seating, compact", "MAJ-CMP", "majlis", [[1600, 800, 800, 2200]], "The same comfort for apartments and side walls."],
    ["Guest side table", "MAJ-TBL", "round_coffee", [[450, 450, 500, 340]], "One between every two guests, for coffee and dates."],
  ]],
  ["Coffee and side tables", "furniture", [
    ["Coffee table with shelf", "COF-REC", "coffee_table", [[1100, 600, 400, 620], [1300, 700, 400, 740]], "A lower shelf keeps remotes and books off the top."],
    ["Round coffee table", "COF-RND", "round_coffee", [[800, 800, 380, 690], [1000, 1000, 380, 860]], "A solid drum base. Safer for children and easy to walk around."],
    ["Side table", "COF-SID", "round_table", [[450, 450, 550, 260]], "Slides in next to a sofa or bed."],
  ]],
  ["TV units and walls", "joinery", [
    ["TV unit with drawers", "TVU-DRW", "tv_unit", [[1800, 420, 480, 1450], [2200, 420, 480, 1720], [2600, 450, 480, 2050]], "Wide drawers hide consoles, routers and cables."],
    ["Fluted TV wall with floating unit", "TVW-FLT", "tv_wall", [[3000, 420, 2700, 5400], [3600, 420, 2700, 6300], [4200, 420, 2800, 7400]], "Slatted panel, back-lit ledge and floating storage in one piece. Turns the plain wall into the reason people stop."],
  ]],
  ["Dining tables", "furniture", [
    ["Dining table", "DIN-REC", "table", [[1600, 900, 750, 1500], [2000, 1000, 750, 1900], [2400, 1100, 750, 2400], [3000, 1200, 750, 3300]], "Seats 6, 8, 10 or 12. Also made with a stone top."],
    ["Round dining table", "DIN-RND", "round_table", [[1200, 1200, 750, 1450], [1500, 1500, 750, 1950]], "Good conversation for four to six, with one central base."],
  ]],
  ["Dining chairs", "furniture", [
    ["Dining chair, upholstered", "DCH-UPH", "chair", [[480, 560, 830, 380]], "A soft seat and back on slim legs."],
    ["Dining armchair", "DCH-ARM", "tub_chair", [[600, 600, 800, 560]], "For the heads of the table, or all around if there is room."],
  ]],
  ["Sideboards", "joinery", [
    ["Sideboard on metal legs", "SID-MET", "sideboard", [[1600, 450, 780, 1650], [2000, 450, 780, 1980]], "Tableware behind plain doors, a lamp and art above."],
    ["Shoe cabinet", "SID-SHO", "cabinet", [[1000, 350, 1100, 820], [1200, 350, 1100, 940]], "Slim enough for an entrance, with room for a family's shoes."],
  ]],
  ["Beds", "furniture", [
    ["Upholstered bed, queen", "BED-QN", "bed", [[1700, 2150, 1150, 2100]], "A padded headboard to read against. For a 1600 mm mattress."],
    ["Upholstered bed, king", "BED-KG", "bed", [[1900, 2150, 1200, 2450], [2100, 2150, 1300, 2800]], "For 1800 or 2000 mm mattresses, with an optional lift-up base for storage."],
    ["Single bed", "BED-SG", "bed", [[1000, 2100, 1000, 1150]], "Children's rooms and staff accommodation."],
  ]],
  ["Bedroom storage", "joinery", [
    ["Bedside drawers", "BDR-SID", "drawers", [[500, 420, 520, 420]], "Two soft-close drawers at mattress height."],
    ["Chest of drawers", "BDR-CHS", "drawers", [[1200, 480, 800, 1250]], "Six drawers, with space on top for a mirror."],
    ["Wardrobe, hinged doors", "BDR-WRD", "cabinet", [[1000, 620, 2400, 2100], [1500, 620, 2400, 2900], [2000, 620, 2400, 3700]], "Hanging space, shelves and drawers. For an exact fit, build it in the 3D room."],
    ["Dressing table", "BDR-DRS", "desk", [[1200, 450, 760, 780]], "Sits by the window, with a drawer for the small things."],
  ]],
  ["Restaurant and café", "furniture", [
    ["Café table, square", "CAF-SQ", "table", [[700, 700, 750, 380]], "Two people each, pushed together for groups."],
    ["Café table, round", "CAF-RND", "round_table", [[700, 700, 750, 390], [900, 900, 750, 490]], "A steady base that doesn't rock on uneven floors."],
    ["Bar stool with back", "CAF-STL", "stool", [[430, 480, 1050, 420]], "For 1100 mm counters, with a foot rail that takes daily use."],
    ["Banquette seating", "CAF-BNQ", "banquette", [[1800, 620, 1050, 2100], [2400, 620, 1050, 2750], [3000, 620, 1050, 3400]], "Seats more guests along a wall than loose chairs. Channelled back, wipe-clean fabrics."],
    ["Service counter", "CAF-CNT", "counter", [[2000, 750, 1050, 4600], [3000, 750, 1050, 6400]], "Fluted front with a solid top, ready for a till and a pastry case."],
  ]],
  ["Shops and display", "joinery", [
    ["Display table", "RET-TBL", "display", [[1400, 800, 850, 1250], [1800, 900, 850, 1550]], "Two levels in the middle of the shop, at touching height."],
    ["Wall display shelving", "RET-WAL", "gondola", [[1200, 400, 2200, 1450], [1800, 400, 2200, 2050], [2400, 400, 2200, 2700]], "Five shelves that hold stock and sell it."],
    ["Cash desk", "RET-CSH", "reception", [[1400, 700, 1000, 2700]], "A compact counter with room for a till, bags and returns."],
  ]],
  ["Kitchens", "joinery", [
    ["Base cabinet", "KIT-BAS", "cabinet", [[600, 600, 870, 680], [800, 600, 870, 790], [900, 600, 870, 860]], "A standard floor unit. Plan the full kitchen in the 3D room for an exact price and cut list."],
    ["Drawer base", "KIT-DRW", "drawers", [[600, 600, 870, 920], [900, 600, 870, 1180]], "Deep drawers bring pots to you."],
    ["Wall cabinet", "KIT-WAL", "wall_cabinet", [[600, 350, 720, 450], [900, 350, 720, 590]], "Soft-close doors, two shelves."],
    ["Tall larder", "KIT-TAL", "cabinet", [[600, 600, 2170, 1450]], "Floor to ceiling storage, or a home for built-in ovens."],
    ["Kitchen island", "KIT-ISL", "counter", [[1800, 900, 950, 4200], [2400, 1000, 950, 5400]], "Work on one side, breakfast on the other."],
  ]],
  ["Bathrooms", "sanitary", [
    ["Vanity with basin", "BTH-VAN", "vanity", [[800, 500, 850, 1250], [1200, 500, 850, 1750], [1600, 520, 850, 2450]], "Floating drawers with a counter basin. Double basins from 1600 mm."],
    ["Freestanding bath", "BTH-TUB", "bathtub", [[1500, 750, 580, 2600], [1700, 800, 580, 3100]], "The piece people photograph. Needs a floor drain nearby."],
    ["WC with concealed cistern", "BTH-WC", "toilet", [[380, 560, 1000, 1150]], "Easy to clean around, dual flush."],
    ["Walk-in shower", "BTH-SHW", "shower", [[1000, 900, 2100, 2200], [1200, 900, 2100, 2500]], "Clear glass, slim frame and a low tray."],
    ["Bathroom mirror", "BTH-MIR", "mirror", [[800, 40, 900, 320], [1200, 40, 900, 430]], "Framed in the same metal as the taps."],
  ]],
  ["Lighting", "lighting", [
    ["Dome pendant", "LGT-DOM", "pendant", [[400, 400, 1200, 340], [600, 600, 1200, 520]], "One over a table, three over an island."],
    ["Linear pendant", "LGT-LIN", "linear_light", [[1200, 70, 900, 480], [1800, 70, 900, 690]], "Even light for desks and meeting tables, without glare."],
    ["Chandelier", "LGT-CHN", "chandelier", [[800, 800, 1100, 1900], [1200, 1200, 1400, 3400]], "For double-height halls, dining rooms and majlis."],
    ["Floor lamp", "LGT-FLR", "floor_lamp", [[420, 420, 1600, 460]], "Warm light beside a sofa. The quickest way to finish a corner."],
  ]],
  ["Rugs, mirrors and art", "soft_furnishings", [
    ["Area rug", "DEC-RUG", "rug", [[2000, 1400, 12, 650], [3000, 2000, 12, 1300], [4000, 3000, 12, 2500]], "Large enough for the front legs of every seat: that is what ties a room together."],
    ["Full-length mirror", "DEC-MIR", "mirror", [[800, 40, 1800, 540]], "Makes a small room feel twice the size."],
    ["Framed art", "DEC-ART", "art", [[700, 40, 900, 260], [1200, 40, 900, 420]], "Calm shapes that go with any palette."],
  ]],
  ["Planters", "soft_furnishings", [
    ["Potted tree", "PLN-TRE", "planter", [[700, 700, 1700, 420], [900, 900, 2200, 640]], "Life in a corner. Artificial or real."],
    ["Planter box divider", "PLN-BOX", "planter_box", [[1000, 350, 1000, 520], [1500, 350, 1000, 720]], "Marks out zones in offices and cafés without a wall."],
  ]],
  ["Outdoor", "furniture", [
    ["Outdoor sofa", "OUT-SOF", "outdoor_sofa", [[1500, 850, 760, 1900], [2200, 850, 760, 2600]], "Powder-coated frame and quick-dry cushions, made for Gulf summers and salty air."],
    ["Outdoor dining table", "OUT-TBL", "table", [[1800, 900, 750, 1700]], "Seats six on a terrace."],
    ["Parasol", "OUT-PAR", "parasol", [[3000, 3000, 2600, 950]], "Shade for a full table, with a heavy base."],
  ]],
];

/** Finishes and work, priced by area, point or day. */
const FLAT: [name: string, code: string, category: string, trade: Trade, unit: string, cost: number, labour?: boolean][] = [
  ["Gypsum partition, 100 mm", "PRT-GYP", "Walls and ceilings", "partitions", "sqm", 115], ["Gypsum partition, moisture resistant", "PRT-MR", "Walls and ceilings", "partitions", "sqm", 135], ["Gypsum partition, fire rated", "PRT-FR", "Walls and ceilings", "partitions", "sqm", 155], ["Gypsum partition, acoustic", "PRT-AC", "Walls and ceilings", "partitions", "sqm", 190],
  ["Glass partition, 12 mm", "PRT-GLS", "Walls and ceilings", "glass_metal", "sqm", 480], ["Gypsum ceiling, flat", "CLG-GYP", "Walls and ceilings", "ceilings", "sqm", 85], ["Ceiling tiles, 600 × 600", "CLG-TIL", "Walls and ceilings", "ceilings", "sqm", 70], ["Cove light detail", "CLG-COV", "Walls and ceilings", "ceilings", "m", 95],
  ["Emulsion paint, two coats", "PNT-EMU", "Walls and ceilings", "painting", "sqm", 18], ["Wallpaper, supplied and hung", "PNT-WPR", "Walls and ceilings", "painting", "sqm", 70],
  ["Porcelain tile 600 × 600", "TIL-6060", "Floors and tiles", "stone_tile", "sqm", 65], ["Porcelain tile 1200 × 600", "TIL-1260", "Floors and tiles", "stone_tile", "sqm", 95], ["Marble slab, polished", "STN-MRB", "Floors and tiles", "stone_tile", "sqm", 520], ["Quartz worktop, 20 mm", "STN-QTZ", "Floors and tiles", "stone_tile", "sqm", 610],
  ["Engineered oak floor", "FLR-OAK", "Floors and tiles", "flooring", "sqm", 190], ["SPC vinyl floor", "FLR-SPC", "Floors and tiles", "flooring", "sqm", 60], ["Carpet tile", "FLR-CPT", "Floors and tiles", "flooring", "sqm", 75],
  ["LED downlight, 9 W", "LGT-DWN", "Lighting", "lighting", "pcs", 45], ["LED strip, 3000K", "LGT-STR", "Lighting", "lighting", "m", 28],
  ["Curtain, blackout, with track", "SFT-CUR", "Curtains and blinds", "soft_furnishings", "sqm", 130], ["Sheer curtain, with track", "SFT-SHR", "Curtains and blinds", "soft_furnishings", "sqm", 85], ["Roller blind", "SFT-BLD", "Curtains and blinds", "soft_furnishings", "sqm", 110],
  ["Basin mixer", "SAN-MIX", "Bathrooms", "sanitary", "pcs", 380], ["Shower set", "SAN-SHW", "Bathrooms", "sanitary", "pcs", 890],
  ["Soft-close hinge", "HRD-HNG", "Hardware", "joinery", "pcs", 9], ["Drawer runner, soft-close, pair", "HRD-RUN", "Hardware", "joinery", "pair", 48], ["Handle, brushed brass", "HRD-HDL", "Hardware", "joinery", "pcs", 32],
  ["Interior door with frame", "DOR-INT", "Doors", "joinery", "pcs", 950], ["Fire-rated door with frame", "DOR-FR", "Doors", "joinery", "pcs", 2100],
  ["Strip-out and disposal", "LAB-STR", "Labour", "demolition", "sqm", 45, true], ["Tiling labour", "LAB-TIL", "Labour", "stone_tile", "sqm", 50, true], ["Joinery installation", "LAB-JOI", "Labour", "joinery", "day", 650, true], ["Electrical point", "LAB-ELE", "Labour", "mep", "point", 120, true],
  ["Plumbing point", "LAB-PLB", "Labour", "mep", "point", 210, true], ["AC duct and diffuser", "LAB-AC", "Labour", "mep", "point", 680, true], ["Site supervision", "LAB-SUP", "Labour", "other", "day", 550, true],
];

/** Only the sizes that differ go into the code and the name. */
function called(name: string, code: string, sizes: Model[3], w: number, d: number, h: number) {
  if (sizes.length === 1) return { code, name };
  const deep = sizes.some((s) => s[0] === w && s[1] !== d);
  const high = sizes.some((s) => s[0] === w && s[1] === d && s[2] !== h);
  const size = [w, deep && d, high && h].filter(Boolean);
  return { code: `${code}-${size.join("x")}`, name: `${name}, ${size.join(" × ")} mm` };
}

/** The library's own order, with one typical piece to picture each category. */
export const COVERS: Record<string, { shape: string; w: number; d: number; h: number }> = Object.fromEntries(
  [...L, ...MORE].reverse().map(([category, , [[, , shape, sizes]]]) => [category, { shape, w: sizes.at(-1)![0], d: sizes.at(-1)![1], h: sizes.at(-1)![2] }]),
);
const ORDER = [...new Set([...L, ...MORE].map(([c]) => c))];
export const categoryRank = (name: string) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);

export function starterProducts(markupPct: number): ProductInput[] {
  const price = (cost: number) => Math.round((cost * (100 + markupPct)) / 100 / 5) * 500;
  const base = { brand: null, imageUrl: null, reorderAt: null };
  return [
    ...[...L, ...MORE].flatMap(([category, trade, models]) =>
      models.flatMap(([name, code, shape, sizes, description]) =>
        sizes.map(([w, d, h, aed]): ProductInput => ({
          ...base, category, trade, shape, description, showcase: true, labour: false, unit: "pcs",
          ...called(name, code, sizes, w, d, h), spec: `${w} × ${d} × ${h} mm`,
          costFils: aed * 100, priceFils: price(aed), widthMm: w, depthMm: d, heightMm: h,
        })),
      ),
    ),
    ...FLAT.map(([name, code, category, trade, unit, cost, labour = false]): ProductInput => ({
      ...base, category, trade, shape: null, description: null, showcase: false, labour, unit, code, name, spec: null, costFils: cost * 100, priceFils: price(cost), widthMm: null, depthMm: null, heightMm: null,
    })),
  ];
}

export const SCENES = {
  reception: { label: "Reception", hint: "Counter, waiting area, feature wall" },
  office: { label: "Open office", hint: "Workstations, storage, meeting table" },
  living: { label: "Living room", hint: "Sofa, TV wall, rug and lighting" },
  majlis: { label: "Majlis", hint: "Seating on three sides, chandelier" },
  bedroom: { label: "Bedroom", hint: "Bed and a fitted wardrobe wall" },
  kitchen: { label: "Kitchen", hint: "L-shaped units with a dining table" },
  cafe: { label: "Café", hint: "Banquette, tables, service counter" },
  meeting: { label: "Boardroom", hint: "Table for ten, screen, credenza" },
  shop: { label: "Shop", hint: "Wall display, centre tables, cash desk" },
  hotel: { label: "Hotel room", hint: "Bed wall, desk, minibar and wardrobe" },
  clinic: { label: "Clinic room", hint: "Desk, visitors and treatment couch" },
  empty: { label: "Empty room", hint: "Set the size and start fresh" },
} as const;
export type SceneKey = keyof typeof SCENES;
/** x and z are the middle of the item. Codes point into the library. */
type Put = [code: string, x: number, z: number, turn?: number, material?: string];
type UnitRow = [kind: "base" | "wall" | "tall" | "wardrobe" | "shelves", w: number, wall: "back" | "left" | "right", material: string, extra?: Record<string, unknown>];
export const SCENE_DATA: Record<SceneKey, { room: [w: number, d: number, h: number]; floor: string; walls: string; worktop?: string; items: Put[]; units?: UnitRow[] }> = {
  reception: {
    room: [6400, 5200, 3000], floor: "P-1260", walls: "9010",
    items: [["REC-STR-2400", 3200, 1500, 0, "L-02"], ["CHR-TSK", 3000, 900, 0], ["ARM-TUB", 900, 3500, 90, "T-RST"], ["ARM-TUB", 900, 4400, 90, "T-RST"], ["COF-RND-800", 1950, 3950, 0, "Q-02"], ["SOF-2", 5850, 3900, -90, "T-LIN"], ["PLN-TRE-700", 5900, 700], ["LGT-DOM-400", 2600, 1700, 0, "X-BRS"], ["LGT-DOM-400", 3200, 1700, 0, "X-BRS"], ["LGT-DOM-400", 3800, 1700, 0, "X-BRS"], ["DEC-RUG-2000", 1900, 3950, 90, "T-LIN"], ["FIR-EXT", 3200, 4900, 180], ["FIR-DCP-6", 5000, 100], ["FIR-SMK", 3200, 2800], ["FIR-SPR", 1700, 2600], ["FIR-SPR", 4700, 2600]],
    units: [["wardrobe", 900, "back", "L-02", { x: 700, h: 2500, d: 350, shelves: 4 }], ["shelves", 1200, "back", "L-01", { h: 2500, d: 350, shelves: 6 }]],
  },
  office: {
    room: [8000, 6000, 3000], floor: "F-05", walls: "9010",
    items: [["WKS-4-2800", 2700, 1900, 0, "B200"], ["WKS-4-2800", 2700, 4200, 0, "B200"], ...[1300, 2000, 3400, 4100].flatMap((x): Put[] => [["CHR-TSK", x, 900], ["CHR-TSK", x, 2900, 180], ["CHR-TSK", x, 3200], ["CHR-TSK", x, 5200, 180]]), ["MTG-RND-1200", 6700, 1500, 0, "L-01"], ["CHR-MTG", 6700, 600, 0, "T-GRY"], ["CHR-MTG", 6700, 2400, 180, "T-GRY"], ["PLN-BOX-1500", 5300, 3000, 90], ["PLN-TRE-700", 7500, 5500], ["ACO-SOF-1600", 7500, 3900, -90, "T-EMR"], ["LGT-LIN-1800", 2700, 1900], ["LGT-LIN-1800", 2700, 4200], ["FIR-EXT", 6600, 5800, 180], ["FIR-DCP-6", 5000, 100], ["FIR-SMK", 4000, 3000], ["FIR-SPR", 2700, 3000], ["FIR-SPR", 5800, 3000]],
  },
  living: {
    room: [6000, 5000, 2900], floor: "F-01", walls: "7044",
    items: [["TVW-FLT-3600", 3000, 210, 0, "L-01"], ["DEC-RUG-3000", 3000, 2700, 0, "T-LIN"], ["SOF-3-2500", 3000, 4200, 180, "T-BOU"], ["ARM-LNG", 1000, 2700, 90, "H-COG"], ["COF-RND-1000", 3000, 2700, 0, "M-02"], ["COF-SID", 4650, 4200, 0, "L-02"], ["LGT-FLR", 5300, 4400], ["PLN-TRE-700", 5450, 600]],
  },
  majlis: {
    room: [6500, 6000, 3200], floor: "P-MRB", walls: "1015",
    items: [["MAJ-STR-4000", 3250, 430, 0, "T-MJL"], ["MAJ-STR-3200", 430, 3000, 90, "T-MJL"], ["MAJ-STR-3200", 6070, 3000, -90, "T-MJL"], ["DEC-RUG-4000", 3250, 3100, 0, "T-LIN"], ["COF-REC-1300", 3250, 3100, 0, "M-01"], ["MAJ-TBL", 1200, 1000, 0, "V-WAL"], ["MAJ-TBL", 5300, 1000, 0, "V-WAL"], ["LGT-CHN-1200", 3250, 3100, 0, "X-BRS"], ["PLN-TRE-700", 5950, 5500]],
  },
  bedroom: {
    room: [5200, 4600, 2900], floor: "F-02", walls: "6021",
    items: [["BED-KG-1900", 4100, 2300, -90, "T-LIN"], ["BDR-SID", 4950, 1050, -90, "L-02"], ["BDR-SID", 4950, 3550, -90, "L-02"], ["DEC-RUG-3000", 3500, 2300, 90, "T-BOU"], ["ARM-BEN-1200", 2700, 2300, 90, "T-EMR"], ["LGT-DOM-400", 4950, 1050, 0, "X-BRS"], ["LGT-DOM-400", 4950, 3550, 0, "X-BRS"], ["PLN-TRE-700", 500, 4100]],
    units: [["wardrobe", 1800, "back", "V-OAK", { h: 2600 }], ["shelves", 600, "back", "L-02", { h: 2600, d: 620, shelves: 6 }], ["wardrobe", 1200, "back", "V-OAK", { h: 2600 }]],
  },
  kitchen: {
    room: [5200, 4600, 2800], floor: "P-1260", walls: "9010", worktop: "Q-02",
    items: [["DIN-REC-1600", 3700, 3300, 0, "L-01"], ["DCH-UPH", 3300, 2650, 0, "T-GRY"], ["DCH-UPH", 4100, 2650, 0, "T-GRY"], ["DCH-UPH", 3300, 3950, 180, "T-GRY"], ["DCH-UPH", 4100, 3950, 180, "T-GRY"], ["LGT-DOM-600", 3700, 3300, 0, "X-BRS"]],
    units: [
      ["base", 600, "back", "L-10", { x: 620 }], ["base", 900, "back", "L-10", { front: "drawers", fronts: 3 }], ["base", 600, "back", "L-10"], ["base", 600, "back", "L-10"], ["tall", 600, "back", "L-10"], ["tall", 600, "back", "L-10"],
      ["base", 600, "left", "L-10", { x: 0 }], ["base", 600, "left", "L-10", { x: 620, front: "drawers", fronts: 4 }], ["base", 900, "left", "L-10"], ["wall", 900, "back", "L-01", { x: 1220 }], ["wall", 600, "back", "L-01"], ["wall", 600, "back", "L-01"],
    ],
  },
  cafe: {
    room: [7000, 5600, 3100], floor: "T-01", walls: "3012",
    items: [["CAF-CNT-3000", 4900, 1500, 0, "V-WAL"], ["CAF-BNQ-3000", 340, 3000, 90, "T-EMR"], ...[1900, 3000, 4100].flatMap((z): Put[] => [["CAF-SQ", 1150, z, 0, "L-03"], ["DCH-UPH", 1850, z, -90, "H-COG"]]), ["CAF-RND-900", 3700, 4300, 0, "L-03"], ["DCH-ARM", 3700, 3450, 0, "T-RST"], ["DCH-ARM", 3700, 5100, 180, "T-RST"], ["CAF-RND-900", 5700, 4300, 0, "L-03"], ["DCH-ARM", 5700, 3450, 0, "T-RST"], ["DCH-ARM", 5700, 5100, 180, "T-RST"], ...[3900, 4900, 5900].map((x): Put => ["LGT-DOM-400", x, 1500, 0, "X-BRS"]), ["PLN-TRE-900", 500, 700], ["FIR-EXT", 3500, 5400, 180], ["FIR-WET-6", 6800, 100], ["FIR-BLK", 6400, 50], ["FIR-SMK", 2600, 2800], ["FIR-SPR", 1700, 2800], ["FIR-SPR", 5300, 2800]],
    units: [["shelves", 1800, "back", "L-02", { x: 3900, h: 2200, d: 320, shelves: 4 }]],
  },
  meeting: {
    room: [6200, 4800, 2900], floor: "F-05", walls: "7044",
    items: [["MTG-BOT-3600", 3100, 2500, 0, "V-WAL"], ...[1900, 2700, 3500, 4300].flatMap((x): Put[] => [["CHR-CNF", x, 1450, 0, "H-COG"], ["CHR-CNF", x, 3550, 180, "H-COG"]]), ["CHR-CNF", 900, 2500, 90, "H-COG"], ["CHR-CNF", 5300, 2500, -90, "H-COG"], ["EXE-CRD-2000", 3100, 225, 0, "V-WAL"], ["APL-TVS-1900", 3100, 30], ["LGT-LIN-1800", 3100, 2500], ["PLN-TRE-700", 500, 500], ["FIR-EXT", 5400, 4600, 180], ["FIR-SMK", 1500, 2500], ["FIR-SPR", 4700, 2500]],
  },
  shop: {
    room: [7000, 6000, 3100], floor: "T-01", walls: "9010",
    items: [["RET-WAL-2400", 1300, 200, 0, "L-01"], ["RET-WAL-2400", 3800, 200, 0, "L-01"], ["RET-WAL-1800", 200, 2200, 90, "L-01"], ["RET-WAL-1800", 200, 4100, 90, "L-01"], ["RET-TBL-1800", 2700, 2500, 0, "V-WAL"], ["RET-TBL-1400", 2700, 4300, 0, "V-WAL"], ["RET-RAL-1500", 6700, 2000, -90, "X-BRS"], ["RET-RAL-1500", 6700, 3700, -90, "X-BRS"], ["RET-CSH", 5300, 5000, 180, "V-WAL"], ["DEC-MIR", 5800, 20], ["LGT-DOM-400", 2300, 2500, 0, "X-BRS"], ["LGT-DOM-400", 3100, 2500, 0, "X-BRS"], ["PLN-TRE-700", 6500, 5500], ["FIR-EXT", 3500, 5800, 180], ["FIR-DCP-6", 5000, 100], ["FIR-SMK", 3500, 3200], ["FIR-SPR", 1800, 3200], ["FIR-SPR", 5200, 3200]],
  },
  hotel: {
    room: [4200, 6800, 2800], floor: "F-02", walls: "1015",
    items: [["BED-KG-1900", 1100, 2600, 90, "T-LIN"], ["BDR-SID", 230, 1300, 90, "V-WAL"], ["BDR-SID", 230, 3900, 90, "V-WAL"], ["LGT-WBD", 100, 1300, 90, "X-BRS"], ["LGT-WBD", 100, 3900, 90, "X-BRS"], ["HTL-DSK-1200", 3920, 1500, -90, "V-WAL"], ["HTL-CHR", 3200, 1500, 90, "T-EMR"], ["APL-TVS-1450", 4170, 2900, -90], ["HTL-MIN-1000x900", 3920, 2900, -90, "V-WAL"], ["HTL-LUG-1000", 3950, 4000, -90, "H-COG"], ["HTL-WRD-1500x2400", 3900, 5400, -90, "V-WAL"], ["DEC-RUG-3000", 1900, 2600, 90, "T-BOU"], ["DEC-MIR", 1500, 20], ["FIR-SMK", 2200, 3000], ["FIR-SPR", 2200, 4600]],
  },
  clinic: {
    room: [5000, 4200, 2800], floor: "F-05", walls: "6021",
    items: [["CLN-DOC-1600", 1500, 1500, 0, "V-OAK"], ["CHR-ERG", 1600, 500, 0], ["CHR-VIS", 1000, 2900, 180], ["CHR-VIS", 1900, 2900, 180], ["CLN-CCH-650", 4600, 2200], ["CLN-MED-1200", 3500, 300, 0, "L-01"], ["PLN-TRE-700", 450, 3750], ["DEC-ART-700", 1500, 20], ["FIR-SMK", 2500, 2100], ["FIR-SPR", 3600, 2100], ["FIR-DCP-6", 2550, 100]],
  },
  empty: { room: [4000, 3500, 2800], floor: "F-01", walls: "9010", worktop: "Q-01", items: [] },
};
