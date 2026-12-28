import type { Metadata } from "next";
import Link from "next/link";
import { money, moneyShort, today } from "@/lib/procurement";
import { listInvoices, procurementContext } from "@/lib/procurement-data";
import { tongue } from "@/lib/tongue";
import { PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../parts";

export const metadata: Metadata = { title: "Supplier invoices" };

export default async function InvoicesPage() {
  const { studioId } = await procurementContext("view_costs");
  const all = await listInvoices(studioId);
  const now = today(), { t, day, around } = await tongue();
  const total = (rows: typeof all) => moneyShort(rows.reduce((s, i) => s + i.netFils + i.vatFils, 0));
  const pending = all.filter((i) => i.status === "pending");
  const approved = all.filter((i) => i.status === "approved");
  const paid = all.filter((i) => i.status === "paid").reverse();
  const overdue = [...pending, ...approved].filter((i) => i.dueOn && i.dueOn < now);

  const many = (n: number) => (n === 1 ? t("One invoice") : t("{n} invoices", { n }));
  const table = (label: string, rows: typeof all) => (
    <Table label={t(label)} head={[t("Invoice"), t("Supplier"), t("Order"), t("Job"), t("Due"), { label: t("Including VAT"), right: true }]}>
      {rows.map((i) => (
        <tr key={i.id}>
          <td className={td}><bdi>{i.invoiceNo}</bdi></td>
          <td className={td}><bdi>{i.supplier}</bdi></td>
          <td className={td}><Link className={linkClass} href={`/procurement/orders/${i.poId}#invoices`}><bdi>{i.poNumber}</bdi></Link></td>
          <td className={td}><bdi>{i.job}</bdi></td>
          <td className={td}>
            <span className="me-2 whitespace-nowrap">{day(i.dueOn)}</span>
            {i.status !== "paid" && i.dueOn && i.dueOn < now && <Tag tone="red">{t("Overdue")}</Tag>}
          </td>
          <td className={num}>{money(i.netFils + i.vatFils)}</td>
        </tr>
      ))}
    </Table>
  );
  return (
    <div {...around}>
      <PageHeader title={t("Supplier invoices")} description={t("Each invoice is checked against the order and the goods accepted on site. Add one from its order page.")} />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label={t("To check")} value={total(pending)} hint={many(pending.length)} />
        <Stat label={t("Approved, to pay")} value={total(approved)} hint={many(approved.length)} />
        <Stat label={t("Overdue")} value={total(overdue)} hint={many(overdue.length)} alert={overdue.length > 0} />
      </div>
      <Section title={t("To check")}>{pending.length ? table("Invoices to check", pending) : <Empty>{t("Nothing to check.")}</Empty>}</Section>
      <Section title={t("Approved, to pay")}>{approved.length ? table("Invoices to pay", approved) : <Empty>{t("Nothing to pay.")}</Empty>}</Section>
      {paid.length > 0 && <Section title={t("Paid")}>{table("Paid invoices", paid)}</Section>}
    </div>
  );
}
