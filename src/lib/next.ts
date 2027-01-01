/** What the assistant says without being asked, and what it offers after an answer. No database, so it can be unit-tested. */
import type { Intent } from "./ask";
import type { Fact } from "./facts";
import { dayText, moneyShort, plural } from "./procurement";

/** `say` is the question it asks, `ask` what is then looked up, as if the person had said it. */
export type Next = { say: string; ask: string };
export type Noticed = { say: string; why: string; href: string; hot: boolean; next: Next | null };

const N = {
  late: { say: "Shall I go through what is late?", ask: "What is late?" },
  yes: { say: "Shall I show what needs your yes?", ask: "What needs my yes?" },
  track: { say: "Shall I give out the work that puts it right?", ask: "Get the team on track" },
  people: { say: "Do you want to hear how each person is doing?", ask: "Who is off track?" },
  grow: { say: "Shall I tell you how to earn more?", ask: "How do we earn more?" },
  lost: { say: "Do you want to know why clients say no?", ask: "Why do we lose clients?" },
  unpaid: { say: "Shall I go through who hasn't paid?", ask: "Who hasn't paid?" },
  invoices: { say: "Shall I prepare the invoices?", ask: "Make the invoices" },
  follow: { say: "Shall I tell you which quotations to follow up?", ask: "Which quotations should I follow up?" },
  calls: { say: "Shall I tell you who to call first?", ask: "Who should I call?" },
  shift: { say: "Shall I move what is left to tomorrow?", ask: "Move everything to tomorrow" },
  chase: { say: "Shall I remind them now?", ask: "Remind everyone" },
  buy: { say: "Shall I tell you what has to be ordered?", ask: "What should I order?" },
  unready: { say: "Shall I tell you what isn't ready to be ordered?", ask: "What isn't ready to be ordered?" },
  changed: { say: "Do you want to know what changed after ordering?", ask: "What changed after it was ordered?" },
  ordersLate: { say: "Shall I go through the late deliveries?", ask: "Which orders are late?" },
  jobs: { say: "Shall I go through the jobs on site?", ask: "Jobs" },
  today: { say: "Shall I go through your list?", ask: "What's next?" },
  bills: { say: "Shall I tell you what we owe suppliers?", ask: "What do we owe suppliers?" },
  careful: { say: "Shall I tell you which suppliers to be careful with?", ask: "Which suppliers should I avoid?" },
  moved: { say: "Do you want to know whose score changed?", ask: "Which supplier scores changed?" },
  preferred: { say: "Shall I tell you which suppliers are preferred?", ask: "Who are my preferred suppliers?" },
  month: { say: "Do you want this month's sales?", ask: "This month" },
} satisfies Record<string, Next>;
export const NEXTS: Record<string, Next> = N;

export type May = { team: boolean; money: boolean; buys: boolean; sells: boolean };
const AFTER: Partial<Record<string, (keyof typeof N)[]>> = {
  brief: ["yes", "late", "today"], company: ["track", "people", "unpaid", "grow"], people: ["track", "grow"], grow: ["follow", "lost", "track"], lost: ["grow", "follow"], teams: ["people", "track"],
  today: ["yes", "late", "shift"], late: ["ordersLate", "track", "yes", "today"], unpaid: ["invoices", "bills"], quotes: ["follow", "month"], new: ["calls", "follow"], month: ["follow", "calls", "people"],
  jobs: ["late", "buy", "ordersLate"], waiting: ["chase"], buy: ["unready", "ordersLate", "yes"], unready: ["changed", "buy"], changed: ["unready", "ordersLate"], trips: ["ordersLate", "buy"], yes: ["late", "today"],
  bills: ["unpaid", "invoices"], invoices: ["invoices", "unpaid"], cash: ["unpaid", "invoices", "bills"], profit: ["grow", "bills"], over: ["grow", "buy"], opened: ["follow", "calls"], follow: ["calls", "month"], expiring: ["follow"], deals: ["follow", "calls"], calls: ["follow", "today"],
  vendor: ["careful", "preferred"], vendors_best: ["careful", "moved"], vendors_preferred: ["careful", "moved"], vendors_careful: ["preferred", "ordersLate"], vendors_moved: ["careful", "preferred"], vendors_new: ["preferred", "careful"],
  blocked: ["ordersLate", "buy"], snags: ["jobs", "late"], orders_late: ["buy", "late"], arrivals: ["ordersLate", "buy"], best_seller: ["people", "grow"], unanswered: ["buy", "ordersLate"], saved: ["buy"], approvals: ["jobs", "late"],
};
const FOR: Partial<Record<keyof typeof N, (m: May) => boolean>> = {
  track: (m) => m.team, people: (m) => m.team, grow: (m) => m.team, lost: (m) => m.team, unpaid: (m) => m.money, invoices: (m) => m.money, bills: (m) => m.money, follow: (m) => m.sells, calls: (m) => m.sells, month: (m) => m.sells, buy: (m) => m.buys, unready: (m) => m.buys, changed: (m) => m.buys, ordersLate: (m) => m.buys,
};
/** Up to three things worth hearing next, never the one that was just asked, and only what this person may see. */
export function nextAfter(i: Intent, may: May): Next[] {
  const what: string | undefined = i.do === "show" ? i.what : i.do === "fact" ? (i.what satisfies Fact) : i.do === "review" ? "people" : i.do === "vendors" ? ("one" in i.ask ? "vendor" : `vendors_${i.ask.list}`) : undefined;
  return (AFTER[what ?? ""] ?? []).filter((k) => FOR[k]?.(may) ?? true).slice(0, 3).map((k) => N[k]);
}

export type Seen = {
  today: string;
  /** Clients whose payment day has passed. */
  unpaid: { client: string; fils: number; dueOn: string; href: string }[];
  jobs: { title: string; progress: number; planned: number; blocker: string | null; href: string }[];
  orders: { number: string; supplier: string; say: string; act: string; href: string }[];
  /** Quotations a client has had for some days without an answer. */
  quotes: { client: string; number: string; fils: number; sentOn: string; href: string }[];
  leads: { client: string; href: string }[];
  ready: { n: number; first: string } | null;
};
const more = (n: number, one: string, many: string) => (n > 0 ? ` ${n} more ${n === 1 ? one : many}.` : "");
/** What stands out, the costly things first, each with its reason and one step that helps. */
export function notice(s: Seen): Noticed[] {
  const out: Noticed[] = [];
  const pay = [...s.unpaid].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  if (pay[0]) out.push({ say: `${moneyShort(pay.reduce((n, p) => n + p.fils, 0))} from clients is overdue`, why: `${pay[0].client} has waited longest: ${moneyShort(pay[0].fils)}, due ${dayText(pay[0].dueOn)}.${more(pay.length - 1, "payment is late", "payments are late")}`, href: pay[0].href, hot: true, next: N.unpaid });
  const jobs = [...s.jobs].sort((a, b) => b.planned - b.progress - (a.planned - a.progress));
  if (jobs[0]) out.push({ say: `${jobs[0].title} is behind its programme`, why: `${jobs[0].progress}% is done and ${jobs[0].planned}% was planned.${jobs[0].blocker ? ` Held up: ${jobs[0].blocker}.` : ""}${more(jobs.length - 1, "job is behind", "jobs are behind")}`, href: jobs[0].href, hot: true, next: N.late });
  const [o] = s.orders;
  if (o) out.push({ say: `Order ${o.number} from ${o.supplier} is at risk`, why: `${o.say}. ${o.act}${more(s.orders.length - 1, "order is at risk", "orders are at risk")}`, href: o.href, hot: true, next: { say: `Shall I ask ${o.supplier} for the delivery day?`, ask: `Ask ${o.supplier} to confirm the delivery day of ${o.number}` } });
  if (s.leads[0]) out.push({ say: `${plural(s.leads.length, "new lead")} without a first call`, why: `Start with ${s.leads[0].client}. Whoever calls first has the best chance.`, href: s.leads[0].href, hot: true, next: { say: `Shall I put a call to ${s.leads[0].client} on your list?`, ask: `Call ${s.leads[0].client} today` } });
  const quotes = [...s.quotes].sort((a, b) => b.fils - a.fils);
  if (quotes[0]) out.push({ say: `${moneyShort(quotes.reduce((n, q) => n + q.fils, 0))} in quotations has no answer yet`, why: `The biggest is ${quotes[0].client}: ${moneyShort(quotes[0].fils)}, sent ${dayText(quotes[0].sentOn)}.${more(quotes.length - 1, "quotation waits", "quotations wait")}`, href: quotes[0].href, hot: false, next: { say: `Shall I put a call to ${quotes[0].client} on your list?`, ask: `Call ${quotes[0].client} today` } });
  if (s.ready) out.push({ say: `${plural(s.ready.n, "thing")} ${s.ready.n === 1 ? "is" : "are"} ready for your yes`, why: `The first: ${s.ready.first}`, href: "/dashboard", hot: false, next: N.yes });
  return out;
}
