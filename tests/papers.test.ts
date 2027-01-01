import assert from "node:assert/strict";
import { it } from "node:test";
import { bestFirst, missingPapers, papersFor, priceNow, sameCode, wordOn, type Offer } from "@/lib/papers";
import { sayAboutList } from "@/lib/supply";

const now = new Date("2026-06-20T08:00:00Z"), ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
it("knows what can be promised to a client", () => {
  const base = { onShelf: 0, needed: 4, status: "available" as const, quantity: null, at: ago(3) };
  assert.equal(wordOn(base, now), "sure");
  assert.equal(wordOn({ ...base, at: ago(15) }, now), "ask", "an old answer is a question again");
  assert.equal(wordOn({ ...base, at: null }, now), "ask");
  assert.equal(wordOn({ ...base, quantity: 3 }, now), "ask", "too few");
  assert.equal(wordOn({ ...base, quantity: 3, onShelf: 1 }, now), "sure", "theirs and ours together");
  assert.equal(wordOn({ ...base, status: "order" }, now), "order");
  assert.equal(wordOn({ ...base, status: "unavailable", at: ago(90) }, now), "gone", "gone stays gone until they say otherwise");
  assert.equal(wordOn({ ...base, status: "unavailable", onShelf: 4 }, now), "shelf");
});

it("names the papers that go with a product", () => {
  const p = (name: string, trade = "other", category: string | null = null, spec: string | null = null) => papersFor({ name, trade, category, spec });
  assert.deepEqual(p("Installation", "other"), ["data_sheet"]);
  assert.deepEqual(papersFor({ name: "Fitting", trade: "other", category: null, spec: null, labour: true }), []);
  assert.ok(p("Steel hollow section, 40 × 40").includes("mill_certificate"));
  assert.ok(p("Fire rated door FD60").includes("fire_certificate"));
  assert.ok(p("Fan coil unit", "mep").includes("conformity"));
  assert.ok(p("Porcelain tile 60 × 60", "stone_tile").includes("test_report"));
  assert.ok(!p("Bin, 12 L").includes("mill_certificate"));
  assert.deepEqual(missingPapers(["data_sheet", "fire_certificate"], [{ kind: "data_sheet", expiresOn: null }, { kind: "fire_certificate", expiresOn: "2026-06-01" }], "2026-06-20"), ["fire_certificate"], "a certificate that ran out is missing");
});

it("compares the code on the box with the one ordered", () => {
  for (const box of ["HPL-4501", "hpl 4501", "HPL4501", "Ref: HPL-4501", "REF HPL 4501 / 10 PCS"]) assert.ok(sameCode("HPL-4501", box), box);
  for (const box of ["HPL-4502", "HPL-45012", "", "4501", "XHPL-4501"]) assert.ok(!sameCode("HPL-4501", box), box);
  assert.ok(!sameCode("", "HPL"));
  assert.ok(!sameCode("A.B(C", "AxB[C"), "signs in a code are only signs");
});

it("puts the best price that can really be had first", () => {
  const o = (id: string, fils: number, word: Offer["word"], score: number | null = null): Offer => ({ id, name: id, supplier: id, fils, word, held: false, score, days: null });
  assert.deepEqual(bestFirst([o("gone", 10, "gone"), o("old", 20, "ask"), o("order", 25, "order"), o("dear", 40, "sure"), o("cheap", 30, "sure")]).map((x) => x.id), ["cheap", "dear", "order", "old", "gone"]);
  assert.deepEqual(bestFirst([o("a", 1000, "sure", 40), o("b", 1020, "sure", 90), o("c", 1100, "sure", 99)]).map((x) => x.id), ["b", "a", "c"], "nearly the same price: the better supplier");
  assert.equal(priceNow({ supplierPriceFils: 100, offerFils: 80, offerUntil: "2026-06-20" }, "2026-06-20"), 80);
  assert.equal(priceNow({ supplierPriceFils: 100, offerFils: 80, offerUntil: "2026-06-19" }, "2026-06-20"), 100);
});

it("asks about a whole list twice and never by phone", () => {
  const w = { supplierId: "s", kind: "list" as const, since: "0" };
  const first = sayAboutList(w, "2026-06-20")!;
  assert.ok(first);
  let said = new Map<string, { n: number; on: string }>(), on = "2026-06-20", many = 0;
  for (let d = 0; d < 60; d++) {
    on = new Date(Date.parse("2026-06-20") + d * 86_400_000).toISOString().slice(0, 10);
    const s = sayAboutList(w, on, said);
    if (!s) continue;
    many++;
    said = new Map([...said, [s.key.slice(0, s.key.lastIndexOf(":")), { n: s.n, on }]]);
  }
  assert.equal(many, 2);
});
