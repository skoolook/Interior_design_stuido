import { cx } from "./ui";

/** Wall and sofa colours, one pair for each job, always the same for that job. */
const LOOKS = [["#e9d9c4", "#6f8668"], ["#dfe3d6", "#b9694a"], ["#e6d6cc", "#4f6478"], ["#dcdedf", "#94704f"]] as const;
const STEPS = [8, 22, 38, 52, 66, 80, 94];

/** A room that finishes itself as the job does. What isn't there yet is only a pencil line. The words next to it say the same. */
export function RoomProgress({ id, progress, className }: { id: string; progress: number; className?: string }) {
  const [wall, sofa] = LOOKS[parseInt(id.slice(0, 4), 16) % LOOKS.length];
  const part = (n: number, fill: React.ReactNode, line: string) =>
    progress >= STEPS[n] ? <g key={n} className="room-part" style={{ animationDelay: `${n * 110}ms` }}>{fill}</g> : <path key={n} d={line} fill="none" stroke="#8b8378" strokeWidth="1.2" strokeDasharray="4 4" />;
  return (
    <svg aria-hidden viewBox="0 0 320 150" preserveAspectRatio="xMidYMid slice" className={cx("block w-full bg-[#f3eee6]", className)}>
      {part(0, <path d="M0 112h320v38H0z" fill="#c9a27c" />, "M0 112h320")}
      {part(1, <path d="M0 0h320v112H0z" fill={wall} />, "M12 10h296v102")}
      {part(2, <g><rect x="204" y="22" width="78" height="60" rx="3" fill="#bfdcee" /><path d="M204 66l18-14 14 10 20-18 26 20v18h-78z" fill="#9db1bf" /><rect x="204" y="22" width="78" height="60" rx="3" fill="none" stroke="#38322c" strokeWidth="3" /><path d="M243 22v60" stroke="#38322c" strokeWidth="2.500" /></g>, "M204 22h78v60h-78zM243 22v60")}
      {part(3, <g><path d="M112 0v26" stroke="#2a2522" strokeWidth="2" /><path d="M94 42q18-30 36 0z" fill="#2a2522" /><circle cx="112" cy="44" r="5" fill="#ffd891" /><path d="M94 44l-26 66h88l-26-66z" fill="#ffd891" fillOpacity="0.16" /></g>, "M112 0v26M94 42q18-30 36 0z")}
      {part(4, <g><path d="M58 128v8M160 128v8" stroke="#3a2a1e" strokeWidth="4" strokeLinecap="round" /><rect x="52" y="78" width="114" height="36" rx="11" fill={sofa} /><rect x="42" y="94" width="20" height="36" rx="8" fill={sofa} /><rect x="156" y="94" width="20" height="36" rx="8" fill={sofa} /><path d="M56 106h106v24H56z" fill={sofa} /><path d="M56 107h106M109 86v21" stroke="#000" strokeOpacity="0.18" strokeWidth="1.500" /></g>, "M52 114V89q0-11 11-11h92q11 0 11 11v25M42 130v-28q0-8 8-8M176 130v-28q0-8-8-8M42 130h134")}
      {part(5, <g><ellipse cx="238" cy="136" rx="52" ry="7" fill="#efe6d8" /><path d="M222 118v18M254 118v18" stroke="#3a2a1e" strokeWidth="3" /><rect x="208" y="112" width="60" height="7" rx="3" fill="#6b4a31" /><rect x="230" y="104" width="14" height="8" rx="2" fill="#b9694a" /></g>, "M208 112h60v7h-60zM222 119v17M254 119v17")}
      {part(6, <g><rect x="24" y="24" width="34" height="42" fill="#fbf7ef" stroke="#a67c37" strokeWidth="2.500" /><path d="M30 60q8-26 22-6" stroke="#b9694a" strokeWidth="4" fill="none" /><path d="M296 134l-4-22h20l-4 22z" fill="#8a8178" /><path d="M302 112q-16-14-12-34 14 10 12 34 2-28 12-32 4 20-12 32" fill="#5f7857" /></g>, "M24 24h34v42H24zM296 134l-4-22h20l-4 22zM302 112q-16-14-12-34 14 10 12 34")}
    </svg>
  );
}
