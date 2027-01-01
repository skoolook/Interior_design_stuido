import type { Metadata } from "next";
import Link from "next/link";
import { getJournal } from "@/lib/accounts-data";
import { getStudioSettings } from "@/lib/lead-data";
import { readable } from "@/lib/made";
import { addDays, money, today } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { Button, Card, Field, Input, PageHeader, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Empty, Section, Table, linkClass, num, td } from "../../procurement/parts";

export const metadata: Metadata = { title: "Export accounts" };

export default async function ExportPage() {
  const { studioId, ctx } = await procurementContext("manage_money");
  const speaks = await tongue(), { t, day, around } = speaks;
  const to = today();
  const from = addDays(to, -90);
  const [lines, settings] = await Promise.all([getJournal(studioId, { from, to }), getStudioSettings(studioId)]);
  const debit = lines.reduce((s, l) => s + l.debitFils, 0);
  const credit = lines.reduce((s, l) => s + l.creditFils, 0);
  return (
    <div {...around}>
      <PageHeader title={t("Export and link")} description={t("Move bills and payments into your accounting software, by file or automatically.")} />
      <div className="mb-6 grid gap-4 *:min-w-0 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-lg font-semibold tracking-tight">{t("Download a file")}</h2>
          <form action="/accounts/export/file" className="space-y-4">
            <Field label={t("What")}>
              <Select name="type">
                <option value="journal">{t("Journal (debits and credits)")}</option>
                <option value="bills">{t("Bills")}</option>
                <option value="audit">{t("Audit report")}</option>
              </Select>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("From")}><Input name="from" type="date" defaultValue={from} required /></Field>
              <Field label={t("To")}><Input name="to" type="date" defaultValue={to} required /></Field>
            </div>
            <Button>{t("Download CSV")}</Button>
          </form>
        </Card>
        <Card className="text-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold tracking-tight">{t("Link your software")}</h2>
            {settings.accountsKeyHash ? <Tag tone="solid">{t("On")}</Tag> : <Tag>{t("Off")}</Tag>}
          </div>
          <p className="text-neutral-600">{t("A private key lets your accounting tool or a connector read the journal by itself, so nobody has to send files.")}</p>
          <pre dir="ltr" className="mt-4 overflow-x-auto rounded-xl bg-neutral-100 p-4 font-mono text-xs" tabIndex={0}>{`GET /api/accounts?from=${from}&to=${to}\nAuthorization: Bearer <your key>`}</pre>
          <p className="mt-4">
            {can(ctx.role, "manage_settings") ? (
              <Link className={linkClass} href="/settings#accounts-key">{t(settings.accountsKeyHash ? "Manage the key" : "Create a key")}</Link>
            ) : (
              t("Ask the studio owner to create a key.")
            )}
          </p>
        </Card>
      </div>
      <Section title={t("Journal, last 90 days")} aside={<span className="text-sm text-neutral-600">{debit === credit ? t("Balanced at {sum}", { sum: money(debit) }) : t("Doesn't balance")}</span>}>
        {lines.length === 0 ? (
          <Empty>{t("Approved bills and payments appear here.")}</Empty>
        ) : (
          <Table label={t("Journal")} head={[t("Date"), t("Entry"), t("Account"), t("Supplier"), { label: t("Debit"), right: true }, { label: t("Credit"), right: true }]}>
            {lines.slice(-40).map((l, n) => (
              <tr key={n}>
                <td className={`${td} whitespace-nowrap`}>{day(l.date)}</td>
                <td className={td}>{readable(speaks, l.entry)}</td>
                <td className={td}><span className="text-neutral-500">{l.code}</span> {t(l.account)}</td>
                <td className={td}><bdi>{l.contact}</bdi></td>
                <td className={num}>{l.debitFils ? money(l.debitFils) : ""}</td>
                <td className={num}>{l.creditFils ? money(l.creditFils) : ""}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}
