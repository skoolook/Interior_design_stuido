import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/db";
import { clearFindings } from "@/app/actions/procurement";
import type { Level } from "@/lib/audit";
import { readable } from "@/lib/made";
import { money, moneyShort } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { auditBills } from "@/lib/procurement-service";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Empty, Section, Stat, linkClass } from "../../procurement/parts";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Bill audit" };

const WEIGHT: Record<Level, number> = { high: 100, medium: 10, low: 1 };
const LEVEL = { high: { tone: "red", label: "Serious" }, medium: { tone: "amber", label: "Check" }, low: { tone: "quiet", label: "Note" } } as const;

export default async function AuditPage({ searchParams }: PageProps<"/accounts/audit">) {
  const { studioId, ctx } = await procurementContext("manage_money");
  const bills = await auditBills(db, studioId);
  const speaks = await tongue(), { t, day, around } = speaks;
  const weight = (b: (typeof bills)[number]) => b.findings.reduce((s, f) => s + WEIGHT[f.level], 0);
  const review = bills.filter((b) => weight(b) >= WEIGHT.medium).sort((a, b) => weight(b) - weight(a));
  const notes = bills.filter((b) => weight(b) > 0 && weight(b) < WEIGHT.medium);
  const passed = bills.length - review.length;
  const signedOff = bills.filter((b) => b.cleared.length > 0);
  const cut = longer(await searchParams, t), text = (b: (typeof bills)[number]) => [b.supplier, b.invoiceNo, b.poNumber].join(" "), look = cut("review", review, { box: "my-5", text }), signed = cut("signed", signedOff, { text });

  return (
    <div {...around}>
      <PageHeader
        title={t("Bill audit")}
        description={t("Every bill is checked against its order, the goods accepted, the VAT rules and your other bills.")}
        actions={<a href="/accounts/export/file?type=audit" className="press rounded-full border border-neutral-300 bg-white px-5 py-2 text-sm font-medium hover:bg-neutral-50">{t("Download report")}</a>}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Bills checked")} value={String(bills.length)} hint={t("Checked again on every visit")} />
        <Stat label={t("Passed")} value={bills.length ? `${Math.round((passed / bills.length) * 100)}%` : "—"} hint={readable(speaks, `${passed} ${passed === 1 ? "bill" : "bills"}, ${notes.length} with a note`)} />
        <Stat label={t("Need review")} value={String(review.length)} hint={t("{n} reviewed and signed off", { n: signedOff.length })} alert={review.length > 0} />
        <Stat label={t("Unpaid, in question")} value={moneyShort(review.filter((b) => b.status !== "paid").reduce((s, b) => s + b.netFils + b.vatFils, 0))} hint={t("Including VAT")} />
      </div>

      {review.length === 0 && <Card><p className="text-center font-medium">{t("Nothing needs review.")}</p></Card>}
      {look.find}
      <div className="space-y-4">
        {look.rows.map((b) => (
          <Card key={b.id} className="text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight"><bdi>{b.supplier}</bdi></h2>
                <p className="mt-0.5 text-neutral-600">
                  <Link className={linkClass} href={`/procurement/orders/${b.poId}#invoices`}><bdi>{b.invoiceNo}</bdi></Link> {t("on {no}, {day}", { no: b.poNumber, day: day(b.invoicedOn) })}
                </p>
              </div>
              <div className="text-end">
                <p className="text-lg font-semibold tabular-nums tracking-tight">{money(b.netFils + b.vatFils)}</p>
                <p className="text-neutral-600">{t({ pending: "Not approved", approved: "Approved, not paid", paid: "Paid", rejected: "" }[b.status])}</p>
              </div>
            </div>
            <ul className="mt-4 space-y-2">
              {b.findings.map((f) => (
                <li key={f.text} className="flex items-start gap-3">
                  <span className="w-16 shrink-0"><Tag tone={LEVEL[f.level].tone}>{t(LEVEL[f.level].label)}</Tag></span>
                  <span>{readable(speaks, f.text)}</span>
                </li>
              ))}
            </ul>
            {b.createdById !== ctx.user.id && (
              <details className="mt-4 border-t border-neutral-200 pt-4">
                <summary className="font-medium">{t("I've checked this")}</summary>
                <ActionForm action={clearFindings} hidden={{ id: b.id }} buttons={[{ label: "Sign off", variant: "secondary" }]} className="mt-4">
                  <Field label={t("What did you check?")} hint={t("Kept in the job's history with your name. This doesn't approve or pay the bill.")}>
                    <Input name="note" required maxLength={500} />
                  </Field>
                </ActionForm>
              </details>
            )}
          </Card>
        ))}
      </div>
      {look.more}

      {signedOff.length > 0 && (
        <div className="mt-6">
          <Section title={t("Signed off")}>
            {signed.find}
            <ul className="divide-y divide-neutral-100 text-sm">
              {signed.rows.map((b) => (
                <li key={b.id} className="px-5 py-4">
                  <p className="font-medium"><bdi>{b.supplier}</bdi>{t(", ")}<bdi>{b.invoiceNo}</bdi></p>
                  <p className="text-neutral-600">{b.cleared.map((f) => readable(speaks, f.text)).join(speaks.lang === "ar" ? "؛ " : "; ")}</p>
                  {b.auditNote && <p className="mt-1">{t("Note:")} <bdi>{b.auditNote}</bdi></p>}
                </li>
              ))}
            </ul>
            {signed.more}
          </Section>
        </div>
      )}
      {bills.length === 0 && <Empty>{t("Bills appear here once they are added to an order.")}</Empty>}
    </div>
  );
}
