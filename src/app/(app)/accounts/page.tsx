import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { spentBills } from "@/lib/expense-service";
import { inputVat, quarterOf } from "@/lib/ledger";
import { addDays, dayText, money, moneyShort, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { toCollect } from "@/lib/client-money";
import { auditBills } from "@/lib/procurement-service";
import { PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../procurement/parts";

export const metadata: Metadata = { title: "Accounts" };

export default async function AccountsPage() {
  const { studioId } = await procurementContext("manage_money");
  const [bills, collect, spent] = await Promise.all([auditBills(db, studioId), toCollect(studioId), spentBills(studioId)]);
  const back = spent.filter((e) => e.status === "approved").reduce((s, e) => s + e.netFils + e.vatFils, 0);
  const now = today();
  const gross = (rows: typeof bills) => rows.reduce((s, b) => s + b.netFils + b.vatFils, 0);
  const owed = bills
    .filter((b) => b.status !== "paid")
    .sort((a, b) => (a.dueOn ?? "9999").localeCompare(b.dueOn ?? "9999"));
  const late = owed.filter((b) => b.dueOn && b.dueOn < now);
  const soon = owed.filter((b) => b.dueOn && b.dueOn >= now && b.dueOn <= addDays(now, 7));
  const vat = inputVat([...bills, ...spent]);
  const review = bills.filter((b) => b.findings.some((f) => f.level !== "low"));

  const sum = (rows: typeof collect.rows) => rows.reduce((s, p) => s + p.grossFils, 0);
  const billed = collect.rows.filter((p) => p.invoicedOn);
  const overdue = collect.rows.filter((p) => p.dueOn < now);
  const month = addDays(now, 30);
  const inSoon = sum(collect.rows.filter((p) => p.dueOn <= month));
  const outSoon = gross(owed.filter((b) => !b.dueOn || b.dueOn <= month)) + back;

  return (
    <>
      <PageHeader title="Accounts" description="What clients owe you, what you owe suppliers, and the VAT." />
      <section aria-label="Next 30 days" className="mb-6 rounded-3xl paper border border-black/5 p-6 shadow-card sm:p-8">
        <p className="text-neutral-600">Next 30 days, if everyone pays on time</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight tabular-nums sm:text-6xl">{inSoon - outSoon < 0 ? "−" : ""}{moneyShort(Math.abs(inSoon - outSoon))}</p>
        <p className="mt-2 text-neutral-600">{moneyShort(inSoon)} in from clients, {moneyShort(outSoon)} out to suppliers{back > 0 && " and colleagues"}</p>
      </section>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Clients owe you" value={moneyShort(sum(billed))} hint={`${billed.length} unpaid ${billed.length === 1 ? "invoice" : "invoices"}`} />
        <Stat label="Late from clients" value={moneyShort(sum(overdue))} hint={`${overdue.filter((p) => !p.invoicedOn).length} not invoiced yet`} alert={overdue.length > 0} />
        <Stat label="Received this month" value={moneyShort(collect.monthFils)} />
        <Stat label="Still to come" value={moneyShort(sum(collect.rows))} hint="On jobs you have won" />
      </div>

      <Section title="To collect">
        {collect.rows.length === 0 ? (
          <Empty>No client payments are open.</Empty>
        ) : (
          <Table label="Payments to collect" head={["Due", "Client", "Stage", "Status", { label: "Including VAT", right: true }]}>
            {collect.rows.slice(0, 25).map((p) => (
              <tr key={p.id}>
                <td className={`${td} whitespace-nowrap`}>{dayText(p.dueOn)} {p.dueOn < now && <Tag tone="red">Late</Tag>}</td>
                <td className={td}>{p.client}<span className="block text-xs text-neutral-600">{p.title}</span></td>
                <td className={td}><Link className={linkClass} href={`/projects/${p.leadId}#payments`}>{p.name}</Link></td>
                <td className={`${td} whitespace-nowrap`}>{p.invoiceNo ? <Tag tone="outline">{p.invoiceNo}</Tag> : p.dueOn <= addDays(now, 5) ? <Tag tone="amber">To invoice</Tag> : <Tag>Planned</Tag>}</td>
                <td className={num}>{money(p.grossFils)}</td>
              </tr>
            ))}
          </Table>
        )}
        {collect.rows.length > 25 && <p className="px-5 py-3 text-sm text-neutral-600">And {collect.rows.length - 25} more.</p>}
      </Section>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Owed to suppliers" value={moneyShort(gross(owed))} hint={`${owed.length} unpaid ${owed.length === 1 ? "bill" : "bills"}`} />
        <Stat label="Overdue" value={moneyShort(gross(late))} hint={`${moneyShort(gross(soon))} due within 7 days`} alert={late.length > 0} />
        <Stat label={`VAT on bills, ${quarterOf(now)}`} value={moneyShort(vat.find((v) => v.quarter === quarterOf(now))?.vatFils ?? 0)} hint="Approved bills and spending" />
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

      <Section title="VAT on what you bought" aside={<span className="text-sm text-neutral-600">Calendar quarters</span>}>
        {vat.length === 0 ? (
          <Empty>No approved bills yet.</Empty>
        ) : (
          <Table label="VAT by quarter" head={["Quarter", { label: "Bills and receipts", right: true }, { label: "Before VAT", right: true }, { label: "VAT", right: true }]}>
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
