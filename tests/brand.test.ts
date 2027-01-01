/** Any colour a studio picks gives a look that can be read. */
import assert from "node:assert/strict";
import { it } from "node:test";
import { FITWISE, PALETTES, brandOf, brandStyle, contrast, mainColour, mix, screenOf } from "@/lib/brand";

it("keeps text readable on any brand colour", () => {
  const some = Array.from({ length: 216 }, (_, n) => `#${[n % 6, Math.floor(n / 6) % 6, Math.floor(n / 36)].map((v) => (v * 51).toString(16).padStart(2, "0")).join("")}`);
  for (const hex of [...some, ...PALETTES.map((p) => p.hex)]) {
    const b = brandOf(hex);
    for (const v of Object.values(b)) assert.match(v, /^#[0-9a-f]{6}$/, hex);
    assert.ok(contrast("#ffffff", b.brand) >= 5.5 && contrast("#ffffff", b.hover) >= 5.5, `button ${hex}`);
    assert.ok(contrast("#c7c7cc", b.deep) >= 7, `dark card ${hex}`);
    assert.ok(contrast("#1c1c1e", b.lit) >= 7.9, `night ${hex}`);
    assert.ok(contrast("#4a4a4d", b.wall) >= 4.5, `wall ${hex} ${contrast("#4a4a4d", b.wall)}`);
  }
});
it("leaves a good colour as it was picked, and never breaks on a bad one", () => {
  for (const p of PALETTES) assert.equal(brandOf(p.hex).brand, p.hex, p.name);
  assert.deepEqual(brandOf("red; } body { display: none"), brandOf(FITWISE));
  assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
  assert.equal((brandStyle("#17658a") as Record<string, string>)["--brand"], "#17658a");
});
it("draws each studio its own screen, the same every time, and nothing a name can break", () => {
  assert.equal(screenOf("Noor Interiors"), screenOf(" noor interiors "));
  assert.ok(new Set(["Noor Interiors", "Palm Fit-out", "Atlas", "Majlis House", "Creek Studio", "Dune", "ديكور النخيل"].map(screenOf)).size >= 4);
  assert.match(screenOf('"); } body { x'), /^url\("data:image\/svg\+xml,[^"]+"\)$/);
});
it("reads the main colour of a logo", () => {
  const px = (...c: [number[], number][]) => new Uint8ClampedArray(c.flatMap(([p, n]) => Array.from({ length: n }, () => p).flat()));
  assert.equal(mainColour(px([[255, 255, 255, 255], 800], [[20, 60, 140, 255], 150], [[200, 40, 40, 255], 50])), "#143c8c");
  assert.equal(mainColour(px([[255, 0, 0, 0], 500], [[0, 0, 0, 255], 500])), null);
  assert.equal(mainColour(new Uint8ClampedArray()), null);
});
