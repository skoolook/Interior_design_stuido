import { addDays, dayText, isDay } from "./procurement";
import { readTask } from "./read-text";

export const MOST_DAYS = 120;
export type Span = { fromOn: string; toOn: string };
export const overlaps = (a: Span, b: Span) => a.fromOn <= b.toOn && b.fromOn <= a.toOn;
export const spanText = (s: Span) => (s.fromOn === s.toOn ? dayText(s.fromOn) : `${dayText(s.fromOn)} to ${dayText(s.toOn)}`);
export const lengthOf = (s: Span) => Math.round((Date.parse(s.toOn) - Date.parse(s.fromOn)) / 86_400_000) + 1;

/** What is wrong with these days, or null. */
export function spanProblem(s: Span, now: string): string | null {
  if (!isDay(s.fromOn) || !isDay(s.toOn)) return "Choose the first and the last day";
  if (s.toOn < s.fromOn) return "The last day is before the first";
  if (s.fromOn < addDays(now, -31)) return "The first day is more than a month ago";
  if (s.fromOn > addDays(now, 366)) return "The first day is more than a year away";
  return lengthOf(s) > MOST_DAYS ? `Choose ${MOST_DAYS} days at most` : null;
}

const MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec";
/** A day in words: "Monday", "tomorrow", "3 January". Null without one. */
function dayIn(words: string, now: string): string | null {
  const m = words.match(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTHS})[a-z]*\\b`, "i")) ?? words.match(new RegExp(`\\b(${MONTHS})[a-z]* (\\d{1,2})(?:st|nd|rd|th)?\\b`, "i"));
  if (m) {
    const [d, name] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    const md = `-${String(MONTHS.split("|").indexOf(name.toLowerCase().slice(0, 3)) + 1).padStart(2, "0")}-${d.padStart(2, "0")}`;
    const year = Number(now.slice(0, 4)), day = `${year}${md}` >= addDays(now, -31) ? `${year}${md}` : `${year + 1}${md}`;
    return isDay(day) ? day : null;
  }
  if (/\btoday\b/i.test(words)) return now;
  const { dueOn } = readTask(`x ${words}`, now);
  return dueOn === now ? null : dueOn;
}

/** "I'm off from Monday to Thursday", "I need tomorrow off", "I'm sick today". Null when it is about something else. */
export function readOff(text: string, now: string): Span | null {
  const t = text.replace(/[’]/g, "'").replace(/[.!?]+$/, "").trim();
  if (!/^(i|i'm|im|can i|could i|may i)\b/i.test(t) || /\boff (the|to|site|my|a)\b/i.test(t)) return null;
  if (!/\b(off|on (leave|holiday|vacation)|sick|unwell|ill|away|(?:a|my|some|want|need|take|like) (leave|holiday|vacation))\b/i.test(t)) return null;
  const next = t.match(/\b(?:all|the whole of) next week\b|\bnext week off\b|\b(?:off|away|leave|holiday|vacation) next week\b/i);
  if (next) {
    const monday = readTask("x on monday", now).dueOn;
    return { fromOn: monday, toOn: addDays(monday, 4) };
  }
  const [a, b] = t.split(/\s+(?:to|until|till|through)\s+(?=\S+(?:\s+\S+){0,3}$)/i);
  const from = dayIn(a, now) ?? (b || /\b(sick|unwell|ill)\b/i.test(a) ? now : null);
  if (!from) return null;
  const to = b ? dayIn(b, from) : from;
  return to && to >= from ? { fromOn: from, toOn: to } : null;
}
