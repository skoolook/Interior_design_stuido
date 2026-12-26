import assert from "node:assert/strict";
import { test } from "node:test";
import { guessSegment } from "@/lib/contacts";
import { starterProducts } from "@/lib/library";
import { openings, swingOf } from "@/lib/openings";
import { PLANNER_CODES, SPACE_KEYS, SPACE_OF, briefFor, planSpace, spaceFrom, type Piece } from "@/lib/planner";
import { SEGMENT_KEYS } from "@/lib/segments";
import { SPACE_CODES, STARTERS, joinSets } from "@/lib/space";

const pieces: Piece[] = starterProducts(45).flatMap((p, n) => (SPACE_CODES.includes(p.code!) || PLANNER_CODES.includes(p.code!) ? [{ id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, code: p.code!, name: p.name, shape: p.shape!, w: p.widthMm!, d: p.depthMm!, h: p.heightMm! }] : []));
const joined = (k: (typeof SPACE_KEYS)[number]) => joinSets(STARTERS[k].rows(STARTERS[k].usual), "mid", pieces).data!;

test("windows stay inside their wall, apart from each other, and away from the entrance and the wet rooms", () => {
  for (const d of [...SPACE_KEYS.map(joined), ...SEGMENT_KEYS.map((s) => planSpace(briefFor(s), pieces).data)]) {
    const { windows, entry } = openings(d);
    assert.ok(entry && entry.x > 700 && entry.x < d.room.w - 700);
    assert.ok(windows.length > 0);
    for (const v of windows) {
      const long = v.side === "back" || v.side === "front" ? d.room.w : d.room.d;
      assert.ok(v.from >= 0 && v.to <= long && v.to - v.from >= 500 && v.to - v.from <= 2_600, JSON.stringify(v));
      if (v.side === "front") assert.ok(v.to < entry.x - entry.w / 2 || v.from > entry.x + entry.w / 2, "no window in the entrance");
      for (const o of windows) if (o !== v && o.side === v.side) assert.ok(o.to <= v.from || o.from >= v.to, "windows overlap");
      const wet = d.zones!.find((z) => /bathroom|washroom/.test(z.kind) && (v.side === "back" ? z.z < 100 : v.side === "front" ? z.z + z.d > d.room.d - 100 : false) && (v.from + v.to) / 2 > z.x && (v.from + v.to) / 2 < z.x + z.w);
      assert.equal(wet, undefined);
    }
  }
});

test("the way in is free, and every door opens into its own room", () => {
  for (const k of SPACE_KEYS) {
    const d = joined(k);
    const x = openings(d).entry!.x;
    const inWay = d.items.filter((i) => i.h > 60 && i.y < 1_900 && Math.abs(i.x - x) < 500 && i.z > d.room.d - 900);
    assert.deepEqual(inWay.map((i) => `${k} ${i.label}`), []);
    for (const p of d.partitions!.filter((q) => q.door)) {
      const s = swingOf(d, p);
      const [[x0, z0], [x1, z1]] = p.path;
      const at = [(x0 + x1) / 2 - ((z1 - z0) / 950) * 300 * s, (z0 + z1) / 2 + ((x1 - x0) / 950) * 300 * s];
      assert.ok(d.zones!.some((z) => at[0] > z.x && at[0] < z.x + z.w && at[1] > z.z && at[1] < z.z + z.d) || d.zones!.some((z) => z.kind === "bathroom"), `${k} door opens into the corridor`);
    }
  }
});

test("a hotel room has its own bathroom", () => {
  const d = joined("hotel");
  assert.equal(d.zones!.filter((z) => z.kind === "bathroom").length, STARTERS.hotel.usual);
  assert.equal(d.partitions!.filter((p) => p.door).length, 2 * STARTERS.hotel.usual);
  assert.equal(new Set(d.partitions!.map((p) => p.id)).size, d.partitions!.length);
});

test("nurseries, schools and universities each get the rooms they need", () => {
  assert.deepEqual(["nursery", "school", "university"].map((s) => SPACE_OF[s as "school"]), ["nursery", "school", "college"]);
  const has = (k: "nursery" | "school" | "college") => new Set(joined(k).zones!.map((z) => z.kind));
  for (const [k, need] of [["nursery", ["playroom", "nap", "washrooms", "consult"]], ["school", ["classroom", "lab", "library", "washrooms"]], ["college", ["lecture", "training", "computers", "library"]]] as const) for (const r of need) assert.ok(has(k).has(r), `${k} has ${r}`);
  // At least the square metre for each student that Dubai Municipality asks for in a classroom.
  for (const z of joined("school").zones!.filter((q) => q.kind === "classroom")) assert.ok((z.w * z.d) / 1e6 >= 20);
  assert.deepEqual(["Little Stars Nursery", "Gulf Training Institute", "Palm Private School"].map(guessSegment), ["nursery", "university", "school"]);
});

test("a cabin always has a desk to work at", () => {
  for (const s of SEGMENT_KEYS) {
    const d = planSpace(briefFor(s), pieces).data;
    for (const z of d.zones!.filter((q) => q.kind === "cabin")) assert.ok(d.items.some((i) => i.shape.includes("desk") && i.x > z.x && i.x < z.x + z.w && i.z > z.z && i.z < z.z + z.d), `${s}: ${z.name} ${z.w} x ${z.d}`);
  }
});

test("an address may name the space or the customer", () => {
  assert.deepEqual(["college", "university", "luxury_villa", "constructor", ""].map(spaceFrom), ["college", "college", "home", undefined, undefined]);
});
