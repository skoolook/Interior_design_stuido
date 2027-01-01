import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { billedToClients, toSendBack } from "@/lib/credit-service";
import { spentBills } from "@/lib/expense-service";
import { vatByQuarter, quarterOf } from "@/lib/ledger";
import { addDays, money, moneyShort, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { toCollect } from "@/lib/client-money";
import { auditBills } from "@/lib/procurement-service";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../procurement/parts";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const { studioId } = await procurementContext("manage_money");
  const [bills, collect, spent, sentOut, refunds] = await Promise.all([auditBills(db, studioId), toCollect(studioId), spentBills(studioId), billedToClients(studioId), toSendBack(studioId)]);
  const back = spent.filter((e) => e.status === "approved").reduce((s, e) => s + e.netFils + e.vatFils, 0);
  const now = today(), speaks = await tongue(), { t, day, around } = speaks;
  const gross = (rows: typeof bills) => rows.reduce((s, b) => s + b.netFils + b.vatFils, 0);
  const owed = bills
    .filter((b) => b.status !== "paid")
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  const late = owed.filter((b) => b.dueOn && b.dueOn < now);
  const soon = owed.filter((b) => b.dueOn && b.dueOn >= now && b.dueOn <= addDays(now, 7));
  const vat = vatByQuarter(sentOut, [...bills, ...spent]), quarter = vat.find((v) => v.quarter === quarterOf(now))?.dueFils ?? 0;
  const review = bills.filter((b) => b.findings.some((f) => f.level !== "low"));

  const sum = (rows: typeof collect.rows) => rows.reduce((s, p) => s + p.grossFils, 0);
  const billed = collect.rows.filter((p) => p.invoicedOn);
  const overdue = collect.rows.filter((p) => p.dueOn < now);
  const month = addDays(now, 30);
  const inSoon = sum(collect.rows.filter((p) => p.dueOn <= month));
  const outSoon = gross(owed.filter((b) => !b.dueOn || b.dueOn <= month)) + back + refunds.reduce((s, { c }) => s + c.netFils + c.vatFils, 0);

  return (
    <div {...around}>
      <PageHeader title={t("Accounts")} description={t("What clients owe you, what you owe suppliers, and the VAT.")} />
      <section aria-label={t("Next 30 days")} className="mb-6 rounded-3xl paper border border-black/5 p-6 shadow-card sm:p-8">
        <p className="text-neutral-600">{t("Next 30 days, if everyone pays on time")}</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl"><bdi dir="ltr">{inSoon - outSoon < 0 ? "−" : ""}{moneyShort(Math.abs(inSoon - outSoon))}</bdi></p>
        <p className="mt-2 text-neutral-600">{t(back > 0 ? "{in} in from clients, {out} out to suppliers and colleagues" : "{in} in from clients, {out} out to suppliers", { in: moneyShort(inSoon), out: moneyShort(outSoon) })}</p>
      </section>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Clients owe you")} value={moneyShort(sum(billed))} hint={readable(speaks, `${billed.length} unpaid ${billed.length === 1 ? "invoice" : "invoices"}`)} />
        <Stat label={t("Late from clients")} value={moneyShort(sum(overdue))} hint={t("{n} not invoiced yet", { n: overdue.filter((p) => !p.invoicedOn).length })} alert={overdue.length > 0} />
        <Stat label={t("Received this month")} value={moneyShort(collect.monthFils)} />
        <Stat label={t("Still to come")} value={moneyShort(sum(collect.rows))} hint={t("On jobs you have won")} />
      </div>

      <Section title={t("To collect")}>
        {collect.rows.length === 0 ? (
          <Empty>{t("No client payments are open.")}</Empty>
        ) : (
          <Table label={t("Payments to collect")} head={[t("Due"), t("Client"), t("Stage"), t("Status"), { label: t("Including VAT"), right: true }]}>
            {collect.rows.slice(0, 25).map((p) => (
              <tr key={p.id}>
                <td className={`${td} whitespace-nowrap`}>{day(p.dueOn)} {p.dueOn < now && <Tag tone="red">{t("Late")}</Tag>}</td>
                <td className={td}><bdi>{p.client}</bdi><span className="block text-xs text-neutral-600"><bdi>{p.title}</bdi></span></td>
                <td className={td}><Link className={linkClass} href={`/projects/${p.leadId}#payments`}>{readable(speaks, p.name)}</Link></td>
                <td className={`${td} whitespace-nowrap`}>{p.invoiceNo ? <Tag tone="outline">{p.invoiceNo}</Tag> : p.dueOn <= addDays(now, 5) ? <Tag tone="amber">{t("To invoice")}</Tag> : <Tag>{t("Planned")}</Tag>}</td>
                <td className={num}>{money(p.grossFils)}</td>
              </tr>
            ))}
          </Table>
        )}
        {collect.rows.length > 25 && <p className="px-5 py-3 text-sm text-neutral-600">{t("And {n} more.", { n: collect.rows.length - 25 })}</p>}
      </Section>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Owed to suppliers")} value={moneyShort(gross(owed))} hint={readable(speaks, `${owed.length} unpaid ${owed.length === 1 ? "bill" : "bills"}`)} />
        <Stat label={t("Overdue")} value={moneyShort(gross(late))} hint={t("{sum} due within 7 days", { sum: moneyShort(gross(soon)) })} alert={late.length > 0} />
        <Stat label={t(quarter < 0 ? "VAT to get back, {q}" : "VAT to pay, {q}", { q: quarterOf(now) })} value={moneyShort(Math.abs(quarter))} hint={t("So far, on what is in Fitwise")} />
        <Stat label={t("Bills to review")} value={String(review.length)} hint={t("{n} checked automatically", { n: bills.length })} alert={review.length > 0} />
      </div>

      <Section title={t("To pay")} aside={<Link className={`${linkClass} text-sm`} href="/procurement/invoices">{t("All invoices")}</Link>}>
        {owed.length === 0 ? (
          <Empty>{t("You don't owe any supplier.")}</Empty>
        ) : (
          <Table label={t("Bills to pay")} head={[t("Due"), t("Supplier"), t("Bill"), t("Status"), { label: t("Including VAT"), right: true }]}>
            {owed.slice(0, 25).map((b) => (
              <tr key={b.id}>
                <td className={`${td} whitespace-nowrap`}>
                  {day(b.dueOn)} {b.dueOn && b.dueOn < now && <Tag tone="red">{t("Overdue")}</Tag>}
                </td>
                <td className={td}><bdi>{b.supplier}</bdi></td>
                <td className={td}><Link className={linkClass} href={`/procurement/orders/${b.poId}#invoices`}><bdi>{b.invoiceNo}</bdi></Link></td>
                <td className={td}>
                  {b.findings.some((f) => f.level !== "low") ? <Tag tone="red">{t("Review first")}</Tag> : b.status === "approved" ? <Tag tone="solid">{t("Ready to pay")}</Tag> : <Tag>{t("To approve")}</Tag>}
                </td>
                <td className={num}>{money(b.netFils + b.vatFils)}</td>
              </tr>
            ))}
          </Table>
        )}
        {owed.length > 25 && <p className="px-5 py-3 text-sm text-neutral-600">{t("And {n} more.", { n: owed.length - 25 })}</p>}
      </Section>

      {refunds.length > 0 && (
        <Section title={t("To send back to clients")}>
          <Table label={t("To send back")} head={[t("Credit note"), t("Client"), t("For"), { label: t("Including VAT"), right: true }]}>
            {refunds.map(({ c, client, title }) => <tr key={c.id}><td className={td}><Link className={linkClass} href={`/projects/${c.leadId}#payments`}>{c.number}</Link></td><td className={td}><bdi>{client}</bdi><span className="block text-xs text-neutral-600"><bdi>{title}</bdi></span></td><td className={td}><bdi>{c.reason}</bdi></td><td className={num}>{money(c.netFils + c.vatFils)}</td></tr>)}
          </Table>
        </Section>
      )}

      <Section title={t("VAT")} aside={<span className="text-sm text-neutral-600">{t("Calendar quarters")}</span>}>
        {vat.length === 0 ? (
          <Empty>{t("No invoices or approved bills yet.")}</Empty>
        ) : (
          <>
            <Table label={t("VAT by quarter")} head={[t("Quarter"), { label: t("On your invoices"), right: true }, { label: t("On what you bought"), right: true }, { label: t("To pay"), right: true }]}>
              {vat.slice(0, 8).map((v) => (
                <tr key={v.quarter}>
                  <td className={`${td} font-medium`}><bdi>{v.quarter}</bdi></td>
                  <td className={num}>{money(v.outVatFils)}<span className="block text-xs text-neutral-600">{t("of {sum}", { sum: money(v.outNetFils) })}</span></td>
                  <td className={num}>{money(v.inVatFils)}<span className="block text-xs text-neutral-600">{t("of {sum}", { sum: money(v.inNetFils) })}</span></td>
                  <td className={`${num} font-medium`}>{v.dueFils < 0 ? t("{sum} back", { sum: money(-v.dueFils) }) : money(v.dueFils)}</td>
                </tr>
              ))}
            </Table>
            <p className="px-5 py-3 text-sm text-neutral-600">{t("Credit notes are taken off. Your own VAT period can differ, and costs that aren't in Fitwise are missing, so let your accountant check before you file.")}</p>
          </>
        )}
      </Section>
    </div>
  );
}
