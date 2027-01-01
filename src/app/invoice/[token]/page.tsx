import { brandStyle } from "@/lib/brand";
import { BilledTo } from "@/components/billed-to";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { invoiceByToken, partsOn } from "@/lib/client-money";
import { creditsOn } from "@/lib/credit-service";
import { leftOf, owedOf } from "@/lib/owing";
import { dayText, money, today } from "@/lib/procurement";
import { Alert, Card, StudioMark } from "@/components/ui";
import { PrintButton } from "../../po/[token]/print-button";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

/** The invoice a client opens from a private link. */
export default async function InvoicePage({ params }: PageProps<"/invoice/[token]">) {
  const row = await invoiceByToken((await params).token);
  if (!row) notFound();
  const { p, lead, client, studio } = row;
  const [credits, parts] = await Promise.all([creditsOn(p.id), partsOn(p.id)]);
  // A credit made after everything was paid goes back by itself.
  const total = leftOf(p), owed = owedOf(p), last = p.netFils + p.vatFils - credits.filter((c) => !c.refund).reduce((s, c) => s + c.netFils + c.vatFils, 0) - p.receivedFils;
  const taxed = !!studio.trn && p.vatFils > 0;
  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-3xl px-4 py-8 sm:py-12 print:p-0">
      <div className="mb-6 space-y-3 print:hidden">
        {p.paidOn ? <Alert kind="ok">Paid on {dayText(p.paidOn)}. Thank you.</Alert> : !total ? <Alert kind="ok">This invoice was credited in full. Nothing is due.</Alert> : p.dueOn < today() && <Alert kind="error">This invoice was due on {dayText(p.dueOn)}.</Alert>}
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
            <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">{taxed ? "Tax invoice" : "Invoice"}</h1>
            <span className="block">{p.invoiceNo}</span>
            <span className="block">Issued {dayText(p.invoicedOn)}</span>
            <span className="block">Due {dayText(p.dueOn)}</span>
          </div>
        </header>
        <div className="mt-10 text-sm">
          <p className="text-neutral-600">Billed to</p>
          <BilledTo billTo={p.billTo} client={client} place={[lead.title, ...[lead.building, lead.community].filter((x) => x && !lead.title.includes(x))].join(", ")} />
        </div>
        <div className="mt-8 flex justify-between gap-6 border-y border-neutral-300 py-5"><span className="font-medium">{p.name}</span><span className="shrink-0 tabular-nums">{money(p.netFils)}</span></div>
        <dl className="ml-auto mt-6 max-w-sm space-y-2 tabular-nums [&>div]:flex [&>div]:justify-between">
          <div><dt>Total before VAT</dt><dd>{money(p.netFils)}</dd></div>
          <div><dt>VAT {p.vatFils ? `${Math.round((p.vatFils / p.netFils) * 100)}%` : ""}</dt><dd>{money(p.vatFils)}</dd></div>
          {credits.map((c) => <div key={c.id}><dt><a className="underline underline-offset-4" href={`/credit/${c.token}`}>Credit note {c.number}</a></dt><dd>−{money(c.netFils + c.vatFils)}</dd></div>)}
          {parts.map((c) => <div key={c.id}><dt>Paid {dayText(c.receivedOn)}</dt><dd>−{money(c.fils)}</dd></div>)}
          <div className="border-t border-neutral-300 pt-3 text-xl font-semibold"><dt>To pay</dt><dd>{money(owed)}</dd></div>
          {p.paidOn && last > 0 && <div className="text-neutral-600"><dt>Paid {dayText(p.paidOn)}</dt><dd>{money(last)}</dd></div>}
        </dl>
        {total > 0 && !p.paidOn && <p className="mt-10 text-sm text-neutral-600">Please write {p.invoiceNo} on your transfer.</p>}
      </Card>
    </main>
  );
}
