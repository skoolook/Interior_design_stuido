/**
 * How ready-made furniture is drawn: a few boxes, cylinders and balls for each
 * shape, scaled to the product's real size. The catalogue pictures and the 3D
 * room both use these. x runs right, y up, z towards you; sizes in mm.
 */
import type { Surface } from "./materials";

/** main takes the chosen finish. Cushions, second (throws, accents) and legs follow it until they get their own. */
export type Slot = "main" | "cushion" | "second" | "dark" | "metal" | "white" | "glass" | "green" | "light" | "screen" | "wood";
export type Prim = { t: "box" | "cyl" | "ball"; at: [number, number, number]; size: [number, number, number]; slot: Slot; round?: number };
export type Shape = { label: string; takes: Surface | null; colour: string; hang?: "ceiling" | "wall"; build: (w: number, h: number, d: number) => Prim[] };

const box = (x: number, y: number, z: number, w: number, h: number, d: number, slot: Slot = "main", round = 0): Prim => ({ t: "box", at: [x, y, z], size: [w, h, d], slot, round });
const cyl = (x: number, y: number, z: number, w: number, h: number, d: number, slot: Slot = "main"): Prim => ({ t: "cyl", at: [x, y, z], size: [w, h, d], slot });
const ball = (x: number, y: number, z: number, w: number, h: number, d: number, slot: Slot = "main"): Prim => ({ t: "ball", at: [x, y, z], size: [w, h, d], slot });
const legs = (w: number, d: number, h: number, t: number, slot: Slot = "dark", inset = 0): Prim[] =>
  [[inset, inset], [w - t - inset, inset], [inset, d - t - inset], [w - t - inset, d - t - inset]].map(([x, z]) => box(x, 0, z, t, h, t, slot));
const each = (n: number, f: (i: number) => Prim | Prim[]) => Array.from({ length: Math.max(0, n) }, (_, i) => f(i)).flat();
const G = 6;

/** A cabinet front split into doors, with a handle on each. */
const doors = (x: number, y: number, z: number, w: number, h: number, n: number): Prim[] =>
  each(n, (i) => [box(x + (w / n) * i + G / 2, y + G / 2, z, w / n - G, h - G, 18), box(x + (w / n) * (i + (i % 2 ? 0 : 1)) + (i % 2 ? 30 : -42), y + h * 0.42, z + 18, 12, Math.min(180, h * 0.25), 22, "metal")]);
const drawers = (x: number, y: number, z: number, w: number, h: number, cols: number, rows: number): Prim[] =>
  each(cols * rows, (i) => {
    const [c, r] = [i % cols, Math.floor(i / cols)];
    const [cw, rh] = [w / cols, h / rows];
    return [box(x + cw * c + G / 2, y + rh * r + G / 2, z, cw - G, rh - G, 18), box(x + cw * (c + 0.5) - 70, y + rh * (r + 1) - 34, z + 18, 140, 12, 22, "metal")];
  });

const sofa = (w: number, h: number, d: number, seats: number): Prim[] => {
  const arm = Math.min(200, w * 0.14);
  const back = d * 0.24;
  const seat = h * 0.52;
  const cw = (w - 2 * arm) / seats;
  return [
    ...legs(w, d, 70, 40, "dark", 50), box(0, 70, 0, w, seat - 180, d, "main", 40), box(0, 70, 0, w, h - 110, back, "main", 60), box(0, 70, 0, arm, h * 0.72 - 70, d, "main", 60), box(w - arm, 70, 0, arm, h * 0.72 - 70, d, "main", 60),
    ...each(seats, (i) => [box(arm + cw * i + 4, seat - 110, back, cw - 8, 130, d - back + 10, "cushion", 45), box(arm + cw * i + 10, seat + 20, back - 40, cw - 20, h - seat - 20, 170, "cushion", 70)]),
    // Scatter cushions at the ends of anything wide enough for them.
    ...(seats > 1 ? each(2, (i) => box(i ? w - arm - 400 : arm + 30, seat + 20, back + 95, 370, Math.min(330, h * 0.42), 120, "second", 55)) : []),
  ];
};
const chair = (w: number, h: number, d: number, seat = 460): Prim[] => [
  ...legs(w, d, seat - 60, 34, "dark", 14), box(0, seat - 70, 0, w, 80, d, "cushion", 30), box(20, seat + 40, 0, w - 40, h - seat - 40, 60, "main", 28),
];
const table = (w: number, h: number, d: number): Prim[] => [...legs(w, d, h - 36, 70, "dark", 50), box(0, h - 36, 0, w, 36, d, "main", 6)];
const round = (w: number, h: number, d: number): Prim[] => [cyl(w * 0.24, 0, d * 0.24, w * 0.52, 24, d * 0.52, "dark"), cyl(w / 2 - 50, 24, d / 2 - 50, 100, h - 60, 100, "dark"), cyl(0, h - 36, 0, w, 36, d)];
const bookcase = (w: number, h: number, d: number): Prim[] => {
  const n = Math.max(2, Math.round(h / 370));
  const b = Math.max(1, Math.round(w / 700));
  return [
    box(0, 0, 0, w, h, 12, "main"), box(0, 0, 12, 22, h, d - 12), box(w - 22, 0, 12, 22, h, d - 12),
    ...each(b - 1, (i) => box((w / b) * (i + 1) - 9, 0, 12, 18, h, d - 12)), ...each(n + 1, (i) => box(22, Math.min(h - 22, (h / n) * i), 12, w - 44, 22, d - 12)),
    ...each(n * b, (i) => (i % 3 === 1 ? [] : box((w / b) * (i % b) + 60, (h / n) * Math.floor(i / b) + 22, 40, (w / b) * (0.25 + (i % 4) * 0.1), (h / n) * 0.62, d * 0.6, i % 2 ? "white" : "dark"))),
  ];
};
const leafBall = (w: number, h: number, d: number): Prim[] => [cyl(w * 0.22, 0, d * 0.22, w * 0.56, h * 0.28, d * 0.56), cyl(w / 2 - 18, h * 0.26, d / 2 - 18, 36, h * 0.3, 36, "wood"), ball(w * 0.05, h * 0.42, d * 0.05, w * 0.7, h * 0.42, d * 0.7, "green"), ball(w * 0.3, h * 0.55, d * 0.25, w * 0.68, h * 0.45, d * 0.68, "green"), ball(w * 0.15, h * 0.62, d * 0.3, w * 0.6, h * 0.36, d * 0.6, "green")];

const s = (label: string, takes: Surface | null, colour: string, build: Shape["build"], hang?: Shape["hang"]): Shape => ({ label, takes, colour, build, hang });
export const SHAPES: Record<string, Shape> = {
  sofa: s("Sofa", "soft", "#b9b2a6", (w, h, d) => sofa(w, h, d, Math.max(1, Math.round((w - 300) / 750)))),
  corner_sofa: s("Corner sofa", "soft", "#b9b2a6", (w, h, d) => {
    const depth = Math.min(950, d * 0.5);
    return [...sofa(w, h, depth, Math.max(2, Math.round((w - 300) / 800))), box(0, 70, depth - 60, Math.min(980, w * 0.4), h * 0.52 - 50, d - depth + 60, "main", 50)];
  }),
  armchair: s("Armchair", "soft", "#b9b2a6", (w, h, d) => sofa(w, h, d, 1)),
  tub_chair: s("Tub chair", "soft", "#a98f78", (w, h, d) => [cyl(w * 0.2, 0, d * 0.2, w * 0.6, 50, d * 0.6, "dark"), cyl(0, 50, 0, w, h * 0.5, d), box(0, h * 0.4, 0, w, h * 0.6, d * 0.28, "main", 60), box(0, h * 0.4, 0, w * 0.17, h * 0.38, d * 0.85, "main", 50), box(w * 0.83, h * 0.4, 0, w * 0.17, h * 0.38, d * 0.85, "main", 50)]),
  majlis: s("Majlis seating", "soft", "#7a2c36", (w, h, d) => {
    const n = Math.max(1, Math.round(w / 800));
    return [box(0, 0, 0, w, 90, d, "wood"), box(0, 90, 0, w, h * 0.42 - 90, d, "main", 45), ...each(n, (i) => box((w / n) * i + 8, h * 0.42, 0, w / n - 16, h * 0.58, d * 0.28, "cushion", 50)), ...each(n + 1, (i) => box(Math.min(w - 170, Math.max(0, (w / n) * i - 85)), h * 0.42, d * 0.28, 170, h * 0.26, d * 0.62, "metal", 40))];
  }),
  pouf: s("Pouf", "soft", "#b48f6e", (w, h, d) => [cyl(0, 20, 0, w, h - 20, d), cyl(w * 0.1, 0, d * 0.1, w * 0.8, 20, d * 0.8, "dark")]),
  bench: s("Bench", "soft", "#a89f90", (w, h, d) => [...legs(w, d, h - 100, 40, "dark", 40), box(0, h - 100, 0, w, 100, d, "main", 35)]),
  banquette: s("Banquette", "soft", "#5f7a6d", (w, h, d) => {
    const n = Math.max(2, Math.round(w / 180));
    // A deep one is two benches back to back.
    if (d > 1_000) return [box(0, 0, 40, w, 100, d - 80, "dark"), box(0, 100, 0, w, 240, d, "main"), ...each(2, (k) => box(0, 340, k * (d / 2 + 90), w, 120, d / 2 - 90, "main", 40)), ...each(n, (i) => box((w / n) * i + 2, 340, d / 2 - 90, w / n - 4, h - 340, 180, "main", 30))];
    return [box(0, 0, 0, w, 100, d - 40, "dark"), box(0, 100, 0, w, 240, d, "main"), box(0, 340, d * 0.25, w, 120, d * 0.75, "main", 40), ...each(n, (i) => box((w / n) * i + 2, 340, 0, w / n - 4, h - 340, d * 0.25, "main", 30))];
  }),
  chair: s("Chair", "soft", "#b0a290", (w, h, d) => chair(w, h, d)),
  stool: s("Bar stool", "soft", "#8d6a4b", (w, h, d) => [...legs(w, d, h - 270, 26, "metal", 10), box(20, 250, 20, w - 40, 20, 20, "metal"), box(20, 250, d - 40, w - 40, 20, 20, "metal"), box(0, h - 280, 0, w, 70, d, "main", 30), box(20, h - 210, 0, w - 40, 210, 40, "main", 20)]),
  office_chair: s("Office chair", "soft", "#3a3b3e", (w, h, d) => [
    ...each(2, (i) => (i ? box(w * 0.08, 50, d / 2 - 25, w * 0.84, 35, 50, "dark") : box(w / 2 - 25, 50, d * 0.08, 50, 35, d * 0.84, "dark"))), ...each(4, (i) => ball([w * 0.05, w * 0.88, w / 2 - 25, w / 2 - 25][i], 0, [d / 2 - 25, d / 2 - 25, d * 0.05, d * 0.88][i], 50, 50, 50, "dark")),
    cyl(w / 2 - 28, 80, d / 2 - 28, 56, 340, 56, "metal"), box(w * 0.12, 420, d * 0.14, w * 0.76, 85, d * 0.74, "main", 38), box(w * 0.15, 560, d * 0.06, w * 0.7, h - 560, 65, "main", 30), box(w * 0.46, 440, d * 0.04, w * 0.08, 160, 40, "dark"),
    box(w * 0.02, 640, d * 0.3, 60, 30, d * 0.4, "dark", 12), box(w * 0.98 - 60, 640, d * 0.3, 60, 30, d * 0.4, "dark", 12), box(w * 0.03 + 10, 440, d * 0.45, 30, 200, 50, "dark"), box(w * 0.97 - 40, 440, d * 0.45, 30, 200, 50, "dark"),
  ]),
  table: s("Table", "wood", "#b58c60", table),
  round_table: s("Round table", "wood", "#b58c60", round),
  coffee_table: s("Coffee table", "wood", "#b58c60", (w, h, d) => [box(0, h - 40, 0, w, 40, d, "main", 10), box(w * 0.08, 0, d * 0.12, 40, h - 40, d * 0.76, "metal"), box(w * 0.92 - 40, 0, d * 0.12, 40, h - 40, d * 0.76, "metal"), box(w * 0.08, h * 0.22, d * 0.14, w * 0.84, 20, d * 0.72)]),
  round_coffee: s("Round coffee table", "wood", "#b58c60", (w, h, d) => [cyl(w * 0.18, 0, d * 0.18, w * 0.64, h - 40, d * 0.64, "second"), cyl(0, h - 40, 0, w, 40, d)]),
  meeting_table: s("Meeting table", "wood", "#8a6a4c", (w, h, d) => [...each(w > 3000 ? 3 : 2, (i) => box(w * (w > 3000 ? 0.12 + i * 0.32 : 0.16 + i * 0.54), 0, d * 0.22, w * 0.13, h - 40, d * 0.56, "dark")), box(0, h - 40, 0, w, 40, d, "main", 8), box(w * 0.36, h, d / 2 - 60, w * 0.28, 6, 120, "dark")]),
  desk: s("Desk", "wood", "#b58c60", (w, h, d) => [box(30, 0, 30, 60, h - 30, d - 60, "dark"), box(w - 90, 0, 30, 60, h - 30, d - 60, "dark"), box(0, h - 30, 0, w, 30, d, "main", 4), box(90, h - 330, 20, w - 180, 300, 18)]),
  exec_desk: s("Executive desk", "wood", "#74503a", (w, h, d) => [
    box(0, h - 50, 0, w, 50, d, "main", 6), box(40, 0, 40, 60, h - 50, d - 80), box(w - 500, 0, 60, 440, h - 50, d - 120), ...drawers(w - 500, 40, d - 78, 440, h - 100, 1, 3).map((p) => ({ ...p, at: [p.at[0], p.at[1], 60 - 18 - (p.at[2] - (d - 78))] as Prim["at"] })), box(100, h * 0.35, d - 60, w - 600, h * 0.65 - 50, 18, "main"),
    box(w * 0.3, h, d * 0.55, 560, 14, 200, "dark"), box(w * 0.3 + 40, h + 90, d * 0.62, 480, 300, 16, "screen"),
  ]),
  workstation: s("Workstation", "wood", "#d6b88c", (w, h, d) => {
    const n = Math.max(1, Math.round(w / 1400));
    const top = 740;
    return [
      ...each(n + 1, (i) => box(Math.min(w - 50, (w / n) * i), 0, 40, 50, top - 25, d - 80, "white")), box(0, top - 25, 0, w, 25, d / 2 - 15), box(0, top - 25, d / 2 + 15, w, 25, d / 2 - 15), box(0, top - 25, d / 2 - 12, w, Math.max(200, h - top + 25), 24, "second", 8),
      ...each(n, (i) => [box((w / n) * (i + 0.5) - 270, top + 100, d / 2 + 90, 540, 320, 16, "screen"), box((w / n) * (i + 0.5) - 25, top, d / 2 + 85, 50, 120, 30, "dark"), box((w / n) * (i + 0.5) - 270, top + 100, d / 2 - 106, 540, 320, 16, "screen"), box((w / n) * (i + 0.5) - 25, top, d / 2 - 115, 50, 120, 30, "dark")]),
    ];
  }),
  reception: s("Reception counter", "wood", "#74503a", (w, h, d) => [
    box(0, 80, d - 60, w, h - 120, 60), box(0, 80, 0, 60, h - 120, d - 60), box(w - 60, 80, 0, 60, h - 120, d - 60), box(40, 0, 40, w - 80, 80, d - 110, "dark"), box(-20, h - 40, d - 380, w + 40, 40, 400, "white", 6), box(60, 710, 0, w - 120, 30, d - 60, "white"),
    box(0, h * 0.3, d, w, 14, 6, "light"), box(w * 0.2, 740, d * 0.3, 540, 14, 180, "dark"), box(w * 0.2 + 30, 830, d * 0.42, 480, 300, 16, "screen"),
  ]),
  reception_curved: s("Curved reception counter", "wood", "#8a6a4c", (w, h, d) => [
    cyl(0, 0, d - Math.min(d, 900), Math.min(d, 900), h - 40, Math.min(d, 900)), cyl(w - Math.min(d, 900), 0, d - Math.min(d, 900), Math.min(d, 900), h - 40, Math.min(d, 900)), box(Math.min(d, 900) / 2, 0, d - Math.min(d, 900), w - Math.min(d, 900), h - 40, Math.min(d, 900)),
    cyl(-20, h - 40, d - Math.min(d, 900) - 20, Math.min(d, 900) + 40, 40, Math.min(d, 900) + 40, "white"), cyl(w - Math.min(d, 900) - 20, h - 40, d - Math.min(d, 900) - 20, Math.min(d, 900) + 40, 40, Math.min(d, 900) + 40, "white"), box(Math.min(d, 900) / 2, h - 40, d - Math.min(d, 900) - 20, w - Math.min(d, 900), 40, Math.min(d, 900) + 40, "white"),
  ]),
  counter: s("Bar counter", "wood", "#74503a", (w, h, d) => [box(0, 100, 0, w, h - 150, d - 60), box(30, 0, 30, w - 60, 100, d - 140, "dark"), box(-20, h - 50, -20, w + 40, 50, d + 60, "white", 6), box(20, 200, d - 40, w - 40, 30, 30, "metal"), ...each(Math.round(w / 90), (i) => box(i * 90 + 8, 100, d - 60, 74, h - 160, 22, "main", 10))]),
  bed: s("Bed", "soft", "#a9a59c", (w, h, d) => [...legs(w, d, 100, 60, "dark", 40), box(0, 100, 0, w, h - 100, 110, "main", 45), box(0, 100, 90, w, 220, d - 90, "main", 40), box(20, 300, 110, w - 40, 240, d - 130, "white", 70), box(10, 380, d * 0.42, w - 20, 175, d * 0.58, "second", 70), ...each(w > 1300 ? 2 : 1, (i) => box(w * (w > 1300 ? 0.07 + i * 0.46 : 0.15), 530, 130, w * (w > 1300 ? 0.4 : 0.7), 130, 400, "white", 60))]),
  drawers: s("Drawers", "wood", "#b58c60", (w, h, d) => [box(0, 60, 0, w, h - 60, d - 18), box(30, 0, 40, w - 60, 60, d - 100, "dark"), ...drawers(0, 60, d - 18, w, h - 60, w > 1000 ? 2 : 1, Math.max(1, Math.round((h - 60) / 230)))]),
  cabinet: s("Cabinet", "wood", "#b58c60", (w, h, d) => [box(0, 60, 0, w, h - 60, d - 18), box(20, 0, 30, w - 40, 60, d - 90, "dark"), ...doors(0, 60, d - 18, w, h - 60, Math.max(1, Math.round(w / 500)))]),
  wall_cabinet: s("Wall cabinet", "wood", "#b58c60", (w, h, d) => [box(0, 0, 0, w, h, d - 18), ...doors(0, 0, d - 18, w, h, Math.max(1, Math.round(w / 450)))], "wall"),
  sideboard: s("Sideboard", "wood", "#74503a", (w, h, d) => [...legs(w, d, 160, 36, "metal", 60), box(0, 160, 0, w, h - 160, d - 18), ...doors(0, 160, d - 18, w, h - 160, Math.max(2, Math.round(w / 500)))]),
  tv_unit: s("TV unit", "wood", "#74503a", (w, h, d) => [box(0, 60, 0, w, h - 60, d - 18), box(40, 0, 40, w - 80, 60, d - 120, "dark"), ...drawers(0, 60, d - 18, w, h - 60, Math.max(2, Math.round(w / 800)), 1), box(w * 0.14, h + 90, 40, w * 0.72, w * 0.41, 40, "screen", 6), box(w * 0.4, h, 40, w * 0.2, 95, 60, "dark")]),
  tv_wall: s("TV wall", "wood", "#c39a69", (w, h, d) => [box(0, 0, 0, w, h, 30, "white"), ...each(Math.round(w / 3 / 60), (i) => box(i * 60 + 6, 0, 30, 40, h, 30)), box(0, 260, 30, w, 280, d - 30, "main"), box(w * 0.42, 900, 30, w * 0.5, w * 0.285, 40, "screen", 6), box(w * 0.36, 560, 32, w * 0.62, 12, 10, "light")]),
  vanity: s("Vanity", "wood", "#b58c60", (w, h, d) => [box(0, 250, 0, w, h - 290, d - 18), ...drawers(0, 250, d - 18, w, h - 290, Math.max(1, Math.round(w / 700)), 2), box(-8, h - 40, 0, w + 16, 40, d + 10, "white", 6), ...each(w > 1300 ? 2 : 1, (i) => [cyl(w * (w > 1300 ? 0.25 + i * 0.5 : 0.5) - 200, h, d / 2 - 160, 400, 120, 340, "white"), box(w * (w > 1300 ? 0.25 + i * 0.5 : 0.5) - 14, h, 40, 28, 260, 28, "metal")])]),
  bookcase: s("Shelving", "wood", "#b58c60", bookcase),
  lockers: s("Lockers", "wood", "#c9ccce", (w, h, d) => [box(0, 60, 0, w, h - 60, d - 18), box(20, 0, 30, w - 40, 60, d - 90, "dark"), ...each(Math.round(w / 350) * Math.max(1, Math.round((h - 60) / 450)), (i) => {
    const [c, r] = [Math.round(w / 350), Math.max(1, Math.round((h - 60) / 450))];
    return [box((w / c) * (i % c) + 3, 60 + ((h - 60) / r) * Math.floor(i / c) + 3, d - 18, w / c - 6, (h - 60) / r - 6, 18), box((w / c) * ((i % c) + 1) - 50, 60 + ((h - 60) / r) * (Math.floor(i / c) + 0.5) - 20, d, 20, 40, 10, "dark")];
  })]),
  booth: s("Phone booth", "soft", "#5a6b78", (w, h, d) => [box(0, 0, 0, w, 60, d, "dark"), box(0, 60, 0, w, h - 60, 80), box(0, 60, 80, 70, h - 60, d - 80, "main"), box(w - 70, 60, 80, 70, h - 60, d - 80, "main"), box(0, h - 80, 80, w, 80, d - 80, "main"), box(70, 60, d - 30, w - 140, h - 140, 12, "glass"), box(80, 1000, 80, w - 160, 30, 320, "wood"), box(w * 0.2, 1250, 82, w * 0.6, 14, 14, "light")]),
  pod: s("Acoustic sofa", "soft", "#6f7f77", (w, h, d) => [box(0, 0, 0, w, h, 70, "main", 25), box(0, 0, 70, 70, h, d - 70, "main", 25), box(w - 70, 0, 70, 70, h, d - 70, "main", 25), box(70, 60, 70, w - 140, 380, d - 100, "second", 45)]),
  screen: s("Partition screen", "wood", "#c39a69", (w, h, d) => [box(0, 0, 0, w, 40, d, "dark"), box(0, h - 40, 0, w, 40, d, "dark"), ...each(Math.round(w / 100), (i) => box(i * 100 + 30, 40, 0, 40, h - 80, d))]),
  glass_partition: s("Glass partition", "metal", "#29292b", (w, h, d) => {
    const n = Math.max(1, Math.round(w / 1000));
    return [box(0, 0, 0, w, 50, d), box(0, h - 50, 0, w, 50, d), ...each(n + 1, (i) => box(Math.min(w - 40, (w / n) * i), 50, 0, 40, h - 100, d)), box(20, 50, d / 2 - 6, w - 40, h - 100, 12, "glass")];
  }),
  rug: s("Rug", "soft", "#cfc2ac", (w, h, d) => [box(0, 0, 0, w, Math.max(8, h), d, "second"), box(w * 0.06, 0, d * 0.06, w * 0.88, Math.max(10, h + 2), d * 0.88)]),
  mirror: s("Mirror", "metal", "#c2a05a", (w, h, d) => [box(0, 0, 0, w, h, d * 0.7, "main", 8), box(24, 24, d * 0.7, w - 48, h - 48, d * 0.3, "glass")], "wall"),
  art: s("Framed art", "wood", "#29292b", (w, h, d) => [box(0, 0, 0, w, h, d), box(30, 30, d, w - 60, h - 60, 4, "white"), cyl(w * 0.28, h * 0.4, d + 4, w * 0.44, 4, 4, "metal"), box(w * 0.2, h * 0.24, d + 4, w * 0.6, h * 0.2, 3, "green")], "wall"),
  pendant: s("Pendant light", "metal", "#c2a05a", (w, h, d) => [box(w / 2 - 4, h * 0.35, d / 2 - 4, 8, h * 0.65, 8, "dark"), cyl(0, h * 0.06, 0, w, h * 0.3, d), ball(w * 0.25, 0, d * 0.25, w * 0.5, h * 0.2, d * 0.5, "light")], "ceiling"),
  linear_light: s("Linear pendant", "metal", "#29292b", (w, h, d) => [box(w * 0.1, 60, d / 2 - 3, 6, h - 60, 6, "dark"), box(w * 0.9, 60, d / 2 - 3, 6, h - 60, 6, "dark"), box(0, 14, 0, w, 60, d), box(10, 0, 8, w - 20, 14, d - 16, "light")], "ceiling"),
  chandelier: s("Chandelier", "metal", "#c2a05a", (w, h, d) => [box(w / 2 - 6, h * 0.4, d / 2 - 6, 12, h * 0.6, 12), cyl(w * 0.1, h * 0.35, d * 0.1, w * 0.8, 30, d * 0.8), cyl(w * 0.28, h * 0.12, d * 0.28, w * 0.44, 30, d * 0.44), ...each(8, (i) => ball(w / 2 + Math.cos((i * Math.PI) / 4) * w * 0.38 - 45, h * 0.35 + 30, d / 2 + Math.sin((i * Math.PI) / 4) * d * 0.38 - 45, 90, 110, 90, "light")), ...each(5, (i) => ball(w / 2 + Math.cos(i * 1.257) * w * 0.2 - 40, h * 0.02, d / 2 + Math.sin(i * 1.257) * d * 0.2 - 40, 80, 100, 80, "light"))], "ceiling"),
  floor_lamp: s("Floor lamp", "metal", "#29292b", (w, h, d) => [cyl(w * 0.15, 0, d * 0.15, w * 0.7, 24, d * 0.7), cyl(w / 2 - 12, 24, d / 2 - 12, 24, h - 320, 24), cyl(0, h - 320, 0, w, 320, d, "light")]),
  planter: s("Planter", "wood", "#d9d4cb", leafBall),
  planter_box: s("Planter box", "wood", "#8a6a4c", (w, h, d) => [box(0, 0, 0, w, h * 0.5, d), ...each(Math.max(2, Math.round(w / 260)), (i) => ball((w / Math.max(2, Math.round(w / 260))) * i - 20, h * 0.42, -20, 320, h * (0.5 + (i % 2) * 0.08), d + 40, "green"))]),
  bathtub: s("Bathtub", null, "#f4f4f2", (w, h, d) => [box(0, 0, 0, w, h, d, "white", 160), box(90, h - 30, 90, w - 180, 40, d - 180, "glass", 20), box(w - 60, h, d / 2 - 14, 28, 220, 28, "metal")]),
  toilet: s("WC", null, "#f4f4f2", (w, h, d) => [box(0, 0, 0, w, h, 140, "white", 20), box(w * 0.08, 120, 140, w * 0.84, 280, d - 140, "white", 90), box(w * 0.08, 400, 140, w * 0.84, 30, d - 140, "white", 14)]),
  cubicle: s("Washroom cubicle", null, "#d9dfe0", (w, h, d) => [
    box(0, 150, 0, 20, h - 150, d), box(w - 20, 150, 0, 20, h - 150, d), box(20, 150, d - 20, 120, h - 150, 20), box(w - 140, 150, d - 20, 120, h - 150, 20), box(146, 150, d - 20, w - 292, h - 170, 18, "second"), box(w - 200, h * 0.5, d - 2, 24, 110, 22, "metal"),
    ...[[0, d - 40], [w - 30, d - 40], [0, d * 0.4], [w - 30, d * 0.4]].map(([x, z]) => box(x, 0, z, 30, 150, 30, "metal")), box(w / 2 - 190, 0, 0, 380, 780, 150, "white", 20), box(w / 2 - 180, 0, 150, 360, 400, 440, "white", 120),
  ]),
  shower: s("Shower enclosure", "metal", "#29292b", (w, h, d) => [box(0, 0, 0, w, 40, d, "white"), box(0, 40, d - 10, w, h - 40, 10, "glass"), box(w - 10, 40, 0, 10, h - 40, d - 10, "glass"), box(0, h - 25, d - 25, w, 25, 25), box(w * 0.3, h - 150, d * 0.3, 260, 20, 260), box(w * 0.3 + 120, 900, 0, 24, h - 1000, 24)]),
  outdoor_sofa: s("Outdoor sofa", "soft", "#cfc2ac", (w, h, d) => [...legs(w, d, h * 0.72, 50, "dark"), box(0, 200, 0, w, 60, d, "dark"), box(0, h * 0.66, 0, 60, 40, d, "wood"), box(w - 60, h * 0.66, 0, 60, 40, d, "wood"), box(60, 260, 120, w - 120, 160, d - 110, "cushion", 50), box(60, 400, 30, w - 120, h - 400, 170, "main", 60)]),
  parasol: s("Parasol", "soft", "#e6d9bf", (w, h, d) => [box(w / 2 - 250, 0, d / 2 - 250, 500, 60, 500, "dark"), cyl(w / 2 - 24, 60, d / 2 - 24, 48, h - 200, 48, "wood"), cyl(0, h - 260, 0, w, 60, d), cyl(w * 0.2, h - 200, d * 0.2, w * 0.6, 80, d * 0.6), cyl(w * 0.4, h - 120, d * 0.4, w * 0.2, 80, d * 0.2)]),
  display: s("Display table", "wood", "#d6b88c", (w, h, d) => [...legs(w, d, h - 40, 40, "metal"), box(0, h - 40, 0, w, 40, d), box(20, h * 0.3, 20, w - 40, 24, d - 40), ...each(Math.round(w / 260), (i) => box(i * 260 + 50, h, d * 0.3, 150, 60 + (i % 3) * 60, 150, i % 2 ? "white" : "second", 8))]),
  gondola: s("Retail shelving", "wood", "#d6b88c", (w, h, d) => [box(0, 0, 0, w, h, 30), ...each(5, (i) => [box(0, 150 + ((h - 200) / 5) * i, 30, w, 24, d - 30), ...each(Math.round(w / 200), (k) => ((i + k) % 4 === 0 ? [] : box(k * 200 + 25, 174 + ((h - 200) / 5) * i, 60, 140, ((h - 200) / 5) * (0.45 + ((i * k) % 3) * 0.12), 140, (["white", "second", "dark", "green"] as const)[(i + 2 * k) % 4], 6)))]), box(0, 0, 0, 24, h, d), box(w - 24, 0, 0, 24, h, d)]),
  high_table: s("High table", "wood", "#b58c60", (w, h, d) => (w > d * 1.4 ? [...legs(w, d, h - 40, 60, "dark", 60), box(0, h - 40, 0, w, 40, d, "main", 6), box(60, 220, d / 2 - 12, w - 120, 24, 24, "metal")] : [cyl(w * 0.22, 0, d * 0.22, w * 0.56, 24, d * 0.56, "dark"), cyl(w / 2 - 35, 24, d / 2 - 35, 70, h - 60, 70, "dark"), cyl(0, h - 36, 0, w, 36, d)])),
  recliner: s("Recliner", "soft", "#6b4a38", (w, h, d) => [...sofa(w, h, d * 0.72, Math.max(1, Math.round((w - 300) / 750))), box(w * 0.18, h * 0.3, d * 0.72, w * 0.64, 110, d * 0.28, "main", 45)]),
  bunk_bed: s("Bunk bed", "wood", "#d6b88c", (w, h, d) => [...legs(w, d, h, 70, "main"), ...each(2, (i) => [box(0, 300 + i * h * 0.55, 0, w, 120, d), box(50, 420 + i * h * 0.55, 50, w - 100, 160, d - 100, "white", 50)]), box(0, h - 180, 0, w, 60, 40), ...each(4, (i) => box(w - 10, 350 + i * 260, d * 0.7, 30, 40, d * 0.25, "metal"))]),
  fridge: s("Fridge", "metal", "#c6c8ca", (w, h, d) => [box(0, 30, 0, w, h - 30, d - 50), box(20, 0, 30, w - 40, 30, d - 100, "dark"), ...each(w > 750 ? 2 : 1, (i) => box((w > 750 ? w / 2 : w) * i + 3, h * 0.32, d - 50, (w > 750 ? w / 2 : w) - 6, h * 0.68 - 4, 46, "main", 8)), box(3, 36, d - 50, w - 6, h * 0.32 - 42, 46, "main", 8), box(w > 750 ? w / 2 - 34 : w - 60, h * 0.42, d - 4, 16, h * 0.34, 30, "dark")]),
  appliance: s("Built-in appliance", "metal", "#3a3b3e", (w, h, d) => [box(0, 0, 0, w, h, d - 24), box(4, 4, d - 24, w - 8, h - 8, 20, "dark", 4), box(w * 0.12, h * 0.14, d - 6, w * 0.76, h * 0.5, 4, "screen"), box(w * 0.12, h * 0.78, d - 4, w * 0.76, 16, 26, "metal")]),
  hob: s("Hob", null, "#1b1c1f", (w, h, d) => [box(0, 0, 0, w, h, d, "screen", 6), ...each(w > 700 ? 5 : 4, (i) => cyl(w * (0.1 + (i % 3) * 0.3), h, d * (i > 2 ? 0.55 : 0.1), d * 0.32, 4, d * 0.32, "dark"))]),
  hood: s("Cooker hood", "metal", "#c6c8ca", (w, h, d) => [box(0, 0, 0, w, 70, d), box(w * 0.32, 70, 0, w * 0.36, h - 70, d * 0.5), box(w * 0.2, -4, d * 0.4, w * 0.6, 6, 40, "light")], "wall"),
  washer: s("Washing machine", null, "#f3f1ed", (w, h, d) => [box(0, 0, 0, w, h, d - 20, "white", 12), box(6, h - 130, d - 20, w - 12, 120, 14, "dark"), box(w * 0.2, h * 0.2, d - 24, w * 0.6, w * 0.6, 24, "metal", w * 0.29), box(w * 0.26, h * 0.2 + w * 0.06, d - 2, w * 0.48, w * 0.48, 6, "screen", w * 0.23)]),
  door: s("Door", "wood", "#74503a", (w, h, d) => [box(0, 0, 0, 60, h, d, "second"), box(w - 60, 0, 0, 60, h, d, "second"), box(60, h - 60, 0, w - 120, 60, d, "second"), box(62, 6, d * 0.3, w - 124, h - 70, 44), box(w - 150, h * 0.46, d * 0.3 + 44, 24, 200, 36, "metal")]),
  curtain: s("Curtain", "soft", "#cfc2ac", (w, h, d) => [box(0, h - 40, d / 2 - 15, w, 30, 30, "metal"), ...each(Math.max(6, Math.round(w / 110)), (i) => { const n = Math.max(6, Math.round(w / 110)); const cw = (w * 0.31) / (n / 2); const left = i < n / 2; return cyl(left ? cw * i : w - cw * (n - i), 10, 0, cw, h - 50, d, i % 2 ? "main" : "second"); })]),
  wall_light: s("Wall light", "metal", "#c2a05a", (w, h, d) => [box(w * 0.3, h * 0.3, 0, w * 0.4, h * 0.4, d * 0.3), cyl(0, 0, d * 0.25, w, h, d * 0.75, "light")], "wall"),
  table_lamp: s("Table lamp", "metal", "#c2a05a", (w, h, d) => [cyl(w * 0.25, 0, d * 0.25, w * 0.5, 20, d * 0.5), cyl(w / 2 - 10, 20, d / 2 - 10, 20, h * 0.55, 20), cyl(0, h * 0.55, 0, w, h * 0.45, d, "light")]),
  ceiling_disc: s("Ceiling light", "metal", "#29292b", (w, h, d) => [cyl(0, h * 0.4, 0, w, h * 0.6, d), cyl(w * 0.06, 0, d * 0.06, w * 0.88, h * 0.42, d * 0.88, "light")], "ceiling"),
  fan: s("Ceiling fan", "wood", "#a67c52", (w, h, d) => [cyl(w / 2 - 15, h * 0.35, d / 2 - 15, 30, h * 0.65, 30, "dark"), cyl(w / 2 - 110, 0, d / 2 - 110, 220, h * 0.4, 220, "dark"), box(0, h * 0.15, d / 2 - 70, w, 14, 140), box(w / 2 - 70, h * 0.15, 0, 140, 14, d)], "ceiling"),
  wall_panel: s("Wall panel", "wood", "#c39a69", (w, h, d) => [box(0, 0, 0, w, h, d * 0.4, "second"), ...each(Math.round(w / 45), (i) => box((w / Math.round(w / 45)) * i + 4, 0, d * 0.4, w / Math.round(w / 45) - 14, h, d * 0.6))]),
  clothes_rail: s("Clothes rail", "metal", "#c2a05a", (w, h, d) => [box(0, 0, 0, 26, h, 26), box(w - 26, 0, 0, 26, h, 26), box(0, 0, 0, 26, 26, d), box(w - 26, 0, 0, 26, 26, d), box(0, h - 26, 0, w, 26, 26), ...each(Math.round(w / 90), (i) => box(70 + i * 80 > w - 90 ? w - 90 : 70 + i * 80, h * 0.32, 0, 26, h * 0.62, Math.min(420, d), i % 3 ? "white" : "dark", 8))]),
  glass_case: s("Glass showcase", "wood", "#74503a", (w, h, d) => [box(0, 0, 0, w, h * 0.42, d), box(0, h * 0.42, 0, w, h * 0.58 - 24, d, "glass"), ...each(h > 1300 ? 3 : 1, (i) => box(12, h * (0.6 + i * 0.13), 12, w - 24, 8, d - 24, "glass")), box(0, h - 24, 0, w, 24, d), box(20, h - 30, 20, w - 40, 6, d - 40, "light")]),
  salon_chair: s("Salon chair", "soft", "#29292b", (w, h, d) => [cyl(w * 0.15, 0, d * 0.15, w * 0.7, 40, d * 0.7, "metal"), cyl(w / 2 - 40, 40, d / 2 - 40, 80, 340, 80, "metal"), box(0, 380, 0, w, 130, d * 0.8, "main", 45), box(w * 0.08, 480, 0, w * 0.84, h - 480, 110, "main", 45), box(0, 510, 60, 70, 170, d * 0.6, "main", 25), box(w - 70, 510, 60, 70, 170, d * 0.6, "main", 25)]),
  couch: s("Treatment couch", "soft", "#6f7f77", (w, h, d) => [...legs(w, d, h - 110, 50, "metal", 60), box(0, h - 110, 0, w, 110, d, "main", 40), box(w * 0.18, h, 30, w * 0.64, 70, d * 0.16, "white", 30)]),
  whiteboard: s("Whiteboard", "metal", "#c6c8ca", (w, h, d) => [box(0, 0, 0, w, h, d * 0.6), box(18, 18, d * 0.6, w - 36, h - 36, d * 0.2, "white"), box(w * 0.3, 0, d * 0.6, w * 0.4, 16, d * 1.4)], "wall"),
  screen_tv: s("Display screen", null, "#101114", (w, h, d) => [box(0, 0, 0, w, h, d, "dark"), box(8, 8, d, w - 16, h - 16, 3, "screen")], "wall"),
  basin: s("Basin", null, "#f4f4f2", (w, h, d) => [cyl(0, 0, 0, w, h, d, "white"), cyl(w * 0.1, h - 4, d * 0.1, w * 0.8, 6, d * 0.8, "glass"), cyl(w / 2 - 14, h, 10, 28, 130, 28, "metal"), box(w / 2 - 12, h + 110, 20, 24, 20, 120, "metal")]),
  sunbed: s("Sunbed", "soft", "#e6d9bf", (w, h, d) => [...legs(w, d, h * 0.3, 50, "wood", 30), box(0, h * 0.3, 0, w, 50, d, "wood"), box(20, h * 0.3 + 50, d * 0.3, w - 40, 90, d * 0.7, "main", 35), box(20, h * 0.3 + 50, 0, w - 40, h * 0.7 - 60, 130, "main", 35)]),
  pergola: s("Pergola", "metal", "#3a3b3e", (w, h, d) => [...legs(w, d, h, 120, "main"), box(0, h - 160, 0, w, 160, 60), box(0, h - 160, d - 60, w, 160, 60), ...each(Math.round(d / 280), (i) => box(0, h - 60, 80 + i * 280, w, 26, 170))]),
  parcel: s("Bin", "metal", "#3a3b3e", (w, h, d) => [cyl(0, 0, 0, w, h - 30, d), cyl(w * 0.03, h - 30, d * 0.03, w * 0.94, 30, d * 0.94, "metal")]),
  corner_desk: s("Corner desk", "wood", "#b58c60", (w, h, d) => { const t = Math.min(800, d * 0.5); return [box(0, h - 30, 0, w, 30, t), box(0, h - 30, t, t * 0.75, 30, d - t), box(w - 80, 0, 30, 50, h - 30, t - 60, "dark"), box(30, 0, d - 80, t * 0.75 - 60, h - 30, 50, "dark"), box(20, 0, 20, 50, h - 30, t - 40, "dark"), ...drawers(w - 480, 60, t - 40, 390, h - 100, 1, 3)]; }),
  u_sofa: s("U-shaped sofa", "soft", "#b9b2a6", (w, h, d) => { const t = 950; return [...sofa(w, h, t, Math.round((w - 300) / 750)), ...each(2, (i) => [box(i * (w - t), 70, t, t, h * 0.52 - 70, d - t, "main", 45), box(i ? w - 220 : 0, h * 0.4, t - 60, 220, h * 0.5, d - t, "main", 60)])]; }),
  screen_soft: s("Fabric screen", "soft", "#7c8780", (w, h, d) => [box(0, h > 600 ? 60 : 0, d / 2 - 15, w, h - (h > 600 ? 60 : 0), 30, "main", 10), ...(h > 600 ? each(2, (i) => box(i ? w - 60 : 20, 0, 0, 40, 60, d, "dark")) : [])]),
  raft: s("Ceiling raft", "soft", "#8a938c", (w, h, d) => [box(0, 0, 0, w, 50, d, "main", 15), ...legs(w, d, h - 50, 5, "dark", 80).map((p) => ({ ...p, at: [p.at[0], 50, p.at[2]] as [number, number, number] }))], "ceiling"),
  ring_light: s("Ring light", "metal", "#c2a05a", (w, h, d) => [...each(28, (i) => { const a = (i / 28) * Math.PI * 2; return ball(w / 2 + Math.cos(a) * (w / 2 - 25) - w * 0.065, 0, d / 2 + Math.sin(a) * (d / 2 - 25) - d * 0.065, w * 0.13, 50, d * 0.13, "light"); }), ...each(3, (i) => box(w / 2 + Math.cos(i * 2.1) * w * 0.44, 40, d / 2 + Math.sin(i * 2.1) * d * 0.44, 4, h - 40, 4, "dark"))], "ceiling"),
  glass_ward: s("Glass wardrobe", "wood", "#74503a", (w, h, d) => [box(0, 0, 0, w, h, 20), box(0, 0, 20, 22, h, d - 40), box(w - 22, 0, 20, 22, h, d - 40), box(0, h - 22, 0, w, 22, d - 20), box(0, 0, 0, w, 80, d - 20), ...each(Math.max(1, Math.round(w / 700)), (i) => { const c = w / Math.max(1, Math.round(w / 700)); return [box(c * i + 40, h * 0.86, 20, c - 80, 18, d - 80), box(c * i + 60, h * 0.3, d * 0.3, c * 0.6, h * 0.5, d * 0.4, i % 2 ? "white" : "second", 20), box(c * i + 3, 80, d - 18, c - 6, h - 84, 16, "glass"), box(c * i + c - 40, h * 0.42, d, 12, 220, 20, "metal")]; }), box(30, h - 30, d - 60, w - 60, 8, 20, "light")]),
  dresser: s("Dressing table with mirror", "wood", "#b58c60", (w, h, d) => [...legs(w, d, 560, 36, "dark", 30), box(0, 560, 0, w, 190, d - 18), ...drawers(0, 560, d - 18, w, 190, 2, 1), box(w * 0.18, 800, 20, w * 0.64, h - 800, 20, "glass"), box(w * 0.18 - 20, 790, 10, w * 0.64 + 40, h - 780, 12, "light")]),
  bunk_low: s("Cot", "wood", "#d6b88c", (w, h, d) => [...legs(w, d, h, 45, "main"), box(0, 300, 0, w, 40, d), box(40, 340, 40, w - 80, 110, d - 80, "white", 30), ...each(10, (i) => [box(5, 340, 60 + i * ((d - 120) / 10), 18, h - 380, 24), box(w - 23, 340, 60 + i * ((d - 120) / 10), 18, h - 380, 24)]), box(0, h - 40, 0, 40, 40, d), box(w - 40, h - 40, 0, 40, 40, d), box(0, 300, 0, w, h - 300, 24)]),
  wall_panel_soft: s("Padded wall panel", "soft", "#a89f90", (w, h, d) => { const [c, r] = [Math.max(1, Math.round(w / 450)), Math.max(1, Math.round(h / 500))]; return [box(0, 0, 0, w, h, d * 0.4, "second"), ...each(c * r, (i) => box((w / c) * (i % c) + 4, (h / r) * Math.floor(i / c) + 4, d * 0.4, w / c - 8, h / r - 8, d * 0.6, "main", 16))]; }),
  slab: s("Wall sheet", "wood", "#e4e0d8", (w, h, d) => each(Math.max(1, Math.round(w / 1200)), (i) => box((w / Math.max(1, Math.round(w / 1200))) * i + 1, 0, 0, w / Math.max(1, Math.round(w / 1200)) - 2, h, d))),
  moss: s("Moss wall", null, "#56704a", (w, h, d) => [box(0, 0, 0, w, h, d * 0.4, "dark"), box(20, 20, d * 0.4, w - 40, h - 40, d * 0.3, "green"), ...each(24, (i) => ball(30 + ((i * 0.37) % 0.86) * w, 30 + ((i * 0.61) % 0.84) * h, d * 0.3, w * 0.1, h * 0.12, d * 1.4, "green"))]),
  blind: s("Blind", "soft", "#d9d4cb", (w, h, d) => [box(0, h - 70, 0, w, 70, d, "white", 10), box(15, 30, d / 2 - 2, w - 30, h - 100, 4), box(15, 10, d / 2 - 12, w - 30, 24, 24, "metal")]),
  extinguisher: s("Fire extinguisher", null, "#b3261e", (w, h, d) => [cyl(0, 0, d * 0.1, w, h * 0.78, d * 0.9), cyl(w * 0.3, h * 0.78, d * 0.35, w * 0.4, h * 0.1, d * 0.4, "metal"), box(w * 0.1, h * 0.88, d * 0.35, w * 0.8, h * 0.12, 30, "dark"), box(w * 0.12, h * 0.3, d - 3, w * 0.76, h * 0.25, 4, "white")], "wall"),
  hose_cabinet: s("Fire hose cabinet", null, "#b3261e", (w, h, d) => [box(0, 0, 0, w, h, d - 20), box(12, 12, d - 20, w - 24, h - 24, 18), box(w * 0.2, h * 0.35, d - 3, w * 0.6, h * 0.4, 4, "glass"), box(w - 60, h * 0.4, d - 2, 18, 120, 20, "metal")], "wall"),
  exit_sign: s("Exit sign", null, "#2c7a4b", (w, h, d) => [box(w * 0.2, h * 0.6, d / 2 - 5, 8, h * 0.4, 10, "dark"), box(w * 0.8, h * 0.6, d / 2 - 5, 8, h * 0.4, 10, "dark"), box(0, 0, 0, w, h * 0.6, d), box(w * 0.42, h * 0.12, d, w * 0.46, h * 0.36, 3, "white"), box(w * 0.1, h * 0.24, d, w * 0.24, h * 0.12, 3, "white")], "ceiling"),
  emergency_light: s("Emergency light", null, "#f1efeb", (w, h, d) => [box(0, h * 0.4, 0, w, h * 0.6, d, "white", 8), box(w * 0.05, 0, d * 0.1, w * 0.9, h * 0.4, d * 0.8, "light", 8)], "ceiling"),
  smoke_detector: s("Smoke detector", null, "#f1efeb", (w, h, d) => [cyl(0, h * 0.55, 0, w, h * 0.45, d, "white"), cyl(w * 0.15, 0, d * 0.15, w * 0.7, h * 0.55, d * 0.7, "white")], "ceiling"),
  sprinkler: s("Sprinkler head", null, "#b3935a", (w, h, d) => [cyl(0, h * 0.85, 0, w, h * 0.15, d, "white"), cyl(w * 0.36, h * 0.2, d * 0.36, w * 0.28, h * 0.65, d * 0.28, "metal"), cyl(w * 0.15, h * 0.1, d * 0.15, w * 0.7, h * 0.1, d * 0.7, "metal")], "ceiling"),
  call_point: s("Alarm call point", null, "#b3261e", (w, h, d) => [box(0, 0, 0, w, h, d, "main", 8), box(w * 0.18, h * 0.2, d, w * 0.64, h * 0.6, 3, "white")], "wall"),
  fire_blanket: s("Fire blanket", null, "#b3261e", (w, h, d) => [box(0, 0, 0, w, h, d, "main", 10), box(w * 0.15, h * 0.35, d, w * 0.7, h * 0.4, 3, "white"), box(w * 0.3, -40, d * 0.4, 20, 60, 6, "white"), box(w * 0.6, -40, d * 0.4, 20, 60, 6, "white")], "wall"),
  // Goods that are not placed in a room, drawn so they can be recognised.
  sheet: s("Sheet, tile or panel", null, "#d8cdbb", (w, h, d) => [box(0, 0, 0, w, h, d)]),
  roll: s("Roll", null, "#cbbfae", (w, h, d) => [cyl(0, 0, 0, d, w > d * 3 ? d * 3 : w, d), cyl(d * 0.34, w > d * 3 ? d * 3 : w, d * 0.34, d * 0.32, 2, d * 0.32, "dark")]),
  paint_can: s("Tin", null, "#e9e4da", (w, h, d) => [cyl(0, 0, 0, w, h * 0.92, d, "white"), cyl(w * 0.04, h * 0.92, d * 0.04, w * 0.92, h * 0.08, d * 0.92)]),
  sack: s("Bag", null, "#d9d3c6", (w, h, d) => [box(0, 0, 0, w, h, d, "main", 30), box(0, h * 0.35, d, w, h * 0.3, 2, "dark")]),
  carton: s("Boxed part", null, "#c9b08c", (w, h, d) => [box(0, 0, 0, w, h, d), box(w * 0.42, h, 0, w * 0.16, 2, d, "second")]),
  bottle: s("Cartridge", null, "#e4e2dc", (w, h, d) => [cyl(0, 0, 0, w, h * 0.72, d), cyl(w * 0.35, h * 0.72, d * 0.35, w * 0.3, h * 0.28, d * 0.3, "white")]),
  profile: s("Length or strip", null, "#d5d0c6", (w, h, d) => [box(0, 0, 0, Math.min(w, Math.max(h, d) * 9), h, d)]),
  slats: s("Slatted panel", null, "#c79f6e", (w, h, d) => [box(0, 0, 0, w, h, d * 0.35, "dark"), ...each(Math.max(4, Math.min(16, Math.round(w / 45))), (i) => box((w / Math.max(4, Math.min(16, Math.round(w / 45)))) * i, 0, d * 0.35, (w / Math.max(4, Math.min(16, Math.round(w / 45)))) * 0.62, h, d * 0.65))]),
  lattice: s("Lattice screen", null, "#a87f52", (w, h, d) => {
    const n = Math.max(4, Math.round(w / 180));
    const m = Math.max(6, Math.round(h / 180));
    return [...each(n + 1, (i) => box(Math.min(w - 26, (w / n) * i), 0, 0, 26, h, d)), ...each(m + 1, (i) => box(0, Math.min(h - 26, (h / m) * i), 0, w, 26, d))];
  }),
  handle: s("Handle", null, "#b9b3a8", (w, h, d) => [box(0, 0, 0, Math.min(w, 260), h, d * 0.4, "main", 4), box(Math.min(w, 260) * 0.12, 0, d * 0.4, h, h, d * 0.6), box(Math.min(w, 260) * 0.88 - h, 0, d * 0.4, h, h, d * 0.6)]),
  knob: s("Knob", null, "#b9b3a8", (w, h, d) => [cyl(w * 0.3, 0, d * 0.3, w * 0.4, h * 0.5, d * 0.4), cyl(0, h * 0.5, 0, w, h * 0.5, d)]),
  furniture_leg: s("Furniture leg", null, "#333", (w, h, d) => [cyl(w * 0.2, 0, d * 0.2, w * 0.6, h - 6, d * 0.6), box(0, h - 6, 0, w, 6, d, "metal")]),
  wall_plate: s("Wall plate", null, "#f2f0eb", (w, h, d) => [box(0, 0, 0, w, h, d, "main", 3), box(w * 0.3, h * 0.28, d, w * 0.4, h * 0.44, 3, "white")], "wall"),
  dome: s("Dome camera", null, "#efede8", (w, h, d) => [cyl(0, h * 0.6, 0, w, h * 0.4, d), ball(w * 0.12, 0, d * 0.12, w * 0.76, h * 0.9, d * 0.76, "screen")], "ceiling"),
  wall_speaker: s("Speaker or fan", null, "#efede8", (w, h, d) => [box(0, 0, 0, w, h, d, "main", 10), box(w * 0.12, h * 0.12, d, w * 0.76, h * 0.76, 4, "dark")], "wall"),
  downlight: s("Downlight", null, "#f2f0eb", (w, h, d) => [cyl(w * 0.12, h * 0.15, d * 0.12, w * 0.76, h * 0.85, d * 0.76, "dark"), cyl(0, 0, 0, w, h * 0.15, d), cyl(w * 0.2, h * 0.15, d * 0.2, w * 0.6, 2, d * 0.6, "light")], "ceiling"),
  spot: s("Spotlight", null, "#2b2b2d", (w, h, d) => [box(w * 0.35, h * 0.88, d * 0.35, w * 0.3, h * 0.12, d * 0.3), cyl(w * 0.45, h * 0.6, d * 0.45, w * 0.1, h * 0.3, d * 0.1), cyl(0, 0, 0, w, h * 0.62, d), cyl(w * 0.15, h * 0.62, d * 0.15, w * 0.7, 2, d * 0.7, "light")], "ceiling"),
  tap: s("Tap", null, "#cfd3d6", (w, h, d) => [cyl(w * 0.1, 0, 0, w * 0.8, h * 0.06, w * 0.8), cyl(w * 0.25, h * 0.06, w * 0.15, w * 0.5, h * 0.86, w * 0.5), box(w * 0.3, h * 0.78, w * 0.4, w * 0.4, w * 0.4, Math.max(20, d - w * 0.4)), box(w * 0.4, h * 0.92, w * 0.1, w * 0.2, h * 0.08, w * 0.9)]),
  pipe: s("Pipe or duct", null, "#cfd2d4", (w, h, d) => [cyl(0, 0, 0, d, Math.min(w, d * 4), d), cyl(d * 0.12, Math.min(w, d * 4), d * 0.12, d * 0.76, 2, d * 0.76, "dark")]),
  tank: s("Water heater", null, "#f0efec", (w, h, d) => [cyl(0, h * 0.05, 0, w, h * 0.95, d), cyl(w * 0.1, 0, d * 0.1, w * 0.8, h * 0.05, d * 0.8, "dark"), box(w * 0.42, h * 0.25, d * 0.95, w * 0.16, h * 0.1, d * 0.06, "dark")]),
  ac_unit: s("Air conditioner", null, "#f4f3f0", (w, h, d) => [box(0, 0, 0, w, h, d, "main", 25), box(w * 0.05, h * 0.06, d, w * 0.9, h * 0.14, 4, "dark"), box(w * 0.82, h * 0.6, d, w * 0.06, h * 0.05, 4, "light")], "wall"),
  grille: s("Air grille", null, "#f0efec", (w, h, d) => [box(0, 0, 0, w, h, d * 0.4, "dark"), box(0, 0, 0, w, h * 0.08, d), box(0, h * 0.92, 0, w, h * 0.08, d), ...each(6, (i) => box(0, h * (0.14 + i * 0.13), 0, w, h * 0.05, d))], "ceiling"),
  cushion: s("Cushion", null, "#cfc2ac", (w, h, d) => [box(0, 0, 0, w, h, d, "main", 60)]),
  folded: s("Folded linen", null, "#efece5", (w, h, d) => each(4, (i) => box(0, (h / 4) * i, 0, w, h / 4 - 6, d, "main", 14))),
  mattress: s("Mattress", null, "#f1eee8", (w, h, d) => [box(0, 0, 0, w, h * 0.45, d, "main", 40), box(0, h * 0.45, 0, w, h * 0.55, d, "white", 50)]),
  partition_wall: s("Solid partition", "wood", "#efece5", (w, h, d) => [box(0, 0, 0, w, h, d), box(0, 0, d, w, 80, 12, "white")]),
  door_partition: s("Partition with door", "wood", "#efece5", (w, h, d) => {
    const door = Math.min(900, w * 0.45);
    return [box(0, 0, 0, w - door - 300, h, d), box(w - 300, 0, 0, 300, h, d), box(w - door - 300, 2100, 0, door, h - 2100, d), box(w - door - 300, 0, d * 0.3, door, 2095, 45, "wood"), box(w - 400, 1000, d * 0.3 + 45, 18, 140, 30, "metal")];
  }),
  block: s("Simple block", "wood", "#c9b79c", (w, h, d) => [box(0, 0, 0, w, h, d)]),
};

/** Marks on the fire safety plan. */
/** Bought by the metre, sheet or box: shown in the library, never put in a room as they are. */
export const NOT_PLACED = new Set(["sheet", "roll", "paint_can", "sack", "carton", "bottle", "profile", "slats", "handle", "knob", "furniture_leg", "cushion", "folded", "pipe", "tap", "wall_plate", "downlight", "grille", "tank", "mattress"]);
export const SAFETY: Record<string, { mark: string; label: string }> = {
  extinguisher: { mark: "FE", label: "Fire extinguisher" }, hose_cabinet: { mark: "HR", label: "Hose reel cabinet" }, exit_sign: { mark: "EX", label: "Exit sign" }, emergency_light: { mark: "EL", label: "Emergency light" },
  smoke_detector: { mark: "SD", label: "Smoke or heat detector" }, sprinkler: { mark: "SP", label: "Sprinkler head" }, call_point: { mark: "CP", label: "Alarm call point" }, fire_blanket: { mark: "FB", label: "Fire blanket" },
};

const GUESS: [RegExp, string][] = [
  [/extinguisher/, "extinguisher"], [/hose (reel|cabinet)/, "hose_cabinet"], [/exit sign/, "exit_sign"], [/emergency light/, "emergency_light"], [/(smoke|heat) detector/, "smoke_detector"], [/sprinkler/, "sprinkler"], [/call point/, "call_point"], [/fire blanket/, "fire_blanket"],
  [/corner sofa|l-shape.*sofa|sectional/, "corner_sofa"], [/sofa|couch|settee/, "sofa"], [/majlis/, "majlis"], [/tub chair/, "tub_chair"], [/armchair|lounge chair/, "armchair"], [/bar stool|counter stool/, "stool"],
  [/office chair|task chair|executive chair|ergonomic/, "office_chair"], [/reception|front desk/, "reception"], [/workstation/, "workstation"], [/meeting|conference/, "meeting_table"], [/coffee table/, "coffee_table"], [/table/, "table"], [/desk/, "desk"],
  [/chair/, "chair"], [/bedside|drawer|chest/, "drawers"], [/\bbed\b/, "bed"], [/wall cabinet/, "wall_cabinet"], [/tv|media/, "tv_unit"], [/sideboard|credenza/, "sideboard"], [/bookcase|shel(f|ves|ving)/, "bookcase"], [/locker/, "lockers"], [/vanity/, "vanity"],
  [/cabinet|wardrobe|cupboard/, "cabinet"], [/floor lamp/, "floor_lamp"], [/chandelier/, "chandelier"], [/pendant/, "pendant"], [/rug|carpet/, "rug"], [/mirror/, "mirror"], [/plant/, "planter"], [/bench/, "bench"], [/pouf|ottoman/, "pouf"],
];
/** The best drawing for a product that doesn't say. */
export const guessShape = (name: string) => GUESS.find(([re]) => re.test(name.toLowerCase()))?.[1] ?? null;

/** Parts of a piece that can have their own finish. */
export type Extra = "cushion" | "second" | "legs";
/** Dark parts that are legs or a frame, not books or a screen. */
const DARK_LEGS = new Set(["table", "coffee_table", "meeting_table", "desk", "round_table", "high_table", "corner_desk"]);
export const legSlots = (shape: string): Slot[] => (SHAPES[shape]?.takes === "soft" || DARK_LEGS.has(shape) ? ["dark", "metal"] : ["metal"]);
export function extrasOf(shape: string): Extra[] {
  const s = SHAPES[shape];
  if (!s?.takes || s.takes === "metal") return [];
  const has = new Set(s.build(1_800, 800, 900).map((p) => p.slot));
  return [...(has.has("cushion") ? ["cushion" as const] : []), ...(s.takes === "soft" && has.has("second") ? ["second" as const] : []), ...(legSlots(shape).some((l) => has.has(l)) ? ["legs" as const] : [])];
}
