/** A window with the light of the hour. The first thing people see in the morning, and it is never the same twice a day. */
const HOURS = {
  dawn: { sky: ["#f6cdb0", "#f9e4cf", "#c9d6e4"], sun: "#ffb27a", y: 176, city: "#a58f8c", wall: "#f3e7dc", floor: "#d3a883", ink: "#1d1d1f", soft: "#4c4540", light: "#ffd9b5" },
  day: { sky: ["#86b8dd", "#bfdcee", "#eaf4f8"], sun: "#fff6d8", y: 72, city: "#9db1bf", wall: "#f4f1ec", floor: "#d9b48c", ink: "#1d1d1f", soft: "#4a4a4d", light: "#fffbe9" },
  golden: { sky: ["#7f86ad", "#f0a878", "#fbd59a"], sun: "#ffdf9a", y: 158, city: "#6d5b6c", wall: "#f0dcc6", floor: "#b9814f", ink: "#1d1d1f", soft: "#4d4037", light: "#ffcf8d" },
  night: { sky: ["#0c1430", "#1b2748", "#39456b"], sun: "#eef0f7", y: 80, city: "#0a0f22", wall: "#2a2a2e", floor: "#4a3527", ink: "#fafafc", soft: "#cfcfd4", light: "#ffd08a" },
} as const;
export const lightAt = (hour: number): keyof typeof HOURS => (hour < 5 || hour >= 19 ? "night" : hour < 8 ? "dawn" : hour < 16 ? "day" : "golden");

export function WindowScene({ hour, children }: { hour: number; children: React.ReactNode }) {
  const kind = lightAt(hour);
  const h = HOURS[kind];
  const night = kind === "night";
  // Skyline: x, width, height.
  const city = [[600, 46, 70], [650, 30, 118], [684, 52, 86], [740, 26, 150], [770, 60, 64], [834, 34, 132], [872, 24, 182], [900, 56, 96], [960, 30, 144], [994, 64, 74], [1062, 28, 122], [1094, 50, 92]];
  const lit = night ? city.flatMap(([x, w, t], n) => [0, 1, 2, 3].map((k) => [x + 6 + ((n * 7 + k * 11) % Math.max(6, w - 12)), 262 - ((n * 23 + k * 31) % Math.max(20, t - 14))])) : [];
  return (
    <div className="relative mb-8 overflow-hidden rounded-[2rem] shadow-card" style={{ background: h.wall, color: h.ink }}>
      <svg aria-hidden viewBox="560 0 640 360" preserveAspectRatio="xMidYMid slice" className="h-48 w-full sm:absolute sm:inset-y-0 sm:right-0 sm:h-full sm:w-[58%] sm:[mask-image:linear-gradient(90deg,transparent,#000_22%)]">
        <defs>
          <linearGradient id="w-sky" x1="0" y1="0" x2="0" y2="1">{h.sky.map((c, n) => <stop key={c} offset={n / 2} stopColor={c} />)}</linearGradient>
          <radialGradient id="w-glow"><stop offset="0" stopColor={h.sun} stopOpacity="0.85" /><stop offset="1" stopColor={h.sun} stopOpacity="0" /></radialGradient>
          <radialGradient id="w-lamp"><stop offset="0" stopColor="#ffd08a" stopOpacity="0.6" /><stop offset="1" stopColor="#ffd08a" stopOpacity="0" /></radialGradient>
          <linearGradient id="w-cloth" x1="0" x2="1">{[0, 0.2, 0.4, 0.6, 0.8, 1].map((o, n) => <stop key={o} offset={o} stopColor={night ? (n % 2 ? "#55504a" : "#6f6860") : n % 2 ? "#e2d8ca" : "#fbf7f0"} />)}</linearGradient>
          <linearGradient id="w-ray" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stopColor={h.light} stopOpacity="0.75" /><stop offset="1" stopColor={h.light} stopOpacity="0" /></linearGradient>
          <clipPath id="w-pane"><rect x="600" y="34" width="560" height="236" rx="6" /></clipPath>
        </defs>
        <rect x="560" width="640" height="360" fill={h.wall} />
        <g clipPath="url(#w-pane)">
          <rect x="600" y="34" width="560" height="236" fill="url(#w-sky)" />
          {night && [[640, 60], [700, 96], [765, 52], [850, 70], [930, 104], [1076, 50], [1100, 120], [1135, 62]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.6" fill="#fff" />)}
          <g className="window-sun"><circle cx="1010" cy={h.y} r="120" fill="url(#w-glow)" /><circle cx="1010" cy={h.y} r={night ? 20 : 27} fill={h.sun} /></g>
          {city.map(([x, w, t], n) => <path key={x} d={n % 3 === 1 ? `M${x} 270v-${t - 16}l${w / 2}-16 ${w / 2} 16v${t - 16}z` : `M${x} 270v-${t}h${w}v${t}z`} fill={h.city} fillOpacity={n % 2 ? 1 : 0.72} />)}
          {lit.map(([x, y], n) => <rect key={n} x={x} y={y} width="4" height="5" fill="#ffd891" />)}
        </g>
        <g fill="none" stroke={night ? "#111114" : "#38322c"} strokeWidth="6"><rect x="600" y="34" width="560" height="236" rx="6" /><path d="M786 34v236M974 34v236" strokeWidth="4" /></g>
        <rect x="560" y="296" width="640" height="64" fill={h.floor} /><path d="M560 296h640" stroke="#000" strokeOpacity="0.18" />
        {!night && <path d="M640 296h330l110 64H700z" fill="url(#w-ray)" />}
        <rect className="window-curtain window-curtain-left" x="584" y="24" width="62" height="276" rx="4" fill="url(#w-cloth)" />
        <rect className="window-curtain" x="1114" y="24" width="62" height="276" rx="4" fill="url(#w-cloth)" />
        <path d="M576 24h610" stroke={night ? "#b9934f" : "#a67c37"} strokeWidth="5" strokeLinecap="round" />
        {/* A chair, a lamp and something green. */}
        <g><path d="M716 326v14M806 326v14" stroke="#4a3527" strokeWidth="6" strokeLinecap="round" /><path d="M706 262q0-20 20-20h70q20 0 20 20v66H706z" fill="#b9694a" /><rect x="696" y="284" width="26" height="46" rx="11" fill="#a5583b" /><rect x="800" y="284" width="26" height="46" rx="11" fill="#a5583b" /><rect x="718" y="294" width="86" height="24" rx="10" fill="#cd7f60" /></g>
        {night && <circle className="window-lamp" cx="874" cy="218" r="150" fill="url(#w-lamp)" />}
        <path d="M874 226v110M854 338h40" stroke="#2a2522" strokeWidth="4" strokeLinecap="round" /><path d="M850 228l10-34h28l10 34z" fill={night ? "#ffdfa6" : "#f1e6d4"} />
        <g><path d="M1040 340l-6-34h44l-6 34z" fill={night ? "#77706a" : "#efe9e0"} />{[[-34, -52], [-18, -74], [0, -86], [18, -74], [34, -52]].map(([x, y]) => <path key={x} d={`M1056 306q${x * 0.2} ${y * 0.7} ${x} ${y}q${x > 0 ? -2 : 6} ${-y * 0.5} ${-x} ${-y}z`} fill={night ? "#40563a" : "#6f8668"} />)}</g>
      </svg>
      <div className="relative p-6 pb-24 sm:min-h-72 sm:w-[56%] sm:p-10 sm:pb-28" style={{ ["--soft" as string]: h.soft, ["--ink" as string]: h.ink, ["--wall" as string]: h.wall }}>{children}</div>
    </div>
  );
}
