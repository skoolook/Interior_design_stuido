import type { TruckKey } from "@/lib/logistics";

const BODY: Record<TruckKey, number> = { pickup: 62, three: 84, seven: 108, ten: 128, trailer: 160 };
/** A truck of the right size, filled as far as its load fills it. */
export function TruckScene({ kind, full, className, label = `${full}% full` }: { kind: TruckKey; full: number; className?: string; label?: string }) {
  const w = BODY[kind], x = 170 - w, inner = w - 8, fill = Math.max(full ? 5 : 0, Math.round((inner * full) / 100));
  return (
    <svg viewBox="0 0 240 96" className={className} role="img" aria-label={label}>
      <rect x="0" y="86" width="240" height="2" rx="1" fill="var(--desk-line)" />
      <rect x={x} y="22" width={w} height="50" rx="7" fill="var(--desk-sheet)" stroke="var(--desk-line)" strokeWidth="2" />
      <rect x={x + 4} y="26" width={fill} height="42" rx="4" fill="var(--cash-in)" />
      {Array.from({ length: Math.floor(fill / 21) }, (_, i) => <path key={i} d={`M${x + 4 + (i + 1) * 21} 28v38`} stroke="var(--desk-sheet)" strokeWidth="1.500" opacity=".6" />)}
      <path d="M174 36h24a8 8 0 0 1 7 4l11 17a8 8 0 0 1 1 4v11h-43z" fill="var(--cash-out)" />
      <path d="M190 43h9l8 13h-17z" fill="var(--desk-sheet)" />
      <rect x={x} y="72" width={217 - x} height="5" rx="2" fill="#3f3f46" />
      {[x + 18, ...(w > 100 ? [x + 40] : []), ...(w > 140 ? [x + 62] : []), 196].map((c) => <g key={c}><circle cx={c} cy="78" r="10" fill="#27272a" /><circle cx={c} cy="78" r="4" fill="#a1a1aa" /></g>)}
    </svg>
  );
}
/** The way, sketched from where the areas really lie. */
export function WayMap({ points, className, label }: { points: { at: [number, number] | null; label: string }[]; className?: string; label?: string }) {
  const p = points.filter((x): x is { at: [number, number]; label: string } => !!x.at);
  if (p.length < 2) return null;
  const line = p.map((x) => x.at.join(" ")).join("L");
  return (
    <svg viewBox="0 0 100 100" className={className} role="img" aria-label={label ?? `The way: ${p.map((x) => x.label).join(", ")}`}>
      <path d={`M${line}`} fill="none" stroke="#d4d4d8" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <path d={`M${line}`} fill="none" stroke="var(--cash-in)" strokeWidth="1.800" strokeDasharray="3 2.500" strokeLinecap="round" strokeLinejoin="round" />
      {p.map((x, i) => <g key={i}><title>{x.label}</title><circle cx={x.at[0]} cy={x.at[1]} r={i ? 4.6 : 3} fill={i ? "var(--cash-in)" : "#27272a"} stroke="var(--desk-sheet)" strokeWidth="1.200" />{i > 0 && <text x={x.at[0]} y={x.at[1] + 1.8} textAnchor="middle" fontSize="5" fontWeight="600" fill="#fff">{i}</text>}</g>)}
    </svg>
  );
}
