import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { insideRoom, outline, pathLength, roomArea, roomAround } from "@/lib/cabinet";
import { starterProducts } from "@/lib/library";
import { PLANNER_CODES, SPACES, SPACE_KEYS, briefFor, planArea, planFacts, planSpace, type Brief, type Piece } from "@/lib/planner";
import { roomSchema } from "@/lib/room-schema";
import { SEGMENT_KEYS } from "@/lib/segments";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pieces: Piece[] = starterProducts(45).flatMap((p, n) => (PLANNER_CODES.includes(p.code!) ? [{ id: uuid(n), code: p.code!, name: p.name, shape: p.shape ?? "block", w: p.widthMm ?? 600, d: p.depthMm ?? 600, h: p.heightMm ?? 600 }] : []));
const count = (b: Brief) => Object.values(b.rooms).reduce((s, n) => s + n, 0);

test("the planner only asks for products the library has", () => {
  const written = new Set([...readFileSync("src/lib/planner.ts", "utf8").split("export const PLANNER_CODES")[0].matchAll(/"([A-Z0-9]{3}-[A-Za-z0-9x-]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...written].filter((c) => !PLANNER_CODES.includes(c)), []);
  assert.deepEqual(PLANNER_CODES.filter((c) => !pieces.some((p) => p.code === c)), []);
});

test("areas follow the real shape of the floor", () => {
  const r = { w: 10_000, d: 8_000, h: 3_000 };
  assert.equal(roomArea(r), 80);
  assert.equal(roomAround(r), 36);
  assert.equal(roomArea({ ...r, cut: { side: "left", w: 4_000, d: 3_000, round: false } }), 68);
  assert.ok(Math.abs(roomArea({ ...r, cut: { side: "right", w: 3_000, d: 3_000, round: true } }) - (80 - 9 + (Math.PI * 9) / 4)) < 0.05);
  for (const side of ["left", "right"] as const) for (const round of [true, false]) {
    const room = { ...r, cut: { side, w: 3_000, d: 2_000, round } };
    assert.ok(outline(room).every(([x, z]) => insideRoom(room, x, z)));
    assert.equal(insideRoom(room, side === "left" ? 50 : 9_950, 7_950), false);
  }
});

test("every space, layout, size and shape gives a plan that can be built", () => {
  let plans = 0;
  for (const segment of SEGMENT_KEYS)
    for (const style of Object.keys(SPACES[briefFor(segment).kind].styles))
      for (const area of [null, 45, 260])
        for (const [n, extra] of ([{}, { curved: true, cut: { side: "right", w: 2_400, d: 2_000, round: true }, entrance: "left" }, { cut: { side: "left", w: 2_000, d: 2_200, round: false }, dividers: "glass" }] as Partial<Brief>[]).entries()) {
          const b = { ...briefFor(segment, area, style), ...extra };
          const { data, missing } = planSpace(b, pieces);
          const say = `${segment} ${style} ${area ?? "usual"} ${n}`;
          plans++;
          assert.ok(roomSchema.safeParse(data).success, `${say}: ${JSON.stringify(roomSchema.safeParse(data).error?.issues[0])}`);
          assert.equal(data.zones!.length - 1 + missing.length, count(b), `${say}: every room is planned or reported`);
          if (!area) assert.deepEqual(missing, [], `${say}: the usual rooms fit in the usual size`);
          assert.ok(data.items.length > 3, `${say}: furnished`);
          // Nothing that stands on the floor is outside the walls or in another piece's place.
          const stood = data.items.filter((i) => i.y < 100 && i.h > 50);
          for (const i of stood) assert.ok(insideRoom(data.room, i.x, i.z), `${say}: ${i.label} is outside`);
          for (const [k, i] of stood.entries()) for (const j of stood.slice(k + 1)) assert.ok(Math.hypot(i.x - j.x, i.z - j.z) > 100, `${say}: ${i.label} and ${j.label} are in the same place`);
          // Every closed room has one door, and nothing solid stands in it.
          const doors = data.partitions!.filter((p) => p.door);
          assert.equal(doors.length, data.zones!.length - 1, say);
          for (const p of doors) {
            assert.equal(Math.round(pathLength(p.path)), 900);
            const [x, z] = [(p.path[0][0] + p.path[1][0]) / 2, (p.path[0][1] + p.path[1][1]) / 2];
            for (const i of stood) {
              const side = Math.abs(i.turn % 180) === 90;
              const [w, d] = side ? [i.d, i.w] : [i.w, i.d];
              if (i.turn % 90) continue;
              assert.ok(Math.abs(i.x - x) > w / 2 - 20 || Math.abs(i.z - z) > d / 2 - 20, `${say}: ${i.label} blocks a door`);
            }
          }
        }
  assert.ok(plans > 300);
});

test("a restaurant is furnished as a restaurant, an office as an office", () => {
  for (const kind of SPACE_KEYS) assert.ok(SPACES[kind].styles);
  const shapes = (segment: Parameters<typeof briefFor>[0]) => planSpace(briefFor(segment), pieces).data.items.map((i) => i.shape);
  assert.ok(!shapes("restaurant").some((s) => ["workstation", "exec_desk", "reception", "office_chair"].includes(s)));
  assert.ok(shapes("restaurant").includes("banquette"));
  assert.ok(shapes("corporate").includes("workstation"));
  assert.ok(!shapes("family_home").some((s) => ["workstation", "banquette", "gondola"].includes(s)));
  const f = planFacts(planSpace(briefFor("restaurant", 140), pieces).data);
  assert.ok(f.seats >= 40 && f.perSeat! > 1.2 && f.perSeat! < 3.5, `seats ${f.seats}, ${f.perSeat} sqm each`);
});

test("curved plans have curved walls and more rooms mean more partitions", () => {
  const b = briefFor("small_office");
  const walls = (x: Brief) => planSpace(x, pieces).data.partitions!;
  assert.ok(walls({ ...b, curved: true }).some((p) => p.path.length > 5));
  assert.ok(!walls({ ...b, curved: false }).some((p) => p.path.length > 5));
  assert.ok(walls({ ...b, rooms: { cabin: 4, meeting: 2 } }).length > walls({ ...b, rooms: { cabin: 1 } }).length);
  assert.equal(walls({ ...b, rooms: {} }).length, 0);
});

test("the planner answers fast enough to follow every tap", () => {
  const b = briefFor("clinic");
  const from = performance.now();
  for (let n = 0; n < 5; n++) planSpace({ ...b, w: 24_000, d: 18_000 - n * 100, rooms: { consult: 8, treatment: 4, washroom: 3 } }, pieces);
  assert.ok((performance.now() - from) / 5 < 400, `${(performance.now() - from) / 5} ms`);
});

test("large jobs are planned at a sensible size, with rooms to match", () => {
  assert.deepEqual(planArea("luxury_villa", 577), { sqm: 577 / 3, note: "one of 3 floors" });
  assert.equal(planArea("hotel", 2_000).note, "one guest room");
  assert.equal(planArea("restaurant", 140).note, null);
  assert.ok(briefFor("corporate", 500).rooms.meeting! > briefFor("corporate").rooms.meeting!);
  assert.equal(briefFor("restaurant", 400).rooms.kitchen, 1);
  for (const [segment, sqm] of [["corporate", 501], ["luxury_villa", 577], ["restaurant", 420], ["clinic", 380], ["shop", 14]] as const) {
    const { data } = planSpace(briefFor(segment, sqm), pieces);
    assert.ok(Math.abs(planFacts(data).sqm - planArea(segment, sqm).sqm) < 12, segment);
  }
});
