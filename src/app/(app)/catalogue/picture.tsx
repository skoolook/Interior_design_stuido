import type { Trade } from "@/db/schema";
import { SHAPES, type Prim, type Slot } from "@/lib/shapes";
import { finishOf } from "@/lib/finish";
import { cx } from "@/components/ui";
import { swatch } from "@/components/room/swatch";

type P = { name: string; imageUrl: string | null; shape: string | null; trade?: Trade; widthMm: number | null; depthMm: number | null; heightMm: number | null };

const SURFACE: Partial<Record<Trade, string>> = { stone_tile: "mat-marble", flooring: "mat-oak", partitions: "mat-fluted", soft_furnishings: "mat-linen", ceilings: "mat-terrazzo", painting: "mat-sage", lighting: "mat-brass", glass_metal: "mat-brass", sanitary: "mat-marble", demolition: "mat-clay" };
const FIXED: Record<Exclude<Slot, "main" | "cushion" | "second">, string> = { dark: "#3a3a3c", metal: "#b3935a", white: "#f1efeb", glass: "#cfdde2", green: "#5f7a52", light: "#ffe6b8", screen: "#1b1c1f", wood: "#a67c52" };

const at = (x: number, y: number, z: number) => [(x - z) * 0.866, (x + z) * 0.5 - y];
const pts = (...c: [number, number, number][]) => c.map((q) => at(...q).map((n) => n.toFixed(0)).join(",")).join(" ");
const mix = (c: string, pct: number) => (pct ? `color-mix(in srgb, ${c}, #17130f ${pct}%)` : c);

function Solid({ p, colour }: { p: Prim; colour: string }) {
  const [x, y, z] = p.at;
  const [w, h, d] = p.size;
  const o = p.slot === "glass" ? 0.35 : 1;
  if (p.t === "box")
    return (
      <g opacity={o}>
        <polygon points={pts([x, y + h, z], [x + w, y + h, z], [x + w, y + h, z + d], [x, y + h, z + d])} style={{ fill: mix(colour, 0) }} />
        <polygon points={pts([x, y, z + d], [x + w, y, z + d], [x + w, y + h, z + d], [x, y + h, z + d])} style={{ fill: mix(colour, 11) }} />
        <polygon points={pts([x + w, y, z], [x + w, y, z + d], [x + w, y + h, z + d], [x + w, y + h, z])} style={{ fill: mix(colour, 25) }} />
      </g>
    );
  const [cx0, top] = at(x + w / 2, y + h, z + d / 2);
  const rx = ((w + d) / 2) * 0.612;
  if (p.t === "ball") return <ellipse cx={cx0} cy={top + h / 2} rx={rx * 0.82} ry={Math.max(h / 2, rx * 0.5)} opacity={o} style={{ fill: mix(colour, 8) }} />;
  const ry = rx * 0.577;
  return (
    <g opacity={o}>
      <path d={`M${cx0 - rx} ${top}v${h}a${rx} ${ry} 0 0 0 ${rx * 2} 0v${-h}z`} style={{ fill: mix(colour, 16) }} />
      <ellipse cx={cx0} cy={top} rx={rx} ry={ry} style={{ fill: colour }} />
    </g>
  );
}

/**
 * The order to paint in, far to near. One piece is behind another when it ends
 * before the other starts in any direction. Pieces that cut into each other have
 * no true order, so their middles decide.
 */
function farFirst(prims: Prim[]) {
  const key = (p: Prim) => p.at[0] + p.size[0] / 2 + p.at[1] + p.size[1] / 2 + p.at[2] + p.size[2] / 2;
  const behind = (a: Prim, b: Prim) => {
    let [yes, no] = [0, 0];
    for (const i of [0, 1, 2]) {
      const slack = Math.min(a.size[i], b.size[i]) * 0.35;
      if (a.at[i] + a.size[i] <= b.at[i] + slack) yes++;
      if (b.at[i] + b.size[i] <= a.at[i] + slack) no++;
    }
    return yes && !no;
  };
  const left = [...prims].sort((a, b) => key(a) - key(b));
  const out: Prim[] = [];
  while (left.length) {
    const n = left.findIndex((p) => !left.some((o) => o !== p && behind(o, p)));
    out.push(...left.splice(Math.max(0, n), 1));
  }
  return out;
}

/** The product's photo, a drawing to scale from its size, or the material itself. */
export function Picture({ p, className }: { p: P; className?: string }) {
  if (p.imageUrl)
    // eslint-disable-next-line @next/next/no-img-element -- pictures come from any supplier's site
    return <img src={p.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className={cx("w-full bg-white object-contain", className)} />;
  const { widthMm: w, depthMm: d, heightMm: h } = p;
  const shape = SHAPES[p.shape ?? "block"];
  if (!shape || !w || !d || !h || !p.shape) return <span aria-hidden className={cx("mat block", (p.trade && SURFACE[p.trade]) ?? "mat-linen", className)} />;
  const look = finishOf(p.name);
  // A tile or board is best shown as its own surface.
  if (p.shape === "sheet" && look) return <span aria-hidden className={cx("block", className)} style={{ ...swatch({ ...look, photo: null }), ...(look.pattern === "tile" && { backgroundSize: "56px 56px" }) }} />;
  const main = look?.colour ?? shape.colour;
  const parts = farFirst(shape.build(w, h, d));
  // Around what is drawn: a 50 m roll is drawn as a roll, not as 50 m.
  const max = (axis: 0 | 1 | 2) => Math.max(...parts.map((q) => q.at[axis] + q.size[axis]));
  const [W, H, D] = [max(0), max(1), max(2)];
  const [left, right, top, bottom] = [-D * 0.866, W * 0.866, -H, (W + D) * 0.5];
  const pad = Math.max(right - left, bottom - top) * 0.09;
  return (
    <span aria-hidden className={cx("block bg-neutral-100", className)}>
      <svg viewBox={`${left - pad} ${top - pad} ${right - left + pad * 2} ${bottom - top + pad * 2}`} className="h-full w-full" strokeLinejoin="round">
        {!shape.hang && <polygon points={pts([-pad / 3, 0, -pad / 3], [W + pad / 3, 0, -pad / 3], [W + pad / 3, 0, D + pad / 3], [-pad / 3, 0, D + pad / 3])} fill="#000" opacity="0.07" />}
        {parts.map((q, n) => <Solid key={n} p={q} colour={q.slot === "main" ? main : q.slot === "cushion" ? mix(main, 6) : q.slot === "second" ? mix(main, 25) : FIXED[q.slot]} />)}
      </svg>
    </span>
  );
}

/** A small picture beside a line of a quotation. Work has none, so its place stays empty. */
export function LinePic({ p, className }: { p: P | null; className?: string }) {
  const size = cx("h-14 w-14 shrink-0 overflow-hidden rounded-xl", className);
  return p ? <span aria-hidden className={cx("block", size)}><Picture p={p} className="h-full" /></span> : <span aria-hidden className={size} />;
}
