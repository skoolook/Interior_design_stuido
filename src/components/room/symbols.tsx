/**
 * Furniture the way a plan shows it: seen from above, to scale, in thin lines.
 * Each is drawn round its own middle with its back at the top, and turned by
 * the plan. Sizes in mm.
 */
import type { ReactNode } from "react";
import { SHAPES } from "@/lib/shapes";

type Draw = (w: number, d: number) => ReactNode;
const R = ({ x, y, w, d, r = 20, k }: { x: number; y: number; w: number; d: number; r?: number; k?: string }) => <rect x={x} y={y} width={Math.max(1, w)} height={Math.max(1, d)} rx={Math.min(r, w / 2, d / 2)} className={k} />;
/** Lines on top of a shape, without a filling. */
const L = ({ d }: { d: string }) => <path d={d} fill="none" />;
const body: Draw = (w, d) => <R x={-w / 2} y={-d / 2} w={w} d={d} />;
const many = (n: number, f: (i: number) => ReactNode) => Array.from({ length: Math.max(0, n) }, (_, i) => f(i));

/** A seat with its back rest at the top. */
const seatOf = (arms: boolean, w: number, d: number) => (
  <>
    <R x={-w / 2} y={-d / 2 + d * 0.1} w={w} d={d * 0.9} r={w * 0.22} />
    <R x={-w / 2 + (arms ? 0 : w * 0.06)} y={-d / 2} w={w * (arms ? 1 : 0.88)} d={d * 0.2} r={d * 0.1} />
    {arms && <L d={`M${-w * 0.36} ${-d * 0.28}V${d * 0.42}M${w * 0.36} ${-d * 0.28}V${d * 0.42}`} />}
  </>
);
const seat = (arms: boolean): Draw => function drawSeat(w, d) { return seatOf(arms, w, d); };
const sofa = (w: number, d: number, top = -d / 2): ReactNode => {
  const arm = Math.min(200, w * 0.13);
  const n = Math.max(1, Math.round((w - 2 * arm) / 780));
  const each = (w - 2 * arm) / n;
  return (
    <>
      <R x={-w / 2} y={top} w={w} d={d} r={70} />
      <L d={`M${-w / 2 + arm} ${top + d}V${top + d * 0.26}H${w / 2 - arm}V${top + d}`} />
      {many(n, (i) => <R key={i} x={-w / 2 + arm + each * i + 15} y={top + d * 0.28} w={each - 30} d={d * 0.68} r={60} />)}
    </>
  );
};
const bench: Draw = (w, d) => (
  <>
    {body(w, d)}
    {d > 1_000 ? <L d={`M${-w / 2} 0H${w / 2}M${-w / 2} ${-d * 0.1}H${w / 2}M${-w / 2} ${d * 0.1}H${w / 2}`} /> : <L d={`M${-w / 2} ${-d * 0.24}H${w / 2}`} />}
    {many(Math.max(0, Math.round(w / 750) - 1), (i) => { const x = -w / 2 + (w / Math.round(w / 750)) * (i + 1); return <L key={i} d={`M${x} ${d > 1_000 ? -d / 2 : -d * 0.24}V${d / 2}`} />; })}
  </>
);
const bed: Draw = (w, d) => {
  const two = w > 1_300;
  const pw = two ? w * 0.4 : w * 0.7;
  return (
    <>
      <R x={-w / 2} y={-d / 2} w={w} d={d} r={40} />
      <L d={`M${-w / 2} ${-d / 2 + 90}H${w / 2}`} />
      {many(two ? 2 : 1, (i) => <R key={i} x={two ? (i ? w * 0.05 : -w * 0.05 - pw) : -pw / 2} y={-d / 2 + 150} w={pw} d={330} r={90} />)}
      <L d={`M${-w / 2 + 30} ${-d / 2 + 720}H${w / 2 - 30}M${-w / 2 + 30} ${-d / 2 + 640}H${w / 2 - 30}M${w / 2 - 30} ${-d / 2 + 720}L${w / 2 - Math.min(620, w * 0.4)} ${-d / 2 + 1_250}L${w / 2 - 30} ${-d / 2 + 1_250}`} />
    </>
  );
};
const oval = (w: number, d: number, y = 0, k?: string) => <ellipse cx={0} cy={y} rx={w / 2} ry={d / 2} className={k} />;
const screenOn = (x: number, y: number, back = false) => <><R x={x - 270} y={y - 25} w={540} d={50} r={10} k="dark" /><R x={x - 220} y={y + (back ? -230 : 110)} w={440} d={130} r={15} /></>;
const desk: Draw = (w, d) => <>{body(w, d)}{w >= 1_000 && screenOn(0, d * 0.16, true)}</>;
/** Desks on one or both sides of a middle line. */
const workstation: Draw = (w, d) => {
  const both = d > 1_050;
  const n = Math.max(1, Math.round(w / 1_400));
  return (
    <>
      {body(w, d)}
      {both && <L d={`M${-w / 2} 0H${w / 2}`} />}
      {many(n, (i) => { const x = -w / 2 + (w / n) * (i + 0.5); return <g key={i}>{i > 0 && <L d={`M${x - w / n / 2} ${-d / 2}V${d / 2}`} />}{screenOn(x, both ? -170 : -d * 0.2, both)}{both && screenOn(x, 170)}</g>; })}
    </>
  );
};
const shelves: Draw = (w, d) => <>{body(w, d)}{many(Math.max(0, Math.round(w / 600) - 1), (i) => { const x = -w / 2 + (w / Math.round(w / 600)) * (i + 1); return <L key={i} d={`M${x} ${-d / 2}V${d / 2}`} />; })}<L d={`M${-w / 2} ${d / 2 - 40}H${w / 2}`} /></>;
/** Seen with its doors shut: a cross shows it reaches the ceiling. */
const tall: Draw = (w, d) => <>{body(w, d)}<L d={`M${-w / 2} ${-d / 2}L${w / 2} ${d / 2}M${w / 2} ${-d / 2}L${-w / 2} ${d / 2}`} /></>;
const wardrobe: Draw = (w, d) => <>{body(w, d)}<L d={`M${-w / 2 + 40} 0H${w / 2 - 40}`} />{many(Math.floor(w / 170) - 1, (i) => <L key={i} d={`M${-w / 2 + 170 * (i + 1)} ${-d * 0.36}l${i % 3 ? 25 : -30} ${d * 0.72}`} />)}</>;
const plant: Draw = (w, d) => { const r = Math.min(w, d) / 2; return <g className="leaf"><circle r={r} />{many(8, (i) => { const a = (i * Math.PI) / 4; return <path key={i} d={`M0 0Q${Math.cos(a - 0.35) * r * 0.7} ${Math.sin(a - 0.35) * r * 0.7} ${Math.cos(a) * r} ${Math.sin(a) * r}Q${Math.cos(a + 0.35) * r * 0.7} ${Math.sin(a + 0.35) * r * 0.7} 0 0`} />; })}</g>; };
const thin: Draw = (w, d) => d > 250 ? body(w, d) : <R x={-w / 2} y={-d / 2} w={w} d={Math.max(50, d)} r={5} k="dark" />;
const corner: Draw = (w, d) => { const t = Math.min(950, d * 0.5); const s = Math.min(980, w * 0.4); return <><R x={-w / 2} y={-d / 2 + t - 80} w={s} d={d - t + 80} r={70} /><L d={`M${-w / 2 + 200} ${-d / 2 + t}V${d / 2}`} />{sofa(w, t, -d / 2)}</>; };
const uSofa: Draw = (w, d) => { const t = Math.min(950, d * 0.45); return <><R x={-w / 2} y={-d / 2 + t - 80} w={t} d={d - t + 80} r={70} /><R x={w / 2 - t} y={-d / 2 + t - 80} w={t} d={d - t + 80} r={70} />{sofa(w, t, -d / 2)}</>; };
const round: Draw = (w, d) => oval(w, d);
const table: Draw = (w, d) => <><R x={-w / 2} y={-d / 2} w={w} d={d} r={30} />{w > 1_100 && d > 650 && <R x={-w / 2 + 70} y={-d / 2 + 70} w={w - 140} d={d - 140} r={15} />}</>;
const counter: Draw = (w, d) => <>{body(w, d)}<L d={`M${-w / 2} ${d / 2 - Math.min(260, d * 0.35)}H${w / 2}`} /></>;

const DRAW: Record<string, Draw> = {
  chair: seat(false), office_chair: seat(true), tub_chair: (w, d) => <><R x={-w / 2} y={-d / 2} w={w} d={d} r={w * 0.4} /><R x={-w * 0.32} y={-d * 0.26} w={w * 0.64} d={d * 0.7} r={w * 0.25} /></>, stool: round, pouf: round, salon_chair: seat(true),
  armchair: (w, d) => sofa(w, d), recliner: (w, d) => sofa(w, d), sofa: (w, d) => sofa(w, d), outdoor_sofa: (w, d) => sofa(w, d), corner_sofa: corner, u_sofa: uSofa, majlis: bench, banquette: bench, pod: bench,
  table, meeting_table: table, coffee_table: table, display: table, high_table: (w, d) => (w > d * 1.4 ? table(w, d) : oval(w, d)), round_table: round, round_coffee: round,
  desk, exec_desk: desk, workstation, corner_desk: (w, d) => { const t = Math.min(800, d * 0.5); return <><path d={`M${-w / 2} ${-d / 2}H${w / 2}V${-d / 2 + t}H${-w / 2 + t * 0.75}V${d / 2}H${-w / 2}Z`} />{screenOn(0, -d / 2 + 180)}</>; },
  reception: counter, counter, reception_curved: (w, d) => <><path d={`M${-w / 2} ${-d * 0.1}Q0 ${d * 1.05} ${w / 2} ${-d * 0.1}V${-d / 2}H${-w / 2}Z`} /><L d={`M${-w / 2} ${-d * 0.25}Q0 ${d * 0.72} ${w / 2} ${-d * 0.25}`} /></>,
  bed, bunk_bed: bed, bunk_low: bed, couch: (w, d) => <><R x={-w / 2} y={-d / 2} w={w} d={d} r={60} />{w > d ? <R x={-w / 2 + 60} y={-d * 0.35} w={330} d={d * 0.7} r={60} /> : <R x={-w * 0.35} y={-d / 2 + 60} w={w * 0.7} d={330} r={60} />}</>,
  sunbed: (w, d) => <><R x={-w / 2} y={-d / 2} w={w} d={d} r={40} /><L d={`M${-w / 2} ${-d / 2 + d * 0.32}H${w / 2}`} /></>,
  toilet: (w, d) => <><R x={-w / 2} y={-d / 2} w={w} d={d * 0.28} r={20} />{oval(w * 0.84, d * 0.7, d * 0.14)}{oval(w * 0.56, d * 0.46, d * 0.16)}</>,
  cubicle: (w, d) => <>{body(w, d)}<g transform={`translate(0 ${-d / 2 + 330})`}><R x={-190} y={-320} w={380} d={150} /><ellipse cy={60} rx={180} ry={235} /></g><L d={`M${-w * 0.34} ${d / 2}L${-w * 0.34 + w * 0.1} ${d / 2 - w * 0.66}`} /></>,
  basin: (w, d) => <>{oval(w, d)}{oval(w * 0.7, d * 0.62, d * 0.04)}<circle r={18} /></>,
  vanity: (w, d) => <>{body(w, d)}{many(Math.max(1, Math.floor(w / 580)), (i) => { const n = Math.max(1, Math.floor(w / 580)); const x = -w / 2 + (w / n) * (i + 0.5); return <g key={i} transform={`translate(${x} 0)`}>{oval(420, Math.min(320, d * 0.62), d * 0.05)}<R x={-15} y={-d / 2 + 40} w={30} d={90} r={5} /></g>; })}</>,
  shower: (w, d) => <>{body(w, d)}<L d={`M${-w / 2} ${-d / 2}L${w / 2} ${d / 2}M${w / 2} ${-d / 2}L${-w / 2} ${d / 2}`} /><circle r={55} /></>,
  bathtub: (w, d) => <>{body(w, d)}<R x={-w / 2 + 70} y={-d / 2 + 70} w={w - 140} d={d - 140} r={260} /><circle cx={-w / 2 + 230} r={28} /></>,
  hob: (w, d) => <><R x={-w / 2} y={-d / 2} w={w} d={d} />{[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => <circle key={`${a}${b}`} cx={a * w * 0.25} cy={b * d * 0.24} r={Math.min(w, d) * 0.15} />)}</>,
  fridge: tall, appliance: tall, washer: (w, d) => <>{body(w, d)}<circle r={Math.min(w, d) * 0.34} /></>,
  cabinet: tall, lockers: shelves, bookcase: shelves, gondola: (w, d) => <>{shelves(w, d)}<L d={`M${-w / 2} 0H${w / 2}`} /></>, glass_case: counter, glass_ward: wardrobe, clothes_rail: wardrobe, drawers: shelves, sideboard: shelves, tv_unit: shelves, tv_wall: thin, dresser: counter,
  booth: (w, d) => <>{body(w, d)}<R x={-w * 0.32} y={-d * 0.4} w={w * 0.64} d={d * 0.3} r={40} /><L d={`M${-w * 0.4} ${d / 2}A${w * 0.8} ${w * 0.8} 0 0 0 ${w * 0.4} ${d / 2 - 1}`} /></>,
  planter: plant, planter_box: (w, d) => <>{body(w, d)}{many(Math.max(1, Math.round(w / 450)), (i) => <g key={i} transform={`translate(${-w / 2 + (w / Math.max(1, Math.round(w / 450))) * (i + 0.5)} 0)`}>{plant(Math.min(440, d), Math.min(440, d))}</g>)}</>, moss: thin,
  rug: (w, d) => <g className="rug"><R x={-w / 2} y={-d / 2} w={w} d={d} r={10} /><R x={-w / 2 + 120} y={-d / 2 + 120} w={w - 240} d={d - 240} r={10} /></g>,
  screen: thin, glass_partition: thin, screen_soft: thin, whiteboard: thin, screen_tv: thin, wall_panel: thin, wall_panel_soft: thin, mirror: thin, slab: thin,
  floor_lamp: (w, d) => <>{oval(w, d)}<circle r={w * 0.12} /></>, table_lamp: round, parcel: round,
  parasol: (w, d) => <g className="rug">{oval(w, d)}<L d={`M${-w / 2} 0H${w / 2}M0 ${-d / 2}V${d / 2}`} /></g>, pergola: (w, d) => <g className="rug">{body(w, d)}</g>,
};
/** Hangs from the ceiling or is too small to matter: it belongs on another drawing. */
export const onPlan = (shape: string) => SHAPES[shape]?.hang !== "ceiling" && !["art", "wall_light", "hood", "curtain", "blind", "door", "fan"].includes(shape);
/** Lies on the floor, so everything else is drawn over it. */
export const FLAT = new Set(["rug", "pergola", "parasol"]);
export const symbol = (shape: string, w: number, d: number): ReactNode => (DRAW[shape] ?? body)(w, d);
