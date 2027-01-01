/** Finds what people keep doing by hand, so it can be done for them. No database, so it can be unit-tested. */
import type { LeadStage } from "@/db/schema";
import { STAGE_LABEL } from "./leads";
import { addDays, plural } from "./procurement";

/** A task somebody wrote by hand. `on` is the day it was written. */
export type Handmade = { title: string; client: string | null; job: string | null; leadId: string | null; on: string; dueOn: string | null; call: boolean };
/** A lead that reached a step, and when. */
export type Reached = { leadId: string; stage: LeadStage; on: string };
export type Habit =
  | { key: string; kind: "stage"; stage: LeadStage; text: string; days: number; call: boolean; times: number; of: number }
  | { key: string; kind: "repeat"; text: string; every: "week" | "month"; next: string; times: number };

const TIMES = 3;
const SHARE = 0.6;
const SOON = 3;
const dayNo = (d: string) => Date.parse(d) / 86_400_000;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The task without the name in it, so that the same task for ten clients is one habit. */
export function pattern(t: Pick<Handmade, "title" | "client" | "job">) {
  let s = t.title;
  for (const [name, field] of [[t.job, "{job}"], [t.client, "{client}"], [t.client?.split(" ")[0], "{client}"]] as const)
    if (name && name.length > 2) s = s.replace(new RegExp(`(?<![\\p{L}\\d{])${esc(name)}(?![\\p{L}\\d}])`, "giu"), field);
  return s.replace(/\s+/g, " ").trim();
}
const same = (s: string) => s.toLowerCase().replace(/[^\p{L}\d{}]+/gu, " ").trim();
const middle = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)];

/**
 * Careful on purpose: three different clients at least, most of the leads that got there,
 * and always within days of getting there. Better to miss a habit than to invent one.
 */
export function findHabits(made: Handmade[], reached: Reached[], now: string): Habit[] {
  const out: Habit[] = [];
  const groups = Map.groupBy(made.filter((t) => t.title.trim().length > 4), (t) => same(pattern(t)));
  for (const [key, list] of groups) {
    const withLead = list.filter((t) => t.leadId);
    if (withLead.length >= TIMES) {
      const hits = withLead.flatMap((t) => {
        // The last step the lead reached before the task was written.
        const at = reached.filter((r) => r.leadId === t.leadId && r.on <= t.on && dayNo(t.on) - dayNo(r.on) <= SOON).sort((a, b) => a.on.localeCompare(b.on)).at(-1);
        return at ? [{ t, stage: at.stage }] : [];
      });
      for (const [stage, h] of Map.groupBy(hits, (x) => x.stage)) {
        const times = new Set(h.map((x) => x.t.leadId)).size;
        const first = h.map((x) => x.t.on).sort()[0];
        const of = new Set(reached.filter((r) => r.stage === stage && r.on >= addDays(first, -SOON)).map((r) => r.leadId)).size;
        if (times < TIMES || times / of < SHARE) continue;
        const last = [...h].sort((a, b) => a.t.on.localeCompare(b.t.on)).at(-1)!.t;
        out.push({ key: `stage:${stage}:${key}`, kind: "stage", stage, text: pattern(last), days: Math.max(0, middle(h.map((x) => (x.t.dueOn ? dayNo(x.t.dueOn) - dayNo(x.t.on) : 1)))), call: h.filter((x) => x.t.call).length * 2 > h.length, times, of });
      }
    }
    const alone = [...new Set(list.filter((t) => !t.leadId).map((t) => t.dueOn ?? t.on))].sort();
    if (alone.length >= TIMES) {
      const lastFew = alone.slice(-4);
      const gaps = lastFew.slice(1).map((d, n) => dayNo(d) - dayNo(lastFew[n]));
      const every = gaps.every((g) => Math.abs(g - 7) <= 1) ? "week" : gaps.every((g) => g >= 28 && g <= 33) ? "month" : null;
      const last = lastFew.at(-1)!;
      // Something that stopped weeks ago is no habit any more.
      if (every && dayNo(now) - dayNo(last) <= (every === "week" ? 10 : 35)) {
        let next = after(last, every);
        while (next <= now) next = after(next, every);
        out.push({ key: `repeat:${every}:${key}`, kind: "repeat", text: list.at(-1)!.title, every, next, times: alone.length });
      }
    }
  }
  return out.sort((a, b) => b.times - a.times);
}
/** The next time. The 31st becomes the last day of a shorter month. */
export function after(day: string, every: "day" | "week" | "month") {
  if (every !== "month") return addDays(day, every === "day" ? 1 : 7);
  const [y, m, d] = day.split("-").map(Number);
  const end = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(d, end))).toISOString().slice(0, 10);
}

const LONG_WEEKDAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" }), WEEKDAY = (d: string) => LONG_WEEKDAY.format(new Date(d));
const plainly = (s: string) => s.replace(/\{client\}/g, "the client").replace(/\{job\}/g, "the job");
export const everyText = (every: "day" | "week" | "month", next: string) => (every === "day" ? "every day" : every === "week" ? `every ${WEEKDAY(next)}` : `every month, on day ${Number(next.slice(8))}`);
/** What was noticed, and what would happen from now on. */
export function habitText(h: Habit): { seen: string; offer: string } {
  if (h.kind === "repeat") return { seen: `You wrote “${h.text}” ${plural(h.times, "time")}, once a ${h.every}.`, offer: `Put it on your list ${everyText(h.every, h.next)}?` };
  const when = h.stage === "new" ? "a new lead comes to you" : `a lead reaches ${STAGE_LABEL[h.stage]}`;
  return { seen: `When ${when}, you write “${plainly(h.text)}”. You did it for ${h.times} of the last ${h.of}.`, offer: `Put it on your list by itself, ${h.days ? `due in ${plural(h.days, "day")}` : "due the same day"}?` };
}
