/** The big groups people shop by. Categories a studio adds itself go under "Your own". */
export const DEPARTMENTS: Record<string, string[]> = {
  Furniture: ["Sofas", "Armchairs and poufs", "Coffee and side tables", "TV units and walls", "Dining tables", "Dining chairs", "Sideboards", "Beds", "Bedroom storage", "Children's rooms", "Majlis seating", "Prayer rooms", "Outdoor"],
  "Work and business": ["Reception tables", "Workstations", "Executive desks", "Meeting tables", "Office chairs", "Office storage", "Acoustic and privacy", "Restaurant and café", "Shops and display", "Hotel rooms", "Clinics and salons", "Schools and nurseries", "Signage"],
  "Kitchens and bathrooms": ["Kitchens", "Appliances", "Bathrooms", "Laundry and utility", "Worktops", "Taps and showers", "Sanitary ware"],
  Floors: ["Porcelain tiles", "Ceramic and mosaic", "Natural stone", "Wood floors", "Vinyl floors", "Carpets", "Raised and special floors", "Skirting and mouldings", "Tile fixing and grout", "Floors and tiles"],
  "Walls, partitions and ceilings": ["Room partitions", "Partitions", "Ceilings", "Wall panels", "Wall cladding", "Paints", "Wallcoverings", "Mashrabiya and screens", "Insulation and acoustics", "Waterproofing", "Walls and ceilings"],
  "Boards, laminates and hardware": ["Boards and sheets", "Laminates and veneers", "Handles and knobs", "Cabinet fittings", "Door hardware", "Fixings and sealants", "Hardware"],
  "Doors, glass and stairs": ["Doors", "Doors by size", "Glass and mirrors", "Railings and stairs"],
  "Lighting and electrical": ["Lighting", "Downlights and spots", "Linear light", "Decorative lighting", "Outdoor lighting", "Switches and sockets", "Cables and boards", "Smart home", "Audio and video"],
  "Cooling, water and fire": ["Air conditioning", "Pipes and water", "Fire safety"],
  "Fabrics and decoration": ["Curtains and blinds", "Curtain fabrics", "Upholstery fabrics", "Cushions and bedding", "Rugs, mirrors and art", "Planters"],
  "Outdoor works": ["Outdoor finishes"],
};
const OF = new Map(Object.entries(DEPARTMENTS).flatMap(([d, list]) => list.map((c) => [c, d] as const)));
export const OWN = "Your own";
export const departmentOf = (category: string) => OF.get(category) ?? OWN;
/** Categories under their departments, in shop order, leaving out empty ones. */
export function byDepartment<T extends { name: string }>(categories: T[]): [string, T[]][] {
  return [...Object.keys(DEPARTMENTS), OWN]
    .map((d): [string, T[]] => {
      const order = DEPARTMENTS[d] ?? [];
      return [d, categories.filter((c) => departmentOf(c.name) === d).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))];
    })
    .filter(([, list]) => list.length);
}
