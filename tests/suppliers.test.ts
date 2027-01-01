import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { materials, memberships, notifications, products, rooms, studioSettings, studios, suppliers, users } from "@/db/schema";
import { DEFAULT_RATES, newItem, newUnit, priceRoom, surfaceAreas, swapMaterial, upliftOf, usedMaterials, usedProducts, type RoomData } from "@/lib/cabinet";
import { applyLook, availability, finisher, LOOKS } from "@/lib/levels";
import type { Mat } from "@/lib/materials";
import { groutKg, handleStyle, nearest, pickPart, type Part } from "@/lib/parts";
import type { Actor } from "@/lib/procurement-service";
import { roomSchema } from "@/lib/room-schema";
import * as design from "@/lib/room-service";
import { SHAPES, extrasOf } from "@/lib/shapes";
import * as link from "@/lib/supplier-link";

const tag = `supply-${Date.now()}`;
const made = { studios: [] as string[], users: [] as string[] };
async function studio() {
  const [s] = await db.insert(studios).values({ name: tag }).returning();
  made.studios.push(s.id);
  await db.insert(studioSettings).values({ studioId: s.id });
  const actor = async (role: "owner" | "salesperson"): Promise<Actor> => {
    const [u] = await db.insert(users).values({ email: `${tag}-${s.id}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    made.users.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
    return { studioId: s.id, userId: u.id, name: role, role };
  };
  return { id: s.id, owner: await actor("owner"), sales: await actor("salesperson") };
}
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const mat = (n: number, x: Partial<Mat> = {}): Mat => ({ id: uid(n), vendor: "V", code: `C${n}`, name: `M${n}`, kind: "fabric", pattern: "plain", colour: "#888888", photo: null, sheetL: null, sheetW: null, costFils: 5_000, upliftPct: 0, status: "available", leadDays: null, left: null, ...x });
const empty: RoomData = { room: { w: 4_000, d: 3_000, h: 2_800 }, floor: null, walls: null, carcass: null, worktop: null, priceFinishes: true, sheet: { l: 2800, w: 2070, kerf: 4, trim: 10 }, units: [], items: [] };

let a: Awaited<ReturnType<typeof studio>>, b: typeof a;
before(async () => {
  [a, b] = await Promise.all([studio(), studio()]);
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, made.studios));
  await db.delete(users).where(inArray(users.id, made.users));
  await db.$client.end();
});

it("buys grout for the joints, by tile size and gap", () => {
  // 600 × 600, 3 mm, 9 mm deep: (1200 / 360000) × 9 × 3 × 1.6 = 0.144 kg a square metre, a tenth more for waste.
  assert.ok(Math.abs(groutKg(1, { l: 600, w: 600, gap: 3 }) - 0.1584) < 1e-9);
  const tile = mat(1, { kind: "tile" });
  const wood = mat(2, { kind: "floor" });
  const goods = { [uid(9)]: { costFils: 1_000, priceFils: 2_000, name: "Tile grout, 5 kg, Cement, Black", unit: "bag" } };
  const tiling = { floor: { l: 100, w: 100, gap: 10, lay: "grid" as const, grout: uid(9) } };
  const d: RoomData = { ...empty, floor: tile.id, tiling };
  const mats = { [tile.id]: tile, [wood.id]: wood };
  const line = priceRoom(d, mats, DEFAULT_RATES, goods).lines.find((l) => l.productId === uid(9))!;
  assert.equal(line.quantity, Math.ceil((12 * 0.02 * 9 * 10 * 1.6 * 1.1) / 5));
  assert.equal(line.unit, "bag");
  assert.ok(!priceRoom({ ...d, floor: wood.id }, mats, DEFAULT_RATES, goods).lines.some((l) => l.productId), "a wooden floor has no grout");
  assert.ok(!priceRoom({ ...d, priceFinishes: false }, mats, DEFAULT_RATES, goods).lines.some((l) => l.productId), "not priced without the floor");
});

it("prices chosen handles once, and skirting and cornice by the metre", () => {
  const u = { ...newUnit(empty, "base", "back"), w: 900, front: "doors" as const, fronts: 2 };
  const goods = Object.fromEntries([1, 2, 3].map((n) => [uid(n), { costFils: 1_000 * n, priceFils: 2_000 * n, name: `P${n}`, unit: n === 1 ? "pcs" : "m" }]));
  const plain = priceRoom({ ...empty, units: [u] }, {}, DEFAULT_RATES, goods);
  const own = priceRoom({ ...empty, units: [u], parts: { handle: uid(1), skirting: uid(2), cornice: uid(3) } }, {}, DEFAULT_RATES, goods);
  const of = (n: number) => own.lines.find((l) => l.productId === uid(n))!;
  assert.deepEqual([of(1).quantity, of(2).quantity, of(3).quantity], [2, 14, 14]);
  const unit = (p: typeof plain) => p.lines.find((l) => l.kind === "unit")!.costFils;
  assert.equal(unit(plain) - unit(own), 2 * DEFAULT_RATES.handle);
  assert.equal(own.priceFils, own.lines.reduce((s, l) => s + Math.round(l.quantity * l.priceFils), 0));
});

it("gives a sofa its own fabric for cushions, accents and legs", () => {
  assert.deepEqual(extrasOf("sofa"), ["cushion", "second", "legs"]);
  assert.deepEqual(extrasOf("rug").includes("legs"), false);
  assert.deepEqual(extrasOf("tv_wall").includes("cushion"), false);
  for (const s of Object.keys(SHAPES)) assert.doesNotThrow(() => extrasOf(s), s);
  const [body, cushion, legs] = [mat(1, { upliftPct: 10 }), mat(2, { upliftPct: 50 }), mat(3, { kind: "metal", upliftPct: 20 })];
  const mats = { [body.id]: body, [cushion.id]: cushion, [legs.id]: legs };
  const i = newItem(empty, { id: uid(5), name: "Sofa", shape: "sofa", w: 2200, d: 950, h: 800 }, { finish: body.id, extras: { cushion: cushion.id, legs: legs.id } });
  assert.equal(upliftOf(i, mats), 10 * 0.6 + 50 * 0.4 + 2);
  const d = { ...empty, items: [i] };
  const [line] = priceRoom(d, mats, DEFAULT_RATES, { [uid(5)]: { costFils: 100_000, priceFils: 200_000 } }).lines;
  assert.equal(line.priceFils, 256_000);
  assert.match(line.spec, /Cushions: .*M2, Legs: .*M3$/);
  assert.ok(usedMaterials(d).has(cushion.id));
  assert.equal(swapMaterial(d, cushion.id, body.id).items[0].extras?.cushion, body.id);
  assert.deepEqual(roomSchema.parse({ ...d, parts: { handle: uid(7) }, tiling: { floor: { l: 600, w: 600, gap: 2, lay: "brick", grout: uid(8) } } }).items[0].extras, i.extras);
  assert.deepEqual(new Set(usedProducts({ ...d, parts: { handle: uid(7) }, tiling: { floor: { l: 600, w: 600, gap: 2, lay: "brick", grout: uid(8) } } })), new Set([uid(5), uid(7), uid(8)]));
  assert.throws(() => roomSchema.parse({ ...d, tiling: { floor: { l: 0, w: 600, gap: 2, lay: "grid", grout: null } } }));
  assert.equal(applyLook(d, LOOKS[Object.keys(LOOKS)[0] as keyof typeof LOOKS], "mid", finisher([body, cushion, legs])).items[0].extras?.cushion, undefined, "a new look doesn't clash with old cushions");
});

it("keeps the other choices when one part of a handle changes", () => {
  const p = (n: number, name: string, colour = "#000000"): Part => ({ id: uid(n), name, colour, pattern: "plain", w: 1, h: 1, unit: "pcs", left: null, priceFils: 1, costFils: 0 });
  const all = [p(1, "Cabinet handle, Bar, 160 mm, Chrome", "#cccccc"), p(2, "Cabinet handle, Bar, 320 mm, Chrome", "#cccccc"), p(3, "Cabinet handle, Bar, 320 mm, Matt black", "#111111"), p(4, "Cabinet handle, Cup, 160 mm, Matt black", "#111111"), p(5, "Cabinet knob, Round, Chrome")];
  assert.equal(pickPart(all, all[0], 2, "320 mm")!.id, uid(2));
  assert.equal(pickPart(all, all[2], 1, "Cup")!.id, uid(4));
  assert.equal(pickPart(all, all[0], 0, "Cabinet knob")!.id, uid(5));
  assert.equal(nearest(all, "#202020", all[1])!.id, uid(3));
  assert.deepEqual(["Cabinet handle, Cup", "Cabinet knob, Round", "Cabinet handle, T bar", "Handle"].map(handleStyle), ["cup", "knob", "tbar", "bar"]);
});

it("lets a supplier confirm stock that the room shows at once", async () => {
  const [s] = await db.insert(suppliers).values([{ studioId: a.id, name: "Cloth House" }, { studioId: a.id, name: "Other House" }]).returning();
  const [m] = await db.insert(materials).values({ studioId: a.id, vendor: "Cloth", code: "BC-1", name: "Bouclé", kind: "fabric", colour: "#ddccbb", costFils: 9_000 }).returning();
  const [p] = await db.insert(products).values({ studioId: a.id, code: "BC-1", name: "Bouclé, cream", unit: "sqm", costFils: 9_000, priceFils: 14_000, category: "Fabrics" }).returning();
  assert.equal(await link.supplies(a.owner, s.id, { vendor: "Cloth" }), 1);
  assert.equal((await db.select().from(products).where(eq(products.id, p.id)))[0].supplierId, s.id, "the same goods in the catalogue follow");
  await assert.rejects(link.supplies(a.sales, s.id, { vendor: "Cloth" }), /role/);
  await assert.rejects(link.setSupplierLink(b.owner, s.id, true), /not found/);
  const [room] = await db.insert(rooms).values({ studioId: a.id, name: "R", data: { ...empty, floor: m.id }, rates: DEFAULT_RATES, token: `${tag}-room-token-000000`, createdById: a.sales.userId }).returning();
  assert.deepEqual(await link.askSuppliers(a.sales, room.id, [{ id: m.id, quantity: 12 }]), { asked: 0, suppliers: 0, without: 1 }, "no page yet");
  await link.setSupplierLink(a.owner, s.id, true);
  const token = (await db.select().from(suppliers).where(eq(suppliers.id, s.id)))[0].token!;
  await link.askSuppliers(a.sales, room.id, [{ id: m.id, quantity: 10 }]);
  assert.equal((await link.askSuppliers(a.sales, room.id, [{ id: m.id, quantity: 12 }])).asked, 1);
  const page = await link.supplierPage(s.id, { q: "", type: "finish", page: 1 });
  assert.deepEqual(page.questions.map((q) => [q.item.name, q.quantity]), [["Bouclé", 12]], "asking twice is one question");
  assert.ok(!JSON.stringify(page).includes("14000"), "suppliers never see the selling price");
  assert.ok((await link.saidOf(a.id, [m.id]))[m.id].asked);
  await link.confirmStock(token, { materialId: m.id }, { status: "available", quantity: 40, days: 9 });
  const said = await link.saidOf(a.id, [m.id, p.id]);
  assert.deepEqual([said[m.id].status, said[m.id].quantity, said[m.id].days, said[m.id].asked, said[p.id].status], ["available", 40, null, null, "available"]);
  assert.equal((await db.select().from(notifications).where(eq(notifications.userId, a.sales.userId))).filter((n) => /40 in stock/.test(n.title)).length, 1);
  const view = await design.roomView(room, false);
  const mats = Object.fromEntries(view.mats.map((x) => [x.id, { ...x, left: 0 }]));
  const need = (x = said, at = Date.now()) => availability(room.data, mats, {}, surfaceAreas(room.data), [], x, at)[0].state;
  assert.equal(need(), "supplier");
  assert.equal(need({ [m.id]: { ...said[m.id], quantity: 5 } }), "short");
  assert.equal(need(said, Date.now() + 15 * 86_400_000), "short", "an old answer no longer counts");
  assert.deepEqual(await link.saidOf(b.id, [m.id]), {}, "nothing for another studio");
  await link.confirmStock(token, { materialId: m.id }, { status: "unavailable", quantity: 3, days: null });
  assert.equal((await db.select().from(materials).where(eq(materials.id, m.id)))[0].status, "unavailable");
  assert.ok((await db.select().from(notifications).where(eq(notifications.userId, a.sales.userId))).some((n) => /not available/.test(n.title)), "the designer hears that it's gone");
  await link.setSupplierLink(a.owner, s.id, false);
  await assert.rejects(link.confirmStock(token, { materialId: m.id }, { status: "available", quantity: 1, days: null }), /closed/);
});

it("holds a supplier's new products until the studio prices them", async () => {
  const rows = await db.insert(suppliers).values([{ studioId: b.id, name: "New House" }, { studioId: b.id, name: "Rival" }]).returning();
  for (const s of rows) await link.setSupplierLink(b.owner, s.id, true);
  const tokens = await Promise.all(rows.map(async (s) => (await db.select().from(suppliers).where(eq(suppliers.id, s.id)))[0].token!));
  const base = { unit: "pcs", trade: "furniture" as const, labour: false, brand: null, spec: null, widthMm: 800, depthMm: 800, heightMm: 750, imageUrl: "https://example.test/x.jpg", reorderAt: 5, category: "Armchairs", description: null, shape: null, showcase: true };
  await db.insert(products).values({ studioId: b.id, code: "OLD", name: "Old chair", unit: "pcs", costFils: 1, priceFils: 2, category: "Armchairs", shape: "armchair" });
  const stock = { status: "available" as const, quantity: 6, days: null };
  assert.deepEqual(await link.propose(tokens[0], { products: [{ ...base, code: "N1", name: "Swivel chair", costFils: 100_000, priceFils: 999, stock }, { ...base, code: "OLD", name: "Hijack", costFils: 5, priceFils: 5 }] }), { added: 1, updated: 0, known: 1 });
  const get = async (code: string) => (await db.select().from(products).where(eq(products.studioId, b.id))).find((p) => p.code === code);
  const n1 = (await get("N1"))!;
  assert.deepEqual([n1.active, n1.pending, n1.showcase, n1.shape, n1.imageUrl, n1.reorderAt, n1.priceFils], [false, true, false, "armchair", null, null, 100_000]);
  assert.equal((await get("OLD"))!.name, "Old chair", "a supplier can't change the studio's own products");
  assert.ok(!(await design.browseProducts(b.id, { q: "swivel" })).rows.length, "nobody can sell it yet");
  await assert.rejects(link.confirmStock(tokens[1], { productId: n1.id }, stock), /no longer on your list/, "a rival can't answer for it");
  await assert.rejects(link.review(b.sales, rows[0].id, [n1.id], true, 45), /role/);
  assert.equal(await link.review(a.owner, rows[0].id, [n1.id], true, 45), 0, "another studio's owner changes nothing");
  assert.equal(await link.review(b.owner, rows[0].id, [n1.id], true, 45), 1);
  const now = (await get("N1"))!;
  assert.deepEqual([now.active, now.pending, now.priceFils, now.supplierQty], [true, false, 145_000, 6]);
  await assert.rejects(link.propose(tokens[0], { products: [{ ...base, code: "N1", name: "Again", costFils: 1, priceFils: 1 }] }), /Check the price/);
  await link.propose(tokens[0], { products: [{ ...base, code: "N2", name: "Bad chair", costFils: 1_000, priceFils: 1 }] });
  assert.equal(await link.review(b.owner, rows[0].id, [(await get("N2"))!.id, now.id], false, 0), 1, "only what is waiting can be turned down");
  assert.equal(await get("N2"), undefined);
  assert.ok(await get("N1"));
  assert.equal(await link.byToken("x"), null);
  assert.equal(await link.byToken("a".repeat(32)), null);
});
