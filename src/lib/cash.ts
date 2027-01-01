/** Money due in and out, week by week. No database, so it can be unit-tested. */
import { addDays, dayText } from "./procurement";
import type { Tongue } from "./say";

type Due = { dueOn: string | null; fils: number };
export type CashWeek = { key: string; label: string; in: number; out: number };
/** The name of a week in the reader's language. */
export const weekName = (speaks: Tongue, r: CashWeek) => (r.key === "late" || r.label === "This week" ? speaks.t(r.label) : speaks.day(r.key).replace(/ \d{4}$/, ""));
/** What was due before today comes first; then one week each, from today on. What is due later or has no date is left out and counted. */
export function cashWeeks(coming: Due[], going: Due[], now: string, weeks = 8) {
  const ends = Array.from({ length: weeks }, (_, n) => addDays(now, n * 7));
  const place = (d: string) => (d < now ? 0 : ends.findIndex((s) => d < addDays(s, 7)) + 1);
  const rows: CashWeek[] = [{ key: "late", label: "Late", in: 0, out: 0 }, ...ends.map((s, n) => ({ key: s, label: n ? dayText(s).replace(/ \d{4}$/, "") : "This week", in: 0, out: 0 }))];
  let beyond = 0;
  for (const [list, side] of [[coming, "in"], [going, "out"]] as const)
    for (const d of list) {
      if (!d.dueOn || (d.dueOn >= now && !place(d.dueOn))) beyond++;
      else rows[place(d.dueOn)][side] += d.fils;
    }
  return { rows, in: rows.reduce((s, r) => s + r.in, 0), out: rows.reduce((s, r) => s + r.out, 0), beyond };
}
