import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { rfqItems, rfqQuoteLines, rfqQuotes, rfqs, studios, suppliers } from "@/db/schema";
import { answerPayTerms, declineQuote, submitQuote } from "@/app/actions/supplier-portal";
import { openAsks } from "@/lib/bargain-service";
import { dayText, today } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { QuoteFields } from "@/components/quote-fields";
import { Alert, Card, StudioMark } from "@/components/ui";
import { BetterPrice } from "./better-price";
import { MarkViewed } from "./mark-viewed";

export const metadata: Metadata = { title: "Quote request", robots: { index: false, follow: false } };

export default async function SupplierQuotePage({ params }: PageProps<"/rfq/[token]">) {
  const { token } = await params;
  const [row] = await db
    .select({
      quote: rfqQuotes,
      supplier: suppliers.name,
      studio: { name: studios.name, brandColor: studios.brandColor, logoUrl: studios.logoUrl },
      // Only what a supplier may see: no job title, client or budget.
      rfq: { id: rfqs.id, number: rfqs.number, title: rfqs.title, dueOn: rfqs.dueOn, notes: rfqs.notes, status: rfqs.status },
    })
    .from(rfqQuotes)
    .innerJoin(rfqs, eq(rfqs.id, rfqQuotes.rfqId))
    .innerJoin(suppliers, eq(suppliers.id, rfqQuotes.supplierId))
    .innerJoin(studios, eq(studios.id, rfqs.studioId))
    .where(eq(rfqQuotes.token, token));
  if (!row) notFound();
  const { quote, rfq, studio, supplier } = row;
  const open = rfq.status === "open" && rfq.dueOn >= today();
  const [items, lines, asked] = await Promise.all([
    db
      .select({ id: rfqItems.id, name: rfqItems.name, spec: rfqItems.spec, unit: rfqItems.unit, quantity: rfqItems.quantity })
      .from(rfqItems)
      .where(eq(rfqItems.rfqId, rfq.id))
      .orderBy(asc(rfqItems.name)),
    db.select().from(rfqQuoteLines).where(eq(rfqQuoteLines.quoteId, quote.id)),
    openAsks(quote.id),
  ]);
  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <MarkViewed token={token} />
      <header className="letterhead mb-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span>{studio.name}</span></div>
        <h1 className="text-2xl font-semibold tracking-tight">Quote request {rfq.number}: {rfq.title}</h1>
        <p className="mt-1 text-neutral-600">For {supplier}. Please answer by {dayText(rfq.dueOn)}.</p>
        {rfq.notes && <p className="mt-4 whitespace-pre-wrap">{rfq.notes}</p>}
      </header>
      {!open ? (
        <Alert kind="ok">This quote request has closed. Contact {studio.name} if you have a question.</Alert>
      ) : (
        <>
          {quote.status === "quoted" && asked.length > 0 && <BetterPrice token={token} studio={studio.name} rows={asked} />}
          {quote.status === "quoted" && quote.termsAskedAt && quote.termsYes == null && (
            <section aria-labelledby="terms" className="mb-6 rounded-3xl border border-black/5 bg-white p-5 shadow-card sm:p-6">
              <h2 id="terms" className="text-xl font-semibold tracking-tight">Can you give {quote.termsDays} days to pay?</h2>
              <p className="mt-1 text-neutral-600">{studio.name} asks to pay {quote.termsDays} days from delivery.{quote.paymentTerms && ` Your terms now: ${quote.paymentTerms}.`}</p>
              <ActionForm action={answerPayTerms} hidden={{ token }} className="mt-4" buttons={[{ label: `Yes, ${quote.termsDays} days`, intent: "yes" }, { label: "Keep my terms", intent: "no", variant: "secondary" }]} />
            </section>
          )}
          {quote.status !== "invited" && (
            <div className="mb-4">
              <Alert kind="ok">
                {quote.status === "quoted"
                  ? "Your quote has been received. You can change it until the deadline."
                  : "You declined this request. You can still send a quote until the deadline."}
              </Alert>
            </div>
          )}
          <Card>
            <ActionForm key={quote.submittedAt?.getTime() ?? 0} action={submitQuote} hidden={{ token }} buttons={[{ label: quote.status === "quoted" ? "Update quote" : "Send quote" }]}>
              <QuoteFields
                items={items}
                value={{
                  lines: lines.map(({ rfqItemId, rateFils, note }) => ({ rfqItemId, rateFils, note })),
                  deliveryFils: quote.deliveryFils,
                  leadTimeDays: quote.leadTimeDays,
                  validUntil: quote.validUntil,
                  paymentTerms: quote.paymentTerms,
                  note: quote.note,
                }}
              />
            </ActionForm>
          </Card>
          {quote.status !== "declined" && (
            <ActionForm
              action={declineQuote}
              hidden={{ token }}
              className="mt-6"
              buttons={[{ label: "I can't quote for this", variant: "ghost", confirm: "Tell the studio you can't quote?" }]}
            />
          )}
        </>
      )}
    </main>
  );
}
