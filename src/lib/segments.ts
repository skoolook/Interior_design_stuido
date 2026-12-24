/** Kinds of customers, what they usually buy and what matters to them. A starting point for the salesperson, never a rule. */
import type { ProjectType } from "@/db/schema";
import type { Level, LookKey } from "./levels";
import type { SceneKey } from "./library";

type Kind = { label: string; cares: string; ask: string; level: Level; looks: LookKey[]; rooms: SceneKey[]; categories: string[]; services: string[] };
export const SEGMENTS = {
  luxury_villa: { label: "Luxury villa owner", cares: "Craft, privacy, something the neighbours don't have", ask: "Who receives guests, and in which room?", level: "premium", looks: ["gulf", "luxe", "neutral"], rooms: ["majlis", "living", "kitchen", "bedroom"], categories: ["Majlis seating", "Natural stone", "Sofas", "Kitchens", "Decorative lighting", "Mashrabiya and screens", "Smart home", "Outdoor"], services: ["Interior design, full package", "Gold leaf work", "Smart home set-up", "Landscape design"] },
  family_home: { label: "Family villa or townhouse", cares: "Space for children, storage, easy cleaning", ask: "How many live there, and what does the house lack today?", level: "mid", looks: ["oak", "neutral", "green"], rooms: ["living", "kitchen", "bedroom", "majlis"], categories: ["Sofas", "Kitchens", "Children's rooms", "Bedroom storage", "Porcelain tiles", "Paints", "Curtains and blinds", "Majlis seating"], services: ["Space planning", "Interior painting", "Kitchen renovation, turnkey", "Annual maintenance contract, home"] },
  apartment: { label: "Apartment owner", cares: "Space saving, building rules, a fixed price", ask: "Do you have the building's fit-out rules?", level: "mid", looks: ["neutral", "coast", "mono"], rooms: ["living", "kitchen", "bedroom"], categories: ["Sofas", "TV units and walls", "Bedroom storage", "Kitchens", "Vinyl floors", "Lighting", "Room partitions"], services: ["Landlord approval", "Bathroom renovation, turnkey", "Wood floor laying"] },
  rental: { label: "Rental or holiday home investor", cares: "Low cost, tough materials, ready in days", ask: "When does the first guest arrive?", level: "budget", looks: ["neutral", "coast", "mono"], rooms: ["living", "bedroom", "kitchen"], categories: ["Sofas", "Beds", "Dining tables", "Vinyl floors", "Paints", "Appliances", "Curtains and blinds"], services: ["Home staging", "Photography of the finished job", "Deep cleaning after works", "Handyman"] },
  small_office: { label: "Start-up or small office", cares: "Fast move-in, low cost, room to grow", ask: "How many people now, and in two years?", level: "budget", looks: ["mono", "green", "oak"], rooms: ["office", "meeting", "reception"], categories: ["Workstations", "Office chairs", "Meeting tables", "Office storage", "Room partitions", "Ceilings", "Carpets"], services: ["Office fit-out, turnkey", "Fit-out permit application", "Office branding"] },
  corporate: { label: "Corporate office", cares: "Brand, quiet, approvals and warranty papers", ask: "Who signs off, and when does the lease start?", level: "premium", looks: ["mono", "luxe", "neutral"], rooms: ["reception", "office", "meeting"], categories: ["Reception tables", "Executive desks", "Workstations", "Office chairs", "Room partitions", "Acoustic and privacy", "Linear light", "Raised and special floors"], services: ["Fire and life safety approval", "Project management", "Acoustic design", "Annual maintenance contract, office"] },
  shop: { label: "Shop or showroom", cares: "Opening date, mall rules, display and light", ask: "What date must the doors open?", level: "mid", looks: ["mono", "luxe", "oak"], rooms: ["shop", "reception"], categories: ["Shops and display", "Reception tables", "Signage", "Downlights and spots", "Porcelain tiles", "Partitions"], services: ["Shopfront installation", "Shopfront sign making", "Landlord approval", "Hoarding with graphics"] },
  restaurant: { label: "Restaurant or café", cares: "Seats per metre, hygiene, extraction, opening date", ask: "How many covers, and is there an extraction duct?", level: "mid", looks: ["desert", "green", "oak"], rooms: ["cafe", "reception"], categories: ["Restaurant and café", "Dining chairs", "Lighting", "Porcelain tiles", "Ceramic and mosaic", "Fire safety", "Signage"], services: ["Food premises approval", "Kitchen extraction system", "Hood fire suppression", "Grease trap installation"] },
  hotel: { label: "Hotel or serviced apartments", cares: "Durability, repeatable rooms, spare stock", ask: "How many keys, and is there a brand standard?", level: "premium", looks: ["neutral", "gulf", "luxe"], rooms: ["hotel", "reception", "cafe", "majlis"], categories: ["Hotel rooms", "Beds", "Upholstery fabrics", "Curtain fabrics", "Carpets", "Sanitary ware", "Doors by size"], services: ["Shop drawings", "Quantity surveying", "Fire and life safety approval", "Storage"] },
  clinic: { label: "Clinic, salon or spa", cares: "Hygiene, licence, calm patients", ask: "Which licence, and how many treatment rooms?", level: "mid", looks: ["green", "neutral", "coast"], rooms: ["clinic", "reception"], categories: ["Clinics and salons", "Reception tables", "Vinyl floors", "Room partitions", "Taps and showers", "Office storage"], services: ["Health facility approval", "X-ray room lead lining", "Air balancing", "Disinfection"] },
  school: { label: "School or nursery", cares: "Safety, cleaning, work done in the holidays", ask: "Which weeks is the building empty?", level: "budget", looks: ["green", "oak", "coast"], rooms: ["office", "reception"], categories: ["Schools and nurseries", "Vinyl floors", "Acoustic and privacy", "Office storage", "Paints", "Fire safety"], services: ["Snagging inspection", "Health and safety officer", "Mural painting"] },
  developer: { label: "Developer or contractor", cares: "Unit price, volume, programme, samples", ask: "How many units, and what is the target per unit?", level: "budget", looks: ["neutral", "mono", "oak"], rooms: ["kitchen", "bedroom", "living"], categories: ["Boards and sheets", "Laminates and veneers", "Porcelain tiles", "Doors by size", "Sanitary ware", "Kitchens", "Paints", "Switches and sockets"], services: ["Value engineering", "Quantity surveying", "Shop drawings", "Snag fixing"] },
  government: { label: "Government, mosque or community", cares: "Tender papers, local pattern, long life", ask: "Is there a tender or an approved supplier list?", level: "mid", looks: ["gulf", "neutral", "oak"], rooms: ["majlis", "reception", "meeting"], categories: ["Prayer rooms", "Majlis seating", "Carpets", "Mashrabiya and screens", "Room partitions", "Ceilings", "Fire safety"], services: ["Bill of quantities", "Mashrabiya making", "Wayfinding design", "Completion certificate"] },
} satisfies Record<string, Kind>;
export type Segment = keyof typeof SEGMENTS;
export const SEGMENT_KEYS = Object.keys(SEGMENTS) as Segment[];
export const segmentInfo = (s: Segment): Kind => SEGMENTS[s];

type Job = { segment: Segment | null; projectType: ProjectType; budgetMinAed: number | null; budgetMaxAed: number | null; areaSqft: number | null };
/** What the team chose, or the best guess from the kind of job, its budget and its size. */
export function segmentOf(l: Job): Segment {
  if (l.segment && l.segment in SEGMENTS) return l.segment;
  const budget = l.budgetMaxAed ?? l.budgetMinAed ?? 0;
  if (l.projectType === "villa") return budget >= 1_000_000 ? "luxury_villa" : "family_home";
  if (l.projectType === "office") return budget >= 500_000 || (l.areaSqft ?? 0) >= 4_000 ? "corporate" : "small_office";
  return ({ apartment: "apartment", retail: "shop", f_and_b: "restaurant", hospitality: "hotel", other: "corporate" } as const)[l.projectType];
}
/** The price level a customer can afford: their budget per square foot when we know it, otherwise what their kind usually buys. */
export function levelFor(l: Job): Level {
  const budget = l.budgetMaxAed ?? l.budgetMinAed;
  if (!budget || !l.areaSqft) return segmentInfo(segmentOf(l)).level;
  const perFoot = budget / l.areaSqft;
  return perFoot < 110 ? "budget" : perFoot < 260 ? "mid" : "premium";
}
