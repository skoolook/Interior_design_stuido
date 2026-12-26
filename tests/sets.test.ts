import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { starterProducts } from "@/lib/library";
import { LEVELS } from "@/lib/levels";
import { seatsOf, type Piece } from "@/lib/planner";
import { roomSchema } from "@/lib/room-schema";
import { SETS, SET_CODES, SET_KEYS, addToRoom, choice, counted, setInfo, setRoom } from "@/lib/sets";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const pieces: Piece[] = starterProducts(45).flatMap((p, n) => (SET_CODES.includes(p.code!) ? [{ id: uuid(n), code: p.code!, name: p.name, shape: p.shape!, w: p.widthMm!, d: p.depthMm!, h: p.heightMm! }] : []));

test("every code in the sets is listed and in the library", () => {
  const written = new Set([...readFileSync("src/lib/sets.ts", "utf8").split("export const SET_CODES")[0].matchAll(/"([A-Z0-9]{3}-[A-Za-z0-9-]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...written].filter((c) => !SET_CODES.includes(c)), []);
  assert.deepEqual(SET_CODES.filter((c) => !pieces.some((p) => p.code === c)), []);
});

const LOW = new Set(["rug"]);
/** Solid pieces that stand on the floor must not run through each other, except chairs pushed under a table. */
function clashes(key: string, d: ReturnType<typeof setRoom>["data"]) {
  const solid = d.items.filter((i) => i.y < 100 && !LOW.has(i.shape) && i.h > 60 && i.shape !== "parasol");
  const box = (i: (typeof solid)[number]) => { const a = (i.turn * Math.PI) / 180; const p = (Math.abs(i.w * Math.cos(a)) + Math.abs(i.d * Math.sin(a))) / 2, q = (Math.abs(i.d * Math.cos(a)) + Math.abs(i.w * Math.sin(a))) / 2; return [i.x - p, i.x + p, i.z - q, i.z + q]; };
  const seat = (s: string) => ["chair", "tub_chair", "office_chair", "stool", "armchair", "salon_chair", "pouf"].includes(s);
  const out: string[] = [];
  for (let a = 0; a < solid.length; a++) for (let b = a + 1; b < solid.length; b++) {
    const [p, q] = [solid[a], solid[b]];
    const under = ["drawers"].includes(p.shape) || ["drawers"].includes(q.shape);
    const [x0, x1, z0, z1] = box(p), [u0, u1, v0, v1] = box(q);
    const [ox, oz] = [Math.min(x1, u1) - Math.max(x0, u0), Math.min(z1, v1) - Math.max(z0, v0)];
    const pair = [p.shape, q.shape];
    // Seats around a round table stand on its edge, and a coffee table stands inside the corner of a sofa.
    if (pair.includes("round_table") && pair.some(seat)) continue;
    if (pair.some((x) => x === "corner_sofa" || x === "u_sofa") && pair.some((x) => /coffee|table/.test(x))) continue;
    const allowed = under ? 700 : seat(p.shape) !== seat(q.shape) ? 330 : p.turn % 90 || q.turn % 90 ? 330 : 65;
    if (ox > allowed && oz > allowed) out.push(`${key}: ${p.label} and ${q.label} (${Math.round(ox)} x ${Math.round(oz)})`);
  }
  return out;
}

test("every set, type, level and number gives a valid room without furniture running into furniture", () => {
  const bad: string[] = [];
  for (const key of SET_KEYS) {
    const s = setInfo(key);
    for (const type of Object.keys(s.types)) for (const level of LEVELS) for (const size of ["min", "usual", "max"] as const) {
      const c = choice(key, { type, level, n: Object.fromEntries(Object.entries(s.asks).map(([k, a]) => [k, a[size]])) });
      const { data, size: need } = setRoom(c, pieces);
      const name = `${key}/${type}/${level}/${size}`;
      if (!data.items.length) bad.push(`${name}: empty`);
      const ok = roomSchema.safeParse(data);
      if (!ok.success) bad.push(`${name}: ${ok.error.issues[0].path.join(".")} ${ok.error.issues[0].message}`);
      if (need.w > data.room.w || need.d > data.room.d) bad.push(`${name}: ${need.w} x ${need.d} is larger than its room`);
      bad.push(...clashes(name, data));
    }
  }
  assert.deepEqual([...new Set(bad)].slice(0, 40), []);
});

test("the number of people asked for is the number of seats", () => {
  const seats = (key: keyof typeof SETS, type: string, n: Record<string, number>) => setRoom(choice(key, { type, n }), pieces).data.items.filter((i) => ["chair", "tub_chair", "office_chair", "stool", "armchair"].includes(i.shape)).length;
  const bad: string[] = [];
  const check = (name: string, got: number, want: number) => got !== want && bad.push(`${name}: ${got}, not ${want}`);
  for (const type of Object.keys(SETS.meeting.types)) for (let n = 2; n <= 20; n++) check(`meeting ${type} ${n}`, seats("meeting", type, { people: n }), n);
  for (const type of Object.keys(SETS.desks.types)) for (let n = 1; n <= 60; n++) check(`desks ${type} ${n}`, seats("desks", type, { people: n }), n);
  for (const type of Object.keys(SETS.family.types)) for (let n = 2; n <= 12; n++) check(`dining room ${type} ${n}`, seats("family", type, { people: n }), n);
  for (const type of Object.keys(SETS.training.types)) for (let n = 4; n <= 48; n += 3) check(`training ${type} ${n}`, seats("training", type, { people: n }), n + 1);
  for (let n = 0; n <= 24; n++) check(`pantry ${n}`, seats("pantry", "tables", { seats: n }), n);
  for (let n = 1; n <= 12; n++) check(`waiting tubs ${n}`, seats("waiting", "tubs", { seats: Math.max(2, n) }), Math.max(2, n));
  for (let n = 4; n <= 30; n++) { const got = setRoom(choice("majlis", { n: { people: n } }), pieces).data.items.filter((i) => i.shape === "majlis").reduce((s, i) => s + seatsOf(i), 0); if (got < n || got > n + 8) bad.push(`majlis ${n}: ${got}`); }
  assert.deepEqual(bad.slice(0, 30), []);
});

test("a wall or partition is about as long as asked", () => {
  for (const key of ["partition", "storage", "display", "wardrobe"] as const) for (const type of Object.keys(SETS[key].types)) for (let n = 4; n <= SETS[key].asks.metres.max; n++) {
    const { size } = setRoom(choice(key, { type, n: { metres: n, mirror: 0 } }), pieces);
    assert.ok(size.w <= n * 1_000 + 60 && size.w > n * 1_000 - 2_400, `${key} ${type} ${n} m: ${size.w}`);
  }
});

test("answers outside the limits are brought back, and pieces are counted", () => {
  const c = choice("meeting", { type: "nope", n: { people: 500, screen: NaN } });
  assert.equal(c.type, "straight");
  assert.equal(c.n.people, 20);
  assert.equal(c.n.screen, 1);
  const { data } = setRoom(choice("meeting", { n: { people: 8 } }), pieces);
  assert.equal(counted(data).reduce((s, l) => s + l.many, 0), data.items.length);
});

test("a set joins a room on free floor", () => {
  const room = setRoom(choice("desks", { n: { people: 4 } }), pieces).data;
  const big = { ...room, room: { ...room.room, w: 14_000, d: 10_000 } };
  const set = setRoom(choice("meeting", { n: { people: 6 } }), pieces).data;
  const r = addToRoom(big, set);
  assert.ok(r.fits);
  assert.equal(r.data.items.length, big.items.length + set.items.length);
  assert.ok(roomSchema.safeParse(r.data).success);
  assert.deepEqual(clashes("joined", r.data), []);
  assert.equal(addToRoom(room, set).fits, false);
});
