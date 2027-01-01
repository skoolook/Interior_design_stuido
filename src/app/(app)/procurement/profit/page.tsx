import type { Metadata } from "next";
import Link from "next/link";
import { buyingWins } from "@/lib/bargain-service";
import { money, moneyShort } from "@/lib/procurement";
import { buyingSavings, forecastJobs, getOverview, getPriceAlerts, procurementContext } from "@/lib/procurement-data";
import { combineItems } from "@/lib/profit";
import { PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../parts";

export const metadata: Metadata = { title: "Profit" };

export default async function ProfitPage() {
  const { ctx, studioId } = await procurementContext("approve_spend");
  const { t, qty, lang, around } = await tongue(), comma = lang === "ar" ? "، " : ", ";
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
    <div {...around}>
      <PageHeader title={t("Profit")} description={t("Where each job's margin is heading, and where buying can improve it. Your minimum margin is {n}%.", { n: minimum })} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Forecast profit")} value={moneyShort(profit)} hint={contract ? t("{n}% of {money} in contracts", { n: Math.round((profit / contract) * 1000) / 10, money: moneyShort(contract) }) : t("No contracts yet")} alert={profit < 0} />
        <Stat label={t("Jobs below minimum margin")} value={String(atRisk.length)} hint={atRisk.length ? t("{money} to win back", { money: moneyShort(atRisk.reduce((s, j) => s + j.shortfallFils, 0)) }) : t("{n} jobs checked", { n: jobs.length })} alert={atRisk.length > 0} />
        <Stat label={t(bought >= 0 ? "Saved against budget rates" : "Paid above budget rates")} value={moneyShort(Math.abs(bought))} hint={t("On open and approved orders")} alert={bought < 0} />
        <Stat label={t("Could still save")} value={moneyShort(canSave)} hint={t("Orders not approved yet, at rates you've paid before")} />
      </div>
      <Section title={t("Saved by asking")} aside={<Link className={`${linkClass} text-sm`} href="/procurement">{t("Quote requests")}</Link>}>
        <div className="grid gap-8 p-5 sm:grid-cols-[1fr_1.2fr] sm:items-end sm:p-6">
          <div>
            <p className="text-4xl font-semibold tracking-[-0.03em] tabular-nums sm:text-5xl">{moneyShort(wins.askedFils)}</p>
            <p className="mt-2 text-sm text-neutral-600">{t(wins.askedFils ? "Suppliers lowered their quotes by this much on orders you placed. All of it is extra profit." : "Ask suppliers for a better price on a quote request. What you save shows up here.")}</p>
            {wins.lastFils !== 0 && <p className="mt-2 text-sm text-neutral-600">{t(wins.lastFils > 0 ? "Compared with what you paid the time before: {money} less." : "Compared with what you paid the time before: {money} more.", { money: moneyShort(Math.abs(wins.lastFils)) })}</p>}
          </div>
          <ol className="grid grid-cols-6 gap-2 text-center text-xs" aria-label={t("Saved by asking, last six months")}>
            {wins.months.map((m) => (
              <li key={m.month}>
                <span className="block h-4 font-medium tabular-nums">{m.fils ? moneyShort(m.fils).replace("AED ", "") : ""}</span>
                <span className="mt-1 flex h-24 items-end justify-center"><span className={`tower block w-full max-w-10 rounded-t-[4px] ${m.fils ? "bg-[var(--cash-in)]" : "bg-neutral-200"}`} style={{ height: `${Math.max(3, (m.fils / Math.max(1, ...wins.months.map((x) => x.fils))) * 100)}%` }} /></span>
                <span className="mt-2 block text-neutral-600">{new Date(`${m.month}-15T00:00:00Z`).toLocaleDateString(lang === "ar" ? "ar-AE-u-nu-latn-ca-gregory" : "en-GB", { month: "short", timeZone: "UTC" })}</span>
              </li>
            ))}
          </ol>
        </div>
      </Section>
      {noCosts > 0 && (
        <p className="mb-6 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {noCosts === 1 ? t("One job has no labour or other costs entered, so the profit shown is too high.") : t("{n} jobs have no labour or other costs entered, so the profit shown is too high.", { n: noCosts })} {t("Add them under “Site and budget details” on the job.")}
        </p>
      )}

      {alerts.length > 0 && (
        <Section title={t("You've paid less before")} aside={<span className="text-sm text-neutral-500">{t("Negotiate before approving")}</span>}>
          <Table label={t("Prices above past rates")} head={[t("Item"), t("Order"), { label: t("Rate now"), right: true }, { label: t("Lowest paid"), right: true }, t("Supplier"), { label: t("Difference"), right: true }]}>
            {alerts.slice(0, 20).map((a, n) => (
              <tr key={`${a.poId}${n}`}>
                <td className={`${td} font-medium`}><bdi>{a.name}</bdi></td>
                <td className={td}><Link className={linkClass} href={`/procurement/orders/${a.poId}`}>{a.number}</Link></td>
                <td className={num}>{money(a.rateFils)}</td>
                <td className={num}>{money(a.best.rateFils)}</td>
                <td className={td}><bdi>{a.best.supplier}</bdi></td>
                <td className={`${num} font-semibold`}>{money(a.savingFils)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      {combined.length > 0 && (
        <Section title={t("Buy together")} aside={<span className="text-sm text-neutral-500">{t("Ask one supplier for a volume rate")}</span>}>
          <Table label={t("Items needed on several jobs")} head={[t("Item"), t("Jobs"), { label: t("Total to buy"), right: true }, { label: t("At budget rates"), right: true }]}>
            {combined.slice(0, 15).map((c) => (
              <tr key={`${c.name}${c.unit}`}>
                <td className={`${td} font-medium`}><bdi>{c.name}</bdi></td>
                <td className={td}>
                  {c.jobs.slice(0, 3).map((j, n) => (
                    <span key={j}>{n > 0 && comma}<Link className={linkClass} href={`/procurement/projects/${j}`}><bdi>{jobName(j)}</bdi></Link></span>
                  ))}
                  {c.jobs.length > 3 && t(" and {n} more", { n: c.jobs.length - 3 })}
                </td>
                <td className={num}>{qty(c.quantity, c.unit)}</td>
                <td className={num}>{c.valueFils ? moneyShort(c.valueFils) : "—"}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      <Section title={t("Margin by job")} aside={<span className="text-sm text-neutral-500">{t("Lowest margin first")}</span>}>
        {jobs.length === 0 ? (
          <Empty>{t("Start procurement on a won job to see its margin.")}</Empty>
        ) : (
          <Table
            label={t("Margin by job")}
            head={[t("Job"), { label: t("Contract"), right: true }, { label: t("Materials"), right: true }, { label: t("Other costs"), right: true }, { label: t("Profit"), right: true }, { label: t("Margin"), right: true }]}
          >
            {jobs.map((j) => (
              <tr key={j.leadId}>
                <td className={td}>
                  <Link className={linkClass} href={`/procurement/projects/${j.leadId}`}><bdi>{j.title}</bdi></Link>
                  {j.unpriced > 0 && <span className="block text-xs text-neutral-500">{j.unpriced === 1 ? t("One item has no price yet") : t("{n} items have no price yet", { n: j.unpriced })}</span>}
                </td>
                <td className={num}>{moneyShort(j.contractFils)}</td>
                <td className={num}>{moneyShort(j.materialsFils)}</td>
                <td className={num}>{j.otherFils ? moneyShort(j.otherFils) : <Tag tone="amber">{t("Not entered")}</Tag>}</td>
                <td className={num}>{moneyShort(j.profitFils)}</td>
                <td className={num}>{j.marginPct == null ? "—" : j.belowMinimum ? <Tag tone="red">{j.marginPct}%</Tag> : `${j.marginPct}%`}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
      <p className="text-sm text-neutral-600">{t("Contract values are taken as before VAT. Materials are the higher of the job's budget and what's ordered plus still to buy. Other costs are the higher of your plan and what was really spent.")}</p>
    </div>
  );
}
