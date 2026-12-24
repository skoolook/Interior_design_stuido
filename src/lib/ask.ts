/**
 * Understands what someone types into the box on the first page. It is a fixed set of
 * things, matched by words, so the same words always do the same. When it isn't sure who
 * or what is meant it asks, and it never guesses. No database, so it can be unit-tested.
 */
import type { LeadStage } from "@/db/schema";
import { STAGES } from "./leads";
import { readLead, readTask } from "./read-text";

export type Who = { leads: { id: string; client: string; title: string; stage: LeadStage }[]; people: { id: string; name: string }[]; me: string; /** May add and move leads. */ sells: boolean };
export const SHOWS = ["today", "late", "unpaid", "quotes", "new", "month", "jobs"] as const;
export type Show = (typeof SHOWS)[number];
type On = { leadId: string; name: string };
export type Intent =
  | { do: "lead" }
  | { do: "show"; what: Show }
  | { do: "open"; lead: On }
  | { do: "move"; lead: On; from: LeadStage; stage: LeadStage }
  | { do: "said"; lead: On; talked: boolean; note: string | null; again: number | null }
  | { do: "note"; lead: On; note: string }
  | { do: "task"; title: string; dueOn: string; lead: On | null; to: { id: string; name: string } | null; call: boolean }
  | { do: "repeat"; title: string; every: "day" | "week" | "month"; from: string }
  | { do: "which"; leads: On[] }
  | { do: "none" };

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const has = (text: string, words: string) => new RegExp(`(?<![\\p{L}\\d])${esc(words)}(?![\\p{L}\\d])`, "u").test(text);
/** Words in many names say nothing about which one is meant. */
const COMMON = new Set(["villa", "villas", "apartment", "office", "offices", "shop", "cafe", "restaurant", "hotel", "studio", "residence", "the", "mr", "mrs", "ms", "dr", "al", "sample", "client", "tower", "house", "home", "design", "interiors", "llc", "group", "company"]);

/** The leads a text is about: a whole name beats a single word of it. */
export function findLeads(text: string, leads: Who["leads"]) {
  const t = plain(text);
  const whole = leads.filter((l) => has(t, plain(l.client)) || has(t, plain(l.title)));
  if (whole.length) {
    const longest = Math.max(...whole.map((l) => l.client.length));
    // "Sample client 11" also holds "Sample client 1": the longer name is the one that was typed.
    return whole.filter((l) => l.client.length === longest || has(t, plain(l.title)));
  }
  return leads.filter((l) => plain(l.client).split(/[^\p{L}\d]+/u).some((w) => w.length > 2 && !COMMON.has(w) && has(t, w)));
}

const STAGE_WORDS: [LeadStage, RegExp][] = [["negotiation", /\bnegotiat\w*/], ["quoted", /\bquot(ed|ation|e)\b/], ["design", /\bdesign\b/], ["survey", /\b(site )?survey\b/], ["qualified", /\bqualified\b/], ["won", /\bwon\b/], ["lost", /\blost\b/], ["new", /\bnew\b/]];
const SHOW: [Show, RegExp][] = [
  ["unpaid", /\b(who (hasn't|has not|didn't) paid|unpaid|who owes|owed|money due|late payments?|outstanding)\b/],
  ["late", /\b(what('s| is| are)? late|overdue|show( me)? late|late (jobs|tasks|things|work)|behind)\b/],
  ["quotes", /\b(open quot\w+|quotations?( waiting| open)?|quotes)\s*\??$/],
  ["new", /\b(new leads|not called|who (should|do) i call|leads waiting)\b/],
  ["month", /\b(this month|my target|how much (did|have) (we|i) (sold|sell|won|win)|sales so far)\b/],
  ["jobs", /\b(jobs|projects|on site|sites)\s*\??$/],
  ["today", /\b(what('s| is)? (next|today)|my (day|list|tasks)|today|what (should|do) i do( now| next| today)?)\s*\??$/],
];
/** Where a lead's name is only a help, the sentence is about something else. */
const TASKY = /^(call|phone|ring|whatsapp|message|email|send|order|book|check|visit|meet|ask|remind|buy|measure|prepare|get|give|tell|follow|confirm|draw|pay|invoice|fix|clean|print|bring|make|write|review|finish|update|collect|deliver|pick|start|plan|arrange|share|request|chase|talk to)\b/;

export function understand(input: string, now: string, who: Who, chosen?: string): Intent {
  const text = input.replace(/\s+/g, " ").trim().slice(0, 4000);
  const t = plain(text);
  if (t.length < 2) return { do: "none" };
  const read = readLead(input);
  if (who.sells && text.length > 20 && (read.phone || read.email) && (read.projectType || read.budgetMaxAed || read.areaSqft || read.channel)) return { do: "lead" };
  if (who.sells && /^(add|new|create)( a| new)* lead\b/.test(t)) return { do: "lead" };

  const found = chosen ? who.leads.filter((l) => l.id === chosen) : findLeads(text, who.leads);
  const on = (l: Who["leads"][number]): On => ({ leadId: l.id, name: l.client });
  const needsOne = (make: (l: Who["leads"][number]) => Intent): Intent => (found.length === 1 ? make(found[0]) : found.length ? { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) } : { do: "none" });

  const every = t.match(/\bevery (day|morning|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/);
  if (every) {
    const day = /day$/.test(every[1]) && every[1] !== "day";
    const title = text.replace(new RegExp(`\\s*\\bevery ${every[1]}\\b[,:]?`, "i"), "").trim();
    if (title.length < 3) return { do: "none" };
    return { do: "repeat", title: title[0].toUpperCase() + title.slice(1, 200), every: every[1] === "month" ? "month" : every[1] === "day" || every[1] === "morning" ? "day" : "week", from: day ? readTask(`x on ${every[1]}`, now).dueOn : now };
  }

  if (who.sells && /^(move|put|set|mark|change)\b/.test(t)) {
    // The words after "to" or "as" name the step, so a client called "Design House" doesn't.
    const end = t.match(/\b(?:to|as|in|into)\s+([^,.]+)$/)?.[1] ?? t.split(" ").at(-1)!;
    const stage = STAGE_WORDS.find(([, re]) => re.test(end))?.[0];
    if (stage) return needsOne((l) => ({ do: "move", lead: on(l), from: l.stage, stage }));
  }

  const note = (re: RegExp) => { const m = text.match(re); return m ? m[1].trim() : null; };
  const again = (() => { const m = t.match(/\bcall (?:back |again |them |him |her )*(.*)$/); if (!m || !/tomorrow|next|\bin \d|\bon /.test(m[1])) return null; const due = readTask(m[0], now).dueOn; return due === now ? null : Math.round((Date.parse(due) - Date.parse(now)) / 86_400_000); })();
  if (who.sells && /\b(no answer|didn't (answer|pick up)|did not answer|not answering|no reply)\b/.test(t)) return needsOne((l) => ({ do: "said", lead: on(l), talked: false, note: null, again: again ?? 1 }));
  if (who.sells && /^(i )?(just )?(talked|spoke|called|met)( to| with)?\b/.test(t)) return needsOne((l) => ({ do: "said", lead: on(l), talked: true, note: note(/[,:.]\s*(.+)$/), again }));
  if (who.sells && /^note\b/.test(t)) return needsOne((l) => { const body = note(/[:,]\s*(.+)$/); return body ? { do: "note", lead: on(l), note: body } : { do: "none" }; });

  if (!TASKY.test(t)) {
    const show = SHOW.find(([, re]) => re.test(t));
    if (show) return { do: "show", what: show[0] };
  }

  // "Ask Omar to send the samples tomorrow", "give Omar a task: …"
  const others = who.people.filter((p) => p.id !== who.me);
  const asks = text.match(/^(?:ask|tell|remind|get)\s+(.+?)\s+to\s+(.+)$/i) ?? text.match(/^(?:give|assign)\s+(.+?)\s+(?:a |the )?task:?\s+(?:to\s+)?(.+)$/i);
  if (asks && plain(asks[1]) !== "me") {
    const name = plain(asks[1]);
    const to = others.filter((p) => plain(p.name) === name || plain(p.name).split(" ")[0] === name);
    if (to.length === 1) {
      const task = readTask(asks[2], now);
      const leads = chosen ? found : findLeads(asks[2], who.leads);
      if (leads.length > 1) return { do: "which", leads: leads.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
      return { do: "task", title: task.title, dueOn: task.dueOn, lead: leads[0] ? on(leads[0]) : null, to: to[0], call: task.call };
    }
  }
  if (TASKY.test(t)) {
    const task = readTask(text, now);
    if (task.title.split(" ").length < 2) return { do: "none" };
    if (found.length > 1) return { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
    return { do: "task", title: task.title, dueOn: task.dueOn, lead: found[0] ? on(found[0]) : null, to: null, call: task.call && !!found[0] };
  }
  if (found.length === 1) return { do: "open", lead: on(found[0]) };
  if (found.length > 1) return { do: "which", leads: found.slice(0, 6).map((l) => ({ leadId: l.id, name: l.title })) };
  return { do: "none" };
}
export const stageName = (s: LeadStage) => STAGES.find((x) => x.id === s)!.label;
