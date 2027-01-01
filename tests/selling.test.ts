import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { memberships, products, rooms, studioSettings, studios, users } from "@/db/schema";
import { DEFAULT_RATES, priceRoom, surfaceAreas, type RoomData } from "@/lib/cabinet";
import { departmentOf } from "@/lib/departments";
import { LEVELS, LOOKS, LOOK_KEYS, applyLook, availability, finisher, fitToBudget, fromStock, furnitureAt, levelsOf, sameLookAt, type Alts } from "@/lib/levels";
import { SCENES, starterProducts, type SceneKey } from "@/lib/library";
import { libraryMaterials, libraryProducts } from "@/lib/library-full";
import { SERVICES } from "@/lib/library-services";
import { FITS, type Mat, type Mats, type Surface } from "@/lib/materials";
import * as design from "@/lib/room-service";
import { roomSchema } from "@/lib/room-schema";
import type { Actor } from "@/lib/procurement-service";
import { SEGMENTS, levelFor, segmentOf } from "@/lib/segments";
import { SHAPES } from "@/lib/shapes";
import * as studio from "@/lib/studio-service";

const tag = `selling-${Date.now()}`;
const made = { studios: [] as string[], users: [] as string[] };
async function makeStudio() {
  const [s] = await db.insert(studios).values({ name: tag }).returning();
  made.studios.push(s.id);
  await db.insert(studioSettings).values({ studioId: s.id });
  const actor = async (role: "owner" | "salesperson"): Promise<Actor> => {
    const [u] = await db.insert(users).values({ email: `${tag}-${s.id}-${role}@example.test`, name: role, passwordHash: "x" }).returning();
    made.users.push(u.id);
    await db.insert(memberships).values({ userId: u.id, studioId: s.id, role });
    return { studioId: s.id, userId: u.id, name: role, role };
  };
  return { id: s.id, actors: { owner: await actor("owner"), salesperson: await actor("salesperson") } };
}
type Studio = Awaited<ReturnType<typeof makeStudio>>;
const rejects = (work: () => Promise<unknown>, words: RegExp) => assert.rejects(work, words);
const all = [...libraryProducts(40)];
const input = libraryMaterials();
const mats: Mat[] = input.map((m) => ({ ...m, id: `${m.vendor}/${m.code}`, left: null }));

it("has a library of over 25,000 Gulf products with no two alike", () => {
  assert.ok(all.length > 25_000, String(all.length));
  assert.equal(new Set(all.map((p) => p.code)).size, all.length);
  assert.equal(new Set(all.map((p) => p.name)).size, all.length);
  for (const p of all) {
    assert.ok(p.costFils > 0 && p.priceFils > p.costFils, `${p.code} ${p.costFils} ${p.priceFils}`);
    assert.ok(!p.shape || p.shape in SHAPES, p.shape!);
    assert.ok(p.labour ? !p.showcase : departmentOf(p.category!) !== "Your own", p.category!);
  }
  const cheap = all.filter((p) => p.costFils < 500);
  assert.ok(cheap.length > 40 && cheap.every((p) => p.priceFils < p.costFils * 1.6 + 25), "a screw isn't rounded up to five dirhams");
});

it("has a service for every letter", () => {
  const names = SERVICES.flatMap(([, , list]) => list.map(([n]) => n));
  assert.equal(new Set(names).size, names.length);
  for (const l of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") assert.ok(names.some((n) => n.startsWith(l)), l);
});

it("has finishes for every surface at every level, tied to a product with the same code", () => {
  const codes = new Set(all.map((p) => p.code));
  assert.ok(input.length > 1_000);
  assert.ok(mats.filter((m) => codes.has(m.code)).length > 950);
  for (const s of Object.keys(FITS) as Surface[]) assert.deepEqual([...new Set(levelsOf(mats, s).values())].sort(), ["budget", "mid", "premium"], s);
});

it("knows every kind of customer, and only offers them what exists", () => {
  const cats = new Set(all.map((p) => p.category));
  const names = new Set(all.map((p) => p.name));
  for (const [k, s] of Object.entries(SEGMENTS)) {
    for (const c of s.categories) assert.ok(cats.has(c), `${k}: ${c}`);
    for (const c of s.services) assert.ok(names.has(c), `${k}: ${c}`);
    for (const r of s.rooms) assert.ok(r in SCENES);
  }
  const job = { segment: null, projectType: "villa" as const, budgetMinAed: null, budgetMaxAed: 1_400_000, areaSqft: 6_200 };
  assert.deepEqual([segmentOf(job), levelFor(job)], ["luxury_villa", "mid"], "a villa owner whose money is spread over a big house buys mid-range");
  assert.equal(segmentOf({ ...job, segment: "rental" }), "rental", "what the team chose wins");
  assert.equal(levelFor({ ...job, areaSqft: null }), "premium");
});

// Against the database ----------------------------------------------------------------

let a: Studio;
let b: Studio;
let own: { id: string; priceFils: number };
before(async () => {
  a = await makeStudio();
  b = await makeStudio();
  own = { id: await studio.saveProduct(a.actors.owner, null, { ...starterProducts(40).find((p) => p.code === "SOF-3-2200")!, name: "Our own sofa", priceFils: 777_700 }), priceFils: 777_700 };
  await design.importLibraryMaterials(a.actors.owner, input);
  // Furniture is enough here; the big insert is timed by the demo.
  await studio.importLibrary(a.actors.owner, starterProducts(40));
});
after(async () => {
  await db.delete(studios).where(inArray(studios.id, made.studios));
  await db.delete(users).where(inArray(users.id, made.users));
  await db.$client.end();
});

const RATES = DEFAULT_RATES;
async function scene(key: SceneKey) {
  const list = await design.listMaterials(a.id);
  const items = await db.select().from(products).where(eq(products.studioId, a.id));
  const data = design.buildScene(key, list, items);
  const m: Mats = Object.fromEntries(list.map((x) => [x.id, x]));
  const alts = await design.standIns(a.id, data.items.flatMap((i) => i.productId ?? []), true);
  const prices = Object.fromEntries(items.map((p) => [p.id, p]));
  const price = (d: RoomData) => priceRoom(d, m, RATES, prices).priceFils;
  return { data, list, m, alts, price, find: finisher(list) };
}

it("adding the library keeps the studio's own names and prices, and can be repeated", async () => {
  const [p] = await db.select().from(products).where(eq(products.id, own.id));
  assert.deepEqual([p.name, p.priceFils], ["Our own sofa", 777_700]);
  assert.equal(await studio.importLibrary(a.actors.owner, starterProducts(40).slice(0, 30)), 0);
  await rejects(() => studio.importLibrary(a.actors.salesperson, starterProducts(40).slice(0, 1)), /role/);
});

it("puts every look on every kind of room, and premium costs more than budget", async () => {
  for (const key of Object.keys(SCENES).filter((k) => k !== "empty") as SceneKey[]) {
    const s = await scene(key);
    const data = { ...s.data, priceFinishes: true };
    for (const k of LOOK_KEYS) {
      const [low, , high] = LEVELS.map((l) => applyLook(data, LOOKS[k], l, s.find));
      assert.ok(low.floor && low.walls && low.ceiling, `${key} ${k}`);
      assert.ok(s.price(low) < s.price(high), `${key} ${k}: ${s.price(low)} ${s.price(high)}`);
      assert.ok(roomSchema.safeParse(high).success);
    }
  }
});

it("prices the ceiling like the floor, and old rooms without one still open", async () => {
  const { data, list, price } = await scene("living");
  const gypsum = list.find((m) => m.name === "Gypsum ceiling, flat")!;
  const { ceiling: _, ...old } = data;
  void _;
  assert.ok(roomSchema.safeParse(old).success);
  const plain = { ...data, priceFinishes: true, ceiling: null };
  const sqm = (data.room.w * data.room.d) / 1e6;
  assert.equal(price({ ...plain, ceiling: gypsum.id }) - price(plain), Math.round(Math.round(sqm * 100) / 100 * Math.round(gypsum.costFils * (1 + RATES.markupPct / 100))));
  assert.equal(surfaceAreas({ ...plain, ceiling: gypsum.id })[gypsum.id], Math.round(sqm * 100) / 100);
});

it("fits a room to a budget by changing as little as it can", async () => {
  const s = await scene("living");
  const rich = furnitureAt(applyLook(s.data, LOOKS.luxe, "premium", s.find), s.alts, "premium");
  const closed: Alts = { ...Object.fromEntries(Object.values(s.alts).flatMap((l) => l.map((x) => [x.id, l]))), ...s.alts };
  const total = s.price(rich);
  const near = fitToBudget(rich, Math.round(total * 0.95), s.m, closed, s.find, s.price);
  assert.ok(near.ok && near.total <= total * 0.95 && near.total === s.price(near.data));
  const changed = near.data.items.filter((i, n) => i.productId !== rich.items[n].productId).length;
  assert.ok(changed >= 1 && changed <= 4, `${changed} changed`);
  assert.equal(near.data.items.length, rich.items.length);
  const never = fitToBudget(rich, 100, s.m, closed, s.find, s.price);
  assert.ok(!never.ok && never.total < total && never.data.items.length === rich.items.length);
  assert.deepEqual(fitToBudget(rich, total, s.m, closed, s.find, s.price).data, rich, "inside the budget already");
  for (const i of never.data.items) assert.ok(i.x >= 0 && i.x <= rich.room.w && i.z >= 0 && i.z <= rich.room.d);
  assert.ok(s.price(sameLookAt(rich, s.m, "budget", s.find)) <= total);
});

it("checks the shelf before promising, and offers what is on it", async () => {
  const s = await scene("living");
  const sofa = s.data.items.find((i) => s.alts[i.productId!]?.length > 2)!;
  const other = s.alts[sofa.productId!].find((x) => x.id !== sofa.productId)!;
  const need = s.data.items.filter((i) => i.productId === sofa.productId).length;
  const state = async () => {
    const now = await design.standIns(a.id, [sofa.productId!], false);
    const stock = Object.fromEntries(Object.values(now).flat().map((x) => [x.id, x.left]));
    return { now, state: availability(s.data, s.m, stock).find((n) => n.key === sofa.productId)!.state };
  };
  assert.equal((await state()).state, "order");
  await studio.moveStock(a.actors.owner, other.id, { kind: "in", quantity: need, leadId: null, note: null });
  const { now } = await state();
  assert.ok(Object.values(now).flat().every((x) => x.costFils === 0), "no costs for sales");
  const next = fromStock(s.data, s.list, now, {});
  assert.ok(next.items.filter((i) => i.productId === other.id).length >= need && !next.items.some((i) => i.productId === sofa.productId));
  await studio.moveStock(a.actors.owner, sofa.productId!, { kind: "in", quantity: need, leadId: null, note: null });
  assert.equal((await state()).state, "stock");
  assert.deepEqual(await design.standIns(b.id, [sofa.productId!], true), {}, "not across studios");
});

it("a finish shows the stock of the product with its code, in square metres", async () => {
  const floor = input.find((m) => m.kind === "floor" && all.find((p) => p.code === m.code)?.unit === "sqm")!;
  await studio.importLibrary(a.actors.owner, [all.find((p) => p.code === floor.code)!]);
  const [p] = await db.select().from(products).where(and(eq(products.studioId, a.id), eq(products.code, floor.code)));
  const left = async () => (await design.listMaterials(a.id)).find((m) => m.code === floor.code)!.left;
  assert.equal(await left(), null, "not kept in stock");
  await studio.moveStock(a.actors.owner, p.id, { kind: "in", quantity: 12.5, leadId: null, note: null });
  assert.equal(await left(), 12.5);
  const { data, m } = await scene("living");
  const id = Object.values(m).find((x) => x.code === floor.code)!.id;
  assert.equal(availability({ ...data, floor: id }, m, {}, surfaceAreas({ ...data, floor: id })).find((n) => n.key === id)!.state, "short");
});

it("offers one standard choice at each price level, and the studio's own choice wins", async () => {
  const [sofas] = await design.standards(a.id, ["Sofas"]);
  assert.deepEqual(sofas.picks.map((p) => p.level).sort(), [...LEVELS].sort());
  const [low, mid, high] = LEVELS.map((l) => sofas.picks.find((p) => p.level === l)!.p.priceFils);
  assert.ok(low < mid && mid < high);
  assert.equal(new Set(sofas.picks.map((p) => p.p.shape)).size, 1, "like is compared with like");
  await studio.setStandard(a.actors.owner, own.id, "budget");
  const ours = (await design.standards(a.id, ["Sofas"]))[0].picks.find((p) => p.level === "budget")!;
  assert.deepEqual([ours.p.id, ours.chosen], [own.id, true]);
  const next = sofas.picks.find((p) => p.level === "mid")!.p.id;
  await studio.setStandard(a.actors.owner, next, "budget");
  assert.equal((await db.select().from(products).where(eq(products.id, own.id)))[0].standard, null, "one per level");
  await rejects(() => studio.setStandard(a.actors.salesperson, own.id, "mid"), /role/);
  await rejects(() => studio.setStandard(b.actors.owner, own.id, "mid"), /not found/);
  assert.deepEqual(await design.standards(b.id, ["Sofas"]), []);
});

it("keeps the client's budget with the team, and finds products by price and stock", async () => {
  const id = await design.createRoom(a.actors.salesperson, { name: "R", leadId: null, scene: "living", look: "gulf", level: "premium" });
  await design.setRoomBudget(a.actors.salesperson, id, 5_000_000);
  const [room] = await db.select().from(rooms).where(eq(rooms.id, id));
  assert.equal(room.budgetFils, 5_000_000);
  assert.ok(!JSON.stringify(await design.roomView(room, false)).includes("5000000"));
  await rejects(() => design.setRoomBudget(b.actors.owner, id, 1), /not found/);
  const { rows } = await design.browseProducts(a.id, { category: "Sofas", minFils: 300_000, maxFils: 900_000, byPrice: true });
  assert.ok(rows.length > 5 && rows.every((r, n) => r.priceFils >= 300_000 && r.priceFils <= 900_000 && (!n || r.priceFils >= rows[n - 1].priceFils)));
  assert.ok((await design.browseProducts(a.id, { stocked: true })).rows.every((r) => r.inStock));
});
