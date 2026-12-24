import type { Metadata } from "next";
import Link from "next/link";
import { money, moneyShort, qtyText, roundQty } from "@/lib/procurement";
import { buyingSavings, getOverview, getPriceAlerts, procurementContext } from "@/lib/procurement-data";
import { combineItems, forecastJob } from "@/lib/profit";
import { PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../parts";

export const metadata: Metadata = { title: "Profit" };

export default async function ProfitPage() {
  const { ctx, studioId } = await procurementContext("approve_spend");
  const minimum = ctx.studio.minMarginPct;
  const [{ projects, items, committed }, saved, alerts] = await Promise.all([
    getOverview(studioId),
    buyingSavings(studioId),
    getPriceAlerts(studioId),
  ]);
  const itemsByJob = new Map<string, typeof items>();
  for (const i of items) itemsByJob.set(i.leadId, [...(itemsByJob.get(i.leadId) ?? []), i]);

  const jobs = projects
    .filter((p) => p.started)
    .map((p) => ({
      ...p,
      contractFils: (p.wonValueAed ?? 0) * 100,
      savedFils: saved.get(p.leadId) ?? 0,
      ...forecastJob({
        contractFils: (p.wonValueAed ?? 0) * 100,
        budgetFils: p.budgetFils ?? 0,
        committedFils: committed.get(p.leadId) ?? 0,
        otherCostsFils: p.otherCostsFils ?? 0,
        minMarginPct: minimum,
        items: (itemsByJob.get(p.leadId) ?? []).map((i) => ({
          left: Math.max(0, roundQty(i.needed - i.committed)),
          budgetRateFils: i.budgetRateFils,
        })),
      }),
    }))
    .sort((a, b) => (a.marginPct ?? 999) - (b.marginPct ?? 999));

  const contract = jobs.reduce((s, j) => s + j.contractFils, 0);
  const profit = jobs.reduce((s, j) => s + j.profitFils, 0);
  const atRisk = jobs.filter((j) => j.belowMinimum);
  const bought = jobs.reduce((s, j) => s + j.savedFils, 0);
  const canSave = alerts.reduce((s, a) => s + a.savingFils, 0);
  const noCosts = jobs.filter((j) => !j.otherCostsFils).length;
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
                <td className={num}>{j.otherCostsFils ? moneyShort(j.otherCostsFils) : <Tag tone="amber">Not entered</Tag>}</td>
                <td className={num}>{moneyShort(j.profitFils)}</td>
                <td className={num}>{j.marginPct == null ? "—" : j.belowMinimum ? <Tag tone="red">{j.marginPct}%</Tag> : `${j.marginPct}%`}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
      <p className="text-sm text-neutral-600">
        Contract values are taken as before VAT. Materials are the higher of the job&apos;s budget and what&apos;s ordered plus still to buy.
      </p>
    </>
  );
}
