import type { Metadata } from "next";
import Link from "next/link";
import { buyingWins } from "@/lib/bargain-service";
import { money, moneyShort, qtyText } from "@/lib/procurement";
import { buyingSavings, forecastJobs, getOverview, getPriceAlerts, procurementContext } from "@/lib/procurement-data";
import { combineItems } from "@/lib/profit";
import { PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../parts";

export const metadata: Metadata = { title: "Profit" };

export default async function ProfitPage() {
  const { ctx, studioId } = await procurementContext("approve_spend");
  const minimum = ctx.studio.minMarginPct;
  const [overview, saved, alerts, wins] = await Promise.all([
    getOverview(studioId),
    buyingSavings(studioId),
    getPriceAlerts(studioId),
    buyingWins(studioId),
  ]);
  const { projects, items } = overview;
  const jobs = forecastJobs(overview, minimum).map((j) => ({ ...j, savedFils: saved.get(j.leadId) ?? 0 }));

  const contract = jobs.reduce((s, j) => s + j.contractFils, 0);
  const profit = jobs.reduce((s, j) => s + j.profitFils, 0);
  const atRisk = jobs.filter((j) => j.belowMinimum);
  const bought = jobs.reduce((s, j) => s + j.savedFils, 0);
  const canSave = alerts.reduce((s, a) => s + a.savingFils, 0);
  const noCosts = jobs.filter((j) => !j.otherFils).length;
  const combined = combineItems(items);
  const jobName = (id: string) => projects.find((p) => p.leadId === id)?.title ?? "";

  return (
    <>
      <PageHeader title="Profit" description={`Where each job's margin is heading, and where buying can improve it. Your minimum margin is ${minimum}%.`} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Forecast profit" value={moneyShort(profit)} hint={contract ? `${Math.round((profit / contract) * 1000) / 10}% of ${moneyShort(contract)} in contracts` : "No contracts yet"} alert={profit < 0} />
        <Stat label="Jobs below minimum margin" value={String(atRisk.length)} hint={atRisk.length ? `${moneyShort(atRisk.reduce((s, j) => s + j.shortfallFils, 0))} to win back` : `${jobs.length} jobs checked`} alert={atRisk.length > 0} />
        <Stat label={bought >= 0 ? "Saved against budget rates" : "Paid above budget rates"} value={moneyShort(Math.abs(bought))} hint="On open and approved orders" alert={bought < 0} />
        <Stat label="Could still save" value={moneyShort(canSave)} hint="Orders not approved yet, at rates you've paid before" />
      </div>
      <Section title="Saved by asking" aside={<Link className={`${linkClass} text-sm`} href="/procurement">Quote requests</Link>}>
        <div className="grid gap-8 p-5 sm:grid-cols-[1fr_1.2fr] sm:items-end sm:p-6">
          <div>
            <p className="text-4xl font-semibold tracking-[-0.03em] tabular-nums sm:text-5xl">{moneyShort(wins.askedFils)}</p>
            <p className="mt-2 text-sm text-neutral-600">{wins.askedFils ? "Suppliers lowered their quotes by this much on orders you placed. All of it is extra profit." : "Ask suppliers for a better price on a quote request. What you save shows up here."}</p>
            {wins.lastFils !== 0 && <p className="mt-2 text-sm text-neutral-600">Compared with what you paid the time before: {moneyShort(Math.abs(wins.lastFils))} {wins.lastFils > 0 ? "less" : "more"}.</p>}
          </div>
          <ol className="grid grid-cols-6 gap-2 text-center text-xs" aria-label="Saved by asking, last six months">
            {wins.months.map((m) => (
              <li key={m.month}>
                <span className="block h-4 font-medium tabular-nums">{m.fils ? moneyShort(m.fils).replace("AED ", "") : ""}</span>
                <span className="mt-1 flex h-24 items-end justify-center"><span className={`tower block w-full max-w-10 rounded-t-[4px] ${m.fils ? "bg-[var(--cash-in)]" : "bg-neutral-200"}`} style={{ height: `${Math.max(3, (m.fils / Math.max(1, ...wins.months.map((x) => x.fils))) * 100)}%` }} /></span>
                <span className="mt-2 block text-neutral-600">{new Date(`${m.month}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</span>
              </li>
            ))}
          </ol>
        </div>
      </Section>
      {noCosts > 0 && (
        <p className="mb-6 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {noCosts === 1 ? "1 job has" : `${noCosts} jobs have`} no labour or other costs entered, so the profit shown is too high. Add them under &ldquo;Site and budget details&rdquo; on the job.
        </p>
      )}

      {alerts.length > 0 && (
        <Section title="You've paid less before" aside={<span className="text-sm text-neutral-500">Negotiate before approving</span>}>
          <Table label="Prices above past rates" head={["Item", "Order", { label: "Rate now", right: true }, { label: "Lowest paid", right: true }, "From", { label: "Difference", right: true }]}>
            {alerts.slice(0, 20).map((a, n) => (
              <tr key={`${a.poId}${n}`}>
                <td className={`${td} font-medium`}>{a.name}</td>
                <td className={td}><Link className={linkClass} href={`/procurement/orders/${a.poId}`}>{a.number}</Link></td>
                <td className={num}>{money(a.rateFils)}</td>
                <td className={num}>{money(a.best.rateFils)}</td>
                <td className={td}>{a.best.supplier}</td>
                <td className={`${num} font-semibold`}>{money(a.savingFils)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      {combined.length > 0 && (
        <Section title="Buy together" aside={<span className="text-sm text-neutral-500">Ask one supplier for a volume rate</span>}>
          <Table label="Items needed on several jobs" head={["Item", "Jobs", { label: "Total to buy", right: true }, { label: "At budget rates", right: true }]}>
            {combined.slice(0, 15).map((c) => (
              <tr key={`${c.name}${c.unit}`}>
                <td className={`${td} font-medium`}>{c.name}</td>
                <td className={td}>
                  {c.jobs.slice(0, 3).map((j, n) => (
                    <span key={j}>{n > 0 && ", "}<Link className={linkClass} href={`/procurement/projects/${j}`}>{jobName(j)}</Link></span>
                  ))}
                  {c.jobs.length > 3 && ` and ${c.jobs.length - 3} more`}
                </td>
                <td className={num}>{qtyText(c.quantity, c.unit)}</td>
                <td className={num}>{c.valueFils ? moneyShort(c.valueFils) : "—"}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      <Section title="Margin by job" aside={<span className="text-sm text-neutral-500">Lowest margin first</span>}>
        {jobs.length === 0 ? (
          <Empty>Start procurement on a won job to see its margin.</Empty>
        ) : (
          <Table
            label="Margin by job"
            head={["Job", { label: "Contract", right: true }, { label: "Materials", right: true }, { label: "Other costs", right: true }, { label: "Profit", right: true }, { label: "Margin", right: true }]}
          >
            {jobs.map((j) => (
              <tr key={j.leadId}>
                <td className={td}>
                  <Link className={linkClass} href={`/procurement/projects/${j.leadId}`}>{j.title}</Link>
                  {j.unpriced > 0 && <span className="block text-xs text-neutral-500">{j.unpriced} items have no price yet</span>}
                </td>
                <td className={num}>{moneyShort(j.contractFils)}</td>
                <td className={num}>{moneyShort(j.materialsFils)}</td>
                <td className={num}>{j.otherFils ? moneyShort(j.otherFils) : <Tag tone="amber">Not entered</Tag>}</td>
                <td className={num}>{moneyShort(j.profitFils)}</td>
                <td className={num}>{j.marginPct == null ? "—" : j.belowMinimum ? <Tag tone="red">{j.marginPct}%</Tag> : `${j.marginPct}%`}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
      <p className="text-sm text-neutral-600">
        Contract values are taken as before VAT. Materials are the higher of the job&apos;s budget and what&apos;s ordered plus still to buy. Other costs are the higher of your plan and what was really spent.
      </p>
    </>
  );
}
