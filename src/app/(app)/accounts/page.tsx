import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { inputVat, quarterOf } from "@/lib/ledger";
import { addDays, dayText, money, moneyShort, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { auditBills } from "@/lib/procurement-service";
import { PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../procurement/parts";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const { studioId } = await procurementContext("approve_spend");
  const bills = await auditBills(db, studioId);
  const now = today();
  const gross = (rows: typeof bills) => rows.reduce((s, b) => s + b.netFils + b.vatFils, 0);
  const owed = bills
    .filter((b) => b.status !== "paid")
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  const late = owed.filter((b) => b.dueOn && b.dueOn < now);
  const soon = owed.filter((b) => b.dueOn && b.dueOn >= now && b.dueOn <= addDays(now, 7));
  const vat = inputVat(bills);
  const review = bills.filter((b) => b.findings.some((f) => f.level !== "low"));

  return (
    <>
      <PageHeader title="Accounts" description="What you owe suppliers, the VAT on it, and the bills that need a second look." />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Owed to suppliers" value={moneyShort(gross(owed))} hint={`${owed.length} unpaid ${owed.length === 1 ? "bill" : "bills"}`} />
        <Stat label="Overdue" value={moneyShort(gross(late))} hint={`${moneyShort(gross(soon))} due within 7 days`} alert={late.length > 0} />
        <Stat label={`VAT on bills, ${quarterOf(now)}`} value={moneyShort(vat.find((v) => v.quarter === quarterOf(now))?.vatFils ?? 0)} hint="Approved bills only" />
        <Stat label="Bills to review" value={String(review.length)} hint={`${bills.length} checked automatically`} alert={review.length > 0} />
      </div>

      <Section title="To pay" aside={<Link className={`${linkClass} text-sm`} href="/procurement/invoices">All invoices</Link>}>
        {owed.length === 0 ? (
          <Empty>You don&apos;t owe any supplier.</Empty>
        ) : (
          <Table label="Bills to pay" head={["Due", "Supplier", "Bill", "Status", { label: "Including VAT", right: true }]}>
            {owed.slice(0, 25).map((b) => (
              <tr key={b.id}>
                <td className={`${td} whitespace-nowrap`}>
                  {dayText(b.dueOn)} {b.dueOn && b.dueOn < now && <Tag tone="red">Overdue</Tag>}
                </td>
                <td className={td}>{b.supplier}</td>
                <td className={td}><Link className={linkClass} href={`/procurement/orders/${b.poId}#invoices`}>{b.invoiceNo}</Link></td>
                <td className={td}>
                  {b.findings.some((f) => f.level !== "low") ? <Tag tone="red">Review first</Tag> : b.status === "approved" ? <Tag tone="solid">Ready to pay</Tag> : <Tag>To approve</Tag>}
                </td>
                <td className={num}>{money(b.netFils + b.vatFils)}</td>
              </tr>
            ))}
          </Table>
        )}
        {owed.length > 25 && <p className="px-5 py-3 text-sm text-neutral-600">And {owed.length - 25} more.</p>}
      </Section>

      <Section title="VAT on supplier bills" aside={<span className="text-sm text-neutral-600">Calendar quarters</span>}>
        {vat.length === 0 ? (
          <Empty>No approved bills yet.</Empty>
        ) : (
          <Table label="VAT by quarter" head={["Quarter", { label: "Bills", right: true }, { label: "Before VAT", right: true }, { label: "VAT", right: true }]}>
            {vat.slice(0, 8).map((v) => (
              <tr key={v.quarter}>
                <td className={`${td} font-medium`}>{v.quarter}</td>
                <td className={num}>{v.count}</td>
                <td className={num}>{money(v.netFils)}</td>
                <td className={num}>{money(v.vatFils)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </>
  );
}
