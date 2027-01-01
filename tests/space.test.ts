import assert from "node:assert/strict";
import { test } from "node:test";
import { starterProducts } from "@/lib/library";
import { SPACE_KEYS, type Piece } from "@/lib/planner";
import { roomSchema } from "@/lib/room-schema";
import { SET_KEYS } from "@/lib/sets";
import { SPACE_CODES, STARTERS, freeName, joinSets, spaceRow } from "@/lib/space";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pieces: Piece[] = starterProducts(45).flatMap((p, n) => (SPACE_CODES.includes(p.code!) ? [{ id: uuid(n), code: p.code!, name: p.name, shape: p.shape!, w: p.widthMm!, d: p.depthMm!, h: p.heightMm! }] : []));

test("the walls and doors are in the library", () => {
  assert.deepEqual(SPACE_CODES.filter((c) => !pieces.some((p) => p.code === c)), []);
});

test("every start, at any size, gives areas that keep out of each other and inside the room", () => {
  for (const k of SPACE_KEYS) {
    const s = STARTERS[k];
    for (const n of new Set([s.min, s.usual, Math.round((s.usual + s.max) / 2), s.max])) {
      const j = joinSets(s.rows(n), "mid", pieces);
      if (!j.data) { assert.match(j.why!, /quotation still works/, `${k} ${n}`); continue; }
      const at = `${k} ${n}`;
      assert.ok(roomSchema.safeParse(j.data).success, `${at} ${roomSchema.safeParse(j.data).error?.message}`);
      const { w, d } = j.data.room;
      const z = j.data.zones!;
      for (const a of z) assert.ok(a.x >= 0 && a.z >= 0 && a.x + a.w <= w + 1 && a.z + a.d <= d + 1, `${at} ${a.name} is outside`);
      z.forEach((a, i) => z.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.z + a.d <= b.z || b.z + b.d <= a.z, `${at} ${a.name} on ${b.name}`)));
      for (const i of j.data.items) assert.ok(i.x > 0 && i.x < w && i.z > 0 && i.z < d, `${at} ${i.label} outside`);
      assert.equal(new Set(z.map((a) => a.name)).size, z.length, `${at} names repeat`);
      assert.equal(new Set(j.data.items.map((i) => i.id)).size, j.data.items.length);
    }
    assert.ok(joinSets(s.rows(s.usual), "mid", pieces).data, `${k} is drawn at its usual size`);
  }
});

test("the floor is used well", () => {
  const sqm = (rows: ReturnType<typeof spaceRow>[]) => { const { needs } = joinSets(rows, "mid", pieces); return (needs!.w * needs!.d) / 1e6; };
  assert.ok(sqm(STARTERS.office.rows(20)) / 20 < 13, `${sqm(STARTERS.office.rows(20))} m² for an office of 20`);
  for (const k of SPACE_KEYS) {
    const { data } = joinSets(STARTERS[k].rows(STARTERS[k].usual), "mid", pieces);
    const used = data!.zones!.reduce((sum, z) => sum + z.w * z.d, 0) / (data!.room.w * data!.room.d);
    assert.ok(used > 0.6, `${k} uses ${used.toFixed(2)} of its floor`);
  }
});

test("a closed room has one door, and no furniture stands in it", () => {
  const { data } = joinSets(SET_KEYS.map((k) => ({ ...spaceRow(k), walls: true })).slice(0, 12), "mid", pieces);
  assert.equal(data!.partitions!.filter((p) => p.door).length, 12);
  for (const p of data!.partitions!.filter((x) => x.door)) {
    const [[x0, z], [x1]] = p.path;
    const inWay = data!.items.filter((i) => i.y < 1_900 && i.h > 30 && i.x + Math.min(i.w, i.d) / 2 > x0 && i.x - Math.min(i.w, i.d) / 2 < x1 && Math.abs(i.z - z) < 600);
    assert.deepEqual(inWay.map((i) => i.label), []);
  }
});

test("it says whether the client's space is big enough, and uses that space when it is", () => {
  const rows = STARTERS.office.rows(12);
  const big = joinSets(rows, "mid", pieces, { w: 20_000, d: 20_000 });
  assert.equal(big.fits, true);
  assert.deepEqual([big.data!.room.w, big.data!.room.d], [20_000, 20_000]);
  const small = joinSets(rows, "mid", pieces, { w: 5_000, d: 5_000 });
  assert.equal(small.fits, false);
  assert.ok(small.data!.room.w > 5_000);
  const own = joinSets(rows, "mid", pieces);
  assert.equal(joinSets(rows, "mid", pieces, own.needs!).fits, true, "it fits in what it says it needs");
});

test("names stay apart", () => {
  assert.equal(freeName("Meeting room", []), "Meeting room");
  assert.equal(freeName("Meeting room", ["meeting room", "Meeting room (2)"]), "Meeting room (3)");
});
