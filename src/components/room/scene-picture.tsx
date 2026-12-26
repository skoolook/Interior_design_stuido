import { footprint, outline, type RoomData } from "@/lib/cabinet";
import type { Mat } from "@/lib/materials";
import { FIXED, farFirst } from "@/lib/drawing";
import { SHAPES, type Prim } from "@/lib/shapes";

/** Mixes a colour towards the shadow. */
const shade = (hex: string, pct: number) => {
  const v = hex.length === 4 ? hex.replace(/[0-9a-f]/gi, "$&$&") : hex;
  return `#${[23, 19, 15].map((dark, i) => Math.round(parseInt(v.slice(1 + i * 2, 3 + i * 2), 16) * (1 - pct / 100) + (dark * pct) / 100).toString(16).padStart(2, "0")).join("")}`;
};
const turnedPrim = (p: Prim, w: number, d: number, turn: number): Prim => {
  const [x, y, z] = p.at;
  const [a, h, b] = p.size;
  const quarter = ((Math.round(turn / 90) % 4) + 4) % 4;
  return quarter === 0 ? p : quarter === 1 ? { ...p, at: [d - z - b, y, x], size: [b, h, a] } : quarter === 2 ? { ...p, at: [w - x - a, y, d - z - b] } : { ...p, at: [z, y, w - x - a], size: [b, h, a] };
};

/** The furniture of a small room as it really looks, drawn from the same shapes as the 3D view. In centimetres, to stay light. */
export function SetPicture({ data, mats, className }: { data: RoomData; mats: Mat[]; className?: string }) {
  const { w, d } = data.room;
  const hex = (id: string | null | undefined, other: string) => { const c = mats.find((m) => m.id === id)?.colour; return c && /^#[0-9a-f]{6}$/i.test(c) ? c : other; };
  const at = (x: number, y: number, z: number) => [Math.round((x - z) * 0.0866), Math.round((x + z) * 0.05 - y * 0.1)];
  const face = (...c: [number, number, number][]) => `M${c.map((q) => at(...q).join(" ")).join("L")}z`;
  const H = 2_600;
  const wall = hex(data.walls, "#f2efe9");
  const flat = (shape: string) => shape === "rug";
  const items = [...data.items].sort((a, b) => Number(flat(b.shape)) - Number(flat(a.shape)) || a.x + a.z + a.y * 0.6 - (b.x + b.z + b.y * 0.6));
  const drawn = items.map((i) => {
    const shape = SHAPES[i.shape] ?? SHAPES.block;
    const main = hex(i.finish, shape.colour);
    const side = Math.abs(i.turn % 180) > 45 && Math.abs(i.turn % 180) < 135;
    const [x0, z0] = [i.x - (side ? i.d : i.w) / 2, i.z - (side ? i.w : i.d) / 2];
    return farFirst(shape.build(i.w, i.h, i.d).map((p) => turnedPrim(p, i.w, i.d, i.turn))).map((p) => {
      const c = p.slot === "main" ? main : p.slot === "cushion" ? hex(i.extras?.cushion, shade(main, 6)) : p.slot === "second" ? hex(i.extras?.second, shade(main, 25)) : p.slot === "dark" || p.slot === "metal" ? hex(i.extras?.legs, FIXED[p.slot]) : FIXED[p.slot];
      const [x, y, z] = [x0 + p.at[0], i.y + p.at[1], z0 + p.at[2]];
      const [X, Y, Z] = [x + p.size[0], y + p.size[1], z + p.size[2]];
      const o = p.slot === "glass" ? ' opacity=".35"' : "";
      if (p.t !== "box") {
        const [cx, top] = at((x + X) / 2, Y, (z + Z) / 2);
        const [rx, h] = [Math.round((p.size[0] + p.size[2]) * 0.0306), Math.round(p.size[1] / 10)];
        if (p.t === "ball") return `<ellipse cx="${cx}" cy="${top + h / 2}" rx="${rx * 0.82}" ry="${Math.max(h / 2, rx * 0.5)}" fill="${shade(c, 8)}"${o}/>`;
        const ry = Math.round(rx * 0.577);
        return `<path d="M${cx - rx} ${top}v${h}a${rx} ${ry} 0 0 0 ${rx * 2} 0v${-h}z" fill="${shade(c, 16)}"${o}/><ellipse cx="${cx}" cy="${top}" rx="${rx}" ry="${ry}" fill="${c}"${o}/>`;
      }
      return `<path d="${face([x, Y, z], [X, Y, z], [X, Y, Z], [x, Y, Z])}" fill="${c}"${o}/><path d="${face([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z])}" fill="${shade(c, 11)}"${o}/><path d="${face([X, y, z], [X, y, Z], [X, Y, Z], [X, Y, z])}" fill="${shade(c, 25)}"${o}/>`;
    }).join("");
  });
  const back = `<path d="${face([0, 0, 0], [w, 0, 0], [w, H, 0], [0, H, 0])}" fill="${wall}"/><path d="${face([0, 0, 0], [0, 0, d], [0, H, d], [0, H, 0])}" fill="${shade(wall, 9)}"/><path d="${face([0, 0, 0], [w, 0, 0], [w, 0, d], [0, 0, d])}" fill="${hex(data.floor, "#d8d2c8")}"/>`;
  // Every number and colour in it is worked out above, and only plain colour codes are let through.
  return <svg aria-hidden viewBox={`${Math.round(-d * 0.0866) - 15} ${-H / 10 - 15} ${Math.round((w + d) * 0.0866) + 30} ${Math.round((w + d) * 0.05) + H / 10 + 30}`} className={`block w-full ${className ?? ""}`} strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: back + drawn.join("") }} />;
}

/** A room at a glance: simple blocks from above and to the side. */
export function ScenePicture({ data, mats, className }: { data: RoomData; mats: Mat[]; className?: string }) {
  const { w, d } = data.room;
  const colour = (id: string | null, other: string) => mats.find((m) => m.id === id)?.colour ?? other;
  const at = (x: number, y: number, z: number) => `${((x - z) * 0.866).toFixed(0)},${((x + z) * 0.5 - y).toFixed(0)}`;
  const H = 1900;
  const blocks = [
    ...data.units.map((u) => {
      const f = footprint(u, data.room);
      const y = u.kind === "wall" ? 1400 : 0;
      return { x: f.x[0], z: f.z[0], w: f.x[1] - f.x[0], d: f.z[1] - f.z[0], y, h: Math.min(u.h, H - y), c: colour(u.finish, "#c9b79c") };
    }),
    ...data.items.filter((i) => i.y < 800).map((i) => {
      const side = Math.abs(i.turn % 180) === 90;
      const [bw, bd] = side ? [i.d, i.w] : [i.w, i.d];
      return { x: i.x - bw / 2, z: i.z - bd / 2, w: bw, d: bd, y: i.y, h: Math.min(i.h, H), c: colour(i.finish, SHAPES[i.shape]?.colour ?? "#c9b79c") };
    }),
  ].sort((a, b) => a.x + a.z + (a.w + a.d) / 2 - (b.x + b.z + (b.w + b.d) / 2) || a.h - b.h);
  blocks.sort((a, b) => Number(b.h < 30) - Number(a.h < 30));
  // Inner walls are low, so every room can be seen into.
  const inner = (data.partitions ?? []).filter((p) => !p.door).flatMap((p) => p.path.slice(1).map((b, n) => ({ a: p.path[n], b, kind: p.kind })));
  const drawn = [...blocks.map((b) => ({ at: b.h < 30 ? -1 : b.x + b.z + (b.w + b.d) / 2, b, p: null })), ...inner.map((p) => ({ at: (p.a[0] + p.a[1] + p.b[0] + p.b[1]) / 2, b: null, p }))].sort((m, n) => m.at - n.at);
  const wall = colour(data.walls, "#f2efe9");
  return (
    <svg aria-hidden viewBox={`${-d * 0.866 - 200} ${-H - 200} ${(w + d) * 0.866 + 400} ${(w + d) * 0.5 + H + 400}`} className={`block w-full ${className ?? ""}`} strokeLinejoin="round">
      <polygon points={[at(0, 0, 0), at(w, 0, 0), at(w, H, 0), at(0, H, 0)].join(" ")} fill={wall} />
      <polygon points={[at(0, 0, 0), at(0, 0, d), at(0, H, d), at(0, H, 0)].join(" ")} style={{ fill: `color-mix(in srgb, ${wall}, #17130f 9%)` }} />
      <polygon points={outline(data.room).map(([x, z]) => at(x, 0, z)).join(" ")} fill={colour(data.floor, "#d8d2c8")} />
      {drawn.map(({ b, p }, n) => {
        if (p) return <polygon key={n} points={[at(p.a[0], 0, p.a[1]), at(p.b[0], 0, p.b[1]), at(p.b[0], 950, p.b[1]), at(p.a[0], 950, p.a[1])].join(" ")} style={{ fill: p.kind === "glass" ? "#9fc4d4" : p.kind === "slats" ? "#a67c52" : `color-mix(in srgb, ${wall}, #17130f 16%)` }} fillOpacity={p.kind === "glass" ? 0.45 : 0.95} />;
        const [X, Y, Z] = [b.x + b.w, b.y + b.h, b.z + b.d];
        return (
          <g key={n}>
            <polygon points={[at(b.x, Y, b.z), at(X, Y, b.z), at(X, Y, Z), at(b.x, Y, Z)].join(" ")} fill={b.c} />
            <polygon points={[at(b.x, b.y, Z), at(X, b.y, Z), at(X, Y, Z), at(b.x, Y, Z)].join(" ")} style={{ fill: `color-mix(in srgb, ${b.c}, #17130f 14%)` }} />
            <polygon points={[at(X, b.y, b.z), at(X, b.y, Z), at(X, Y, Z), at(X, Y, b.z)].join(" ")} style={{ fill: `color-mix(in srgb, ${b.c}, #17130f 30%)` }} />
          </g>
        );
      })}
    </svg>
  );
}
