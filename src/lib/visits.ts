/** When a client can book a site visit. No database, so it can be unit-tested. The UAE has no summer time: always UTC+4. */
const HOUR = 3_600_000;
const DUBAI = 4 * HOUR;
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export type VisitHours = { days: number[]; from: number; to: number };

/** The coming two weeks, hour by hour, without what is taken. Visits need time to get there: 90 minutes apart, 3 hours' notice. */
export function freeSlots(h: VisitHours, taken: Date[], now = new Date()): { day: string; slots: Date[] }[] {
  const out: { day: string; slots: Date[] }[] = [];
  const midnight = Math.floor((now.getTime() + DUBAI) / (24 * HOUR)) * 24 * HOUR;
  for (let n = 0; n < 14; n++) {
    const day = new Date(midnight + n * 24 * HOUR);
    if (!h.days.includes(day.getUTCDay())) continue;
    const slots: Date[] = [];
    for (let hour = h.from; hour < h.to; hour++) {
      const at = new Date(day.getTime() + hour * HOUR - DUBAI);
      if (at.getTime() < now.getTime() + 3 * HOUR) continue;
      if (taken.some((t) => Math.abs(t.getTime() - at.getTime()) < 1.5 * HOUR)) continue;
      slots.push(at);
    }
    if (slots.length) out.push({ day: day.toISOString().slice(0, 10), slots });
  }
  return out;
}
const format = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...o, timeZone: "Asia/Dubai" });
const TIME = format({ hour: "numeric", minute: "2-digit", hour12: true });
const DAY = format({ weekday: "long", day: "numeric", month: "long" });
export const timeText = (at: Date) => TIME.format(at).toLowerCase();
export const visitText = (at: Date) => `${DAY.format(at)}, ${timeText(at)}`;
const AR = new Intl.DateTimeFormat("ar-AE", { weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", timeZone: "Asia/Dubai" });
export const visitTextAr = (at: Date) => AR.format(at);
