import type { Say } from "@/lib/say";

/** The day as a bookshelf: a book for everything finished, a dashed place for what is still to do. */
const PLACES = 18;
const LOOK = [["#c4714c", 86, 17], ["#48603f", 74, 14], ["#d3a856", 92, 13], ["#3c4d60", 80, 19], ["#94704f", 70, 15], ["#e8dcc6", 88, 16], ["#8d9c80", 78, 13]] as const;
export function Shelf({ done, open, t }: { done: number; open: number; t: Say }) {
  // Too many for the shelf: both sides shrink alike, and neither disappears.
  const all = done + open;
  const fit = Math.min(1, PLACES / Math.max(1, all));
  const books = done ? Math.max(1, Math.round(done * fit)) : 0;
  const gaps = open ? Math.max(1, Math.round(open * fit)) : 0;
  const spots = Array.from({ length: books + gaps }, (_, n) => ({ n, row: n < 9 ? 0 : 1, book: n < books, look: LOOK[(n * 3) % LOOK.length] }));
  const x = (n: number) => 14 + spots.slice(n < 9 ? 0 : 9, n).reduce((s, p) => s + p.look[2] + 4, 0);
  const two = spots.length > 9;
  return (
    <svg viewBox={`0 0 200 ${two ? 232 : 120}`} role="img" aria-label={open ? t("Today: done {done}, to do {open}", { done, open }) : t("Everything is done")} className="w-full">
      {spots.map(({ n, row, book, look: [c, h, w] }) => {
        const y = 108 + row * 112 - h;
        return book ? (
          <g key={n} className="room-part" style={{ animationDelay: `${n * 60}ms` }}><rect x={x(n)} y={y} width={w} height={h} rx="2.500" fill={c} /><path d={`M${x(n) + 3} ${y + 12}h${w - 6}M${x(n) + 3} ${y + h - 12}h${w - 6}`} stroke="#fff" strokeOpacity="0.55" strokeWidth="2" /></g>
        ) : <rect key={n} x={x(n) + 1} y={y + 1} width={w - 2} height={h - 2} rx="2.500" fill="none" className="stroke-neutral-400" strokeWidth="1.500" strokeDasharray="4 4" />;
      })}
      {!spots.length && <g><path d="M92 108l-5-30h30l-5 30z" fill="#c4714c" /><path d="M102 78c-4-26-22-30-28-30 0 16 12 28 28 30zM102 78c0-30 12-44 26-46 2 22-10 40-26 46z" fill="#6f8668" /></g>}
      <rect x="4" y="108" width="192" height="8" rx="3" fill="#94704f" />
      {two && <rect x="4" y="220" width="192" height="8" rx="3" fill="#94704f" />}
    </svg>
  );
}
