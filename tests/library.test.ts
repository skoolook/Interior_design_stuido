import assert from "node:assert/strict";
import { it } from "node:test";
import { DEFAULT_RATES, cutList, layOut, newUnit, priceRoom, sellingRates, swapMaterial, usedMaterials, type RoomData } from "@/lib/cabinet";
import { SCENE_DATA, starterProducts } from "@/lib/library";
import { STARTER_MATERIALS, alternatives, readMaterials, type Mat, type Mats } from "@/lib/materials";
import { MARKET } from "@/lib/market";
import { SHAPES } from "@/lib/shapes";

const mats: Mat[] = STARTER_MATERIALS.map((m) => ({ ...m, id: `${m.vendor}/${m.code}`, photo: null }));
const byId: Mats = Object.fromEntries(mats.map((m) => [m.id, m]));
const pick = (code: string) => mats.find((m) => m.code === code)!.id;
function kitchen(): RoomData {
  const d: RoomData = { room: { w: 6000, d: 4000, h: 2800 }, floor: pick("F-01"), walls: pick("9010"), priceFinishes: true, carcass: pick("B100"), worktop: pick("Q-02"), sheet: { l: 2800, w: 2070, kerf: 4, trim: 10 }, units: [], items: [] };
  for (const [kind, w, code] of [["base", 600, "L-01"], ["base", 900, "L-01"], ["tall", 600, "V-OAK"], ["wall", 900, "L-02"], ["wardrobe", 1800, "V-OAK"], ["shelves", 1200, "L-02"], ["desk", 1400, "L-01"]] as const)
    d.units.push(newUnit(d, kind, "back", { w, finish: pick(code) }));
  return d;
}

it("has products and materials for every ready-made room", () => {
  const codes = new Set(starterProducts(40).map((p) => p.code));
  for (const [name, s] of Object.entries(SCENE_DATA)) {
    for (const [code] of s.items) assert.ok(codes.has(code), `${name}: ${code}`);
    for (const m of [s.floor, s.walls, s.worktop, ...s.items.map((i) => i[4]), ...(s.units ?? []).map((u) => u[3])]) if (m) assert.ok(mats.some((x) => x.code === m), `${name}: ${m}`);
  }
});

it("can draw every product inside its own size", () => {
  for (const p of starterProducts(40)) {
    if (!p.showcase) continue;
    const shape = SHAPES[p.shape!];
    assert.ok(shape, `${p.code} has the unknown shape ${p.shape}`);
    assert.ok(p.description && p.category, p.code);
    for (const q of shape.build(p.widthMm!, p.heightMm!, p.depthMm!)) assert.ok(q.size.every((n) => n > 0 && Number.isFinite(n)), p.code);
  }
  assert.ok(MARKET.every((m) => m.low < m.high));
});

it("cuts every panel from the sheets without overlap", () => {
  const d = kitchen();
  const need = new Map<string, number>();
  for (const c of cutList(d, byId)) need.set(c.key, (need.get(c.key) ?? 0) + c.qty);
  for (const g of layOut(d, byId)) {
    assert.equal(g.tooBig.length, 0, g.material);
    assert.equal(g.sheets.flat().length, need.get(g.key), g.material);
    for (const s of g.sheets)
      for (const [i, a] of s.entries()) {
        assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.l <= g.sheet.l && a.y + a.w <= g.sheet.w, `${g.material} ${a.name} is off the sheet`);
        for (const b of s.slice(i + 1)) assert.ok(a.x + a.l <= b.x || b.x + b.l <= a.x || a.y + a.w <= b.y || b.y + b.w <= a.y, `${g.material}: ${a.name} over ${b.name}`);
      }
  }
});

it("prices the same for people who may not see costs, and shows them none", () => {
  const d = kitchen();
  const full = priceRoom(d, byId, DEFAULT_RATES, {});
  assert.ok(full.costFils > 0 && full.priceFils > full.costFils);
  assert.equal(full.priceFils, full.lines.reduce((s, l) => s + Math.round(l.priceFils * l.quantity), 0));
  const safe = sellingRates(mats, DEFAULT_RATES);
  const seen = priceRoom(d, Object.fromEntries(safe.mats.map((m) => [m.id, m])), safe.rates, {});
  assert.ok(Math.abs(seen.priceFils - full.priceFils) <= full.lines.length * 500, `${seen.priceFils} and ${full.priceFils}`);
  assert.equal(safe.rates.markupPct, 0);
});

it("offers a replacement for a finish that has run out, and swaps it everywhere", () => {
  const d = kitchen();
  const gone = { ...byId[pick("L-01")], status: "unavailable" as const };
  const [other] = alternatives(gone, mats);
  assert.ok(other && other.id !== gone.id && other.status !== "unavailable");
  const next = swapMaterial(d, gone.id, other.id);
  assert.ok(!usedMaterials(next).has(gone.id) && usedMaterials(next).has(other.id));
});

it("reads a vendor's list and names the rows it can't use", () => {
  const { items, errors } = readMaterials("Vendor,Code,Name,Type,Colour,Cost,Availability,Lead days\nAcme,A1,Oak light,Laminate,#c9a36b,145,Available,\nAcme,A2,Grey,Laminate,#888888,120,Out of stock,\nAcme,,No code,Laminate,#888888,1,,\n");
  assert.deepEqual(items.map((m) => [m.code, m.status, m.costFils]), [["A1", "available", 14_500], ["A2", "unavailable", 12_000]]);
  assert.equal(errors.length, 1);
});
