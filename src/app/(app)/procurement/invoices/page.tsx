import type { Metadata } from "next";
import Link from "next/link";
import { dayText, money, moneyShort, today } from "@/lib/procurement";
import { listInvoices, procurementContext } from "@/lib/procurement-data";
import { PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../parts";

export const metadata: Metadata = { title: "Supplier invoices" };

export default async function InvoicesPage() {
  const { studioId } = await procurementContext("view_costs");
  const all = await listInvoices(studioId);
  const now = today();
  const total = (rows: typeof all) => moneyShort(rows.reduce((s, i) => s + i.netFils + i.vatFils, 0));
  const pending = all.filter((i) => i.status === "pending");
  const approved = all.filter((i) => i.status === "approved");
  const paid = all.filter((i) => i.status === "paid").reverse();
  const overdue = [...pending, ...approved].filter((i) => i.dueOn && i.dueOn < now);

  const table = (label: string, rows: typeof all) => (
    <Table label={label} head={["Invoice", "Supplier", "Order", "Job", "Due", { label: "Including VAT", right: true }]}>
      {rows.map((i) => (
        <tr key={i.id}>
          <td className={td}>{i.invoiceNo}</td>
          <td className={td}>{i.supplier}</td>
          <td className={td}><Link className={linkClass} href={`/procurement/orders/${i.poId}#invoices`}>{i.poNumber}</Link></td>
          <td className={td}>{i.job}</td>
          <td className={td}>
            <span className="mr-2 whitespace-nowrap">{dayText(i.dueOn)}</span>
            {i.status !== "paid" && i.dueOn && i.dueOn < now && <Tag tone="red">Overdue</Tag>}
          </td>
          <td className={num}>{money(i.netFils + i.vatFils)}</td>
        </tr>
      ))}
    </Table>
  );
  return (
    <>
      <PageHeader title="Supplier invoices" description="Each invoice is checked against the order and the goods accepted on site. Add one from its order page." />
      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Stat label="To check" value={total(pending)} hint={`${pending.length} invoices`} />
        <Stat label="Approved, to pay" value={total(approved)} hint={`${approved.length} invoices`} />
        <Stat label="Overdue" value={total(overdue)} hint={`${overdue.length} invoices`} alert={overdue.length > 0} />
      </div>
      <Section title="To check">{pending.length ? table("Invoices to check", pending) : <Empty>Nothing to check.</Empty>}</Section>
      <Section title="Approved, to pay">{approved.length ? table("Invoices to pay", approved) : <Empty>Nothing to pay.</Empty>}</Section>
      {paid.length > 0 && <Section title="Paid">{table("Paid invoices", paid)}</Section>}
    </>
  );
}
