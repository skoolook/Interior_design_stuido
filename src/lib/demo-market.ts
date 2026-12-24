import "server-only";
import { and, asc, eq, gte, sql } from "drizzle-orm";
import { db } from "@/db";
import { commissionPayments, listings, marketEvents, marketOrders, marketReviews, shops } from "@/db/schema";
import { DEPARTMENTS } from "./departments";
import type { OrderStatus } from "./marketplace";
import * as market from "./marketplace-service";
import { addDays, today } from "./procurement";

/** How many products of each category the sample shops carry. Enough to look around, small enough to rebuild every day. */
const EACH = 40;
const GULF = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"];
const SHOPS: { name: string; colour: string; about: string; departments: string[]; areas: string[]; delivery: number; free: number | null; bp: number; status?: "pending" }[] = [
  { name: "Sample Furniture House", colour: "#8a5a3c", about: "Sofas, beds, dining and majlis furniture for homes and villas.", departments: ["Furniture"], areas: [...GULF, "Saudi Arabia", "Oman"], delivery: 150, free: 5_000, bp: 1_000 },
  { name: "Sample Workplace", colour: "#2f4858", about: "Desks, meeting rooms, reception counters and shop fittings.", departments: ["Work and business"], areas: [...GULF, "Qatar", "Bahrain"], delivery: 200, free: 8_000, bp: 1_000 },
  { name: "Sample Kitchen and Bath", colour: "#5f7a52", about: "Kitchens, worktops, taps, showers and sanitary ware.", departments: ["Kitchens and bathrooms"], areas: GULF, delivery: 120, free: 4_000, bp: 900 },
  { name: "Sample Floors and Walls", colour: "#a67c52", about: "Tiles, wood and vinyl floors, partitions, ceilings and paint.", departments: ["Floors", "Walls, partitions and ceilings", "Outdoor works"], areas: [...GULF, "Oman"], delivery: 250, free: 10_000, bp: 700 },
  { name: "Sample Boards and Hardware", colour: "#6b5b4b", about: "Boards, laminates, handles, hinges, doors, glass and railings for joiners.", departments: ["Boards, laminates and hardware", "Doors, glass and stairs"], areas: GULF, delivery: 100, free: 3_000, bp: 700 },
  { name: "Sample Lights and Power", colour: "#b38a2d", about: "Lighting, switches, smart home, cooling and fire safety products.", departments: ["Lighting and electrical", "Cooling, water and fire"], areas: [...GULF, "Kuwait"], delivery: 60, free: 1_500, bp: 1_000 },
  { name: "Sample Fabrics and Decor", colour: "#7a4b63", about: "Curtains, upholstery fabric, rugs, cushions, art and plants.", departments: ["Fabrics and decoration"], areas: [...GULF, "Saudi Arabia", "Kuwait", "Bahrain"], delivery: 40, free: 800, bp: 1_200 },
  { name: "Sample Fit-out Services", colour: "#1d1d1f", about: "Design, building works, joinery, painting, cleaning and maintenance teams.", departments: [], areas: ["Dubai", "Abu Dhabi", "Sharjah", "Ajman"], delivery: 0, free: null, bp: 800 },
  { name: "Sample Stone Studio", colour: "#7d7f82", about: "A new shop for marble and quartz, waiting for approval.", departments: ["Natural stone"], areas: ["Dubai"], delivery: 300, free: null, bp: 1_000, status: "pending" },
];

export const removeSampleShops = () => db.delete(shops).where(eq(shops.sample, true));

/** Sample shops with a slice of the demo studio's library, and a few weeks of orders. */
export async function seedMarket(studioId: string, ownerId: string) {
  await removeSampleShops();
  const D = today();
  const made = await db.insert(shops).values(SHOPS.map((s, n) => ({
    ownerId: n === 0 ? ownerId : null, slug: s.name.toLowerCase().replaceAll(" ", "-"), name: s.name, about: s.about, brandColor: s.colour, contactName: "Sample contact", phone: "+971500000000", email: "shop@example.com",
    licenceNo: `SAMPLE-${1001 + n}`, licenceExpiry: addDays(D, 200 + n), trn: "100000000000003", areas: s.areas, payBy: ["delivery" as const, "transfer" as const], bankDetails: "Sample bank, sample account", deliveryFils: s.delivery * 100, freeFromFils: s.free ? s.free * 100 : null,
    minOrderFils: 0, returnsNote: "Unused goods within 7 days", status: s.status ?? ("live" as const), commissionBp: s.bp, sample: true,
  }))).returning();
  for (const [n, s] of SHOPS.entries()) {
    const names = s.departments.flatMap((d) => DEPARTMENTS[d] ?? [d]);
    // Steady but uneven: the same product always gets the same stock and days.
    await db.execute(sql`
      insert into listings (shop_id, code, name, brand, category, spec, description, unit, price_fils, width_mm, depth_mm, height_mm, shape, stock, lead_days, sold)
      select ${made[n].id}, code, name, brand, category, spec, description, unit, ceil(price_fils * 1.05 / 100) * 100, width_mm, depth_mm, height_mm, shape,
        case when labour or h % 5 = 0 then null when h % 23 = 0 then 0 else 4 + h % 60 end, case when labour then 5 when h % 5 = 0 then 14 + h % 14 else 1 + h % 4 end, case when h % 3 = 0 then h % 40 else 0 end
      from (select p.*, abs(hashtext(code)::bigint) as h, row_number() over (partition by category order by (standard is null), abs(hashtext(code)::bigint)) as n
        from products p where studio_id = ${studioId} and active and price_fils > 0 and category is not null and ${s.departments.length ? sql`category in ${names} and not labour` : sql`labour`}) x
      where n <= ${EACH}`);
  }

  const pick = async (shop: number, category: string, n = 0) => (await db.select().from(listings).where(and(eq(listings.shopId, made[shop].id), eq(listings.category, category), gte(listings.stock, 4))).orderBy(asc(listings.code)).limit(1).offset(n))[0];
  const order = async (shop: number, buyer: string, want: [category: string, n: number, quantity: number][], daysAgo: number, path: OrderStatus[], x: { reason?: string; promised?: number; message?: string; paid?: boolean } = {}) => {
    const lines = (await Promise.all(want.map(async ([c, n, quantity]) => ({ l: await pick(shop, c, n), quantity })))).filter((i) => i.l);
    if (!lines.length) return;
    const items = lines.map((i) => ({ id: i.l.id, quantity: Math.min(i.quantity, i.l.stock!) }));
    const { totalFils } = await market.basketView({ sample: true, demo: true }, items);
    const token = await market.placeOrder({ sample: true, demo: true }, { items, buyer: { name: buyer, phone: "+971500000000", email: null, trn: null, area: "Dubai", address: "Sample address", note: null }, payBy: {}, basketId: crypto.randomUUID(), expectedFils: totalFils, buyerId: null, studioId: null });
    const [o] = await db.select().from(marketOrders).where(eq(marketOrders.token, token));
    const who = { by: "shop" as const, shopId: made[shop].id };
    for (const to of path) await market.moveOrder(who, o.id, to, { reason: x.reason, promisedOn: to === "accepted" ? D : null });
    if (x.message) await market.writeMessage({ by: "buyer", token }, o.id, x.message);
    if (x.paid) await market.setPaid(who.shopId, o.id, true);
    const at = (days: number) => new Date(Date.now() - days * 86_400_000);
    const accepted = path.includes("accepted");
    await db.update(marketOrders).set({ buyerName: `${buyer} (sample)`, createdAt: at(daysAgo), promisedOn: accepted ? addDays(D, x.promised ?? -Math.max(0, daysAgo - 3)) : null, deliveredAt: path.includes("delivered") ? at(Math.max(0.2, daysAgo - 3)) : null }).where(eq(marketOrders.id, o.id));
    // Spread out in the order they happened, so the story reads right.
    const events = await db.select({ id: marketEvents.id }).from(marketEvents).where(eq(marketEvents.orderId, o.id)).orderBy(asc(marketEvents.createdAt));
    for (const [n, e] of events.entries()) await db.update(marketEvents).set({ createdAt: at(daysAgo - (Math.min(3, daysAgo * 0.8) * n) / Math.max(1, events.length - 1)) }).where(eq(marketEvents.id, e.id));
    return o.id;
  };
  const review = async (id: string | undefined, shop: number, stars: number, body: string, reply?: string) => { if (id) await db.insert(marketReviews).values({ orderId: id, shopId: made[shop].id, stars, body, reply: reply ?? null }); };
  const done: OrderStatus[] = ["accepted", "on_the_way", "delivered"];
  await order(0, "Huda", [["Sofas", 0, 1], ["Coffee and side tables", 0, 1]], 0.05, [], { message: "Can you deliver after 4 pm?" });
  await order(0, "Atlas Offices", [["Armchairs and poufs", 0, 4]], 0.4, []);
  await order(0, "Noor", [["Dining tables", 0, 1], ["Dining chairs", 0, 6]], 2, ["accepted"], { promised: 2 });
  await order(0, "Yusuf", [["Beds", 0, 1]], 5, ["accepted", "on_the_way"], { promised: -1 });
  await review(await order(0, "Mariam", [["Sofas", 1, 1]], 12, done, { paid: true }), 0, 5, "Exactly as drawn, and the team carried it up themselves.", "Thank you, Mariam.");
  await review(await order(0, "Cove Café", [["Dining chairs", 1, 12]], 26, done, { paid: true }), 0, 4, "Good chairs. Came one day late.");
  await order(0, "Omar", [["Sideboards", 0, 1]], 9, ["declined"], { reason: "The last one was damaged in our store" });
  await review(await order(1, "Harbour Office", [["Workstations", 0, 4], ["Office chairs", 0, 8]], 15, done, { paid: true }), 1, 5, "Fast, and assembled the same day.");
  await order(1, "Studio Retail", [["Shops and display", 0, 2]], 2.5, []);
  await review(await order(3, "Meadow Villa", [["Porcelain tiles", 0, 40]], 20, done, { paid: true }), 3, 4, "Good tiles, all from one batch.");
  await order(5, "Palm Apartment", [["Decorative lighting", 0, 2]], 1, ["accepted"], { promised: 1 });
  await review(await order(6, "Layla", [["Cushions and bedding", 0, 6]], 8, done), 6, 5, "Lovely colours.");
  await db.insert(commissionPayments).values({ shopId: made[1].id, amountFils: 20_000, note: "Sample payment" });
}
