import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { enterQuote } from "@/app/actions/procurement";
import { getQuote, procurementContext } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { QuoteFields } from "@/components/quote-fields";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Enter quote" };

export default async function QuotePage({ params }: PageProps<"/procurement/quotes/[id]">) {
  const { studioId } = await procurementContext("manage_procurement");
  const data = await getQuote(studioId, (await params).id);
  if (!data) notFound();
  const { rfq, quote, items } = data;
  if (rfq.status !== "open") redirect(`/procurement/rfqs/${rfq.id}`);
  return (
    <>
      <Link href={`/procurement/rfqs/${rfq.id}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {rfq.number}</Link>
      <div className="mt-2" />
      <PageHeader title={`Quote from ${quote.supplier.name}`} description="Use this when a quote arrives by phone, email or WhatsApp." />
      <Card>
        <ActionForm action={enterQuote} hidden={{ id: quote.id }} buttons={[{ label: "Save quote" }]}><QuoteFields items={items} value={quote} /></ActionForm>
      </Card>
    </>
  );
}
