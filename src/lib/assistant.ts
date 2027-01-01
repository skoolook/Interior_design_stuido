/** When the assistant speaks up, and what it says. No database, so it can be unit-tested. */
import { plural } from "./procurement";

/** Hours in Dubai: a brief to start with, colleagues reminded while they work, and a look back. */
export const HOURS = { brief: [7, 12], chase: [9, 17], wrap: [17, 20], ring: [7, 21] } as const;
export const isTime = (what: keyof typeof HOURS, hour: number) => hour >= HOURS[what][0] && hour < HOURS[what][1];
export const restDay = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
/** A colleague hears it every second day, three times at most. After the second time whoever asked hears it too. */
export const CHASE = { every: 2, most: 3, tell: 2 };

const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const clockOf = (at: Date) => CLOCK.format(at);
export const spokenTime = (clock: string) => {
  const [h, m] = clock.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "am" : "pm"}`;
};
export const momentOf = (day: string, clock: string) => new Date(`${day}T${clock}:00+04:00`);

export type Brief = { tasks: { title: string; late?: boolean }[]; reminders: { title: string; at: string }[]; waiting: { who: string; title: string }[]; ready: number };
const low = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
/** The day in a few sentences, for the eye and for the ear. */
export function briefText(b: Brief): string[] {
  const late = b.tasks.filter((t) => t.late).length;
  return [
    b.tasks.length ? `You have ${plural(b.tasks.length, "thing")} today${late ? `, ${late === b.tasks.length ? (late === 1 ? "and it is late" : "all late") : `${late} of them late`}` : ""}. Start with this: ${low(b.tasks[0].title)}.` : "Your list is empty.",
    ...b.reminders.slice(0, 2).map((r) => `At ${spokenTime(r.at)}: ${low(r.title)}.`),
    b.waiting.length === 1 ? `${b.waiting[0].who} still owes you this: ${low(b.waiting[0].title)}.` : b.waiting.length ? `You are waiting for ${plural(b.waiting.length, "thing")} from others.` : null,
    b.ready ? `${plural(b.ready, "thing")} ${b.ready === 1 ? "is" : "are"} ready for your yes.` : null,
  ].filter((x): x is string => !!x);
}
