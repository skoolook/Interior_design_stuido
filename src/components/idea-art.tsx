/** A small still life for each kind of ready work, so a card is recognised before it is read. Colours are fixed: they are pictures, not theme. */
type Art = "order" | "price" | "bill" | "plan" | "design" | "ask" | "gate" | "people" | "auto";
const OF: Record<string, Art> = { po: "order", submit: "order", award: "order", quote: "price", draft: "price", bill: "bill", invoice: "bill", plan: "plan", options: "design", rfq: "ask", bargain: "ask", ask: "ask", pass: "gate", give: "people", share: "people", auto: "auto" };
const WALL: Record<Art, [string, string]> = {
  order: ["#e9c3a6", "#b5714a"], price: ["#d9dfd0", "#8d9c80"], bill: ["#e8dcc6", "#b99a62"], plan: ["#cfd9e3", "#7389a0"], design: ["#efe3d3", "#c39a6b"],
  ask: ["#f0d3c4", "#c4714c"], gate: ["#d5dbe0", "#5d6f82"], people: ["#dbe3d6", "#6f8668"], auto: ["#38383d", "#232326"],
};
const At = ({ n, children }: { n: number; children: React.ReactNode }) => <g className="room-part" style={{ animationDelay: `${120 + n * 90}ms` }}>{children}</g>;

const Crate = ({ x, y, w = 74, h = 54, c = "#c58d5c" }: { x: number; y: number; w?: number; h?: number; c?: string }) => (
  <g transform={`translate(${x} ${y})`}><rect width={w} height={h} rx="4" fill={c} /><path d={`M0 ${h / 3}h${w}M0 ${(h / 3) * 2}h${w}`} stroke="#000" strokeOpacity="0.14" strokeWidth="2" /><rect x={w / 2 - 7} width="14" height={h} fill="#fff" fillOpacity="0.32" /></g>
);
const Head = ({ x, c }: { x: number; c: string }) => <g><path d={`M${x - 34} 150c0-34 14-46 34-46s34 12 34 46z`} fill={c} /><circle cx={x} cy="80" r="19" fill="#e8b792" /><path d={`M${x - 19} 78c0-26 38-26 38 0-10-8-26-8-38 0z`} fill="#3a2a20" /></g>;

function Scene({ kind }: { kind: Art }) {
  switch (kind) {
    case "order": return <><At n={0}><Crate x={112} y={92} w={88} h={58} /></At><At n={1}><Crate x={206} y={104} w={62} h={46} c="#a86f43" /></At><At n={2}><Crate x={134} y={48} w={60} h={44} c="#dba877" /></At><At n={3}><path d="M150 48c-4-24 8-34 14-34M164 48c0-18 4-30 16-32" stroke="#48603f" strokeWidth="6" strokeLinecap="round" fill="none" /></At></>;
    case "price": return <><At n={0}><g transform="rotate(-5 160 90)"><rect x="104" y="28" width="104" height="134" rx="8" fill="#fffdf8" /><path d="M120 52h44M120 72h70M120 88h70M120 104h70" stroke="#c9c6bd" strokeWidth="5" strokeLinecap="round" /><path d="M156 130h36" stroke="#1d1d1f" strokeWidth="8" strokeLinecap="round" /></g></At>{["#c4714c", "#8b6a50", "#6f8668", "#e3c27a"].map((c, n) => <At key={c} n={n + 1}><rect x="208" y="58" width="34" height="86" rx="7" fill={c} transform={`rotate(${n * 14 - 8} 225 140)`} /></At>)}</>;
    case "bill": return <><At n={0}><path d="M112 20h100v120l-12.500-9-12.500 9-12.500-9-12.500 9-12.500-9-12.500 9-12.500-9-12.500 9z" fill="#fffdf8" /><path d="M128 44h42M128 62h68M128 78h68" stroke="#cfc8b8" strokeWidth="5" strokeLinecap="round" /><path d="M164 104h32" stroke="#1d1d1f" strokeWidth="8" strokeLinecap="round" /></At>{[0, 1, 2, 3].map((n) => <At key={n} n={n + 1}><ellipse cx="248" cy={142 - n * 11} rx="28" ry="9" fill={n % 2 ? "#e3c27a" : "#c99a45"} /><path d={`M220 ${142 - n * 11}a28 9 0 0056 0`} fill="none" stroke="#7d5a1c" strokeOpacity="0.5" strokeWidth="2" /></At>)}</>;
    case "plan": return <><At n={0}><rect x="76" y="22" width="190" height="122" rx="10" fill="#fdfdfb" /><path d="M76 48h190" stroke="#d7dce0" strokeWidth="2" /><path d="M124 48v96M172 48v96M220 48v96" stroke="#e8ebee" strokeWidth="2" /></At>{[[88, 60, 58, "#c4714c"], [120, 80, 74, "#6f8668"], [160, 100, 60, "#d3a856"], [204, 120, 50, "#1d1d1f"]].map(([x, y, w, c], n) => <At key={n} n={n + 1}><rect x={x} y={y} width={w} height="12" rx="6" fill={c as string} /></At>)}</>;
    case "design": return <><At n={0}><rect x="84" y="20" width="176" height="126" rx="6" fill="#fffdf8" /><path d="M96 32h152v102H96zM168 32v44M168 98v36M96 88h42" fill="none" stroke="#1d1d1f" strokeWidth="5" strokeLinejoin="round" /></At><At n={1}><rect x="106" y="44" width="46" height="18" rx="6" fill="#c4714c" /></At><At n={2}><circle cx="208" cy="82" r="17" fill="#e3c27a" /><path d="M208 56v5M208 103v5M182 82h5M229 82h5" stroke="#8b6a50" strokeWidth="9" strokeLinecap="round" /></At><At n={3}><rect x="108" y="102" width="40" height="22" rx="4" fill="#6f8668" /></At></>;
    case "ask": return <><At n={0}><path d="M84 34h108a12 12 0 0112 12v36a12 12 0 01-12 12h-78l-22 18v-18h-8a12 12 0 01-12-12V46a12 12 0 0112-12z" fill="#fffdf8" /><path d="M94 54h84M94 74h52" stroke="#d8cfc4" strokeWidth="6" strokeLinecap="round" /></At><At n={2}><path d="M170 72h84a12 12 0 0112 12v30a12 12 0 01-12 12h-6v18l-20-18h-58a12 12 0 01-12-12V84a12 12 0 0112-12z" fill="#1d1d1f" /></At><At n={3}><path d="M184 90h28l16 12-16 12h-28z" fill="#e3c27a" /><circle cx="194" cy="102" r="3.500" fill="#1d1d1f" /></At></>;
    case "gate": return <><At n={0}><rect x="80" y="52" width="38" height="98" rx="6" fill="#38424d" /><rect x="88" y="62" width="22" height="22" rx="3" fill="#ffd891" /></At><At n={1}><g transform="rotate(-9 118 104)"><rect x="112" y="96" width="156" height="14" rx="7" fill="#fffdf8" />{[0, 1, 2, 3].map((n) => <path key={n} d={`M${134 + n * 34} 96h16l-8 14h-16z`} fill="#b8452f" />)}</g></At><At n={2}><rect x="186" y="116" width="70" height="26" rx="5" fill="#64798f" /><path d="M256 122h16l12 12v8h-28z" fill="#48596b" /><circle cx="204" cy="144" r="8" fill="#1d1d1f" /><circle cx="264" cy="144" r="8" fill="#1d1d1f" /></At></>;
    case "people": return <><At n={0}><Head x={112} c="#48603f" /></At><At n={2}><Head x={228} c="#c4714c" /></At><At n={3}><path d="M150 62h36M174 50l13 12-13 12" stroke="#1d1d1f" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" /></At></>;
    case "auto": return <><At n={0}><circle cx="170" cy="86" r="66" fill="#fff" fillOpacity="0.06" /><circle cx="170" cy="86" r="44" fill="#fff" fillOpacity="0.08" /></At><At n={1}><path d="M170 42l10 32 32 12-32 12-10 32-10-32-32-12 32-12z" fill="#ffd891" /></At><At n={2}><path d="M238 34l4 13 13 5-13 5-4 13-4-13-13-5 13-5zM104 104l3 10 10 4-10 4-3 10-3-10-10-4 10-4z" fill="#fffdf8" /></At></>;
  }
}

export function IdeaArt({ id, className }: { /** The idea's key. */ id: string; className?: string }) {
  const kind = OF[id.split(":")[1]] ?? "auto";
  const [a, b] = WALL[kind];
  const g = `art-${kind}`;
  return (
    <svg aria-hidden viewBox="-10 0 370 168" preserveAspectRatio="xMidYMid slice" className={className}>
      <defs><linearGradient id={g} x1="0" y1="0" x2="0.6" y2="1"><stop offset="0" stopColor={a} /><stop offset="1" stopColor={a} stopOpacity="0.75" /></linearGradient></defs>
      <rect x="-200" width="800" height="168" fill={kind === "auto" ? b : "#fff"} /><rect x="-200" width="800" height="168" fill={`url(#${g})`} />
      <rect x="-200" y="148" width="800" height="20" fill={b} />
      <Scene kind={kind} />
    </svg>
  );
}
