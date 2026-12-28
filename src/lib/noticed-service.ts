import "server-only";
import type { StudioContext } from "./auth";
import type { dayOf } from "./day";
import { ideasOf } from "./idea-service";
import { notice, type May, type Noticed } from "./next";
import { SALES_DESK } from "./leads";
import { addDays, today } from "./procurement";
import { can } from "./roles";
import { risksOf } from "./supply";
import { openFacts } from "./supply-service";

type Day = Awaited<ReturnType<typeof dayOf>>;
export const mayOf = (ctx: StudioContext): May => ({ team: can(ctx.role, "manage_team"), money: can(ctx.role, "manage_money"), buys: can(ctx.role, "manage_procurement"), sells: SALES_DESK.includes(ctx.role) });

/** What stands out today in everything this person may see. */
export async function noticedBy(ctx: StudioContext, day: Day): Promise<Noticed[]> {
  const may = mayOf(ctx), D = today();
  const [ideas, orders] = await Promise.all([ideasOf(ctx), may.buys ? openFacts(ctx.studio.id) : []]);
  return notice({
    today: D,
    unpaid: (day.collect?.rows ?? []).filter((p) => p.invoiceNo && p.dueOn < D).map((p) => ({ client: p.client, fils: p.grossFils, dueOn: p.dueOn, href: `/projects/${p.leadId}#payments` })),
    jobs: day.jobs.filter((j) => !j.over && j.health?.state === "late").map((j) => ({ title: j.title, progress: j.health!.progress, planned: j.health!.planned, blocker: j.health!.blocked[0]?.blocker ?? null, href: `/projects/${j.id}` })),
    orders: orders.flatMap((o) => { const r = risksOf(o, D).find((x) => x.high); return r ? [{ number: o.number, supplier: o.supplier, say: r.say, act: r.act, href: `/procurement/orders/${o.id}` }] : []; }),
    quotes: may.sells ? day.quotes.filter((q) => q.status === "sent" && q.sentAt && today(q.sentAt) <= addDays(D, -3)).map((q) => ({ client: q.client, number: q.number, fils: q.totals.netFils, sentOn: today(q.sentAt!), href: `/quotes/${q.id}` })) : [],
    leads: may.sells ? day.open.filter((l) => l.stage === "new" && !l.firstContactAt && (l.ownerId === ctx.user.id || may.team || !l.ownerId)).map((l) => ({ client: l.clientName, href: `/leads/${l.id}` })) : [],
    ready: ideas[0] ? { n: ideas.length, first: [...ideas].sort((a, b) => Number(b.must) - Number(a.must))[0].say } : null,
  });
}
