import type { Metadata } from "next";
import Link from "next/link";
import { getJournal } from "@/lib/accounts-data";
import { getStudioSettings } from "@/lib/lead-data";
import { addDays, dayText, money, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section, Table, linkClass, num, td } from "../../procurement/parts";

export const metadata: Metadata = { title: "Export accounts" };

export default async function ExportPage() {
  const { studioId, ctx } = await procurementContext("approve_spend");
  const to = today();
  const from = addDays(to, -90);
  const [lines, settings] = await Promise.all([getJournal(studioId, { from, to }), getStudioSettings(studioId)]);
  const debit = lines.reduce((s, l) => s + l.debitFils, 0);
  const credit = lines.reduce((s, l) => s + l.creditFils, 0);
  return (
    <>
      <PageHeader title="Export and link" description="Move bills and payments into your accounting software, by file or automatically." />
      <div className="mb-6 grid gap-4 *:min-w-0 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-lg font-semibold tracking-tight">Download a file</h2>
          <form action="/accounts/export/file" className="space-y-4">
            <Field label="What">
              <Select name="type">
                <option value="journal">Journal (debits and credits)</option>
                <option value="bills">Bills</option>
                <option value="audit">Audit report</option>
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="From"><Input name="from" type="date" defaultValue={from} required /></Field>
              <Field label="To"><Input name="to" type="date" defaultValue={to} required /></Field>
            </div>
            <Button>Download CSV</Button>
          </form>
        </Card>
        <Card className="text-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">Link your software</h2>
            {settings.accountsKeyHash ? <Tag tone="solid">On</Tag> : <Tag>Off</Tag>}
          </div>
          <p className="text-neutral-600">A private key lets your accounting tool or a connector read the journal by itself, so nobody has to send files.</p>
          <pre className="mt-4 overflow-x-auto rounded-xl bg-neutral-100 p-4 font-mono text-xs" tabIndex={0}>{`GET /api/accounts?from=${from}&to=${to}\nAuthorization: Bearer <your key>`}</pre>
          <p className="mt-4">
            {can(ctx.role, "manage_settings") ? (
              <Link className={linkClass} href="/settings#accounts-key">{settings.accountsKeyHash ? "Manage the key" : "Create a key"}</Link>
            ) : (
              "Ask the studio owner to create a key."
            )}
          </p>
        </Card>
      </div>
      <Section title="Journal, last 90 days" aside={<span className="text-sm text-neutral-600">{debit === credit ? `Balanced at ${money(debit)}` : "Doesn't balance"}</span>}>
        {lines.length === 0 ? (
          <Empty>Approved bills and payments appear here.</Empty>
        ) : (
          <Table label="Journal" head={["Date", "Entry", "Account", "Supplier", { label: "Debit", right: true }, { label: "Credit", right: true }]}>
            {lines.slice(-40).map((l, n) => (
              <tr key={n}>
                <td className={`${td} whitespace-nowrap`}>{dayText(l.date)}</td>
                <td className={td}>{l.entry}</td>
                <td className={td}><span className="text-neutral-500">{l.code}</span> {l.account}</td>
                <td className={td}>{l.contact}</td>
                <td className={num}>{l.debitFils ? money(l.debitFils) : ""}</td>
                <td className={num}>{l.creditFils ? money(l.creditFils) : ""}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </>
  );
}
