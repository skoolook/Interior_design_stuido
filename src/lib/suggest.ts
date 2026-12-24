/** What sells together: the next pieces for a quotation, and ready rooms for a lead. No database, so it can be unit-tested. */
import type { ProjectType } from "@/db/schema";
import type { SceneKey } from "./library";

/** Another category, words that pick the right piece in it, and how many: a number, or one per seat. */
type Pair = [category: string, words?: string, many?: number | "seats"];
const GOES: Record<string, Pair[]> = {
  "Reception tables": [["Office chairs", "task chair"], ["Lighting", "pendant", 3], ["Sofas", "lobby"], ["Planters", "tree"], ["Wall panels", "fluted", 4]],
  Workstations: [["Office chairs", "ergonomic", "seats"], ["Office storage", "mobile", "seats"], ["Acoustic and privacy", "wall panel", 4], ["Lighting", "linear", 2], ["Planters", "box"]],
  "Executive desks": [["Office chairs", "executive"], ["Office chairs", "visitor", 2], ["Office storage", "storage wall"], ["Rugs, mirrors and art", "area rug"]],
  "Meeting tables": [["Office chairs", "conference", "seats"], ["Appliances", "display screen"], ["Lighting", "linear"], ["Executive desks", "credenza"], ["Acoustic and privacy", "wall panel", 4]],
  "Office chairs": [["Office storage", "mobile"]],
  "Office storage": [["Planters", "box"]],
  Sofas: [["Coffee and side tables", "coffee"], ["Rugs, mirrors and art", "area rug"], ["Armchairs and poufs", "armchair"], ["Lighting", "floor lamp"], ["TV units and walls"], ["Curtains and blinds", "curtains"]],
  "Armchairs and poufs": [["Coffee and side tables", "side"], ["Lighting", "floor lamp"]],
  "TV units and walls": [["Appliances", "display screen"], ["Sofas", "three-seater"], ["Lighting", "wall light", 2]],
  "Coffee and side tables": [["Rugs, mirrors and art", "rug"]],
  "Dining tables": [["Dining chairs", "upholstered", "seats"], ["Lighting", "pendant", 2], ["Sideboards", "sideboard"], ["Rugs, mirrors and art", "area rug"]],
  "Dining chairs": [["Dining tables", "dining"]],
  Beds: [["Bedroom storage", "bedside", 2], ["Bedroom storage", "wardrobe"], ["Lighting", "bedside", 2], ["Curtains and blinds", "blackout"], ["Rugs, mirrors and art", "area rug"], ["Armchairs and poufs", "bench"]],
  "Bedroom storage": [["Rugs, mirrors and art", "full-length"], ["Lighting", "table lamp", 2]],
  "Children's rooms": [["Rugs, mirrors and art", "rug"], ["Curtains and blinds", "blackout"], ["Lighting", "desk lamp"]],
  Kitchens: [["Appliances", "oven"], ["Appliances", "hob"], ["Appliances", "hood"], ["Lighting", "pendant", 3], ["Dining chairs", "chair", 4], ["Fire safety", "blanket"]],
  Appliances: [["Fire safety", "blanket"]],
  "Majlis seating": [["Coffee and side tables", "coffee"], ["Lighting", "chandelier"], ["Rugs, mirrors and art", "persian"], ["Curtains and blinds", "velvet"], ["Rugs, mirrors and art", "calligraphy"]],
  Bathrooms: [["Bathrooms", "backlit mirror"], ["Lighting", "wall light", 2], ["Doors", "bathroom"]],
  "Restaurant and café": [["Dining chairs", "café", 4], ["Lighting", "pendant", 3], ["Planters", "divider"], ["Fire safety", "wet chemical"]],
  "Shops and display": [["Lighting", "linear", 2], ["Rugs, mirrors and art", "mirror"], ["Reception tables", "compact"], ["Fire safety", "powder"]],
  "Hotel rooms": [["Beds", "king"], ["Appliances", "display screen"], ["Curtains and blinds", "blackout"], ["Lighting", "bedside", 2]],
  "Clinics and salons": [["Office chairs", "visitor", 2], ["Office storage", "tall"], ["Reception tables", "compact"]],
  "Schools and nurseries": [["Office storage", "open shelving"], ["Acoustic and privacy", "wall panel", 4]],
  "Prayer rooms": [["Lighting", "lantern", 2], ["Rugs, mirrors and art", "calligraphy"]],
  Outdoor: [["Planters", "olive", 2], ["Lighting", "wall light", 2], ["Rugs, mirrors and art", "outdoor rug"]],
  Sideboards: [["Rugs, mirrors and art", "mirror"], ["Lighting", "table lamp"]],
  "Laundry and utility": [["Appliances", "washing"], ["Appliances", "dryer"]],
};

export type Bought = { room: string; category: string | null; name: string; quantity: number };
export type Want = { room: string; category: string; words: string; quantity: number; because: string };

/** How many chairs a table or a row of desks needs. */
export function seats(name: string) {
  const people = /(\d+) people/.exec(name);
  if (people) return Number(people[1]);
  const length = Number(/(\d{3,5})(?: ×.*)? mm/.exec(name.replace(",", ", "))?.[1] ?? 0);
  if (!length) return /workstation|desk/i.test(name) ? 1 : 4;
  if (/desk|workstation/i.test(name)) return 1;
  if (/round|square/i.test(name)) return length >= 1500 ? 8 : length >= 1200 ? 6 : 4;
  return Math.max(4, Math.floor(length / 600) * 2);
}

/** What is missing, room by room, with the first idea of every piece before the second. */
export function goesWith(bought: Bought[], limit = 8): Want[] {
  const has = (room: string, category: string, words: string) =>
    bought.some((b) => b.room === room && b.category === category && (!DISTINCT.has(category) || words.split(" ").every((w) => b.name.toLowerCase().includes(w))));
  const wants: (Want & { rank: number })[] = [];
  for (const b of bought)
    for (const [rank, [category, words = "", many = 1]] of (GOES[b.category ?? ""] ?? []).entries()) {
      if (has(b.room, category, words)) continue;
      const quantity = many === "seats" ? seats(b.name) * b.quantity : many;
      const same = wants.find((w) => w.room === b.room && w.category === category && (w.words === words || !DISTINCT.has(category)));
      if (same) {
        if (many === "seats" && same.words === words) same.quantity += quantity;
        continue;
      }
      wants.push({ room: b.room, category, words, quantity, because: b.name, rank });
    }
  return wants.sort((a, b) => a.rank - b.rank).slice(0, limit).map(({ rank: _, ...w }) => (void _, w));
}
/** Categories with several different things in them, so one doesn't stand for all. */
const DISTINCT = new Set(["Appliances", "Bedroom storage", "Office chairs", "Bathrooms", "Rugs, mirrors and art", "Fire safety"]);

/** Ready rooms that suit a job, best first. */
export const ROOMS_FOR: Record<ProjectType, SceneKey[]> = {
  villa: ["majlis", "living", "kitchen", "bedroom"],
  apartment: ["living", "kitchen", "bedroom"],
  office: ["reception", "office", "meeting"],
  retail: ["shop", "reception"],
  f_and_b: ["cafe", "reception"],
  hospitality: ["hotel", "reception", "cafe", "majlis"],
  other: ["reception", "clinic", "meeting", "shop"],
};
