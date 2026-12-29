import "server-only";
import { and, desc, eq, gte, isNotNull, isNull, max, ne, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, autoRuns, clients, leads, poLines, purchaseOrders, snags, surveys, users } from "@/db/schema";
import type { AnswerRow, Reply } from "./ask-service";
import type { StudioContext } from "./auth";
import { buyingWins } from "./bargain-service";
import { isAbout } from "./buy-plan";
import { paymentsOf, toCollect } from "./client-money";
import { approvalBoard } from "./design-service";
import type { Fact, Limit } from "./facts";
import { visibleLeads } from "./lead-data";
import { questionsFor } from "./funnel";
import { SALES_DESK, aed, timeAgo } from "./leads";
import { checksFor, factsOf, leftBehind, pctText, phaseOf } from "./lifecycle";
import { lifeOf } from "./lifecycle-service";
import type { Word } from "./papers";
import { TIER, byRating } from "./vendor-rating";
import { visitsAhead } from "./move-service";
import { addDays, dayText, moneyShort, plural, qtyText, today } from "./procurement";
import { actorOf, forecastJobs, getOverview, getSchedule, listInvoices, listOrders, listRfqs, listSuppliers } from "./procurement-data";
import { billedToClients } from "./credit-service";
import { gotOf, leftOf, owedOf } from "./owing";
import { changesOf, openChecks, openQueries } from "./order-check-service";
import { spentBills } from "./expense-service";
import { can } from "./roles";
import { segmentOf } from "./segments";
import { feed, findProducts, listJobs, listQuotes, stockSummary, type JobRow } from "./studio-data";
import { progressOf } from "./survey-service";
import { sellers } from "./team-data";
import { spanText } from "./time-off";
import { listOff } from "./time-off-service";

type About = { leadId: string; name: string } | null;
const NO = { money: "The studio's money is with your accountant and your manager.", profit: "Profit is something only your manager sees.", buying: "Buying is with your procurement team.", stock: "Stock is with your procurement team." };
const sum = <T,>(rows: T[], of: (r: T) => number) => rows.reduce((s, r) => s + of(r), 0);
const some = <T,>(rows: T[], n = 8) => rows.slice(0, n);
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dubai", hour: "2-digit", minute: "2-digit" }), time = (d: Date) => CLOCK.format(d);

/** The answer to one question about the studio. It shows what the person's own pages show, and nothing else. */
export async function fact(ctx: StudioContext, what: Fact, lead: About, item?: string): Promise<Reply> {
  const r = await answerFact(ctx, what, lead, item);
  return r.rows?.length === 0 ? { ...r, rows: undefined } : r;
}
async function answerFact(ctx: StudioContext, what: Fact, lead: About, item?: string): Promise<Reply> {
  const { role, studio } = ctx, D = today();
  const money = can(role, "manage_money"), boss = can(role, "approve_spend"), costs = can(role, "view_costs");
  const itemHref = (id: string) => (can(role, "manage_procurement") ? `/procurement/items/${id}` : "/procurement/checks");
  switch (what) {
    case "bills": {
      if (!money) return { say: NO.money };
      const rows = (await listInvoices(studio.id)).filter((b) => b.status !== "paid"), gross = (b: (typeof rows)[number]) => b.netFils + b.vatFils;
      if (!rows.length) return { say: "We owe suppliers nothing. Every bill is paid.", go: { href: "/procurement/invoices", label: "Open the bills" } };
      const late = rows.filter((b) => b.dueOn && b.dueOn < D), soon = rows.filter((b) => b.dueOn && b.dueOn >= D && b.dueOn <= addDays(D, 7));
      return {
        say: `We owe suppliers ${moneyShort(sum(rows, gross))}`,
        detail: `${late.length ? `${moneyShort(sum(late, gross))} of it is late. ` : "None of it is late. "}${soon.length ? `${moneyShort(sum(soon, gross))} is due in the next 7 days.` : "Nothing is due in the next 7 days."}`,
        rows: some(rows).map((b) => ({ title: `${b.supplier}, ${b.invoiceNo}`, detail: `${moneyShort(gross(b))}, ${b.dueOn ? `${b.dueOn < D ? "was due" : "due"} ${dayText(b.dueOn)}` : "no due date"}`, href: `/procurement/orders/${b.poId}`, hot: !!b.dueOn && b.dueOn < D })),
      };
    }
    case "invoices": {
      if (!money) return { say: NO.money };
      const rows = (await toCollect(studio.id)).rows.filter((p) => !p.invoiceNo), now = rows.filter((p) => p.dueOn <= addDays(D, 7));
      return { say: now.length ? `${plural(now.length, "invoice")} to send, ${moneyShort(sum(now, (p) => p.grossFils))}` : "No invoice has to go out in the next 7 days.", detail: !now.length && rows[0] ? `The next one is for ${rows[0].client}, due ${dayText(rows[0].dueOn)}.` : undefined, rows: some(now).map((p) => ({ title: `${p.client}: ${p.name}`, detail: `${moneyShort(p.grossFils)}, due ${dayText(p.dueOn)}`, href: `/projects/${p.leadId}#payments`, hot: p.dueOn < D })) };
    }
    case "cash": {
      if (!money) return { say: NO.money };
      const end = addDays(`${D.slice(0, 7)}-28`, 5).slice(0, 7) + "-01";
      const [c, all] = await Promise.all([toCollect(studio.id), listInvoices(studio.id)]);
      const come = c.rows.filter((p) => p.dueOn < end), late = come.filter((p) => p.dueOn < D), out = all.filter((b) => b.status !== "paid" && b.dueOn && b.dueOn < end);
      const inFils = sum(come, (p) => p.grossFils), outFils = sum(out, (b) => b.netFils + b.vatFils);
      return {
        say: come.length ? `${moneyShort(inFils)} is due from clients by the end of this month` : "No more client money is due this month.",
        detail: `${c.monthFils ? `${moneyShort(c.monthFils)} came in already this month. ` : ""}${late.length ? `${moneyShort(sum(late, (p) => p.grossFils))} of what is due is late, so call them first. ` : ""}${outFils ? `${moneyShort(outFils)} has to go to suppliers in the same time.` : "No supplier bill is due in the same time."}`,
        rows: some(come).map((p) => ({ title: `${p.client}: ${p.name}`, detail: `${moneyShort(p.grossFils)}, ${p.dueOn < D ? "was due" : "due"} ${dayText(p.dueOn)}`, href: `/projects/${p.leadId}#payments`, hot: p.dueOn < D })),
      };
    }
    case "commission": {
      const [me] = await sellers(studio.id, ctx.user.id);
      if (!me) return can(role, "manage_team") ? { say: "Each salesperson's commission is on the team page.", go: { href: "/team/results", label: "Open the results" } } : { say: "Your role has no sales commission." };
      return me.bps ? { say: `You earned ${moneyShort(me.earnedFils)} this month`, detail: `${pctText(me.bps)} of what clients paid. What you won this month brings ${moneyShort(me.comingFils)} more as they pay.` } : { say: "No commission is set for you yet.", detail: "Your manager sets it on the team page." };
    }
    case "leave": {
      const all = (await listOff(ctx)).filter((o) => o.status === "approved" && o.toOn >= D), now = all.filter((o) => o.fromOn <= D);
      return {
        say: now.length ? `${now.map((o) => o.name).join(", ")} ${now.length === 1 ? "is" : "are"} away today` : "Everyone is there today.",
        detail: all.length > now.length ? `${plural(all.length - now.length, "time")} off coming up.` : "No other time off is planned.",
        rows: some(all).map((o) => ({ title: o.name, detail: `${spanText(o)}${o.cover ? `, ${o.cover} stands in` : ""}`, href: "/team/off" })), go: { href: "/team/off", label: "Open time off" },
      };
    }
    case "order": {
      if (!can(role, "view_procurement")) return { say: NO.buying };
      const rows = await db.select({ poId: purchaseOrders.id, name: poLines.name }).from(poLines).innerJoin(purchaseOrders, eq(purchaseOrders.id, poLines.poId)).where(eq(purchaseOrders.studioId, studio.id));
      const ids = new Set(rows.filter((r) => isAbout(r.name, item!)).map((r) => r.poId)), list = (await listOrders(studio.id)).filter((o) => o.status !== "cancelled" && (ids.has(o.id) || isAbout(`${o.number} ${o.supplier}`, item!))).sort((a, b) => Number(b.open) - Number(a.open));
      const [o] = list, when = (x: (typeof list)[number]) => (x.delivery === "full" ? "Arrived" : !x.open ? "Not ordered yet" : x.daysLate ? `${plural(x.daysLate, "day")} late` : x.due ? `Due ${dayText(x.due)}` : "On the way, no date yet");
      return { say: o ? `${o.number} from ${o.supplier}: ${when(o).toLowerCase().replace(/ ([a-z]{3}) (\d{4})$/, (_, m: string, y: string) => ` ${m[0].toUpperCase()}${m.slice(1)} ${y}`)}` : `No order has “${item}” in it.`, rows: some(list).map((x) => ({ title: `${x.number}, ${x.supplier}`, detail: `${when(x)}${x.delivery === "part" ? ", a part is here" : ""}, ${x.job}`, href: `/procurement/orders/${x.id}`, hot: x.daysLate > 0 })) };
    }
    case "missing": {
      if (!lead) break;
      const [l] = await db.select().from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(visibleLeads(ctx), eq(leads.id, lead.leadId)));
      if (!l) return { say: "I can't show you that one." };
      const [job] = await listJobs(ctx, lead.leadId), page = l.leads.stage === "won" ? `/projects/${lead.leadId}` : `/leads/${lead.leadId}`, rows: AnswerRow[] = [];
      if (l.leads.stage === "won") {
        if (l.leads.handedOverAt) return { say: `${lead.name} is handed over.`, go: { href: page, label: "Open the job" } };
        for (const b of job?.health?.blocked ?? []) rows.push({ title: `Held up: ${b.blocker}`, detail: b.name, href: page, hot: true });
        if (job && !job.health) rows.push({ title: "A site programme", detail: "The steps and their days", href: page });
        const permits = (await approvalBoard(actorOf(ctx))).find((j) => j.id === lead.leadId);
        if (permits && permits.health.toStart + permits.health.toHandover) rows.push({ title: `${plural(permits.health.toStart + permits.health.toHandover, "approval")} still open`, detail: permits.next ? `Next: ${permits.next.name}` : "", href: `/design/${lead.leadId}`, hot: permits.health.changes > 0 });
        if (can(role, "view_procurement")) { const left = (await getSchedule(lead.leadId)).filter((i) => i.committed < i.needed); if (left.length) rows.push({ title: `${plural(left.length, "item")} to order`, detail: left.slice(0, 3).map((i) => i.name).join(", "), href: `/procurement/projects/${lead.leadId}` }); }
        const late = ((await paymentsOf(ctx, lead.leadId))?.rows ?? []).filter((r) => !r.paidOn && leftOf(r) && r.dueOn < D);
        if (late.length) rows.push({ title: "Money from the client", detail: `${moneyShort(sum(late, owedOf))} is late`, href: `${page}#payments`, hot: true });
      } else {
        const [life, early, quotes] = await Promise.all([lifeOf(lead.leadId), progressOf(lead.leadId), listQuotes(ctx, { leadId: lead.leadId })]), q = quotes.find((x) => x.status !== "superseded"), ask = questionsFor(segmentOf(l.leads));
        const f = factsOf(l.leads, l.clients, life, early, q ? { status: q.status, opened: !!q.viewedAt } : null, ask);
        for (const c of [...leftBehind(f), ...checksFor(phaseOf(f), f).filter((x) => !x.done)].filter((c, n, all) => all.findIndex((x) => x.text === c.text) === n)) rows.push({ title: c.text, detail: "", href: page });
      }
      return { say: rows.length ? `${plural(rows.length, "thing")} missing for ${lead.name}` : `Nothing is missing for ${lead.name} right now.`, rows: some(rows), go: { href: page, label: "Open it" } };
    }
    case "vat": {
      if (!money) return { say: NO.money };
      const m = Number(D.slice(5, 7)), from = `${D.slice(0, 4)}-${String(m - ((m - 1) % 3)).padStart(2, "0")}-01`;
      const [billed, bills, spent] = await Promise.all([billedToClients(studio.id), listInvoices(studio.id), spentBills(studio.id)]);
      const inside = (on: string) => on >= from && on <= D, sure = (x: { status: string }) => x.status === "approved" || x.status === "paid";
      const a = sum(billed.filter((x) => inside(x.on)), (x) => x.vatFils), b = sum([...bills, ...spent].filter((x) => sure(x) && inside(x.invoicedOn)), (x) => x.vatFils);
      return { say: a >= b ? `About ${moneyShort(a - b)} VAT to pay so far` : `About ${moneyShort(b - a)} VAT to get back so far`, detail: `Since ${dayText(from)}: ${moneyShort(a)} on invoices to clients, less ${moneyShort(b)} on approved supplier bills and spending. Other costs aren't in it, and your own VAT period can differ, so your accountant has the last word.`, go: { href: "/accounts", label: "Open the accounts" } };
    }
    case "profit": case "over": {
      if (!boss) return { say: NO.profit };
      const jobs = forecastJobs(await getOverview(studio.id), studio.minMarginPct);
      if (lead) {
        const j = jobs.find((x) => x.leadId === lead.leadId);
        return j ? { say: `${lead.name} is heading for ${moneyShort(j.profitFils)} profit`, detail: `${j.marginPct ?? 0}% of ${moneyShort(j.contractFils)}. ${j.belowMinimum ? `That is ${moneyShort(j.shortfallFils)} short of your minimum of ${studio.minMarginPct}%.` : `Your minimum is ${studio.minMarginPct}%.`}${j.unpriced ? ` ${plural(j.unpriced, "item has", "items have")} no price yet.` : ""}`, go: { href: "/procurement/profit", label: "Open profit" } } : { say: `Buying for ${lead.name} hasn't started, so there is no forecast yet.` };
      }
      if (!jobs.length) return { say: "No job has started buying, so there is no forecast yet." };
      const row = (j: (typeof jobs)[number]): AnswerRow => ({ title: j.title, detail: what === "over" && j.budgetFils && j.materialsFils > j.budgetFils ? `${moneyShort(j.materialsFils - j.budgetFils)} over budget` : `${moneyShort(j.profitFils)}, ${j.marginPct ?? 0}%`, href: `/procurement/projects/${j.leadId}`, hot: j.belowMinimum });
      if (what === "over") {
        const loss = jobs.filter((j) => j.profitFils < 0), over = jobs.filter((j) => j.budgetFils && j.materialsFils > j.budgetFils), thin = jobs.filter((j) => j.belowMinimum);
        const list = [...new Set([...loss, ...over, ...thin])];
        return { say: `${loss.length ? `${plural(loss.length, "job loses", "jobs lose")} money` : "No job loses money"}, ${over.length || "none"} over ${over.length === 1 ? "its" : "the"} budget`, detail: thin.length ? `${plural(thin.length, "job is", "jobs are")} below your minimum margin of ${studio.minMarginPct}%.` : `Every job is above your minimum margin of ${studio.minMarginPct}%.`, rows: some(list).map(row), go: { href: "/procurement/profit", label: "Open profit" } };
      }
      const p = sum(jobs, (j) => j.profitFils), c = sum(jobs, (j) => j.contractFils);
      return { say: `Your jobs are heading for ${moneyShort(p)} profit`, detail: `${c ? `${Math.round((p / c) * 1000) / 10}% of ${moneyShort(c)} in contracts. ` : ""}That is over the whole jobs, not for one month, and before rent and salaries.`, rows: some(jobs).map(row), go: { href: "/procurement/profit", label: "Open profit" } };
    }
    case "saved": {
      if (!boss) return { say: "What buying saved is on your manager's page." };
      const w = await buyingWins(studio.id), now = w.months.at(-1)!;
      return { say: `${moneyShort(now.fils)} saved by asking suppliers this month`, detail: `${moneyShort(w.askedFils)} in all.${w.lastFils > 0 ? ` Against the prices paid before, buying is ${moneyShort(w.lastFils)} better.` : ""}`, go: { href: "/procurement/profit", label: "Open profit" } };
    }
    case "paid": {
      const p = lead && (await paymentsOf(ctx, lead.leadId));
      if (!p) return { say: "Client payments are with your accountant." };
      if (!p.rows.length) return { say: `${lead.name} has no payment plan yet.`, go: { href: `/projects/${lead.leadId}`, label: "Open the job" } };
      const all = leftOf, paid = p.rows.filter((r) => r.paidOn), open = p.rows.filter((r) => !r.paidOn && leftOf(r)), late = open.filter((r) => r.invoiceNo && r.dueOn < D);
      return { say: open.length ? `${lead.name} has paid ${moneyShort(sum(p.rows, gotOf))} of ${moneyShort(sum(p.rows, all))}` : `${lead.name} has paid everything, ${moneyShort(sum(paid, all))}`, detail: late.length ? `${moneyShort(sum(late, owedOf))} is late.` : open.length ? "Nothing is late." : undefined, rows: some(open).map((r) => ({ title: r.name, detail: `${moneyShort(owedOf(r))}${r.receivedFils ? " left" : ""}, ${r.invoiceNo ? `invoice ${r.invoiceNo}, ` : "not invoiced yet, "}${r.dueOn < D ? "was due" : "due"} ${dayText(r.dueOn)}`, href: `/projects/${lead.leadId}#payments`, hot: late.includes(r) })) };
    }
    case "opened": case "expiring": case "follow": case "price": {
      const all = await listQuotes(ctx, lead ? { leadId: lead.leadId } : {}), sent = all.filter((q) => q.status === "sent");
      const row = (q: (typeof all)[number], detail: string, hot = false): AnswerRow => ({ title: `${q.number}, ${q.client}`, detail, href: `/quotes/${q.id}`, hot });
      if (what === "price") {
        if (!can(role, "price_quotes")) return { say: "Pricing is with your estimators." };
        const rows = all.filter((q) => ["requested", "pricing", "review"].includes(q.status)).sort((a, b) => (a.neededOn ?? "9").localeCompare(b.neededOn ?? "9")), drafts = rows.filter((q) => q.status === "requested" && q.draft), check = rows.filter((q) => q.status === "review");
        return { say: rows.length ? `${plural(rows.length - check.length, "quotation")} to price${check.length ? `, ${check.length} to approve` : ""}` : "Nothing waits for a price.", detail: drafts.length ? `${plural(drafts.length, "draft is", "drafts are")} ready to check.` : undefined, rows: some(rows).map((q) => row(q, `${q.status === "review" ? "To approve" : q.status === "requested" && q.draft ? "Draft ready to check" : q.status === "pricing" ? "Being priced" : "Not started"}${q.neededOn ? `, needed ${dayText(q.neededOn)}` : ""}`, !!q.neededOn && q.neededOn < D)) };
      }
      if (what === "opened") {
        if (lead) { const q = sent[0] ?? all.find((x) => x.sentAt); return q ? { say: q.viewedAt ? `Yes, ${lead.name} opened ${q.number} ${timeAgo(q.viewedAt)}` : `No, ${lead.name} hasn't opened ${q.number} yet`, detail: q.sentAt ? `It was sent ${timeAgo(q.sentAt)}.` : undefined, go: { href: `/quotes/${q.id}`, label: "Open the quotation" } } : { say: `No quotation has gone to ${lead.name} yet.` }; }
        const seen = sent.filter((q) => q.viewedAt);
        return { say: sent.length ? `${seen.length} of ${plural(sent.length, "client")} opened the quotation` : "No quotation is with a client.", rows: some([...seen, ...sent.filter((q) => !q.viewedAt)]).map((q) => row(q, q.viewedAt ? `Opened ${timeAgo(q.viewedAt)}` : "Not opened yet", !q.viewedAt)) };
      }
      if (what === "expiring") {
        const rows = sent.filter((q) => q.validUntil && q.validUntil <= addDays(D, 7)).sort((a, b) => a.validUntil!.localeCompare(b.validUntil!));
        return { say: rows.length ? `${plural(rows.length, "quotation")} out of time within 7 days` : "No quotation runs out in the next 7 days.", rows: some(rows).map((q) => row(q, `${q.validUntil! < D ? "Ran out" : "Valid until"} ${dayText(q.validUntil)}`, q.validUntil! < D)) };
      }
      const rows = sent.sort((a, b) => Number(!!b.viewedAt) - Number(!!a.viewedAt) || (a.sentAt?.getTime() ?? 0) - (b.sentAt?.getTime() ?? 0)), [q] = rows;
      return q ? { say: `Start with ${q.client}, ${moneyShort(q.totals.netFils)}`, detail: q.viewedAt ? "They have opened it, so they know the price." : "It has waited the longest.", rows: some(rows).map((x) => row(x, `Sent ${x.sentAt ? timeAgo(x.sentAt) : "a while ago"}, ${x.viewedAt ? `opened ${timeAgo(x.viewedAt)}` : "not opened"}`)) } : { say: "No quotation is with a client." };
    }
    case "deals": case "calls": {
      if (!SALES_DESK.includes(role)) return { say: "Leads are with your sales team." };
      const rows = await db.select({ id: leads.id, client: clients.name, stage: leads.stage, budget: leads.budgetMaxAed, first: leads.firstContactAt, createdAt: leads.createdAt, last: max(activities.createdAt) }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).leftJoin(activities, and(eq(activities.leadId, leads.id), inArray(activities.type, ["note", "call", "whatsapp", "email", "meeting", "site_visit"]))).where(and(visibleLeads(ctx), sql`${leads.stage} not in ('won', 'lost')`)).groupBy(leads.id, clients.name);
      if (what === "deals") {
        const big = rows.filter((l) => l.budget).sort((a, b) => b.budget! - a.budget!);
        return { say: big.length ? `${big[0].client} is the biggest, up to ${aed(big[0].budget!)}` : "No open lead has a budget written down.", rows: some(big).map((l) => ({ title: l.client, detail: aed(l.budget!), href: `/leads/${l.id}` })) };
      }
      const at = (l: (typeof rows)[number]) => l.last ?? l.first ?? l.createdAt, cold = new Date(`${addDays(D, -7)}T00:00:00+04:00`);
      const fresh = rows.filter((l) => l.stage === "new" && !l.first), quiet = rows.filter((l) => !fresh.includes(l) && at(l) < cold).sort((a, b) => (b.budget ?? 0) - (a.budget ?? 0));
      const list = [...fresh, ...quiet];
      return { say: list.length ? `Call ${list[0].client} first` : "Nobody has been left waiting. Every lead heard from you this week.", detail: list.length ? [fresh.length && `${plural(fresh.length, "new lead")} nobody called yet`, quiet.length && `${plural(quiet.length, "lead")} quiet for a week or more`].filter(Boolean).join(", and ") + "." : undefined, rows: some(list).map((l) => ({ title: l.client, detail: fresh.includes(l) ? `New, waiting since ${timeAgo(l.createdAt)}` : `Last heard from us ${timeAgo(at(l))}`, href: `/leads/${l.id}`, hot: fresh.includes(l) })) };
    }
    case "best_client": {
      if (!SALES_DESK.includes(role) && !money) return { say: "Sales results are with your sales team." };
      const rows = await db.select({ id: clients.id, name: clients.name, aed: sql<number>`sum(${leads.wonValueAed})::float8`, n: sql<number>`count(*)::int`, leadId: sql<string>`min(${leads.id}::text)` }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(visibleLeads(ctx), eq(leads.stage, "won"), isNotNull(leads.wonValueAed))).groupBy(clients.id).orderBy(desc(sql`sum(${leads.wonValueAed})`)).limit(8);
      return { say: rows.length ? `${rows[0].name}, ${aed(rows[0].aed)}` : "No job has been won yet.", detail: rows.length ? "By the value of the jobs they gave us, before VAT." : undefined, rows: rows.map((r) => ({ title: r.name, detail: `${aed(r.aed)}, ${plural(r.n, "job")}`, href: `/projects/${r.leadId}` })) };
    }
    case "best_seller": {
      if (!can(role, "manage_team")) return { say: "Only a manager compares the salespeople." };
      const rows = (await sellers(studio.id)).sort((a, b) => b.wonAed - a.wonAed);
      return { say: rows[0]?.wonAed ? `${rows[0].name.replace(/ \(sample\)$/, "")} sold the most this month, ${aed(rows[0].wonAed)}` : "Nobody has sold anything yet this month.", rows: some(rows).map((p) => ({ title: p.name, detail: p.targetAed ? `${aed(p.wonAed)} of ${aed(p.targetAed)}` : aed(p.wonAed), href: "/team/results", part: p.targetAed ? Math.round((p.wonAed / p.targetAed) * 100) : undefined })) };
    }
    case "visits": {
      const days = await visitsAhead(ctx, can(role, "manage_team") || role === "sales_coordinator");
      const rows = days.flatMap((d) => d.rows.map((s) => ({ d, i: d.info.get(s.id)! }))).sort((a, b) => a.i.at!.getTime() - b.i.at!.getTime()), n = rows.filter((r) => r.d.day === D).length;
      return { say: `${n ? plural(n, "site visit") : "No site visit"} today, ${rows.length - n || "none"} tomorrow`, rows: some(rows).map(({ d, i }) => ({ title: `${d.day === D ? "Today" : "Tomorrow"} at ${time(i.at!)}: ${i.client}`, detail: [d.who, i.community].filter(Boolean).join(", "), href: `/leads/${i.id}` })) };
    }
    case "finish": case "blocked": case "snags": {
      const all = await listJobs(ctx, lead?.leadId), jobs = lead ? all : all.filter((j) => !j.over), page = (j: JobRow) => `/projects/${j.id}`;
      if (lead && !all.length) return { say: `${lead.name} isn't a running job yet.`, go: { href: `/leads/${lead.leadId}`, label: "Open the lead" } };
      if (what === "snags") {
        const of = new Map(all.map((j) => [j.id, j]));
        const list = of.size ? await db.select({ s: snags, who: users.name }).from(snags).leftJoin(users, eq(users.id, snags.assigneeId)).where(and(inArray(snags.leadId, [...of.keys()]), ne(snags.status, "closed"))).orderBy(sql`${snags.dueOn} asc nulls last`, snags.no) : [];
        const open = list.filter((x) => x.s.status === "open"), late = open.filter((x) => x.s.dueOn && x.s.dueOn < D);
        return { say: list.length ? `${plural(open.length, "snag")} open, ${list.length - open.length} fixed and to check` : `No snag is open${lead ? ` at ${lead.name}` : ""}.`, detail: late.length ? `${late.length} of them late.` : undefined, rows: some(list).map(({ s, who }) => ({ title: `${s.place}: ${s.title}`, detail: [of.get(s.leadId)?.title, who?.replace(/ \(sample\)$/, "") ?? "nobody yet", s.dueOn && `due ${dayText(s.dueOn)}`].filter(Boolean).join(", "), href: `/projects/${s.leadId}/site`, hot: !!s.dueOn && s.dueOn < D })) };
      }
      if (what === "blocked") {
        const rows = jobs.flatMap((j) => (j.health?.blocked ?? []).map((b) => ({ title: `${j.title}: ${b.blocker}`, detail: b.name, href: page(j), hot: true })));
        return { say: rows.length ? `${plural(rows.length, "thing holds", "things hold")} ${lead ? lead.name : "a site"} up` : `Nothing is written down that holds ${lead ? lead.name : "a site"} up.`, rows: some(rows) };
      }
      const end = (j: JobRow) => j.handoverDate ?? j.health?.endOn ?? null;
      if (lead) {
        const [j] = all, h = j.health;
        if (j.handedOverAt) return { say: `${lead.name} was handed over ${timeAgo(j.handedOverAt)}`, go: { href: page(j), label: "Open the job" } };
        if (!h) return { say: `${lead.name} has no site programme yet, so I can't say.`, detail: end(j) ? `The handover is planned for ${dayText(end(j))}.` : undefined, go: { href: page(j), label: "Open the job" } };
        const past = !!j.handoverDate && h.endOn > j.handoverDate;
        return { say: h.state === "done" ? `Every step at ${lead.name} is finished` : `${lead.name} is ${h.state === "late" ? `${plural(h.daysLate, "day")} late` : h.state === "risk" ? "at risk of being late" : "on time"}`, detail: `${h.progress}% done, ${h.planned}% planned. The plan ends ${dayText(h.endOn)}${j.handoverDate ? `, and the handover is ${dayText(j.handoverDate)}${past ? ", which is earlier" : ""}` : ""}.${h.daysLate ? ` With ${plural(h.daysLate, "day")} lost, it can be later than that.` : ""}`, rows: h.blocked.map((b) => ({ title: `Held up: ${b.blocker}`, detail: b.name, href: page(j), hot: true })), go: { href: page(j), label: "Open the job" } };
      }
      const rows = jobs.filter((j) => end(j)).sort((a, b) => end(a)!.localeCompare(end(b)!)), soon = rows.filter((j) => end(j)!.slice(0, 7) <= D.slice(0, 7)), late = jobs.filter((j) => j.health?.state === "late");
      return { say: `${soon.length ? plural(soon.length, "job") : "No job"} to hand over this month, ${late.length || "none"} running late`, rows: some(rows).map((j) => ({ title: j.title, detail: `${dayText(end(j))}${j.health ? `, ${j.health.progress}% done` : ""}${j.health?.daysLate ? `, ${plural(j.health.daysLate, "day")} late` : ""}`, href: page(j), hot: j.health?.state === "late", part: j.health?.progress })) };
    }
    case "orders_late": case "arrivals": {
      if (!can(role, "view_procurement")) return { say: NO.buying };
      const open = (await listOrders(studio.id)).filter((o) => o.open), row = (o: (typeof open)[number]): AnswerRow => ({ title: `${o.number}, ${o.supplier}`, detail: `${o.daysLate ? `${plural(o.daysLate, "day")} late` : o.due ? dayText(o.due) : "No date"}, ${o.job}`, href: `/procurement/orders/${o.id}`, hot: o.daysLate > 0 });
      if (what === "orders_late") { const rows = open.filter((o) => o.daysLate > 0).sort((a, b) => b.daysLate - a.daysLate); return { say: rows.length ? `${plural(rows.length, "order")} late` : "No order is late.", detail: rows.length ? undefined : `${plural(open.length, "order")} on the way.`, rows: some(rows).map(row) }; }
      const rows = open.filter((o) => o.due && o.due <= addDays(D, 7)).sort((a, b) => a.due!.localeCompare(b.due!)), n = (d: string) => rows.filter((o) => o.due === d).length;
      return { say: `${plural(n(D), "delivery", "deliveries")} today, ${n(addDays(D, 1)) || "none"} tomorrow`, detail: rows.length ? `${plural(rows.length, "order")} due within 7 days, late ones included.` : undefined, rows: some(rows).map(row) };
    }
    case "unready": {
      if (!costs) return { say: NO.buying };
      const open = (await openChecks(db, studio.id)).filter((i) => !lead || i.leadId === lead.leadId), rows = open.filter((i) => i.gaps.some((g) => g.must)), asked = lead ? [] : await openQueries(studio.id);
      return {
        say: rows.length ? `${plural(rows.length, "item isn't", "items aren't")} ready to be ordered` : open.length ? "Everything still to buy is written down." : "Nothing has to be bought.",
        detail: [rows.length ? "Until it is written down, suppliers are asked for it and a manager is asked before the order goes out." : "", asked.length ? `${plural(asked.length, "supplier says", "suppliers say")} that something isn't right on an order.` : ""].filter(Boolean).join(" ") || undefined,
        rows: some(rows).map((i) => ({ title: `${i.name}, ${i.job}`, detail: i.gaps.filter((g) => g.must).map((g) => g.say).join("; "), href: itemHref(i.id), hot: i.orderByDay != null && i.orderByDay < D })), go: { href: "/procurement/checks", label: "Order checks" },
      };
    }
    case "changed": {
      if (!costs) return { say: NO.buying };
      const rows = await changesOf(studio.id, { leadId: lead?.leadId, days: 90 }), late = rows.filter((r) => r.c.stage === "ordered").length;
      return {
        say: rows.length ? `${plural(rows.length, "change")} after suppliers were asked, in 90 days` : "Nothing was changed after suppliers were asked.",
        detail: rows.length ? `${late || "None"} of them after it was ordered.` : undefined,
        rows: some(rows).map(({ c, item: name, job }) => ({ title: `${name}, ${job}`, detail: `${c.was} → ${c.now}. ${c.byName}: ${c.why}`, href: itemHref(c.itemId), hot: c.stage === "ordered" })), go: { href: "/procurement/checks", label: "Order checks" },
      };
    }
    case "unanswered": {
      if (!costs) return { say: NO.buying };
      const rows = (await listRfqs(studio.id, { open: true })).filter((r) => r.answered < r.invited);
      return { say: rows.length ? `${plural(sum(rows, (r) => r.invited - r.answered), "answer")} still to come from suppliers` : "Every supplier has answered.", rows: some(rows).map((r) => ({ title: `${r.number}: ${r.title}`, detail: `${r.answered} of ${r.invited} answered, due ${dayText(r.dueOn)}`, href: `/procurement/rfqs/${r.id}`, hot: r.dueOn < D })) };
    }
    case "best_supplier": {
      if (!costs) return { say: NO.buying };
      const rows = (await listSuppliers(studio.id)).filter((s) => s.rating.points != null).sort(byRating), top = rows[0]?.rating;
      return { say: rows.length ? `${rows[0].name}, ${rows[0].score.overall} out of 100` : "No supplier has delivered yet, so I can't compare them.", detail: rows.length ? `${[top.strong.join(". "), top.weak.length ? `To watch: ${top.weak.join(", ").toLowerCase()}` : ""].filter(Boolean).join(". ")}. ${plural(rows.filter((s) => s.rating.tier === "preferred").length, "supplier")} preferred, ${rows.filter((s) => ["watch", "avoid"].includes(s.rating.tier)).length || "none"} to be careful with.` : undefined, rows: some(rows).map((s) => ({ title: s.name, detail: [`${s.rating.points} out of 100`, TIER[s.rating.tier].label.toLowerCase(), s.rating.weak[0]?.toLowerCase() ?? s.rating.strong[0]?.toLowerCase()].filter(Boolean).join(", "), href: `/procurement/suppliers/${s.id}`, part: s.score.overall! })) };
    }
    case "low": {
      if (!can(role, "view_catalogue")) return { say: NO.stock };
      const { low, count } = await stockSummary(studio.id);
      return { say: low.length ? `${plural(low.length, "thing")} running low` : count ? "Nothing is running low." : "No stock is kept in Fitwise yet.", rows: some(low.sort((a, b) => a.onHand / a.reorderAt! - b.onHand / b.reorderAt!)).map((p) => ({ title: p.name, detail: `${qtyText(p.onHand, p.unit)} left, order at ${qtyText(p.reorderAt!)}`, href: `/catalogue/${p.id}`, hot: p.onHand <= 0 })) };
    }
    case "stock": return (await inCatalogue(ctx, item ?? "", true))!;
    case "approvals": {
      const rows = (await approvalBoard(actorOf(ctx))).filter((j) => j.next && (!lead || j.id === lead.leadId)), n = sum(rows, (j) => j.health.submitted), back = sum(rows, (j) => j.health.changes);
      return { say: rows.length ? `${n || "No"} ${n === 1 ? "approval" : "approvals"} with the authorities, ${back || "none"} sent back` : "No approval is open.", rows: some(rows).map((j) => ({ title: `${j.title}: ${j.next!.name}`, detail: { changes: "Sent back with changes", submitted: "With the authority", preparing: "Being prepared", todo: "Not started" }[j.next!.status as "todo"] ?? "Open", href: `/design/${j.id}`, hot: j.next!.status === "changes" })), go: { href: "/design", label: "Open approvals" } };
    }
    case "surveys": {
      const rows = await db.select({ id: leads.id, client: clients.name, title: leads.title, done: surveys.doneAt, stage: leads.stage }).from(surveys).innerJoin(leads, eq(leads.id, surveys.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).where(and(visibleLeads(ctx), inArray(leads.stage, ["qualified", "survey", "design"]))).orderBy(sql`${surveys.doneAt} asc nulls last`);
      const done = rows.filter((r) => r.done);
      return { say: `${done.length ? plural(done.length, "survey") : "No survey"} ${done.length ? "finished and " : "is "}ready for design, ${rows.length - done.length || "none"} still open`, rows: some(rows).map((r) => ({ title: `${r.client}, ${r.title}`, detail: r.done ? `Finished ${timeAgo(r.done)}` : "Still open", href: `/survey/${r.id}` })) };
    }
    case "design": {
      const rows = await db.select({ id: leads.id, client: clients.name, title: leads.title, stage: leads.stage, done: surveys.doneAt, stageAt: leads.stageAt }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).leftJoin(surveys, eq(surveys.leadId, leads.id)).where(and(visibleLeads(ctx), inArray(leads.stage, ["survey", "design"])));
      const list = rows.filter((r) => r.stage === "design" || r.done).sort((a, b) => Number(!!b.done) - Number(!!a.done) || a.stageAt.getTime() - b.stageAt.getTime());
      return { say: list.length ? `Start with ${list[0].client}` : "No lead waits for a design.", detail: list.length ? `${list[0].done ? "The survey is finished" : "No finished survey yet, so check the sizes first"}, and it has waited the longest.` : undefined, rows: some(list).map((r) => ({ title: `${r.client}, ${r.title}`, detail: `${r.done ? "Survey finished" : "No survey yet"}, waiting since ${timeAgo(r.stageAt)}`, href: `/leads/${r.id}` })) };
    }
    case "auto": {
      if (!can(role, "manage_team")) return { say: "Only a manager sees what Fitwise does by itself." };
      const list = await db.select().from(autoRuns).where(and(eq(autoRuns.studioId, studio.id), isNull(autoRuns.problem), isNull(autoRuns.byId), gte(autoRuns.createdAt, new Date(`${addDays(D, -7)}T00:00:00+04:00`)))).orderBy(desc(autoRuns.createdAt)).limit(100);
      return { say: list.length ? `I did ${plural(list.length, "step")} by myself in 7 days` : "I did nothing by myself in the last 7 days.", rows: some(list).map((a) => ({ title: a.say, detail: timeAgo(a.createdAt), href: a.href })) };
    }
    case "did": {
      if (!can(role, "manage_team")) return { say: "Only a manager sees what everybody did." };
      const [auto, all] = await Promise.all([db.select().from(autoRuns).where(and(eq(autoRuns.studioId, studio.id), isNull(autoRuns.problem), isNull(autoRuns.byId), gte(autoRuns.createdAt, new Date(`${addDays(D, -7)}T00:00:00+04:00`)))).orderBy(desc(autoRuns.createdAt)).limit(100), feed(studio.id, 100)]);
      const y = addDays(D, -1), last = all.filter((e) => today(e.at) >= y);
      return { say: `${plural(last.length, "thing")} done since yesterday morning`, detail: `Fitwise did ${plural(auto.length, "step")} by itself in 7 days.`, rows: [...auto.slice(0, 3).map((a) => ({ title: a.say, detail: `Fitwise, ${timeAgo(a.createdAt)}`, href: a.href })), ...last.slice(0, 6).map((e) => ({ title: e.body.slice(0, 120), detail: [e.who?.replace(/ \(sample\)$/, ""), e.job, timeAgo(e.at)].filter(Boolean).join(", "), href: e.leadId ? `/leads/${e.leadId}` : "/overview" }))] };
    }
  }
  return { say: "Which client do you mean?" };
}

const HAD: Record<Word, string> = { shelf: "in our store", sure: "confirmed by the supplier", order: "made to order", ask: "ask the supplier first", gone: "not available" };
/** What can be offered for that money: what can be had now first, and the best of it on top. */
export async function inBudget(ctx: StudioContext, words: string, limit: Limit): Promise<Reply> {
  if (!can(ctx.role, "view_catalogue")) return { say: NO.stock };
  const q = words.toLowerCase().split(/\s+/).map((x) => (x.length > 3 ? x.replace(/(?<=[^s])s$/, "") : x)).join(" "), { minFils, maxFils } = limit;
  const look = async (f: Parameters<typeof findProducts>[1]) => { const { rows } = await findProducts(ctx.studio.id, { q, limit: 60, ...f }), named = rows.filter((p) => isAbout(p.name, q)); return (named.length ? named : rows.filter((p) => isAbout(`${p.name} ${p.category ?? ""}`, q))).filter((p) => p.word !== "gone"); };
  const [now, order, ask] = await Promise.all([look({ minFils, maxFils, have: "now", byPrice: "down" }), ...(limit.now ? [] : [look({ minFils, maxFils, have: "order", byPrice: "down" }), look({ minFils, maxFils, have: "ask", byPrice: "down" })])]);
  const list = [...now, ...(order ?? []), ...(ask ?? [])], sum = maxFils && minFils ? `between ${moneyShort(minFils)} and ${moneyShort(maxFils)}` : maxFils ? `up to ${moneyShort(maxFils)}` : `from ${moneyShort(minFils!)}`;
  const row = (p: (typeof list)[number]) => ({ title: p.name, detail: `${moneyShort(p.priceFils)}/${p.unit}${p.word ? `, ${HAD[p.word]}` : ""}`, href: `/catalogue/${p.id}` });
  const href = `/catalogue?${new URLSearchParams({ q, ...(minFils && { min: String(Math.ceil(minFils / 100)) }), ...(maxFils && { max: String(Math.floor(maxFils / 100)) }), ...(limit.now && { have: "now" }), sort: "price" })}`;
  if (list.length) return { say: `${list.length >= 60 ? "60 or more" : list.length} ${list.length === 1 ? "product" : "products"} ${sum}`, detail: limit.now ? "All can be had now." : now.length ? `${now.length} of them can be had now. Those are on top.` : "None is confirmed right now. Ask the supplier before you promise it.", rows: list.slice(0, 6).map(row), go: { href, label: "See them all" } };
  // Nothing for that money: the nearest there is, so that nobody leaves with a no.
  const near = maxFils ? (await look({ minFils: maxFils + 1, byPrice: true })).slice(0, 3) : [], other = limit.now ? await look({ minFils, maxFils, byPrice: "down" }) : [];
  if (other.length) return { say: `None ${sum} can be had now`, detail: `${other.length} can be ordered.`, rows: other.slice(0, 6).map(row), go: { href: href.replace("&have=now", ""), label: "See them all" } };
  return { say: `Nothing called “${words}” is ${sum}.`, detail: near.length ? `The closest is ${moneyShort(near[0].priceFils - maxFils!)} more.` : undefined, rows: near.map(row), go: { href: `/catalogue?q=${encodeURIComponent(q)}`, label: "Open the catalogue" } };
}
/** Things in the catalogue by name, with the selling price and what is in stock. Null when nothing has that name. */
export async function inCatalogue(ctx: StudioContext, words: string, stock = false): Promise<Reply | null> {
  if (!can(ctx.role, "view_catalogue")) return stock ? { say: NO.stock } : null;
  const w = words.toLowerCase().split(/\s+/).map((x) => (x.length > 3 ? x.replace(/(?<=[^s])s$/, "") : x)).join(" ");
  const [kept, all] = await Promise.all([stock ? findProducts(ctx.studio.id, { q: w, stocked: true, limit: 60 }) : null, findProducts(ctx.studio.id, { q: w, limit: 60 })]);
  const rows = [...new Map([...(kept?.rows ?? []), ...all.rows].map((p) => [p.id, p])).values()], more = all.more;
  // What is called so comes before what only stands in the same corner of the catalogue.
  const named = rows.filter((p) => isAbout(p.name, w)), hits = rows.filter((p) => isAbout(`${p.name} ${p.category ?? ""}`, w)), list = named.length ? named : hits.length ? hits : rows, href = `/catalogue?q=${encodeURIComponent(w)}`;
  if (!list.length) return stock ? { say: `Nothing called “${words}” is in the catalogue.`, go: { href: "/catalogue", label: "Open the catalogue" } } : null;
  const have = list.filter((p) => p.onHand != null && p.onHand > 0), show = stock && have.length ? have : list, n = `${list.length}${more ? " or more" : ""}`;
  return {
    say: stock ? (have.length ? (have.length === 1 ? `Yes, ${qtyText(have[0].onHand!, have[0].unit)} of ${have[0].name}` : `Yes, ${have.length} kinds are in stock`) : "Not in stock") : `${n} in the catalogue`,
    detail: stock && !have.length ? `${n} in the catalogue can be ordered.` : undefined,
    rows: show.slice(0, 6).map((p) => ({ title: p.name, detail: `${moneyShort(p.priceFils)}/${p.unit}${p.onHand != null ? `, ${qtyText(p.onHand)} in stock` : ""}`, href: `/catalogue/${p.id}` })), go: { href, label: "See them all" },
  };
}
