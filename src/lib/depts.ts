/** The departments of a studio: what waits in each, how it is doing, and who may stand in. No database, so it can be unit-tested. */
import type { Role } from "@/db/schema";
import { addDays, dayText, plural } from "./procurement";
import type { Task } from "./today";

export const DEPT_KEYS = ["sales", "design", "estimation", "buying", "site", "accounts"] as const;
export type DeptKey = (typeof DEPT_KEYS)[number];
type Dept = {
  label: string; what: string; roles: Role[];
  /** Whose role lets them do this work when the department is closed. Empty: it can't be closed. */
  cover: Role[];
  /** The steps Fitwise may do without asking. Never money, and never anything a client sees. */
  routine: string[];
};
const SHARE = "Moves late tasks to a colleague in the same job who has room";
export const DEPTS: Record<DeptKey, Dept> = {
  sales: { label: "Sales", what: "Leads, follow-ups and sending quotations", roles: ["sales_manager", "sales_coordinator", "salesperson"], cover: [], routine: ["Gives a lead that nobody looks after to the salesperson with the fewest", SHARE] },
  design: { label: "Design", what: "Design options, 3D rooms and permits", roles: ["designer"], cover: ["sales_manager", "owner"], routine: ["Makes the first design options for a lead that reached design", SHARE] },
  estimation: { label: "Estimation", what: "Pricing quotations", roles: ["estimator"], cover: ["sales_manager", "owner"], routine: ["Makes the first draft of a price, for a person to check", SHARE] },
  buying: { label: "Buying", what: "Suppliers, orders and deliveries", roles: ["buyer"], cover: ["estimator", "project_manager", "sales_manager", "owner"], routine: ["Makes price requests two weeks before an order has to leave", "Asks suppliers for a better price, on their link", SHARE] },
  site: { label: "Site", what: "Surveys, site work and handover", roles: ["project_manager", "surveyor"], cover: ["sales_manager", "owner"], routine: ["Makes the site programme when a job is won", "Emails complete gate passes, once you allow it under Trips and gates", SHARE] },
  accounts: { label: "Accounts", what: "Client payments and supplier bills", roles: ["accountant"], cover: ["sales_manager", "owner"], routine: ["Checks every bill against the order and the goods, and again when goods arrive. Up to the limit in Settings it accepts what matches", SHARE] },
};
export const isDept = (k: string): k is DeptKey => (DEPT_KEYS as readonly string[]).includes(k);
export const deptOf = (role: Role | undefined | null): DeptKey | null => DEPT_KEYS.find((k) => role && DEPTS[k].roles.includes(role)) ?? null;

/** What an automation's task is about, so it counts there whoever has it on their list. */
const ABOUT: [RegExp, DeptKey][] = [
  [/^(buy|supply|trip|move):/, "buying"], [/^pass:/, "site"], [/^stage:[^:]+:survey/, "site"], [/^stage:[^:]+:design/, "design"], [/^(report|snag|permit|build):/, "site"], [/^credit:/, "accounts"], [/^late:/, "accounts"],
  [/^(stage|plan|chase|quiet|visit|confirm|decides|opened|answer|done|unhappy):/, "sales"],
];
export const deptOfTask = (autoKey: string | null, role: Role | undefined | null) => ABOUT.find(([re]) => autoKey && re.test(autoKey))?.[1] ?? deptOf(role);

const BY_KIND: Partial<Record<Task["kind"], DeptKey>> = { call: "sales", assign: "sales", deliver: "sales", price: "estimation", fix: "design", chase: "buying", send: "buying", receive: "site", unblock: "site", pay: "accounts", invoice: "accounts", collect: "accounts", review: "accounts" };
export type Pending = { key: string; dept: DeptKey | null; title: string; detail: string; href: string; late: boolean; /** The person, or who it falls to. */ who: string; whoId?: string | null };
/** Puts a line of work in its department. A manager's own decisions belong to none. */
export const placeOf = (t: Pick<Task, "kind">, todo?: { autoKey: string | null; role?: Role | null }) => (t.kind === "todo" ? deptOfTask(todo?.autoKey ?? null, todo?.role) : (BY_KIND[t.kind] ?? null));

export type State = "good" | "watch" | "bad";
export type Pace = { people: number; closed: boolean; open: number; late: number; /** Finished in the last 30 days, of those with a date. */ dated: number; onTime: number; /** Steps finished in the last seven days, and in the seven before. */ now: number; before: number };
/** Too few finished tasks say nothing about a department. */
export const ENOUGH = 5;
export const onTimePct = (p: Pick<Pace, "dated" | "onTime">) => (p.dated < ENOUGH ? null : Math.round((p.onTime / p.dated) * 100));

/** How a department is doing, always with the reason. */
export function healthOf(p: Pace): { state: State; label: string; why: string } {
  const pct = onTimePct(p);
  const late = `${p.late} of ${p.open} late`;
  if (!p.people && !p.closed && p.open) return { state: "bad", label: "Nobody here", why: `${plural(p.open, "thing")} waiting, and nobody has this job` };
  if ((p.late >= 3 && p.late * 2 >= p.open) || (pct != null && pct < 50 && p.late)) return { state: "bad", label: "Falling behind", why: pct != null && pct < 50 ? `${late}, and only ${pct}% finished on time` : late };
  if (p.late) return { state: "watch", label: "Needs a push", why: late };
  if (p.open && !p.now) return { state: "watch", label: "Quiet", why: "Nothing finished in seven days" };
  if (p.before >= 6 && p.now * 2 < p.before) return { state: "watch", label: "Slowing down", why: `${p.now} done this week, ${p.before} the week before` };
  return { state: "good", label: "On track", why: p.open ? "Nothing is late" : "Nothing is waiting" };
}

/** The last days, oldest first, with a zero where nothing happened. */
export const daysBack = (counts: Map<string, number>, today: string, n: number) => Array.from({ length: n }, (_, i) => { const day = addDays(today, i - n + 1); return { day, count: counts.get(day) ?? 0 }; });
export const dayTip = (d: { day: string; count: number }) => `${dayText(d.day)}: ${d.count} done`;
