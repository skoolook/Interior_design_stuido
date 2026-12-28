import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { enterQuote } from "@/app/actions/procurement";
import { getQuote, procurementContext } from "@/lib/procurement-data";
import { today } from "@/lib/procurement";
import { replyFor } from "@/lib/supply-service";
import { readPrices } from "@/lib/supply-words";
import { ActionForm } from "@/components/action-form";
import { QuoteFields } from "@/components/quote-fields";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Enter quote" };

export default async function QuotePage({ params, searchParams }: PageProps<"/procurement/quotes/[id]">) {
  const { studioId } = await procurementContext("manage_procurement");
  const data = await getQuote(studioId, (await params).id);
  if (!data) notFound();
  const { rfq, quote, items } = data;
  if (rfq.status !== "open") redirect(`/procurement/rfqs/${rfq.id}`);
  const said = await replyFor(studioId, String((await searchParams).reply ?? ""), quote.id);
  const read = said && readPrices(said.text, items, today());
  // What they wrote now goes over what they quoted before.
  const value = !read ? quote : {
    ...quote, deliveryFils: read.deliveryFils ?? quote.deliveryFils, leadTimeDays: read.leadTimeDays ?? quote.leadTimeDays, validUntil: read.validUntil ?? quote.validUntil, paymentTerms: read.paymentTerms ?? quote.paymentTerms,
    lines: items.flatMap((i) => { const was = quote.lines.find((l) => l.rfqItemId === i.id), rateFils = read.rates[i.id] ?? was?.rateFils; return rateFils ? [{ rfqItemId: i.id, rateFils, note: read.notes[i.id] ?? was?.note ?? null }] : []; }),
  };
  return (
    <>
      <Link href={`/procurement/rfqs/${rfq.id}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {rfq.number}</Link>
      <div className="mt-2" />
      <PageHeader title={`Quote from ${quote.supplier.name}`} description="Use this when a quote arrives by phone, email or WhatsApp." />
      {said && read && (
        <Card className="mb-6">
          <h2 className="font-semibold">{said.person ?? quote.supplier.name} wrote</h2>
          <p dir="auto" className="mt-3 whitespace-pre-wrap break-words rounded-2xl bg-neutral-100 p-4 text-sm">{said.text}</p>
          {said.fileName && <p className="mt-3 text-sm"><a className="link" href={`/procurement/replies/${said.id}`} target="_blank" rel="noreferrer">Open {said.fileName}</a></p>}
          <p className="mt-3 text-sm">{read.open === items.length ? "No price could be read. Type them in below." : read.open ? `${items.length - read.open} of ${items.length} prices are filled in below. Add the rest.` : "Every price is filled in below."} Check them against what they wrote.</p>
          {read.vat && <p className="mt-2 text-sm font-medium text-amber-800">They seem to give prices with VAT. The rates below must be without it.</p>}
        </Card>
      )}
      <Card>
        <ActionForm action={enterQuote} hidden={{ id: quote.id, ...(said ? { reply: said.id } : {}) }} buttons={[{ label: "Save quote" }]}><QuoteFields items={items} value={value} /></ActionForm>
      </Card>
    </>
  );
}
