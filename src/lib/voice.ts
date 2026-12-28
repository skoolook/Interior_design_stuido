/** What the voice agent hears and says. The words go through the same box as typed ones. No browser code, so it can be unit-tested. */
import type { Reply } from "./ask-service";

/** Politeness and its own name are not part of the request. */
export const heard = (text: string) =>
  text.replace(/\s+/g, " ").trim()
    .replace(/^(?:(?:hey|hi|hello|ok|okay)[, ]+)?(?:fit ?wise|fit wives)\b[, ]*/i, "")
    .replace(/^(?:(?:please|can you|could you|would you|will you|i (?:want|need|would like) (?:you )?to|i'd like (?:you )?to)[, ]+)+/i, "")
    .replace(/[, ]+please[.!?]?$/i, "").replace(/[.!]+$/, "").trim();

/** How long to wait for more, in thousandths of a second. A short answer is complete at once; one that ends on "to" isn't. */
export const pauseAfter = (text: string) => (verdict(text) ? 500 : /\b(to|the|a|an|and|or|for|of|with|that|my|on|at|in|about|is|by|um|uh)$/i.test(text.trim()) ? 2_200 : 1_000);

export type Verdict = "yes" | "no" | "next" | "more" | "stop" | null;
/** Only a short, plain answer counts. "Yes, but on Thursday" is not a yes. */
export function verdict(text: string): Verdict {
  const t = text.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ").trim();
  // "Okay, hang up", "I said stop", "please stop it now": people say it in many ways, and it always has to work.
  const bare = t.replace(/^((ok|okay|please|hey|no|just|well|alright|right|i said|can you|could you|you can|fitwise|now|and) )+/, "").replace(/( (please|now|it|already|okay|ok|fitwise|talking|listening|there|for now|the call|stop))+$/, "");
  if (/^(stop|hang up|shut up|be quiet|quiet|enough|that's enough|end|end call|good ?bye|bye)$/.test(bare) || /\b(ok|okay) (stop|hang up)$/.test(t)) return "stop";
  if (/^(stop|stop (it|listening|talking)|(that's|that is) (all|it|everything)( for now)?|(good ?)?bye( bye)?|nothing( else)?|(no )?(thanks|thank you)( that's all| bye)?|i'm done|close|quiet)$/.test(t)) return "stop";
  if (/^(no|nope|nah|no no|cancel|cancel (it|that)|not now|don't|do not|don't do (it|that)|leave it|wrong|never mind)$/.test(t)) return "no";
  if (/^(next|next one|skip|skip (it|this|that)|the next one)$/.test(t)) return "next";
  if (/^((tell|give|show) me )?(some )?(more|more (detail|details|info|information|about (it|that|this)))$|^(go on|continue|carry on|keep going|read (it )?all|all of (it|them)|the rest|(in )?detail(s|ed)?|explain( (it|that|more|in detail))?|elaborate)$/.test(bare) || /^((tell|give|show) me )(everything|all|(in )?details?)$/.test(t)) return "more";
  if (/^(yes|yeah|yep|yup|sure|okay|ok|correct|right|do it|go ahead|please do|confirm|send it|yes (please|yes|do it|go ahead|send it|sure|correct)|(ok|okay|sure) (do it|go ahead))$/.test(t)) return "yes";
  return null;
}

export const spoken = (t: string) =>
  t.replace(/AED ([\d,.]*\d)(?:\s?([km])\b)?/gi, (_, n: string, big?: string) => `${n}${big ? (big.toLowerCase() === "m" ? " million" : " thousand") : ""} dirhams`)
    .replace(/[“”"]/g, "").replace(/ [·|] /g, ", ").replace(/([.!?])[.\s]*$/, "$1").trim();
const end = (t: string) => (/[.!?]$/.test(t) ? t : `${t}.`);

/** A list is read as sentences. */
const lines = (s: string) => s.split(/\n+/).map((l) => l.replace(/^- ?/, "").trim()).filter(Boolean).map((l) => (/[.!?:؟]$/.test(l) ? l : `${l}.`)).join(" ");
/** An answer as it is read out: the point, the reason, what is behind it, and a question at the end. `all` after "tell me more". */
export function aloud(r: Reply, all = false): string {
  const most = all ? 12 : 5, long = all ? 2_400 : 1_100;
  const idea = r.ideas?.[0];
  // A reason that is a sentence of its own is read as one.
  const rows = (r.rows ?? []).slice(0, most).map((x) => end([x.title, x.detail].filter(Boolean).join(/\.$/.test(x.detail) ? ". " : ", ")));
  const more = (r.rows?.length ?? 0) - most;
  const parts = [
    r.text && end(lines(r.text)), end(r.say), r.detail && end(lines(r.detail)), ...rows, more > 0 && (all ? `And ${more} more on your screen.` : `And ${more} more. Say “tell me more” to hear them.`),
    all && idea?.why && end(idea.why),
    idea && `${r.ideas!.length > 1 ? "First: " : ""}${end(idea.say)}`,
    r.choices ? `${r.choices.map((c) => c.name).join(", or ")}?`
      : idea ? (idea.must ? "This one needs your finger: press the button on your screen, or say next." : "Shall I do it?")
      : r.plan ? (/\?$/.test(r.detail ?? "") ? null : "Shall I do it?") : r.next?.[0] ? r.next[0].say : r.go ? "Shall I open it?" : null,
  ];
  const text = parts.filter((x): x is string => !!x).map(spoken).join(" ");
  const ask = parts.at(-1);
  // Cut at the end of a sentence, and the question still comes last.
  return text.length > long ? `${text.slice(0, text.lastIndexOf(". ", long - 100) + 1)} The rest is on your screen.${ask ? ` ${spoken(ask)}` : ""}` : text;
}

/** Which of the offered names was said: the only one that shares a word with it. */
export function chosen<T extends { name: string }>(text: string, from: T[]): T | null {
  const nth = ["first", "second", "third", "fourth", "fifth", "sixth"].findIndex((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
  if (nth >= 0 && from[nth]) return from[nth];
  const words = (s: string) => s.toLowerCase().split(/[^\p{L}\d]+/u).filter((w) => w.length > 1);
  const said = new Set(words(text));
  const hits = from.map((c) => ({ c, n: words(c.name).filter((w) => said.has(w)).length })).sort((a, b) => b.n - a.n);
  return hits[0]?.n && hits[0].n > (hits[1]?.n ?? 0) ? hits[0].c : null;
}
