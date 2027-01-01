import assert from "node:assert/strict";
import { it } from "node:test";
import { hasSize, makeOf } from "@/lib/made-to-order";
it("tells what is on a shelf from what is made for the job", () => {
  const is = (want: string, ...names: [string, string?, string?][]) => { for (const [name, trade, spec] of names) assert.equal(makeOf({ name, trade, spec }), want, name); };
  is("ready", ["Lounge chair", "furniture"], ["Porcelain tile 60x60", "stone_tile"], ["Downlight", "lighting"], ["Soft-close hinges", "joinery"], ["MR MDF board 18mm", "joinery"], ["Cushions", "soft_furnishings"], ["Vase, large", "furniture"], ["Wardrobe, flat-pack", "furniture"], ["Wall paint", "painting"]);
  is("custom", ["Reception desk", "furniture"], ["Wardrobes", "joinery"], ["Oak doors", "joinery"], ["Curtains", "soft_furnishings"], ["Glass partition", "glass_metal"], ["Dining table", "furniture", "Bespoke, 3.2 m"], ["Quartz countertop", "stone_tile"]);
  is("work", ["Demolition of partition", "demolition"], ["Tile installation", "stone_tile"], ["Removal of old ceiling", "ceilings"]);
  assert.ok(hasSize({ name: "Desk", spec: "2400 x 600" }) && hasSize({ name: "Desk 2.4 m" }) && !hasSize({ name: "Desk, oak", spec: "2 drawers" }));
});
