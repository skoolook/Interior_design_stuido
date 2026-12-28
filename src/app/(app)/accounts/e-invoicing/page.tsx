import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { E_INVOICING, isTrn, tinOf } from "@/lib/billing";
import { billingGaps } from "@/lib/billing-service";
import { readable } from "@/lib/made";
import { plural, today } from "@/lib/procurement";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Section, Table, linkClass, td } from "../../procurement/parts";

export const metadata: Metadata = { title: "E-invoicing" };

export default async function EInvoicingPage() {
  const { studio } = await requireStudio();
  const speaks = await tongue(), { t, day: dayText, around } = speaks;
  const { all, gaps } = await billingGaps(studio.id), D = today();
  const passed = (day: string) => <span className="whitespace-nowrap">{dayText(day)} {day < D && <Tag tone="amber">{t("Date passed")}</Tag>}</span>;
  const own = [
    { name: t("VAT number (TRN)"), ok: !!studio.trn && isTrn(studio.trn), say: studio.trn ? t("{no}, so companies find you by {tin}", { no: studio.trn, tin: tinOf(studio.trn) }) : t("Missing") },
    { name: t("Address"), ok: !!studio.address?.trim(), say: studio.address?.trim() || t("Missing") },
  ];
  return (
    <div {...around}>
      <PageHeader title={t("E-invoicing")} description={t("The UAE is moving invoices between companies to an electronic system. This is what to have ready.")} />
      <Section title={t("When it starts")}>
        <Table label={t("Dates")} head={[t("Your company"), t("Choose a provider by"), t("Send e-invoices from")]}>
          {E_INVOICING.map((x) => <tr key={x.start}><td className={`${td} font-medium`}>{t(x.who)}</td><td className={td}>{passed(x.provider)}</td><td className={td}>{passed(x.start)}</td></tr>)}
        </Table>
        <p className="px-5 py-3 text-sm text-neutral-600">{t("The provider has to be accredited by the Ministry of Finance. The tax authority charges AED 5,000 for each month of delay. Dates were checked in December 2026 and have moved before, so confirm them with your accountant.")}</p>
      </Section>
      <Section title={t("Your own details")}>
        <ul className="divide-y divide-neutral-100">{own.map((x) => <li key={x.name} className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm"><span><span className="block font-medium">{x.name}</span><span className="text-neutral-600"><bdi>{x.say}</bdi></span></span>{x.ok ? <Tag tone="solid">{t("Ready")}</Tag> : <Tag tone="amber">{t("Missing")}</Tag>}</li>)}</ul>
        {own.some((x) => !x.ok) && <p className="px-5 py-3 text-sm text-neutral-600">{t("The owner adds these under Settings.")}</p>}
      </Section>
      <Section title={t("Your clients' details")} aside={<span className="text-sm text-neutral-600">{t("{n} of {all} ready", { n: all - gaps.length, all })}</span>}>
        {gaps.length === 0 ? <p className="p-5 text-sm text-neutral-700">{t(all ? "Every client who gets another invoice has complete billing details." : "No invoices are planned.")}</p> : (
          <ul className="divide-y divide-neutral-100">{gaps.map((g) => <li key={g.leadId} className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm"><span><span className="block font-medium"><bdi>{g.client}</bdi></span><span className="text-neutral-600">{readable(speaks, `Missing: ${g.missing}`)}</span></span><Link className={linkClass} href={`/projects/${g.leadId}#payments`}>{t("Add the details")}</Link></li>)}</ul>
        )}
        {gaps.length > 0 && <p className="px-5 py-3 text-sm text-neutral-600">{readable(speaks, `${plural(gaps.length, "client")} to complete before the next invoice goes out.`)}</p>}
      </Section>
      <Section title={t("What Fitwise does and doesn't do yet")}><p className="p-5 text-sm text-neutral-700">{t("Fitwise puts the names, addresses and VAT numbers of both sides on every new invoice. The official list asks for more than that, and your provider can tell you what is left. Fitwise doesn't send e-invoices yet. That needs a connection to the provider you choose, so ask them how other software connects.")}</p></Section>
    </div>
  );
}
