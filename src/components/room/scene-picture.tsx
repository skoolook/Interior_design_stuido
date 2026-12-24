import { footprint, type RoomData } from "@/lib/cabinet";
import type { Mat } from "@/lib/materials";
import { SHAPES } from "@/lib/shapes";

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
  const wall = colour(data.walls, "#f2efe9");
  return (
    <svg aria-hidden viewBox={`${-d * 0.866 - 200} ${-H - 200} ${(w + d) * 0.866 + 400} ${(w + d) * 0.5 + H + 400}`} className={`block w-full ${className ?? ""}`} strokeLinejoin="round">
      <polygon points={[at(0, 0, 0), at(w, 0, 0), at(w, H, 0), at(0, H, 0)].join(" ")} fill={wall} />
      <polygon points={[at(0, 0, 0), at(0, 0, d), at(0, H, d), at(0, H, 0)].join(" ")} style={{ fill: `color-mix(in srgb, ${wall}, #17130f 9%)` }} />
      <polygon points={[at(0, 0, 0), at(w, 0, 0), at(w, 0, d), at(0, 0, d)].join(" ")} fill={colour(data.floor, "#d8d2c8")} />
      {blocks.map((b, n) => {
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
