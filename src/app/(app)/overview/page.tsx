import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { QUOTE_FLOW, QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { timeAgo } from "@/lib/leads";
import { moneyShort, plural, today } from "@/lib/procurement";
import { forecastJobs, getOverview, procurementContext } from "@/lib/procurement-data";
import { auditBills } from "@/lib/procurement-service";
import { feed, listJobs, listQuotes, stockSummary } from "@/lib/studio-data";
import { buyingWins } from "@/lib/bargain-service";
import { cashWeeks } from "@/lib/cash";
import { toCollect } from "@/lib/client-money";
import { PageHeader, cx } from "@/components/ui";
import { Section, Stat, linkClass } from "../procurement/parts";
import { Rooms } from "../dashboard/rooms";
import { companyOf } from "@/lib/coach-service";
import { Tide } from "./tide";
import { Grow, Moves, People } from "./track";

export const metadata: Metadata = { title: "Owner view" };

export default async function OverviewPage() {
  const { ctx, studioId } = await procurementContext("approve_spend");
  const now = today();
  const [company, buying, quotes, jobs, events, bills, stock, collect, wins] = await Promise.all([
    companyOf(ctx),
    getOverview(studioId),
    listQuotes(ctx),
    listJobs(ctx),
    feed(studioId),
    auditBills(db, studioId),
    stockSummary(studioId),
    toCollect(studioId),
    buyingWins(studioId),
  ]);
  const forecast = forecastJobs(buying, ctx.studio.minMarginPct);
  const contract = forecast.reduce((s, j) => s + j.contractFils, 0);
  const profit = forecast.reduce((s, j) => s + j.profitFils, 0);
  const wonMonth = jobs.filter((j) => j.closedAt && today(j.closedAt).slice(0, 7) === now.slice(0, 7));
  const out = quotes.filter((q) => q.status === "sent");
  const owed = bills.filter((b) => b.status !== "paid");
  const flow = QUOTE_FLOW.map((status) => {
    const rows = quotes.filter((q) => q.status === status);
    return { status, count: rows.length, value: rows.reduce((s, q) => s + q.totals.netFils, 0) };
  });
  const biggest = Math.max(1, ...flow.map((f) => f.value));
  const live = jobs.filter((j) => !j.over);
  const waiting = live.filter((j) => !j.health);
  const cash = cashWeeks(collect.rows.map((p) => ({ dueOn: p.dueOn, fils: p.grossFils })), owed.map((b) => ({ dueOn: b.dueOn, fils: b.netFils + b.vatFils })), now);
  const slow = live.filter((j) => j.health?.state === "late" || j.health?.state === "risk");
  const thin = forecast.filter((j) => j.belowMinimum);

  return (
    <>
      <PageHeader title="Owner view" description={company.lines[0]} />
      <section aria-label="Profit" className="paper mb-6 border border-black/5 rounded-[2.25rem] shadow-card">
        <div className="relative grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="text-neutral-600">Profit your jobs are heading for</p>
            <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl">{moneyShort(profit)}</p>
            <p className="mt-2 text-neutral-600">{contract ? `${Math.round((profit / contract) * 1000) / 10}% of ${moneyShort(contract)} in contracts` : "No jobs yet"}</p>
            {wins.askedFils > 0 && <p className="mt-1 text-neutral-600">{moneyShort(wins.askedFils)} of it came from asking suppliers for better prices.</p>}
          </div>
          <ul className="flex flex-wrap gap-2 text-sm font-medium [&_a]:block [&_a]:rounded-full [&_a]:border [&_a]:border-neutral-300 [&_a]:bg-white [&_a]:px-4 [&_a]:py-2 [&_a]:hover:bg-neutral-50">
            {thin.length > 0 && <li><Link href="/procurement/profit">{thin.length} below your minimum margin</Link></li>}
            {slow.length > 0 && <li><Link href="/projects">{slow.length} late or held up</Link></li>}
            {stock.low.length > 0 && <li><Link href="/catalogue?stock=1">{stock.low.length} low in stock</Link></li>}
          </ul>
        </div>
      </section>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Won this month" value={moneyShort(wonMonth.reduce((s, j) => s + (j.wonValueAed ?? 0) * 100, 0))} hint={plural(wonMonth.length, "job")} />
        <Stat label="Quotes with clients" value={moneyShort(out.reduce((s, q) => s + q.totals.netFils, 0))} hint={`${out.filter((q) => q.viewedAt).length} of ${out.length} opened`} />
        <Stat label="Jobs on site" value={String(live.length)} hint={slow.length ? `${slow.length} need attention` : "All on track"} alert={slow.length > 0} />
        <Stat label="Owed to suppliers" value={moneyShort(owed.reduce((s, b) => s + b.netFils + b.vatFils, 0))} hint={`${owed.filter((b) => b.dueOn && b.dueOn < now).length} overdue`} />
      </div>

      <Moves c={company} />
      <People people={company.people} />
      <Grow c={company} />
      <Tide cash={cash} />
      <Section title="Quotations" aside={<Link className={`${linkClass} text-sm`} href="/quotes">All quotations</Link>}>
        <ol className="grid grid-cols-2 gap-x-4 gap-y-6 p-5 sm:grid-cols-3 lg:grid-cols-6">
          {flow.map((f) => (
            <li key={f.status} className="text-sm">
              <span className="flex h-20 items-end"><span className={cx("tower block w-full max-w-24 rounded-t-[4px]", f.count ? "bg-[var(--cash-in)]" : "bg-neutral-200")} style={{ height: `${Math.max(5, (f.value / biggest) * 100)}%` }} /></span>
              <span className="mt-3 block text-2xl font-semibold tracking-tight tabular-nums">{f.count}</span>
              <span className="block font-medium">{QUOTE_STATUS_LABEL[f.status]}</span>
              <span className="block tabular-nums text-neutral-600">{f.value ? moneyShort(f.value) : "—"}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Rooms jobs={live} margin={(id) => { const f = forecast.find((x) => x.leadId === id); return f ? { pct: f.marginPct, low: f.belowMinimum } : null; }} />
      {waiting.length > 0 && <p className="mb-8 text-sm text-neutral-600">Won, but without a site programme: {waiting.map((j, n) => <span key={j.id}>{n > 0 && ", "}<Link href={`/projects/${j.id}`} className={linkClass}>{j.title}</Link></span>)}</p>}

        <Section title="Happening now" aside={<span className="flex items-center gap-2 text-sm text-neutral-600"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-neutral-900" />Live</span>}>
          <ol className="space-y-4 p-5 text-sm">
            {events.slice(0, 10).map((e) => (
              <li key={e.id}>
                <p>{e.body}</p>
                <p className="text-xs text-neutral-600">{[e.who, e.job, timeAgo(e.at)].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ol>
        </Section>
    </>
  );
}
