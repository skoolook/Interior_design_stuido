/** A desk that shows how much waits: one sheet for each thing, late ones on top in colour, the lamp lit when work was done today. */
export function DeskScene({ open, late, lit, auto, className }: { open: number; late: number; lit: boolean; /** Fitwise does the routine here. */ auto: boolean; className?: string }) {
  const sheets = Math.min(open, 11);
  const red = open ? Math.min(sheets, Math.max(late ? 1 : 0, Math.round((late / open) * sheets))) : 0;
  return (
    <svg viewBox="0 0 160 100" aria-hidden className={className}>
      {lit && <path d="M118 34 L92 78 L152 78 Z" fill="#ffd891" opacity=".45" />}
      <path d="M122 78 V46 l-10 -14" fill="none" stroke="var(--desk-line)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M102 36 l12 -12 l10 10 l-12 4 z" fill={lit ? "#e0a030" : "var(--desk-line)"} />
      {Array.from({ length: sheets }, (_, n) => (
        <rect key={n} className="room-part" style={{ animationDelay: `${n * 45}ms` }} x={28 + ((n * 7) % 5) - 2} y={74 - n * 5} width="44" height="4" rx="1" fill={n >= sheets - red ? "var(--cash-out)" : "var(--desk-sheet)"} />
      ))}
      {!open && <path d="M40 66 l7 7 l14 -16" fill="none" stroke="var(--desk-line)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}
      <rect x="12" y="78" width="136" height="5" rx="2" fill="#a9784f" />
      <path d="M22 83 V98 M138 83 V98" stroke="#8a5f3c" strokeWidth="4" strokeLinecap="round" />
      {auto && <path className="room-part" d="M88 56 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z" fill="var(--cash-in)" />}
    </svg>
  );
}
