/**
 * What the studio does by itself. Each automation can be switched off, and most
 * have a number of days to set. No database, so it can be unit-tested.
 */
import type { Role } from "@/db/schema";

type Automation = { group: string; label: string; what: string; for: string; on: boolean; days?: { usual: number; label: string; max: number } };
export const AUTOMATIONS = {
  book_visit: { group: "Winning the job", label: "Book the site visit", what: "When a lead is qualified, its salesperson gets a task to book the visit.", for: "Salesperson", on: true, days: { usual: 1, label: "Days to do it", max: 30 } },
  confirm_visit: { group: "Winning the job", label: "Confirm tomorrow's visit", what: "The day before a site visit, its salesperson gets a task with the message ready to send. Fewer wasted trips.", for: "Salesperson", on: true },
  measure: { group: "Winning the job", label: "Measure the site", what: "When a lead reaches Site survey, a surveyor gets it, with the address and the client's number.", for: "Surveyor", on: true, days: { usual: 2, label: "Days to do it", max: 30 } },
  layout: { group: "Winning the job", label: "Prepare the layout", what: "When a lead reaches Design, a designer is asked for the plan and the 3D room.", for: "Designer", on: true, days: { usual: 3, label: "Days to do it", max: 30 } },
  quote_late: { group: "Winning the job", label: "Warn about late prices", what: "The day before a quotation is needed, whoever is pricing it, sales and the coordinator are told if it isn't ready.", for: "Estimator, sales, coordinator", on: true },
  chase: { group: "Winning the job", label: "Follow up on quotations", what: "Three follow-ups after a quotation is sent, each a little later. They stop when the client answers. After the third, a manager is told.", for: "Salesperson", on: true, days: { usual: 3, label: "Days between them", max: 30 } },
  plan: { group: "Winning the job", label: "Stay in touch", what: "After the first talk, the follow-up plan for that kind of customer starts: what to do, on which day. It stops when a visit is booked or the lead moves on.", for: "Salesperson", on: true },
  opened: { group: "Winning the job", label: "Call while it's fresh", what: "When a client opens a quotation or a 3D room, sales gets a call to make the same day.", for: "Salesperson", on: true },
  quiet: { group: "Winning the job", label: "Wake up quiet leads", what: "A lead nobody has touched for this long becomes a follow-up. After twice as long, a manager is told.", for: "Salesperson, then manager", on: true, days: { usual: 5, label: "Quiet days", max: 60 } },
  pass_on: { group: "Winning the job", label: "Pass on leads nobody calls", what: "A new lead without a call by the end of this many days goes to the next salesperson, once.", for: "Next salesperson", on: false, days: { usual: 1, label: "Days without a call", max: 14 } },
  win_back: { group: "Winning the job", label: "Ask lost clients again", what: "Months after a lost lead, sales gets a reminder to ask how it went.", for: "Salesperson", on: true, days: { usual: 90, label: "Days later", max: 365 } },
  kick_off: { group: "Doing the job", label: "Hand over a won job", what: "The contract, final drawings, long orders and the kick-off meeting each become a task for the right person.", for: "Coordinator, designer, procurement, project manager", on: true },
  quotes_in: { group: "Doing the job", label: "Get suppliers' prices in time", what: "When a supplier hasn't opened a price request the day after, hasn't answered the day before it closes, or hasn't answered your price for this long, whoever asked gets a task.", for: "Procurement", on: true, days: { usual: 2, label: "Days for an answer to your price", max: 14 } },
  supply: { group: "Doing the job", label: "Follow every order until it arrives", what: "Fitwise writes what has to be said to each supplier: the order, its confirmation, the advance, how far it is, the driver, the day before, and when it is late. You send it with one tap. Two messages without an answer become a call.", for: "Procurement", on: true },
  supply_read: { group: "Doing the job", label: "Take suppliers' clear answers by itself", what: "When a supplier answers on WhatsApp and it is plain what they mean, the date, the progress or the whole quotation is filled in. Anything unclear, a question, a no, or a price far from your budget waits for a person. Orders and payments always need a yes.", for: "Fitwise", on: true },
  supply_send: { group: "Doing the job", label: "Send suppliers' messages by itself", what: "Needs a WhatsApp business number, connected by whoever runs Fitwise for you. It writes only to suppliers who agreed, from 8 am to 6 pm, never on a Sunday. Orders go out only once they are approved.", for: "Fitwise", on: false },
  stock_first: { group: "Doing the job", label: "Use your own store before buying", what: "When something a job needs soon is on your shelf, all of it, Fitwise keeps it for that job instead of asking suppliers, and whoever buys gets a task to send it to site. A part is only suggested, because another batch can look different.", for: "Procurement", on: true },
  stock_watch: { group: "Doing the job", label: "Look after the store", what: "Whoever buys gets a task when something runs low, with the message to the supplier ready, and once a week a short list of shelves to count.", for: "Procurement", on: true },
  trips: { group: "Doing the job", label: "Plan collections and trips", what: "Orders you fetch yourself are put on a truck of the right size, together with others on the way, in the shortest order of stops. You get a task to hire a truck or send the driver the route.", for: "Procurement", on: true },
  passes: { group: "Doing the job", label: "Prepare gate passes", what: "For jobs behind a gate, a pass is filled in for every delivery, collection and return. The project manager gets a task when something is missing, when it can be sent and when no answer came.", for: "Project manager", on: true, days: { usual: 2, label: "Days before to ask", max: 14 } },
  permits: { group: "Doing the job", label: "Renew permits in time", what: "Before a permit runs out, the person looking after it gets a task.", for: "Whoever looks after the permit", on: true, days: { usual: 30, label: "Days before", max: 120 } },
  buy_check: { group: "Doing the job", label: "Check what is bought before it is ordered", what: "Looks for details nobody wrote down, sizes of packs, old lists, prices above last time and things already in your store. Suppliers are asked for what is missing, an order with a gap needs a manager's yes, and whoever buys gets a task in time.", for: "Procurement", on: true, days: { usual: 14, label: "Days before it has to be ordered", max: 60 } },
  signs: { group: "Doing the job", label: "Three departments look at the list before buying", what: "Design, estimation and procurement each say that a job's list is right. Without them, or when something changed since, an order needs a manager's yes.", for: "Design, estimation, procurement", on: false },
  site_report: { group: "Doing the job", label: "Ask for the site report", what: "When work is running and nobody has written a site report for this long, whoever runs the job gets a task.", for: "Project manager", on: true, days: { usual: 2, label: "Days without one", max: 14 } },
  snag_late: { group: "Doing the job", label: "Follow up on late snags", what: "A snag that isn't fixed by its date becomes a task for the person fixing it.", for: "Whoever fixes it", on: true },
  change_wait: { group: "Doing the job", label: "Get changes approved", what: "When a client hasn't answered a change for this long, sales is asked to call, before the work goes ahead unpaid. The same call comes up on the day an answer or a material approval is due.", for: "Salesperson", on: true, days: { usual: 2, label: "Days waiting", max: 30 } },
  notice: { group: "Doing the job", label: "Give notice of delays in time", what: "Notes a delay when a client hasn't answered a change for a week, hasn't answered a question by its day, a permit takes more than three weeks, or an invoice is two weeks late. Whoever runs the job gets a task before the time to tell the client runs out.", for: "Project manager", on: true, days: { usual: 7, label: "Days before the last day", max: 60 } },
  account: { group: "Getting paid", label: "Close the job with a final account", what: "This many days after the handover, whoever keeps the accounts is asked to send the closing figures. If the client hasn't answered a week later, sales is asked to call.", for: "Accountant", on: true, days: { usual: 3, label: "Days after the handover", max: 60 } },
  retention: { group: "Getting paid", label: "Get the retention back", what: "Before the defects period ends, whoever runs the job is asked to walk the site and put right what is open, so the client has no reason to keep the money.", for: "Project manager", on: true, days: { usual: 30, label: "Days before", max: 120 } },
  thanks: { group: "Doing the job", label: "Ask for a review and a referral", what: "A week after the last step on site is finished, sales calls the client.", for: "Salesperson", on: true, days: { usual: 7, label: "Days after", max: 90 } },
  care: { group: "After the handover", label: "Stay close to past clients", what: "A month, half a year and eleven months after the handover, the salesperson is asked to call. Happy clients send friends, and need the next room done.", for: "Salesperson", on: true },
  unhappy: { group: "After the handover", label: "Call unhappy clients the same day", what: "When a client gives three stars or fewer, a manager gets a task for that day.", for: "Sales manager or owner", on: true },
  allies: { group: "Partners", label: "Keep partners warm", what: "On the day you set, whoever looks after a building manager, broker or other partner is asked to call. Six weeks before you drop off a list of approved contractors, they are asked to renew it.", for: "Whoever looks after the partner", on: true },
  pay_plan: { group: "Getting paid", label: "Plan the client's payments", what: "When a job is won, its payment stages are worked out from your payment terms, and extra work is added as it is accepted.", for: "Accountant", on: true },
  pay_chase: { group: "Getting paid", label: "Chase late payments", what: "When a client is this late, their salesperson is asked to call. They know the client best.", for: "Salesperson", on: true, days: { usual: 3, label: "Days late", max: 60 } },
  payroll: { group: "Paying people", label: "Prepare the salaries", what: "From the 25th, the month's salaries are worked out from each person's pay, their first and last day, and the commission of the month before. Whoever keeps the accounts checks them, and the owner says yes.", for: "Accountant", on: true },
  catalogue: { group: "Doing the job", label: "Keep suppliers' lists fresh", what: "A supplier who hasn't confirmed their products for this long is asked to, up to five suppliers a day. One tap says that all of it is still right. Old lists never reach a client unnoticed.", for: "Procurement", on: true, days: { usual: 30, label: "Days between", max: 180 } },
  submittals: { group: "Doing the job", label: "Chase material approvals", what: "A request that has waited this long for an answer is chased, and one that came back becomes a task to send again.", for: "Project managers", on: true, days: { usual: 7, label: "Days to wait", max: 60 } },
  company_tax: { group: "Taxes", label: "Remind to file the corporate tax return", what: "This many days before the return and the payment are due, whoever keeps the accounts gets a task, with the year's figures ready.", for: "Accountant", on: true, days: { usual: 60, label: "Days before", max: 180 } },
  backup: { group: "Keeping your data safe", label: "Remind to save a copy", what: "When nobody has downloaded a backup for this long, the owner gets a task.", for: "Studio owner", on: true, days: { usual: 7, label: "Days between copies", max: 90 } },
} satisfies Record<string, Automation>;
export type AutoKey = keyof typeof AUTOMATIONS;
export const AUTO_KEYS = Object.keys(AUTOMATIONS) as AutoKey[];
export const autoInfo = (k: AutoKey): Automation => AUTOMATIONS[k];
export type Rule = { on: boolean; days: number };
export type Rules = Record<AutoKey, Rule>;

/** The studio's changes on top of how they come. Rows for automations that no longer exist are ignored. */
export function rulesFrom(rows: { key: string; on: boolean; days: number | null }[]): Rules {
  const mine = new Map(rows.map((r) => [r.key, r]));
  return Object.fromEntries(AUTO_KEYS.map((k) => [k, { on: mine.get(k)?.on ?? autoInfo(k).on, days: mine.get(k)?.days ?? autoInfo(k).days?.usual ?? 0 }])) as Rules;
}

/** Things that always happen, so nobody has to ask whether they do. */
export const ALWAYS = [
  "New leads go to your salespeople in turn, scored by budget, size and timing.",
  "Someone from your customer database who asks by themselves leaves the call lists at once.",
  "A finished site survey tells the designer, and the design options use its measurements.",
  "Clients can book and move their own site visit, in your free hours.",
  "Quotation requests go to the estimator with the least on their desk.",
  "A price below your minimum margin goes to a manager before the client sees it.",
  "An accepted quotation sets up the job: budget, shopping list and site programme.",
  "Suppliers are scored from their real deliveries, prices and bills. The best become preferred and are asked first.",
  "Supplier bills are checked against the order and what arrived.",
  "Each person's daily report writes itself from what they did.",
];

/** Who does a kind of work, best first. In a small studio it falls to whoever wears that hat, in the end the owner. */
export const DOES: Record<"measure" | "design" | "coordinate" | "buy" | "run" | "account", Role[]> = {
  measure: ["surveyor", "project_manager", "designer", "sales_manager", "owner"],
  design: ["designer", "sales_manager", "owner"],
  coordinate: ["sales_coordinator", "sales_manager", "owner"],
  buy: ["buyer", "estimator", "project_manager", "sales_manager", "owner"],
  run: ["project_manager", "sales_manager", "owner"],
  account: ["accountant", "owner", "sales_manager"],
};

const PART = /(\d{1,3})\s*%\s*([^,;.\n%]*)/g;
/** Reads "40% advance, 40% on progress, 20% on handover". Anything that doesn't add up to 100 falls back to that. */
/** Do these terms add up to stages, or are they only words? */
export const statedTerms = (terms: string | null | undefined) => { const p = [...(terms ?? "").matchAll(PART)]; return p.length > 0 && p.length <= 12 && p.reduce((s, m) => s + Number(m[1]), 0) === 100 ? readTerms(terms) : null; };
export function readTerms(terms: string | null | undefined): { name: string; pct: number }[] {
  const parts = [...(terms ?? "").matchAll(PART)].map((m) => ({ pct: Number(m[1]), name: m[2].trim().replace(/^(on|as|of|for|upon|at|before|after|and)\s+(the\s+)?/i, "") })).filter((p) => p.pct > 0);
  const good = parts.length > 0 && parts.length <= 12 && parts.reduce((s, p) => s + p.pct, 0) === 100;
  return (good ? parts : [{ name: "Advance", pct: 40 }, { name: "Progress", pct: 40 }, { name: "Handover", pct: 20 }]).map((p, n) => ({ pct: p.pct, name: p.name ? p.name[0].toUpperCase() + p.name.slice(1, 80) : `Stage ${n + 1}` }));
}

/** Splits an amount by the shares, to the fils: the last stage takes what rounding left. */
export function splitByShare(totalFils: number, shares: number[]) {
  let left = totalFils;
  return shares.map((pct, n) => {
    const part = n === shares.length - 1 ? left : Math.round((totalFils * pct) / 100);
    left -= part;
    return part;
  });
}
