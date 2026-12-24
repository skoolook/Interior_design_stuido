/** What one person should do next, most pressing first. No database, so it can be unit-tested. */
import { aed, isOverdue, SELLING_ROLES, timeAgo } from "./leads";
import type { LeadStage, PoStatus, Role } from "@/db/schema";
import { can } from "./roles";
import { addDays, dayText, money, moneyShort } from "./procurement";

export type Task = {
  key: string;
  kind: "call" | "chase" | "receive" | "approve" | "send" | "review" | "pay";
  title: string;
  detail: string;
  href: string;
  /** Already late, so it goes above everything else. */
  late: boolean;
  phone?: string;
};

type LeadIn = {
  id: string; title: string; clientName: string; phone: string | null; stage: LeadStage; score: number; budgetMaxAed: number | null;
  ownerId: string | null; createdAt: Date; assignedAt: Date | null; firstContactAt: Date | null;
};
type OrderIn = { id: string; number: string; supplier: string; status: PoStatus; netFils: number; open: boolean; due: string | null; daysLate: number };
type BillIn = { id: string; poId: string; invoiceNo: string; supplier: string; status: string; dueOn: string | null; netFils: number; vatFils: number; findings: { level: string; text: string }[] };

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

export function tasksFor(i: {
  me: { id: string; role: Role };
  minutes: number;
  leads: LeadIn[];
  orders: OrderIn[];
  bills: BillIn[];
  today: string;
}): Task[] {
  const { me } = i;
  const out: Task[] = [];
  if (SELLING_ROLES.includes(me.role))
    for (const l of [...i.leads].sort((a, b) => b.score - a.score)) {
      if (l.stage !== "new" || l.firstContactAt) continue;
      const late = isOverdue(l, i.minutes);
      // Someone else's lead only becomes yours to worry about once they have missed the target.
      if (l.ownerId && l.ownerId !== me.id && !late) continue;
      out.push({
        key: `call-${l.id}`, kind: "call", late, href: `/leads/${l.id}`, phone: l.phone ?? undefined,
        title: `Call ${l.clientName}`,
        detail: [`Waiting ${timeAgo(l.assignedAt ?? l.createdAt).replace(" ago", "")}`, l.budgetMaxAed && `up to ${aed(l.budgetMaxAed)}`].filter(Boolean).join(" · "),
      });
    }
  for (const o of i.orders) {
    const href = `/procurement/orders/${o.id}`;
    if (o.daysLate > 0 && can(me.role, "manage_procurement"))
      out.push({ key: `chase-${o.id}`, kind: "chase", late: true, href, title: `Chase ${o.supplier}`, detail: `${o.number} is ${days(o.daysLate)} late` });
    else if (o.open && o.due === i.today && can(me.role, "receive_goods"))
      out.push({ key: `receive-${o.id}`, kind: "receive", late: false, href, title: `Check in ${o.supplier}`, detail: `${o.number} arrives today` });
    if (o.status === "pending_approval" && can(me.role, "approve_spend"))
      out.push({ key: `approve-${o.id}`, kind: "approve", late: false, href, title: `Approve ${o.number}`, detail: `${o.supplier} · ${moneyShort(o.netFils)} before VAT` });
    if (o.status === "approved" && can(me.role, "manage_procurement"))
      out.push({ key: `send-${o.id}`, kind: "send", late: false, href, title: `Send ${o.number}`, detail: `Approved, not with ${o.supplier} yet` });
  }
  if (can(me.role, "approve_spend"))
    for (const b of i.bills) {
      if (b.status === "paid") continue;
      const problem = b.findings.find((f) => f.level === "high") ?? b.findings.find((f) => f.level === "medium");
      const late = !!b.dueOn && b.dueOn < i.today;
      if (problem) out.push({ key: `review-${b.id}`, kind: "review", late, href: "/accounts/audit", title: `Check ${b.supplier}'s bill`, detail: `${b.invoiceNo}: ${problem.text}` });
      else if (b.status === "pending")
        out.push({ key: `bill-${b.id}`, kind: "approve", late, href: `/procurement/orders/${b.poId}#invoices`, title: `Approve bill ${b.invoiceNo}`, detail: `${b.supplier} · passed every check` });
      else if (b.dueOn && b.dueOn <= addDays(i.today, 7))
        out.push({ key: `pay-${b.id}`, kind: "pay", late, href: `/procurement/orders/${b.poId}#invoices`, title: `Pay ${b.supplier}`, detail: `${money(b.netFils + b.vatFils)} · due ${dayText(b.dueOn)}` });
    }
  // Array.sort keeps the order above within each group.
  return out.sort((a, b) => Number(b.late) - Number(a.late));
}

/** Monday to Sunday of the week a day falls in. */
export function weekOf(day: string) {
  const back = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, n) => addDays(day, n - back));
}

export function greeting(now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
