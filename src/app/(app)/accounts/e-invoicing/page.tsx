import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { E_INVOICING, isTrn, tinOf } from "@/lib/billing";
import { billingGaps } from "@/lib/billing-service";
import { dayText, plural, today } from "@/lib/procurement";
import { Tag } from "../../leads/badges";
import { Section, Table, linkClass, td } from "../../procurement/parts";

export const metadata: Metadata = { title: "E-invoicing" };

export default async function EInvoicingPage() {
  const { studio } = await requireStudio();
  const { all, gaps } = await billingGaps(studio.id), D = today();
  const passed = (day: string) => <span className="whitespace-nowrap">{dayText(day)} {day < D && <Tag tone="amber">Passed</Tag>}</span>;
  const own = [
    { name: "VAT number (TRN)", ok: !!studio.trn && isTrn(studio.trn), say: studio.trn ? `${studio.trn}, so companies find you by ${tinOf(studio.trn)}` : "Missing" },
    { name: "Address", ok: !!studio.address?.trim(), say: studio.address?.trim() || "Missing" },
  ];
  return (
    <>
      <PageHeader title="E-invoicing" description="The UAE is moving invoices between companies to an electronic system. This is what to have ready." />
      <Section title="When it starts">
        <Table label="Dates" head={["Your company", "Choose a provider by", "Send e-invoices from"]}>
          {E_INVOICING.map((x) => <tr key={x.start}><td className={`${td} font-medium`}>{x.who}</td><td className={td}>{passed(x.provider)}</td><td className={td}>{passed(x.start)}</td></tr>)}
        </Table>
        <p className="px-5 py-3 text-sm text-neutral-600">The provider has to be accredited by the Ministry of Finance. The tax authority charges AED 5,000 for each month of delay. Dates were checked in December 2026 and have moved before, so confirm them with your accountant.</p>
      </Section>
      <Section title="Your own details">
        <ul className="divide-y divide-neutral-100">{own.map((x) => <li key={x.name} className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm"><span><span className="block font-medium">{x.name}</span><span className="text-neutral-600">{x.say}</span></span>{x.ok ? <Tag tone="solid">Ready</Tag> : <Tag tone="amber">Missing</Tag>}</li>)}</ul>
        {own.some((x) => !x.ok) && <p className="px-5 py-3 text-sm text-neutral-600">The owner adds these under Settings.</p>}
      </Section>
      <Section title="Your clients' details" aside={<span className="text-sm text-neutral-600">{all - gaps.length} of {all} ready</span>}>
        {gaps.length === 0 ? <p className="p-5 text-sm text-neutral-700">{all ? "Every client who gets another invoice has complete billing details." : "No invoices are planned."}</p> : (
          <ul className="divide-y divide-neutral-100">{gaps.map((g) => <li key={g.leadId} className="flex flex-wrap items-center justify-between gap-2 px-5 py-4 text-sm"><span><span className="block font-medium">{g.client}</span><span className="text-neutral-600">Missing: {g.missing}</span></span><Link className={linkClass} href={`/projects/${g.leadId}#payments`}>Add the details</Link></li>)}</ul>
        )}
        {gaps.length > 0 && <p className="px-5 py-3 text-sm text-neutral-600">{plural(gaps.length, "client")} to complete before the next invoice goes out.</p>}
      </Section>
      <Section title="What Fitwise does and doesn't do yet"><p className="p-5 text-sm text-neutral-700">Fitwise puts the names, addresses and VAT numbers of both sides on every new invoice. The official list asks for more than that, and your provider can tell you what is left. Fitwise doesn&apos;t send e-invoices yet. That needs a connection to the provider you choose, so ask them how other software connects.</p></Section>
    </>
  );
}
