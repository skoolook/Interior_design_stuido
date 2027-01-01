/**
 * What an owner needs to know, and what to do about it: who is off track, which moves bring in the most,
 * and where the studio wins. Always with the reason. No database, so it can be unit-tested.
 */
import type { Role } from "@/db/schema";
import { ENOUGH, onTimePct, type State } from "./depts";
import { moneyShort, plural } from "./procurement";

// People ------------------------------------------------------------------------------

export type Work = {
  open: number; late: number; /** What has waited longest. */ first: string | null;
  /** Steps finished in the last seven days, and in the seven before. */
  now: number; before: number;
  /** Finished in 30 days with a date on it, and how many of those on time. */
  dated: number; onTime: number;
  /** Open work of others in the same job, on average. Null when nobody else has it. */
  others: number | null;
  sells: { targetAed: number | null; wonAed: number; quotes: number; talks: number; openLeads: number; /** Leads nobody has called in time. */ uncalled: number; /** Quotations with the client and no word since. */ silent: number } | null;
};
export type Verdict = { state: State; label: string; why: string; /** What would help, for whoever leads. */ help: string | null; /** The task that puts it right. */ ask: string | null };

/** The part of the month that has gone, from 0 to 1. */
export const monthPart = (day: string) => { const [y, m, d] = day.split("-").map(Number); return d / new Date(Date.UTC(y, m, 0)).getUTCDate(); };

/** How someone's work is going. It looks at the work, and says so when the reason is too much of it. */
export function verdictOf(w: Work, part: number): Verdict {
  const pct = onTimePct(w);
  const out: (Verdict & { rank: number })[] = [];
  const add = (rank: number, state: State, label: string, why: string, help: string | null, ask: string | null) => out.push({ rank, state, label, why, help, ask });
  const clear = w.first ? `Finish the late work, starting with: ${w.first}`.slice(0, 200) : "Finish the late work";
  const tooMuch = w.others != null && w.open >= 8 && w.open >= w.others * 1.7;
  if (tooMuch && w.late) add(0, w.late >= 3 ? "bad" : "watch", "Too much on one desk", `${w.open} open, colleagues have ${Math.round(w.others!)}. ${w.late} late`, "Move some of it to a colleague. This isn't about effort.", null);
  else if ((w.late >= 3 && w.late * 2 >= w.open) || (pct != null && pct < 50 && w.late > 0)) add(1, "bad", "Off track", `${w.late} of ${w.open} late${pct != null && pct < 50 ? `, ${pct}% finished on time` : ""}`, "Ask what is in the way, then agree what comes first.", clear);
  const s = w.sells;
  if (s?.uncalled) add(2, s.uncalled >= 3 ? "bad" : "watch", "Leads are waiting", `${plural(s.uncalled, "new lead")} not called in time`, "The first studio to call usually gets the visit.", `Call the ${s.uncalled === 1 ? "new lead" : `${s.uncalled} new leads`} that nobody has called`);
  if (s?.targetAed && part >= 0.3 && s.wonAed < s.targetAed * part * 0.6)
    add(3, s.wonAed < s.targetAed * part * 0.3 ? "bad" : "watch", "Behind the target", `${moneyShort(s.wonAed * 100)} of ${moneyShort(s.targetAed * 100)} won, ${Math.round(part * 100)}% of the month gone`, s.silent ? `${plural(s.silent, "quotation is", "quotations are")} with clients without an answer. That is the shortest way back.` : s.openLeads < 5 ? "There are too few open leads to reach it. Give more leads, or a campaign." : "Go through the open leads together and choose three to close.", s.silent ? `Call the clients of the ${plural(s.silent, "quotation")} without an answer` : "Choose the three leads closest to a yes, and call them");
  else if (s && s.silent >= 2) add(4, "watch", "Quotations gone quiet", `${plural(s.silent, "quotation")} without an answer`, "A call in the first week wins the most.", `Call the clients of the ${s.silent} quotations without an answer`);
  if (w.late && !out.some((x) => x.rank < 2)) add(5, "watch", "Needs a push", `${w.late} of ${w.open} late`, null, clear);
  if (w.before >= 6 && w.now * 2 < w.before) add(6, "watch", "Slowing down", `${w.now} done this week, ${w.before} the week before`, "Ask if something holds them up.", null);
  if (w.open > 0 && !w.now && !w.before) add(7, "watch", "Quiet", "Nothing finished in Fitwise in 14 days", "They may work outside Fitwise. Ask before you judge.", null);
  const order: State[] = ["bad", "watch", "good"];
  out.sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || a.rank - b.rank);
  const [top, next] = out;
  if (!top) return { state: "good", label: "On track", why: w.open ? "Nothing is late" : w.now ? `${w.now} done this week` : "Nothing is waiting", help: null, ask: null };
  return { state: top.state, label: top.label, why: next ? `${top.why}. ${next.why}` : top.why, help: top.help, ask: top.ask ?? next?.ask ?? null };
}

// Moves -------------------------------------------------------------------------------

export const AREAS = { cash: "Cash", sales: "Sales", profit: "Profit", time: "On time" } as const;
export type Area = keyof typeof AREAS;
/** One thing that brings the studio forward, with the person whose job it is. */
export type Move = {
  key: string; area: Area; /** The task as it goes on their list. */ task: string; why: string;
  /** What is at stake. Not a promise. */
  worthFils: number | null; days: number; to: string | null; roles: Role[]; leadId: string | null; href: string; call: boolean;
};
type In = {
  today: string; minutes: number; minMarginPct: number;
  leads: { id: string; name: string; ownerId: string | null; stage: string; budgetMaxAed: number | null; since: Date; called: boolean; /** The last time someone spoke to them. */ last: Date | null; /** Something is planned from today on. */ planned: boolean }[];
  quotes: { id: string; leadId: string; number: string; client: string; status: string; sentAt: Date | null; at: Date; netFils: number; ownerId: string | null; estimatorId: string | null; budgetMaxAed: number | null }[];
  payments: { id: string; leadId: string; client: string; name: string; grossFils: number; dueOn: string; invoiceNo: string | null }[];
  jobs: { id: string; title: string; late: boolean; /** What holds it up. */ blocker: string | null; progress: number; planned: number; valueAed: number | null }[];
  margins: { leadId: string; title: string; contractFils: number; profitFils: number; marginPct: number | null; low: boolean }[];
  now?: Date;
};
const DAY = 86_400_000;
const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** Everything worth doing now, the largest first. What was started and stands still comes before what is new. */
export function movesFrom(i: In): Move[] {
  const now = (i.now ?? new Date()).getTime();
  const ago = (d: Date) => Math.floor((now - d.getTime()) / DAY);
  const out: Move[] = [];
  const quoted = new Set(i.quotes.filter((q) => q.status === "sent").map((q) => q.leadId));
  for (const l of i.leads) {
    const worthFils = l.budgetMaxAed ? l.budgetMaxAed * 100 : null;
    if (l.stage === "new" && !l.called) {
      if (now - l.since.getTime() > i.minutes * 60_000) out.push({ key: `call:${l.id}`, area: "sales", task: `Call ${l.name}, a new lead`, why: `Nobody has called in ${ago(l.since) ? plural(ago(l.since), "day") : "the time you set"}`, worthFils, days: ago(l.since), to: l.ownerId, roles: ["sales_manager", "sales_coordinator"], leadId: l.id, href: `/leads/${l.id}`, call: true });
      continue;
    }
    const quiet = ago(l.last ?? l.since);
    if (!quoted.has(l.id) && quiet >= 10 && !l.planned) out.push({ key: `quiet:${l.id}`, area: "sales", task: `Call ${l.name} and agree the next step`, why: `No word in ${plural(quiet, "day")}, and nothing is planned`, worthFils, days: quiet, to: l.ownerId, roles: ["sales_manager"], leadId: l.id, href: `/leads/${l.id}`, call: true });
  }
  for (const q of i.quotes) {
    const last = i.leads.find((l) => l.id === q.leadId)?.last;
    if (q.status === "sent" && q.sentAt) {
      const quiet = ago(last && last > q.sentAt ? last : q.sentAt);
      if (quiet >= 4) out.push({ key: `quote:${q.id}`, area: "sales", task: `Call ${q.client} about quotation ${q.number}`, why: `Sent ${plural(ago(q.sentAt), "day")} ago, no word in ${plural(quiet, "day")}`, worthFils: q.netFils, days: quiet, to: q.ownerId, roles: ["sales_manager"], leadId: q.leadId, href: `/quotes/${q.id}`, call: true });
    } else if (["requested", "pricing"].includes(q.status) && ago(q.at) >= 3)
      out.push({ key: `price:${q.id}`, area: "sales", task: `Finish the price for ${q.client}, ${q.number}`, why: `Waiting ${plural(ago(q.at), "day")} for a price. The client can't say yes before it`, worthFils: q.netFils || (q.budgetMaxAed ? q.budgetMaxAed * 100 : null), days: ago(q.at), to: q.estimatorId, roles: ["estimator", "sales_manager"], leadId: q.leadId, href: `/quotes/${q.id}`, call: false });
  }
  for (const p of i.payments) {
    if (p.dueOn >= i.today) continue;
    const days = between(p.dueOn, i.today);
    out.push({ key: `pay:${p.id}`, area: "cash", task: p.invoiceNo ? `Collect ${p.invoiceNo} from ${p.client}` : `Send ${p.client} the invoice for ${p.name}`, why: p.invoiceNo ? `${plural(days, "day")} late` : `It was due ${plural(days, "day")} ago, and no invoice has gone out`, worthFils: p.grossFils, days, to: null, roles: ["accountant", "sales_manager"], leadId: p.leadId, href: `/projects/${p.leadId}#payments`, call: false });
  }
  // The title can end up in the job's history, which a salesperson reads. So it never says what a job earns.
  for (const m of i.margins) if (m.low && m.contractFils > 0) {
    const gap = Math.max(0, Math.round((m.contractFils * i.minMarginPct) / 100) - m.profitFils);
    out.push({ key: `margin:${m.leadId}`, area: "profit", task: `Bring down the cost of ${m.title}`, why: `Heading for ${m.marginPct == null ? "too little" : `${Math.round(m.marginPct * 10) / 10}%`} profit, you want ${i.minMarginPct}%. Ask suppliers again for what isn't ordered yet, and charge for changes`, worthFils: gap || null, days: 0, to: null, roles: ["buyer", "estimator", "project_manager"], leadId: null, href: `/procurement/projects/${m.leadId}`, call: false });
  }
  for (const j of i.jobs) if (j.late || j.blocker) out.push({ key: `job:${j.id}`, area: "time", task: j.blocker ? `Clear the way on ${j.title}: ${j.blocker}`.slice(0, 200) : `Bring ${j.title} back on time`, why: `${j.progress}% done, ${j.planned}% planned. A late handover holds back the last payment`, worthFils: null, days: 0, to: null, roles: ["project_manager", "surveyor"], leadId: j.id, href: `/projects/${j.id}`, call: false });
  // Money that is already earned first, then the size, and a little for how long it has waited.
  const weight = (m: Move) => (m.worthFils ?? 5_000_000) * (m.area === "cash" ? 3 : m.area === "profit" ? 4 : m.key.startsWith("quote:") ? 1.5 : 1) * (1 + Math.min(m.days, 30) / 60);
  return out.sort((a, b) => weight(b) - weight(a) || a.key.localeCompare(b.key));
}

/** The first moves, but never all of them on one desk. */
export function firstMoves<T extends { who: string | null }>(moves: T[], most = 8, each = 3): T[] {
  const got = new Map<string, number>();
  return moves.filter((m) => { const k = m.who ?? ""; const n = got.get(k) ?? 0; if (n >= each) return false; got.set(k, n + 1); return true; }).slice(0, most);
}

// The month and the market ------------------------------------------------------------

export type Pace = { wonFils: number; targetFils: number; part: number; daysLeft: number; /** With clients now, times how often one becomes a job. */ likelyFils: number; gapFils: number; /** Quotations of the usual size that would close the gap. */ need: number | null };
export function paceOf(i: { wonFils: number; targetFils: number; day: string; outFils: number; winRate: number | null; usualFils: number | null }): Pace {
  const part = monthPart(i.day);
  const [y, m, d] = i.day.split("-").map(Number);
  const rate = i.winRate == null ? 0 : i.winRate / 100;
  const likelyFils = Math.round(i.outFils * rate);
  const gapFils = Math.max(0, i.targetFils - i.wonFils);
  return { wonFils: i.wonFils, targetFils: i.targetFils, part, daysLeft: new Date(Date.UTC(y, m, 0)).getUTCDate() - d, likelyFils, gapFils, need: gapFils > likelyFils && rate > 0 && i.usualFils ? Math.ceil((gapFils - likelyFils) / rate / i.usualFils) : null };
}

export type Closed = { group: string; won: boolean; valueAed: number; reason: string | null; rival: string | null };
export type Niche = { group: string; closed: number; won: number; rate: number; valueAed: number };
/** Where the studio wins and why it loses. Fewer than three answers in a group say nothing yet. */
export function marketOf(rows: Closed[]) {
  const groups: Niche[] = [...Map.groupBy(rows, (r) => r.group)].map(([group, l]) => {
    const won = l.filter((x) => x.won);
    return { group, closed: l.length, won: won.length, rate: Math.round((won.length / l.length) * 100), valueAed: won.reduce((s, x) => s + x.valueAed, 0) };
  }).sort((a, b) => b.valueAed - a.valueAed || b.closed - a.closed);
  const sure = groups.filter((g) => g.closed >= 3);
  const most = (list: (string | null)[]) => [...Map.groupBy(list.filter((x): x is string => !!x), (x) => x)].map(([name, l]) => ({ name, n: l.length })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  const lost = rows.filter((r) => !r.won);
  return {
    groups, rate: rows.length >= ENOUGH ? Math.round((rows.filter((r) => r.won).length / rows.length) * 100) : null, closed: rows.length, lost: lost.length,
    best: [...sure].sort((a, b) => b.rate - a.rate || b.valueAed - a.valueAed)[0] ?? null,
    worst: sure.length > 1 ? [...sure].sort((a, b) => a.rate - b.rate || b.closed - a.closed)[0] : null,
    reasons: most(lost.map((r) => r.reason)), rivals: most(lost.map((r) => r.rival)),
  };
}
export type Market = ReturnType<typeof marketOf>;

const CURE: [RegExp, string][] = [
  [/price|expensive|budget|cheap/i, "Offer two or three options at different prices, so the answer is which one, not whether"],
  [/slow|time|late|wait|repl/i, "Send the first price within three days, and call the same week"],
  [/competitor|other|someone else/i, "Ask what the other studio did better, and show finished jobs of the same kind"],
  [/design|style|taste/i, "Show the 3D room before the price"],
];
/** What to change so the studio wins more, in plain sentences. Each one rests on its own numbers. */
export function adviceOf(m: Market, pace: Pace | null): { say: string; why: string }[] {
  const out: { say: string; why: string }[] = [];
  if (pace?.targetFils && pace.gapFils) out.push(pace.need
    ? { say: `Get ${plural(pace.need, "more quotation")} to clients this month`, why: `${moneyShort(pace.gapFils)} to go in ${plural(pace.daysLeft, "day")}. What is with clients now usually brings about ${moneyShort(pace.likelyFils)}` }
    : pace.likelyFils >= pace.gapFils ? { say: "Close what is already with clients", why: `${moneyShort(pace.gapFils)} to go, and the open quotations usually bring about ${moneyShort(pace.likelyFils)}` } : { say: "Get more quotations to clients this month", why: `${moneyShort(pace.gapFils)} to go in ${plural(pace.daysLeft, "day")}` });
  const [r] = m.reasons;
  if (r && r.n >= 2) out.push({ say: CURE.find(([re]) => re.test(r.name))?.[1] ?? `Work on this first: ${r.name.toLowerCase()}`, why: `${r.n} of ${plural(m.lost, "lost lead")} said: ${r.name.toLowerCase()}` });
  if (m.best && m.best.won && (!m.worst || m.best.group !== m.worst.group)) out.push({ say: `Look for more customers like this: ${m.best.group.toLowerCase()}`, why: `You win ${m.best.rate}% of them, ${m.best.won} of ${m.best.closed}${m.rate != null ? `. Over all it is ${m.rate}%` : ""}` });
  if (m.worst && m.best && m.worst.rate + 15 < m.best.rate) out.push({ say: `Choose more carefully here: ${m.worst.group.toLowerCase()}`, why: `You win ${m.worst.rate}% of them, ${m.worst.won} of ${m.worst.closed}. Agree the budget before you design` });
  if (m.rivals[0]?.n >= 2) out.push({ say: `Know what ${m.rivals[0].name} offers`, why: `${m.rivals[0].n} leads went to them` });
  return out;
}

// The day, for the owner --------------------------------------------------------------

type Told = { people: { name: string; verdict: Verdict }[]; moves: { task: string; who: string | null; worthFils: number | null }[]; given: { open: number; late: number; done: number }; pace: Pace | null };
/** How the studio stands, for the eye and for the ear. */
export function companyText(t: Told): string[] {
  const off = t.people.filter((p) => p.verdict.state === "bad");
  const watch = t.people.filter((p) => p.verdict.state === "watch");
  const first = (n: string) => n.split(" ")[0];
  const names = (l: { name: string }[]) => (l.length > 3 ? `${l.slice(0, 3).map((x) => first(x.name)).join(", ")} and ${l.length - 3} more` : l.map((x) => first(x.name)).join(l.length === 2 ? " and " : ", "));
  const [m] = t.moves;
  return [
    off.length ? `${names(off)} ${off.length === 1 ? "is" : "are"} off track${watch.length ? `, and ${watch.length} more ${watch.length === 1 ? "needs" : "need"} a look` : ""}.` : watch.length ? `Nobody is off track. ${names(watch)} ${watch.length === 1 ? "needs" : "need"} a look.` : "Everyone is on track.",
    m && `Most worth doing: ${m.task[0].toLowerCase() + m.task.slice(1)}${m.worthFils ? `, ${moneyShort(m.worthFils)}` : ""}.`,
    t.pace?.targetFils ? `${moneyShort(t.pace.wonFils)} of ${moneyShort(t.pace.targetFils)} won this month, with ${plural(t.pace.daysLeft, "day")} left.` : null,
    t.given.done + t.given.open ? `Of what was given out this week, ${t.given.done} ${t.given.done === 1 ? "is" : "are"} done${t.given.late ? ` and ${t.given.late} late` : ""}.` : null,
  ].filter((x): x is string => !!x);
}
