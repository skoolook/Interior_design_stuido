import { footprint, outline, roomArea, type Item, type RoomData, type Zone } from "@/lib/cabinet";
import type { Mats } from "@/lib/materials";
import { WET, openings, swingOf } from "@/lib/openings";
import { SAFETY } from "@/lib/shapes";
import { ENGLISH, named, type Say } from "@/lib/say";
import { cx } from "@/components/ui";
import { FLAT, onPlan, symbol } from "./symbols";

export const Dim = ({ x1, y1, x2, y2, text, size }: { x1: number; y1: number; x2: number; y2: number; text: string; size: number }) => {
  const flat = y1 === y2;
  const t = size * 0.35;
  return (
    <g stroke="currentColor" strokeWidth={size * 0.06} >
      <path d={`M${x1} ${y1}L${x2} ${y2}M${x1 - (flat ? 0 : t)} ${y1 - (flat ? t : 0)}L${x1 + (flat ? 0 : t)} ${y1 + (flat ? t : 0)}M${x2 - (flat ? 0 : t)} ${y2 - (flat ? t : 0)}L${x2 + (flat ? 0 : t)} ${y2 + (flat ? t : 0)}`} />
      <text x={(x1 + x2) / 2} y={(y1 + y2) / 2} dy={flat ? -size * 0.35 : 0} fontSize={size} textAnchor="middle" fill="currentColor" stroke="none" transform={flat ? undefined : `rotate(-90 ${(x1 + x2) / 2} ${(y1 + y2) / 2}) translate(0 ${-size * 0.35})`}>{text}</text>
    </g>
  );
};

type Box = { x0: number; x1: number; y0: number; y1: number };
const inTheWay = (a: Box, b: Box) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
const boxOf = (i: Item): Box => { const a = (i.turn * Math.PI) / 180; const [p, q] = [(Math.abs(i.w * Math.cos(a)) + Math.abs(i.d * Math.sin(a))) / 2, (Math.abs(i.d * Math.cos(a)) + Math.abs(i.w * Math.sin(a))) / 2]; return { x0: i.x - p, x1: i.x + p, y0: i.z - q, y1: i.z + q }; };
const metres = (v: number) => (v / 1_000).toFixed(1);

/**
 * The name and size of a room on free floor. In a full room it says less, then
 * gets smaller, before it would cover a chair or a door.
 */
function label(z: Zone, name: string, stands: Box[], size: number) {
  const area = `${((z.w * z.d) / 1e6).toFixed(1)} m²`;
  const near = stands.filter((b) => b.x1 > z.x && b.x0 < z.x + z.w && b.y1 > z.z && b.y0 < z.z + z.d);
  const says = z.kind === "main" ? [[name]] : [[name, `${metres(z.w)} × ${metres(z.d)} m`, area], [name, area], [name]];
  const tiny = Math.min(size * 0.5, (z.w - 120) / (name.length * 0.6 + 0.4));
  let best = { x: z.x + z.w / 2, y: z.z + z.d / 2, w: z.w - 120, h: tiny * 1.62, font: tiny, words: [name] };
  let least = Infinity;
  for (const scale of [0.78, 0.62, 0.5, 0.42]) for (const words of says) {
    const font = size * scale;
    const [bw, bh] = [Math.max(words[0].length * 0.6, ...words.slice(1).map((t) => t.length * 0.48)) * font + font * 0.4, font * (0.5 + words.length * 1.12)];
    if (bw > z.w - 120 || bh > z.d - 120) continue;
    let found = Infinity;
    for (let a = 0; a <= 20; a++) for (let c = 0; c <= 20; c++) {
      const [x, y] = [z.x + 90 + bw / 2 + ((z.w - bw - 180) * a) / 20, z.z + 90 + bh / 2 + ((z.d - bh - 180) * c) / 20];
      const box = { x0: x - bw / 2, x1: x + bw / 2, y0: y - bh / 2, y1: y + bh / 2 };
      const over = near.reduce((t, b) => t + inTheWay(box, b), 0) / (bw * bh);
      const s = over * 100 + Math.hypot(x - z.x - z.w / 2, y - z.z - z.d / 2) / size / 100;
      if (s < least) [least, best] = [s, { x, y, w: bw, h: bh, font, words }];
      found = Math.min(found, over);
    }
    // Nothing covered: larger beats anything still to come.
    if (found < 0.004) return best;
  }
  return best;
}

/** The paper around the room, in mm. Pins on a plan need it too. */
export function paper(data: RoomData, small = false) {
  const { w, d } = data.room;
  const size = Math.max(w, d) / 38;
  const wall = data.zones?.length ? 200 : 120;
  const edge = small ? wall + size * 0.5 : size * 3.4;
  return { size, wall, edge, below: small ? edge : size * 3.6 };
}

const INK = "#2b2623";
/**
 * The room from above, to scale, drawn the way an architect does it: solid
 * walls, windows, doors with their swing, and furniture in thin lines. Always
 * dark ink on light paper. `small` leaves the sizes out, `safety` fades the
 * furniture and marks the fire equipment, `onZone` makes the rooms tappable.
 */
export function Plan({ data, mats, className, small, safety, onZone, zone, t = ENGLISH.t }: { /** Leave it out for English. */ t?: Say; data: RoomData; mats: Mats; className?: string; small?: boolean; safety?: boolean; onZone?: (z: Zone) => void; zone?: string | null }) {
  const { w, d } = data.room;
  const thin = Math.max(w, d) / (small ? 260 : 900);
  const { size, wall, edge, below } = paper(data, small);
  const tint = (id: string | null) => (id && mats[id]?.colour) || "#e9dfcf";
  const marked = data.items.filter((i) => SAFETY[i.shape]);
  const shown = data.items.filter((i) => !SAFETY[i.shape] && onPlan(i.shape)).sort((a, b) => Number(FLAT.has(b.shape)) - Number(FLAT.has(a.shape)) || a.y - b.y);
  const { windows, entry } = openings(data);
  const around = outline(data.room).map((p) => p.join()).join(" ");
  const rooms = (data.zones ?? []).filter((z) => z.kind !== "main");
  const stands = [...shown.filter((i) => !FLAT.has(i.shape)).map(boxOf), ...data.units.map((u) => { const f = footprint(u, data.room); return { x0: f.x[0], x1: f.x[1], y0: f.z[0], y1: f.z[1] }; }), ...rooms.map((z) => ({ x0: z.x, x1: z.x + z.w, y0: z.z, y1: z.z + z.d, zone: z.name })),
    ...(data.partitions ?? []).filter((p) => p.door).map((p) => { const [a, b] = p.path; const s = swingOf(data, p); const xs = [a[0], b[0], a[0] - (b[1] - a[1]) * s, b[0] - (b[1] - a[1]) * s]; const ys = [a[1], b[1], a[1] + (b[0] - a[0]) * s, b[1] + (b[0] - a[0]) * s]; return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; }),
    ...(entry ? [{ x0: entry.x - entry.w / 2, x1: entry.x + entry.w / 2, y0: d - entry.w / 2, y1: d }] : [])];
  const boards = data.floor && ["wood", "planks"].includes(mats[data.floor]?.pattern ?? "");
  const step = w > 12_000 ? 5_000 : w > 5_000 ? 2_000 : 1_000;
  const id = `pl-${w}-${d}-${data.items.length}${small ? "s" : ""}${safety ? "f" : ""}`;
  return (
    <svg viewBox={`${-edge} ${-edge} ${w + edge * 2} ${d + edge + below}`} className={cx("drawing w-full", small ? "rounded-xl" : "rounded-2xl", className)} role={small ? undefined : onZone ? "group" : "img"} aria-hidden={small} aria-label={small ? undefined : t(safety ? "Fire safety plan, {n} by {m} mm" : "Floor plan, {n} by {m} mm", { n: w, m: d })} style={{ color: INK, direction: "ltr" }}>
      <defs>
        <pattern id={`${id}-t`} width={600} height={600} patternUnits="userSpaceOnUse"><path d="M600 0H0V600" fill="none" stroke="#c9d3d6" strokeWidth={thin * 0.8} /></pattern>
        <pattern id={`${id}-b`} width={1_800} height={360} patternUnits="userSpaceOnUse"><path d="M0 0H1800M0 180H1800M300 0V180M1200 180V360" fill="none" stroke="#e2d3ba" strokeWidth={thin * 0.8} /></pattern>
      </defs>
      <rect x={-edge} y={-edge} width={w + edge * 2} height={d + edge + below} fill="#fffdf9" />
      <polygon points={around} fill={boards ? `url(#${id}-b)` : "#fffdf9"} />
      {rooms.map((z) => <rect key={z.name} x={z.x} y={z.z} width={z.w} height={z.d} fill={WET.has(z.kind) ? "#f4f8f8" : zone === z.name ? "#fbeee4" : "transparent"} />)}
      {rooms.filter((z) => WET.has(z.kind)).map((z) => <rect key={z.name} x={z.x} y={z.z} width={z.w} height={z.d} fill={`url(#${id}-t)`} />)}

      <g opacity={safety ? 0.35 : 1} strokeLinejoin="round" strokeLinecap="round">
        <g stroke="#6a5f56" strokeWidth={thin}>
          {shown.map((i) => <g key={i.id} transform={`translate(${i.x} ${i.z}) rotate(${-i.turn})`} fill={i.finish ? `color-mix(in srgb, ${tint(i.finish)} 34%, #fff)` : "#fff"} strokeDasharray={i.y > 1_200 ? `${thin * 5}` : undefined}>{symbol(i.shape, i.w, i.d)}</g>)}
          {data.units.map((u) => { const f = footprint(u, data.room); return <rect key={u.id} x={f.x[0]} y={f.z[0]} width={f.x[1] - f.x[0]} height={f.z[1] - f.z[0]} fill={`color-mix(in srgb, ${tint(u.finish)} 45%, #fff)`} strokeDasharray={u.kind === "wall" ? `${thin * 5}` : undefined} />; })}
        </g>
        {/* The outer wall stands outside the measured floor. */}
        <polygon points={around} fill="none" stroke={INK} strokeWidth={wall * 2} strokeLinejoin="miter" mask={`url(#${id}-m)`} />
        <mask id={`${id}-m`} maskUnits="userSpaceOnUse" x={-edge} y={-edge} width={w + edge * 2} height={d + edge + below}><rect x={-edge} y={-edge} width={w + edge * 2} height={d + edge + below} fill="#fff" /><polygon points={around} fill="#000" /></mask>
        {windows.map((v) => {
          const flat = v.side === "back" || v.side === "front";
          const at = v.side === "back" || v.side === "left" ? -wall : v.side === "front" ? d : w;
          const run = v.to - v.from;
          const [x, y, a, b] = flat ? [v.from, at, run, wall] : [at, v.from, wall, run];
          return <g key={`${v.side}${v.from}`} stroke={INK} strokeWidth={thin}><rect x={x} y={y} width={a} height={b} fill="#fff" /><path d={flat ? `M${x} ${y + wall * 0.38}H${x + a}M${x} ${y + wall * 0.62}H${x + a}` : `M${x + wall * 0.38} ${y}V${y + b}M${x + wall * 0.62} ${y}V${y + b}`} stroke="#4f8ba6" /></g>;
        })}
        {data.partitions?.map((p) => {
          const line = p.path.map((q) => q.join()).join(" ");
          if (p.door) {
            const [a, b] = p.path;
            const s = swingOf(data, p);
            const [vx, vy] = [b[0] - a[0], b[1] - a[1]];
            const [ox, oy] = [a[0] - vy * s, a[1] + vx * s];
            return <g key={p.id} strokeWidth={thin} stroke={INK} strokeLinecap="butt"><path d={`M${a.join(" ")}L${ox} ${oy}`} strokeWidth={small ? thin * 1.6 : 45} /><path d={`M${ox} ${oy}A${Math.hypot(vx, vy)} ${Math.hypot(vx, vy)} 0 0 ${s === 1 ? 0 : 1} ${b.join(" ")}`} fill="none" stroke="#8d8177" /></g>;
          }
          if (p.kind === "glass") return <g key={p.id} fill="none" strokeLinecap="butt"><polyline points={line} stroke={INK} strokeWidth={90} /><polyline points={line} stroke="#cfe5ee" strokeWidth={90 - thin * 2} /></g>;
          return <polyline key={p.id} points={line} fill="none" stroke={p.kind === "slats" ? "#8a5a3c" : INK} strokeWidth={p.kind === "slats" ? 80 : 110} strokeLinecap={p.kind === "slats" ? "butt" : "square"} strokeDasharray={p.kind === "slats" ? "120 60" : undefined} />;
        })}
        {entry && (
          <g strokeWidth={thin} stroke={INK} fill="none">
            <rect x={entry.x - entry.w / 2} y={d} width={entry.w} height={wall} fill="#fffdf9" stroke="none" />
            {[-1, 1].map((s) => <g key={s}><path d={`M${entry.x + (s * entry.w) / 2} ${d}V${d - entry.w / 2}`} strokeWidth={small ? thin * 1.6 : 50} strokeLinecap="butt" /><path d={`M${entry.x + (s * entry.w) / 2} ${d - entry.w / 2}A${entry.w / 2} ${entry.w / 2} 0 0 ${s === 1 ? 0 : 1} ${entry.x} ${d}`} stroke="#8d8177" /></g>)}
          </g>
        )}
      </g>

      {!small && (
        <g>
          <Dim x1={0} y1={-size * 1.9} x2={w} y2={-size * 1.9} text={String(w)} size={size * 0.8} />
          <Dim x1={-size * 1.9} y1={d} x2={-size * 1.9} y2={0} text={String(d)} size={size * 0.8} />
          {entry && <g><path d={`M${entry.x - size * 0.4} ${d + wall + size * 0.95}L${entry.x} ${d + wall + size * 0.25}L${entry.x + size * 0.4} ${d + wall + size * 0.95}Z`} fill="#ab4727" /><text x={entry.x} y={d + wall + size * 1.75} fontSize={size * 0.72} fontWeight={600} textAnchor="middle" fill="currentColor">{t("Entrance")}</text></g>}
          <g transform={`translate(0 ${d + size * 2.9})`} fontSize={size * 0.62} fill="currentColor">
            <rect width={step / 2} height={size * 0.18} /><rect x={step / 2} width={step / 2} height={size * 0.18} fill="#fff" stroke="currentColor" strokeWidth={thin} />
            <text x={step + size * 0.35} dy={size * 0.3}>{step / 1_000} m</text>
            <text x={w} dy={size * 0.3} textAnchor="end">{t("{n} m² inside the walls", { n: roomArea(data.room).toFixed(0) })}</text>
          </g>
        </g>
      )}
      {!small && !safety && (data.zones ?? []).map((z) => {
        // The open floor is what the other rooms leave.
        const l = label(z, named(t, z.name), stands.filter((b) => !("zone" in b) || (z.kind === "main" && b.zone !== z.name)), size);
        return (
          <g key={z.name} fontSize={l.font} textAnchor="middle" fill="currentColor">
            {onZone && z.kind !== "main" && <rect x={z.x} y={z.z} width={z.w} height={z.d} fill="transparent" className="cursor-pointer" onClick={() => onZone(z)} />}
            <g pointerEvents="none"><rect x={l.x - l.w / 2} y={l.y - l.h / 2} width={l.w} height={l.h} rx={l.font * 0.3} fill="#fffdf9" fillOpacity={0.94} />
              {l.words.map((says, n) => <text key={n} x={l.x} y={l.y - l.h / 2 + l.font * (1.05 + n * 1.12)} fontWeight={n ? 400 : 650} fontSize={n ? l.font * 0.86 : l.font}>{says}</text>)}</g>
          </g>
        );
      })}
      {!small && (safety || !data.zones) && marked.map((i) => {
        const r = size * (safety ? 0.95 : 0.55);
        // Kept inside the walls, so marks on a wall can be read.
        const [x, y] = [Math.min(w - r, Math.max(r, i.x)), Math.min(d - r, Math.max(r, i.z))];
        return <g key={i.id}><circle cx={x} cy={y} r={r} fill={["exit_sign", "emergency_light"].includes(i.shape) ? "#1f6b3d" : "#a3231b"} />{safety && <text x={x} y={y} dy={size * 0.3} fontSize={size * 0.8} fontWeight={700} textAnchor="middle" fill="#fff">{SAFETY[i.shape].mark}</text>}</g>;
      })}
    </svg>
  );
}

/** A first layout to hand to the fire consultant. */
export function SafetyPlan({ data, mats, t = ENGLISH.t }: { t?: Say; data: RoomData; mats: Mats }) {
  const counts = Object.entries(SAFETY).map(([shape, s]) => ({ ...s, shape, n: data.items.filter((i) => i.shape === shape).length }));
  const none = counts.every((c) => c.n === 0);
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_16rem]">
      <figure className="min-w-0">
        <figcaption className="mb-2 font-semibold">{t("Fire safety plan")}</figcaption>
        <Plan t={t} data={data} mats={mats} safety className="max-h-[34rem]" />
      </figure>
      <div className="space-y-4">
        {none && <p>{t("Nothing placed yet. Add extinguishers, detectors, sprinklers and exit signs from the category “Fire safety”.")}</p>}
        <ul className="divide-y divide-neutral-100">
          {counts.map((c) => (
            <li key={c.shape} className={cx("flex items-center gap-3 py-2", c.n === 0 && "text-neutral-600")}>
              <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: ["EX", "EL"].includes(c.mark) ? "#1f6b3d" : "#a3231b" }}>{c.mark}</span>
              <span className="flex-1">{t(c.label)}</span><span className="tabular-nums">{c.n || t("None")}</span>
            </li>
          ))}
        </ul>
        <p className="text-neutral-600">{t("A first layout for your fire consultant. It doesn't check the fire code, and only a licensed company can submit it.")}</p>
      </div>
    </div>
  );
}
