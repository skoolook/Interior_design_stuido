import { footprint, outline, type RoomData } from "@/lib/cabinet";
import type { Mats } from "@/lib/materials";
import { SAFETY } from "@/lib/shapes";
import { cx } from "@/components/ui";

export const Dim = ({ x1, y1, x2, y2, text, size }: { x1: number; y1: number; x2: number; y2: number; text: string; size: number }) => {
  const flat = y1 === y2;
  const t = size * 0.35;
  return (
    <g stroke="currentColor" strokeWidth={size * 0.06} className="text-neutral-600">
      <path d={`M${x1} ${y1}L${x2} ${y2}M${x1 - (flat ? 0 : t)} ${y1 - (flat ? t : 0)}L${x1 + (flat ? 0 : t)} ${y1 + (flat ? t : 0)}M${x2 - (flat ? 0 : t)} ${y2 - (flat ? t : 0)}L${x2 + (flat ? 0 : t)} ${y2 + (flat ? t : 0)}`} />
      <text x={(x1 + x2) / 2} y={(y1 + y2) / 2} dy={flat ? -size * 0.35 : 0} fontSize={size} textAnchor="middle" fill="currentColor" stroke="none" transform={flat ? undefined : `rotate(-90 ${(x1 + x2) / 2} ${(y1 + y2) / 2}) translate(0 ${-size * 0.35})`}>{text}</text>
    </g>
  );
};

/** The room from above, to scale. `small` leaves the sizes out; `safety` fades the furniture and marks the fire equipment. */
export function Plan({ data, mats, className, small, safety }: { data: RoomData; mats: Mats; className?: string; small?: boolean; safety?: boolean }) {
  const { w, d } = data.room;
  const size = Math.max(w, d) / 42;
  const colour = (id: string | null) => (id && mats[id]?.colour) || "#d9cfbf";
  const edge = small ? size : size * 4;
  const marked = data.items.filter((i) => SAFETY[i.shape]);
  return (
    <svg viewBox={`${-edge} ${-edge} ${w + (small ? size * 2 : size * 6)} ${d + (small ? size * 2 : size * 6)}`} className={cx("w-full", className)} role={small ? undefined : "img"} aria-hidden={small} aria-label={small ? undefined : `${safety ? "Fire safety plan" : "Floor plan"}, ${w} by ${d} mm`}>
      <polygon points={outline(data.room).map((p) => p.join()).join(" ")} fill={small ? "#fff" : "none"} stroke="currentColor" strokeWidth={size * (small ? 0.5 : 0.25)} />
      {!small && <Dim x1={0} y1={-size * 1.8} x2={w} y2={-size * 1.8} text={String(w)} size={size} />}
      {!small && <Dim x1={-size * 1.8} y1={d} x2={-size * 1.8} y2={0} text={String(d)} size={size} />}
      <g opacity={safety ? 0.35 : 1}>
        {data.items.filter((i) => !SAFETY[i.shape]).map((i) => <g key={i.id} transform={`translate(${i.x} ${i.z}) rotate(${-i.turn})`}><rect x={-i.w / 2} y={-i.d / 2} width={i.w} height={i.d} rx={30} fill={colour(i.finish)} fillOpacity={0.35} stroke="currentColor" strokeWidth={size * (small ? 0.18 : 0.08)} strokeDasharray={i.y > 0 ? `${size * 0.4}` : undefined} /></g>)}
        {data.partitions?.map((p) => <polyline key={p.id} points={p.path.map((q) => q.join()).join(" ")} fill="none" stroke={p.door ? "#b08a4a" : p.kind === "glass" ? "#5b93ad" : p.kind === "slats" ? "#8a5a3c" : "currentColor"} strokeWidth={p.door ? 40 : 100} strokeDasharray={p.kind === "slats" && !p.door ? "120 60" : undefined} />)}
        {data.units.map((u) => { const f = footprint(u, data.room); return <rect key={u.id} x={f.x[0]} y={f.z[0]} width={f.x[1] - f.x[0]} height={f.z[1] - f.z[0]} fill={colour(u.finish)} fillOpacity={0.75} stroke="currentColor" strokeWidth={size * (small ? 0.18 : 0.1)} strokeDasharray={u.kind === "wall" ? `${size * 0.4}` : undefined} />; })}
      </g>
      {!small && !safety && data.zones?.map((z) => <text key={z.name} x={z.x + z.w / 2} y={z.z + z.d / 2} fontSize={Math.max(size * 0.62, Math.min(size * 0.95, z.w / Math.max(4, z.name.length * 0.62)))} fontWeight={600} textAnchor="middle" fill="currentColor" stroke="#fff" strokeWidth={size * 0.25} paintOrder="stroke"><tspan>{z.name}</tspan><tspan x={z.x + z.w / 2} dy={size * 1.1} fontWeight={400} fontSize={size * 0.8}>{z.kind === "main" ? "" : `${((z.w * z.d) / 1e6).toFixed(1)} m²`}</tspan></text>)}
      {!small && (safety || !data.zones) && marked.map((i) => {
        const r = size * (safety ? 1.05 : 0.6);
        // Kept inside the walls, so marks on a wall can be read.
        const [x, y] = [Math.min(w - r, Math.max(r, i.x)), Math.min(d - r, Math.max(r, i.z))];
        return <g key={i.id}><circle cx={x} cy={y} r={r} fill={["exit_sign", "emergency_light"].includes(i.shape) ? "#1f6b3d" : "#a3231b"} />{safety && <text x={x} y={y} dy={size * 0.33} fontSize={size * 0.9} fontWeight={700} textAnchor="middle" fill="#fff">{SAFETY[i.shape].mark}</text>}</g>;
      })}
    </svg>
  );
}

/** A first layout to hand to the fire consultant. */
export function SafetyPlan({ data, mats }: { data: RoomData; mats: Mats }) {
  const counts = Object.entries(SAFETY).map(([shape, s]) => ({ ...s, shape, n: data.items.filter((i) => i.shape === shape).length }));
  const none = counts.every((c) => c.n === 0);
  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_16rem]">
      <figure className="min-w-0">
        <figcaption className="mb-2 font-semibold">Fire safety plan</figcaption>
        <Plan data={data} mats={mats} safety className="max-h-[34rem]" />
      </figure>
      <div className="space-y-4">
        {none && <p>Nothing placed yet. Add extinguishers, detectors, sprinklers and exit signs from the <strong>Fire safety</strong> category.</p>}
        <ul className="divide-y divide-neutral-100">
          {counts.map((c) => (
            <li key={c.shape} className={cx("flex items-center gap-3 py-2", c.n === 0 && "text-neutral-600")}>
              <span aria-hidden className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ background: ["EX", "EL"].includes(c.mark) ? "#1f6b3d" : "#a3231b" }}>{c.mark}</span>
              <span className="flex-1">{c.label}</span><span className="tabular-nums">{c.n || "None"}</span>
            </li>
          ))}
        </ul>
        <p className="text-neutral-600">A first layout for your fire consultant. It doesn&apos;t check the fire code, and only a licensed company can submit it.</p>
      </div>
    </div>
  );
}
