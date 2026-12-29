/** What one person should do next, most pressing first. No database, so it can be unit-tested. */
import { aed, isOverdue, SALES_DESK, SELLING_ROLES, timeAgo } from "./leads";
import type { LeadStage, PoStatus, QuotationStatus, Role } from "@/db/schema";
import { can } from "./roles";
import { addDays, dayText, money, moneyShort } from "./procurement";

export type Task = {
  key: string;
  kind: "call" | "chase" | "receive" | "approve" | "send" | "review" | "pay" | "price" | "deliver" | "todo" | "unblock" | "invoice" | "collect" | "fix" | "assign";
  title: string;
  detail: string;
  href: string;
  /** Already late, so it goes above everything else. */
  late: boolean;
  phone?: string;
  leadId?: string;
  /** Done by talking to the client. */
  talk?: boolean;
  /** Set when it is a task that can be ticked off. */
  taskId?: string;
};

type LeadIn = {
  id: string; title: string; clientName: string; phone: string | null; stage: LeadStage; score: number; budgetMaxAed: number | null;
  ownerId: string | null; createdAt: Date; assignedAt: Date | null; firstContactAt: Date | null;
};
type OrderIn = { id: string; number: string; supplier: string; status: PoStatus; netFils: number; open: boolean; due: string | null; daysLate: number; ownerSays?: boolean; checkedById?: string | null };
type BillIn = { id: string; poId: string; invoiceNo: string; supplier: string; status: string; dueOn: string | null; netFils: number; vatFils: number; findings: { level: string; text: string }[] };

type QuoteIn = { id: string; number: string; client: string; status: QuotationStatus; estimatorId: string | null; leadOwnerId: string | null; neededOn: string | null; draft?: unknown; estimator?: string | null; readyAt?: Date | null; ownerSays?: boolean };
type PaymentIn = { id: string; leadId: string; name: string; client: string; phone: string | null; grossFils: number; dueOn: string; invoiceNo: string | null };
type PermitIn = { id: string; leadId: string; name: string; title: string; status: string; note: string | null; assigneeId: string | null };
type TodoIn = { autoKey?: string | null; id: string; title: string; note: string | null; kind: "task" | "follow_up"; dueOn: string | null; quotationId: string | null; leadId: string | null; job: string | null; phone: string | null; maker: string | null; /** They may open the lead behind it. */ sees?: boolean };
type JobIn = { id: string; title: string; steps: { id: string; name: string; dueOn: string; progress: number; blocker: string | null }[] };

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** Where a move that was given out gets done. */
function trackHref(t: TodoIn) {
  const [, , kind, id] = t.autoKey!.split(":");
  return kind === "margin" ? `/procurement/projects/${id}` : kind === "job" ? `/projects/${id}` : kind === "pay" && t.leadId ? `/projects/${t.leadId}#payments` : t.quotationId ? `/quotes/${t.quotationId}` : t.leadId && t.sees ? `/leads/${t.leadId}` : "/tasks";
}

export function tasksFor(i: {
  me: { id: string; role: Role; /** Their yes counts as the owner's. */ owner?: boolean };
  minutes: number;
  leads: LeadIn[];
  orders: OrderIn[];
  bills: BillIn[];
  quotes?: QuoteIn[];
  todos?: TodoIn[];
  jobs?: JobIn[];
  payments?: PaymentIn[];
  permits?: PermitIn[];
  today: string;
  /** The whole studio's work, not only this person's. */
  all?: boolean;
}): Task[] {
  const { me } = i, owner = me.owner ?? me.role === "owner";
  const out: Task[] = [];
  if (SELLING_ROLES.includes(me.role))
    for (const l of [...i.leads].sort((a, b) => b.score - a.score)) {
      if (l.stage !== "new" || l.firstContactAt) continue;
      const late = isOverdue(l, i.minutes);
      // Someone else's lead only becomes yours to worry about once they have missed the target.
      if (!i.all && l.ownerId && l.ownerId !== me.id && !late) continue;
      out.push({
        key: `call-${l.id}`, kind: "call", late, href: `/leads/${l.id}`, phone: l.phone ?? undefined, leadId: l.id, talk: true,
        title: `Call ${l.clientName}`,
        detail: [`Waiting ${timeAgo(l.assignedAt ?? l.createdAt).replace(" ago", "")}`, l.budgetMaxAed && `up to ${aed(l.budgetMaxAed)}`].filter(Boolean).join(" · "),
      });
    }
  const coordinates = me.role === "sales_coordinator";
  if (coordinates)
    for (const l of i.leads) {
      if (l.stage === "new" && !l.ownerId) out.push({ key: `assign-${l.id}`, kind: "assign", late: true, href: `/leads/${l.id}`, title: `Give ${l.clientName} a salesperson`, detail: "Nobody owns this lead yet" });
      else if (isOverdue(l, i.minutes)) out.push({ key: `nudge-${l.id}`, leadId: l.id, kind: "call", late: true, href: `/leads/${l.id}`, phone: l.phone ?? undefined, title: `${l.clientName} is still waiting for a call`, detail: `For ${timeAgo(l.assignedAt ?? l.createdAt).replace(" ago", "")}. Call or pass it on` });
    }
  for (const o of i.orders) {
    const href = `/procurement/orders/${o.id}`;
    if (o.daysLate > 0 && can(me.role, "manage_procurement"))
      out.push({ key: `chase-${o.id}`, kind: "chase", late: true, href, title: `Chase ${o.supplier}`, detail: `${o.number} is ${days(o.daysLate)} late` });
    else if (o.open && o.due === i.today && can(me.role, "receive_goods"))
      out.push({ key: `receive-${o.id}`, kind: "receive", late: false, href, title: `Check in ${o.supplier}`, detail: `${o.number} arrives today` });
    if (o.status === "pending_approval" && can(me.role, "approve_spend") && (owner || !o.ownerSays || !o.checkedById))
      out.push({ key: `approve-${o.id}`, kind: "approve", late: false, href, title: `Approve ${o.number}`, detail: `${o.supplier} · ${moneyShort(o.netFils)} before VAT` });
    if (o.status === "approved" && can(me.role, "manage_procurement"))
      out.push({ key: `send-${o.id}`, kind: "send", late: false, href, title: `Send ${o.number}`, detail: `Approved, not with ${o.supplier} yet` });
  }
  if (can(me.role, "manage_money"))
    for (const b of i.bills) {
      if (b.status === "paid") continue;
      // Paying is for accounts. Deciding on a bill is for a manager.
      if (!can(me.role, "approve_spend") && b.status !== "approved") continue;
      const problem = b.findings.find((f) => f.level === "high") ?? b.findings.find((f) => f.level === "medium");
      const late = !!b.dueOn && b.dueOn < i.today;
      if (problem) out.push({ key: `review-${b.id}`, kind: "review", late, href: "/accounts/audit", title: `Check ${b.supplier}'s bill`, detail: `${b.invoiceNo}: ${problem.text}` });
      else if (b.status === "pending")
        out.push({ key: `bill-${b.id}`, kind: "approve", late, href: `/procurement/orders/${b.poId}#invoices`, title: `Approve bill ${b.invoiceNo}`, detail: `${b.supplier} · passed every check` });
      else if (b.dueOn && b.dueOn <= addDays(i.today, 7))
        out.push({ key: `pay-${b.id}`, kind: "pay", late, href: `/procurement/orders/${b.poId}#invoices`, title: `Pay ${b.supplier}`, detail: `${money(b.netFils + b.vatFils)} · due ${dayText(b.dueOn)}` });
    }
  if (can(me.role, "manage_money"))
    for (const p of i.payments ?? []) {
      const href = `/projects/${p.leadId}#payments`;
      if (!p.invoiceNo && p.dueOn <= addDays(i.today, 5)) out.push({ key: `invoice-${p.id}`, kind: "invoice", late: p.dueOn < i.today, href, title: `Invoice ${p.client}`, detail: `${p.name}, ${money(p.grossFils)} · due ${dayText(p.dueOn)}` });
      else if (p.invoiceNo && p.dueOn < i.today) out.push({ key: `collect-${p.id}`, leadId: p.leadId, kind: "collect", late: true, href, phone: p.phone ?? undefined, title: `Collect ${p.invoiceNo} from ${p.client}`, detail: `${money(p.grossFils)} · was due ${dayText(p.dueOn)}` });
    }
  for (const a of i.permits ?? [])
    if (a.status === "changes" && (i.all || a.assigneeId === me.id)) out.push({ key: `permit-${a.id}`, kind: "fix", late: false, href: `/design/${a.leadId}`, title: `Correct "${a.name}"`, detail: [a.title, a.note].filter(Boolean).join(" · ") });
  for (const q of i.quotes ?? []) {
    const href = `/quotes/${q.id}`;
    if ((q.status === "requested" || q.status === "pricing") && can(me.role, "price_quotes") && (i.all || q.estimatorId === me.id || !q.estimatorId))
      out.push({ key: `price-${q.id}`, kind: "price", late: !!q.neededOn && q.neededOn < i.today, href, title: q.draft ? `Check the draft of ${q.number}` : `Price ${q.number}`, detail: [q.client, q.neededOn && `needed ${dayText(q.neededOn)}`].filter(Boolean).join(" · ") });
    if (q.status === "review" && can(me.role, "approve_spend") && (owner || !q.ownerSays))
      out.push({ key: `quote-${q.id}`, kind: "approve", late: false, href, title: `Approve ${q.number}`, detail: `${q.client} · ${q.ownerSays ? "needs the owner's yes" : "below your minimum margin"}` });
    if (coordinates && (q.status === "requested" || q.status === "pricing") && q.neededOn && q.neededOn <= i.today)
      out.push({ key: `ask-${q.id}`, kind: "chase", late: q.neededOn < i.today, href, title: `Ask ${q.estimator ?? "estimation"} about ${q.number}`, detail: `${q.client} needs it ${q.neededOn === i.today ? "today" : `since ${dayText(q.neededOn)}`}` });
    if (q.status === "ready" && SALES_DESK.includes(me.role) && (i.all || coordinates || q.leadOwnerId === me.id || !q.leadOwnerId))
      out.push({ key: `deliver-${q.id}`, kind: "deliver", late: false, href, title: `Send ${q.number} to ${q.client}`, detail: "Priced and ready" });
  }
  for (const t of i.todos ?? [])
    out.push({
      key: `todo-${t.id}`, taskId: t.id, leadId: t.leadId ?? undefined, talk: t.kind === "follow_up", kind: "todo", late: !!t.dueOn && t.dueOn < i.today, title: t.title,
      href: t.autoKey?.startsWith("weekly:") ? "/team/week" : t.autoKey?.startsWith("track:") ? trackHref(t) : t.autoKey?.startsWith("buy:") ? `/procurement/rfqs/${t.autoKey.split(":")[1]}` : t.quotationId ? `/quotes/${t.quotationId}` : t.leadId && t.sees ? `/leads/${t.leadId}` : "/tasks",
      phone: t.kind === "follow_up" ? (t.phone ?? undefined) : undefined,
      detail: [t.job ?? t.note, t.dueOn && t.dueOn !== i.today && `due ${dayText(t.dueOn)}`, t.maker && `from ${t.maker}`].filter(Boolean).join(" · "),
    });
  if (can(me.role, "receive_goods"))
    for (const j of i.jobs ?? []) {
      const s = j.steps.find((x) => x.progress < 100 && (x.blocker || x.dueOn < i.today));
      if (!s) continue;
      out.push(
        s.blocker
          ? { key: `unblock-${s.id}`, kind: "unblock", late: true, href: `/projects/${j.id}`, title: `Clear the way: ${j.title}`, detail: `${s.name}: ${s.blocker}` }
          : { key: `step-${s.id}`, kind: "unblock", late: true, href: `/projects/${j.id}`, title: `Update ${j.title}`, detail: `${s.name} was due ${dayText(s.dueOn)}, ${s.progress}% done` },
      );
    }
  // Array.sort keeps the order above within each group.
  return out.sort((a, b) => Number(b.late) - Number(a.late));
}

/** Monday to Sunday of the week a day falls in. */
export function weekOf(day: string) {
  const back = (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
  return Array.from({ length: 7 }, (_, n) => addDays(day, n - back));
}

/** The hour in Dubai. */
export const hourNow = (now = new Date()) => (now.getUTCHours() + 4) % 24;
export function greeting(now = new Date()) {
  const hour = hourNow(now);
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}
