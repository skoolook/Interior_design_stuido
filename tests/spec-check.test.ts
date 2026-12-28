import assert from "node:assert/strict";
import { it } from "node:test";
import { checkOffer, differsText, otherOffers, readSpec } from "@/lib/spec-check";

const differs = (a: string, b: string) => checkOffer(a, b)?.differs.map((d) => d.point) ?? null;
it("reads sizes however they are written", () => {
  assert.deepEqual(readSpec("Porcelain tile 60x60").size, ["600 x 600 mm"]);
  assert.deepEqual(readSpec("board 1.2 x 2.4 m").size, ["2400 x 1200 mm"]);
  assert.deepEqual(readSpec("2440x1220x18mm"), { size: ["2440 x 1220 mm"], thickness: ["18 mm"] });
  assert.deepEqual(readSpec("18mm MR MDF, white matt"), { thickness: ["18 mm"], material: ["MDF"], finish: ["matt"], colour: ["white"], wet: ["for wet rooms"] });
});
it("speaks up only where both say something, and it isn't the same", () => {
  assert.equal(checkOffer("Porcelain tile 600x600 R10", "ex stock, valid 30 days"), null);
  assert.deepEqual(differs("Porcelain tile 600 x 600 mm matt R10", "60x60 matt, R11"), []);
  assert.deepEqual(differs("Porcelain tile 600x600 matt", "Ceramic 600x600 polished"), ["material", "finish"]);
  assert.deepEqual(differs("Gypsum board 1200x2400 12.5mm", "1220 x 2440 x 12 mm"), ["thickness"]);
  assert.deepEqual(differs("MDF 18mm MR", "MDF 16mm non MR"), ["thickness", "wet"]);
  assert.deepEqual(differs("Door 60 minutes fire rated", "FD30 door"), ["fire"]);
  assert.deepEqual(differs("Door 30 min", "60 min"), []);
  assert.deepEqual(differs("Downlight 12W 3000K IP44", "12W 4000K IP65"), ["light"]);
  assert.deepEqual(differs("Laminate HPL-4501", "laminate HPL-4510"), ["code"]);
  assert.deepEqual(checkOffer("Laminate HPL-4501 matt", "HPL-4501")!.silent, ["finish"]);
  assert.equal(differsText(checkOffer("MDF 18mm", "MDF 16mm")!.differs), "thickness 16 mm instead of 18 mm");
  assert.deepEqual(Object.keys(otherOffers([{ id: "a", name: "MDF", spec: "18mm" }, { id: "b", name: "Ply", spec: null }], [{ rfqItemId: "a", note: "16 mm" }, { rfqItemId: "b", note: null }])), ["a"]);
});
