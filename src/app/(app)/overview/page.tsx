import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { QUOTE_FLOW, QUOTE_STATUS_LABEL } from "@/lib/quotes";
import { timeAgo } from "@/lib/leads";
import { moneyShort, plural, today } from "@/lib/procurement";
import { forecastJobs, getOverview, procurementContext } from "@/lib/procurement-data";
import { auditBills } from "@/lib/procurement-service";
import { ROLE_LABELS } from "@/lib/roles";
import { feed, listJobs, listQuotes, stockSummary, workload } from "@/lib/studio-data";
import { weekOf } from "@/lib/today";
import { Material } from "@/components/material";
import { PageHeader, cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../procurement/parts";
import { HealthTag, ProgressBar } from "../projects/parts";

export const metadata: Metadata = { title: "Owner view" };

export default async function OverviewPage() {
  const { ctx, studioId } = await procurementContext("approve_spend");
  const now = today();
  const monday = weekOf(now)[0];
  const [buying, quotes, jobs, people, events, bills, stock] = await Promise.all([
    getOverview(studioId),
    listQuotes(ctx),
    listJobs(ctx),
    workload(studioId, new Date(`${monday}T00:00:00+04:00`)),
    feed(studioId),
    auditBills(db, studioId),
    stockSummary(studioId),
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
  const live = jobs.filter((j) => j.health?.state !== "done");
  const slow = live.filter((j) => j.health?.state === "late" || j.health?.state === "risk");
  const thin = forecast.filter((j) => j.belowMinimum);

  return (
    <>
      <PageHeader title="Owner view" description="The whole studio on one page, live." />
      <section aria-label="Profit" className="mb-6 overflow-hidden rounded-3xl bg-neutral-900 text-white shadow-card">
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_auto] lg:items-end">
          <div>
            <p className="text-neutral-300">Profit your jobs are heading for</p>
            <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl">{moneyShort(profit)}</p>
            <p className="mt-2 text-neutral-300">{contract ? `${Math.round((profit / contract) * 1000) / 10}% of ${moneyShort(contract)} in contracts` : "No jobs yet"}</p>
          </div>
          <ul className="flex flex-wrap gap-2 text-sm font-medium [&_a]:block [&_a]:rounded-full [&_a]:bg-white [&_a]:px-4 [&_a]:py-2 [&_a]:text-neutral-900">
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

      <Section title="Quotations" aside={<Link className={`${linkClass} text-sm`} href="/quotes">All quotations</Link>}>
        <ol className="grid grid-cols-2 gap-x-4 gap-y-6 p-5 sm:grid-cols-3 lg:grid-cols-6">
          {flow.map((f) => (
            <li key={f.status} className="text-sm">
              <span className="flex h-20 items-end"><span className={cx("block w-full rounded-lg", f.count ? "bg-neutral-900" : "bg-neutral-200")} style={{ height: `${Math.max(5, (f.value / biggest) * 100)}%` }} /></span>
              <span className="mt-3 block text-2xl font-semibold tracking-tight tabular-nums">{f.count}</span>
              <span className="block font-medium">{QUOTE_STATUS_LABEL[f.status]}</span>
              <span className="block tabular-nums text-neutral-600">{f.value ? moneyShort(f.value) : "—"}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Jobs on site" aside={<Link className={`${linkClass} text-sm`} href="/projects">All projects</Link>}>
        {live.length === 0 ? (
          <Empty>No jobs on site.</Empty>
        ) : (
          <ul className="divide-y divide-neutral-100">
            {live.slice(0, 12).map((j) => {
              const f = forecast.find((x) => x.leadId === j.id);
              return (
                <li key={j.id}>
                  <Link href={`/projects/${j.id}`} className="grid grid-cols-[3rem_1fr] items-center gap-4 px-5 py-4 text-sm hover:bg-neutral-50 md:grid-cols-[3rem_1fr_14rem_6rem]">
                    <Material id={j.id} className="h-12 rounded-xl" />
                    <span className="min-w-0">
                      <span className="flex flex-wrap items-center gap-2 font-medium">{j.title} <HealthTag health={j.health} /></span>
                      <span className="block truncate text-neutral-600">{j.health?.blocked[0]?.blocker ?? j.health?.now?.name ?? "No site programme yet"}</span>
                    </span>
                    <span className="col-span-2 md:col-span-1">{j.health && <><ProgressBar health={j.health} /><span className="mt-2 block text-xs text-neutral-600">{j.health.progress}% done, {j.health.planned}% planned</span></>}</span>
                    <span className="col-span-2 md:col-span-1 md:text-right">
                      <span className={cx("font-semibold tabular-nums", f?.belowMinimum && "text-red-700")}>{f?.marginPct == null ? "—" : `${f.marginPct}%`}</span> <span className="text-xs text-neutral-600 md:block">margin</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <div className="grid items-start gap-6 *:min-w-0 xl:grid-cols-[1.4fr_1fr]">
        <Section title="Your team" aside={<Link className={`${linkClass} text-sm`} href="/tasks">Assign a task</Link>}>
          <Table label="Team workload" head={["Person", { label: "Tasks", right: true }, { label: "Leads", right: true }, { label: "Pricing", right: true }, { label: "Done this week", right: true }]}>
            {people.map((p) => (
              <tr key={p.id}>
                <td className={td}><span className="font-medium">{p.name}</span><span className="block text-xs text-neutral-600">{ROLE_LABELS[p.role]}</span></td>
                <td className={num}>{p.late > 0 && <Tag tone="red">{p.late} late</Tag>} {p.tasks}</td>
                <td className={num}>{p.leads || "—"}</td>
                <td className={num}>{p.quotes || "—"}</td>
                <td className={num}>{p.done}</td>
              </tr>
            ))}
          </Table>
        </Section>
        <Section title="Happening now" aside={<span className="flex items-center gap-2 text-sm text-neutral-600"><span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-neutral-900" />Live</span>}>
          <ol className="space-y-4 p-5 text-sm">
            {events.map((e) => (
              <li key={e.id}>
                <p>{e.body}</p>
                <p className="text-xs text-neutral-600">{[e.who, e.job, timeAgo(e.at)].filter(Boolean).join(" · ")}</p>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </>
  );
}
