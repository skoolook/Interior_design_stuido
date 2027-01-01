/**
 * Pages that anybody can open, the marketplace and the demo, are for people. A robot that copies them page
 * after page is stopped. Counted in memory: this has to cost nothing, and a restart may forget it.
 */
const SPAN = 15 * 60_000, MOST = 400, PLACES = 20_000;
const seen = new Map<string, { n: number; till: number }>();
export function counted(place: string, now: number, most = MOST) {
  const s = seen.get(place);
  if (s && s.till > now) return ++s.n <= most;
  // Never grows without end, whoever is knocking.
  if (seen.size >= PLACES) for (const [k, v] of seen) if (v.till <= now || seen.size >= PLACES) seen.delete(k);
  seen.set(place, { n: 1, till: now + SPAN });
  return true;
}
