import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { creditByToken } from "@/lib/credit-service";
import { dayText, money } from "@/lib/procurement";
import { Alert, Card, StudioMark } from "@/components/ui";
import { PrintButton } from "../../po/[token]/print-button";

export const metadata: Metadata = { title: "Credit note", robots: { index: false, follow: false } };

/** The credit note a client opens from a private link. */
export default async function CreditPage({ params }: PageProps<"/credit/[token]">) {
  const row = await creditByToken((await params).token);
  if (!row) notFound();
  const { c, p, lead, client, studio } = row;
  const taxed = !!studio.trn && c.vatFils > 0;
  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-3xl px-4 py-8 sm:py-12 print:p-0">
      <div className="mb-6 space-y-3 print:hidden">
        {c.refundedOn && <Alert kind="ok">{studio.name} sent this back to you on {dayText(c.refundedOn)}.</Alert>}
        <PrintButton />
      </div>
      <Card className="p-6 sm:p-10 print:border-0 print:shadow-none">
        <header className="letterhead flex flex-wrap justify-between gap-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span aria-hidden>{studio.name}</span></div>
          <div className="text-sm text-neutral-600">
            <strong className="block text-lg text-neutral-900">{studio.name}</strong>
            <span className="whitespace-pre-line">{studio.address}</span>
            {studio.trn && <span className="block">TRN {studio.trn}</span>}
          </div>
          <div className="text-sm text-neutral-600 sm:text-right">
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{taxed ? "Tax credit note" : "Credit note"}</h1>
            <span className="block">{c.number}</span>
            <span className="block">Issued {dayText(c.madeOn)}</span>
            <span className="block">For invoice {p.invoiceNo} of {dayText(p.invoicedOn)}</span>
          </div>
        </header>
        <div className="mt-10 text-sm">
          <p className="text-neutral-600">Credited to</p>
          <p className="mt-1 text-lg font-semibold">{client.company || client.name}</p>
          {client.company && <p>{client.name}</p>}
          <p className="text-neutral-600">{[lead.title, lead.building, lead.community].filter(Boolean).join(", ")}</p>
        </div>
        <div className="mt-8 flex justify-between gap-6 border-y border-neutral-300 py-5"><span><span className="block font-medium">{c.reason}</span><span className="text-neutral-600">{p.name}</span></span><span className="shrink-0 tabular-nums">{money(c.netFils)}</span></div>
        <dl className="ml-auto mt-6 max-w-sm space-y-2 tabular-nums [&>div]:flex [&>div]:justify-between">
          <div><dt>Credit before VAT</dt><dd>{money(c.netFils)}</dd></div>
          <div><dt>VAT {c.vatFils ? `${Math.round((p.vatFils / p.netFils) * 100)}%` : ""}</dt><dd>{money(c.vatFils)}</dd></div>
          <div className="border-t border-neutral-300 pt-3 text-xl font-semibold"><dt>Credited</dt><dd>{money(c.netFils + c.vatFils)}</dd></div>
        </dl>
        <p className="mt-10 text-sm text-neutral-600">{c.refund ? "You paid this invoice already, so this amount comes back to you." : `Please pay this much less on ${p.invoiceNo}.`}</p>
      </Card>
    </main>
  );
}
