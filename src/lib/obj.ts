/** Turns a product's drawing into an OBJ file, which nearly every 3D program opens. In metres, y up, standing on 0. */
import { SHAPES, type Prim } from "./shapes";

const SIDES = 24;
const RINGS = 10;
type V = [number, number, number];

function solid(p: Prim): { points: V[]; faces: number[][] } {
  const [x, y, z] = p.at;
  const [w, h, d] = p.size;
  if (p.t === "box")
    return {
      points: [[x, y, z], [x + w, y, z], [x + w, y + h, z], [x, y + h, z], [x, y, z + d], [x + w, y, z + d], [x + w, y + h, z + d], [x, y + h, z + d]],
      faces: [[3, 2, 1, 0], [4, 5, 6, 7], [0, 1, 5, 4], [2, 3, 7, 6], [0, 4, 7, 3], [1, 2, 6, 5]],
    };
  const ring = (at: number, r: number): V[] => Array.from({ length: SIDES }, (_, i) => { const a = (i / SIDES) * Math.PI * 2; return [x + w / 2 + (Math.cos(a) * w * r) / 2, at, z + d / 2 + (Math.sin(a) * d * r) / 2]; });
  const levels: V[][] = p.t === "cyl" ? [ring(y, 1), ring(y + h, 1)] : Array.from({ length: RINGS + 1 }, (_, i) => { const a = (Math.max(0.02, Math.min(0.98, i / RINGS)) - 0.5) * Math.PI; return ring(y + h / 2 + (Math.sin(a) * h) / 2, Math.cos(a)); });
  const faces: number[][] = [];
  for (let l = 0; l < levels.length - 1; l++)
    for (let i = 0; i < SIDES; i++) {
      const [a, b] = [l * SIDES + i, l * SIDES + ((i + 1) % SIDES)];
      faces.push([a, a + SIDES, b + SIDES, b]);
    }
  faces.push(Array.from({ length: SIDES }, (_, i) => i), Array.from({ length: SIDES }, (_, i) => levels.length * SIDES - 1 - i));
  return { points: levels.flat(), faces };
}

export function shapeObj(name: string, shape: string, w: number, d: number, h: number) {
  const out = [`# ${name.replace(/[\r\n]/g, " ")}`, "# Sizes in metres"];
  let from = 1;
  for (const [n, p] of SHAPES[shape].build(w, h, d).entries()) {
    const { points, faces } = solid(p);
    out.push(`g ${p.slot}_${n + 1}`, ...points.map((v) => `v ${v.map((c) => (c / 1000).toFixed(4)).join(" ")}`), ...faces.map((f) => `f ${f.map((i) => i + from).join(" ")}`));
    from += points.length;
  }
  return out.join("\n") + "\n";
}
