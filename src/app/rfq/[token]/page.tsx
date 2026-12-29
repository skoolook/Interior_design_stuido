import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { procurementItems, products, rfqItems, rfqQuoteLines, rfqQuotes, rfqs, studios, suppliers } from "@/db/schema";
import { answerPayTerms, declineQuote, submitQuote } from "@/app/actions/supplier-portal";
import { openAsks } from "@/lib/bargain-service";
import { today } from "@/lib/procurement";
import { ARABIC } from "@/lib/arabic";
import { PARAMS, type ParamKey } from "@/lib/buy-check";
import { supplierTongue } from "@/lib/supplier-tongue";
import { LanguageButton, SayIn } from "@/components/say";
import { ActionForm } from "@/components/action-form";
import { QuoteFields } from "@/components/quote-fields";
import { Alert, Card, StudioMark } from "@/components/ui";
import { BetterPrice } from "./better-price";
import { MarkViewed } from "./mark-viewed";

export const metadata: Metadata = { title: "Quote request", robots: { index: false, follow: false } };

export default async function SupplierQuotePage({ params, searchParams }: PageProps<"/rfq/[token]">) {
  const [{ token }, asks] = await Promise.all([params, searchParams]);
  const [row] = await db
    .select({
      quote: rfqQuotes,
      supplier: suppliers.name,
      lang: suppliers.lang,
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
  const { t, day, around, lang } = await supplierTongue(asks.l, row.lang), hidden = { token, l: lang };
  const open = rfq.status === "open" && rfq.dueOn >= today();
  const [items, lines, asked] = await Promise.all([
    db
      .select({ id: rfqItems.id, name: rfqItems.name, spec: rfqItems.spec, unit: rfqItems.unit, quantity: rfqItems.quantity, asks: rfqItems.asks, code: products.code })
      .from(rfqItems)
      .innerJoin(procurementItems, eq(procurementItems.id, rfqItems.itemId))
      // Their own code helps them. Another supplier's would only tell them who else is asked.
      .leftJoin(products, and(eq(products.id, procurementItems.productId), eq(products.supplierId, quote.supplierId)))
      .where(eq(rfqItems.rfqId, rfq.id))
      .orderBy(asc(rfqItems.name)),
    db.select().from(rfqQuoteLines).where(eq(rfqQuoteLines.quoteId, quote.id)),
    openAsks(quote.id),
  ]);
  return (
    <SayIn words={lang === "ar" ? ARABIC : null}>
    <main {...around} style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <MarkViewed token={token} />
      <div className="mb-4 flex justify-end"><LanguageButton arabic={lang === "ar"} className="press min-h-11 rounded-full border border-neutral-300 bg-white px-5 text-sm font-medium" /></div>
      <header className="letterhead mb-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span>{studio.name}</span></div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("Quote request {no}", { no: rfq.number })}: <bdi>{rfq.title}</bdi></h1>
        <p className="mt-1 text-neutral-600">{t("For {who}. Please answer by {day}.", { who: supplier, day: day(rfq.dueOn) })}</p>
        {rfq.notes && <p dir="auto" className="mt-4 whitespace-pre-wrap">{rfq.notes}</p>}
      </header>
      {!open ? (
        <Alert kind="ok">{t("This quote request has closed. Contact {who} if you have a question.", { who: studio.name })}</Alert>
      ) : (
        <>
          {quote.status === "quoted" && asked.length > 0 && <BetterPrice token={token} studio={studio.name} rows={asked} />}
          {quote.status === "quoted" && quote.termsAskedAt && quote.termsYes == null && (
            <section aria-labelledby="terms" className="mb-6 rounded-3xl border border-black/5 bg-white p-5 shadow-card sm:p-6">
              <h2 id="terms" className="text-xl font-semibold tracking-tight">{t("Can you give {n} days to pay?", { n: quote.termsDays! })}</h2>
              <p className="mt-1 text-neutral-600">{t("{who} asks to pay {n} days from delivery.", { who: studio.name, n: quote.termsDays! })}{quote.paymentTerms && ` ${t("Your terms now: {what}.", { what: quote.paymentTerms })}`}</p>
              <ActionForm action={answerPayTerms} hidden={hidden} className="mt-4" buttons={[{ label: t("Yes, {n} days", { n: quote.termsDays! }), intent: "yes" }, { label: "Keep my terms", intent: "no", variant: "secondary" }]} />
            </section>
          )}
          {quote.status !== "invited" && (
            <div className="mb-4">
              <Alert kind="ok">
                {t(quote.status === "quoted"
                  ? "Your quote has been received. You can change it until the deadline."
                  : "You declined this request. You can still send a quote until the deadline.")}
              </Alert>
            </div>
          )}
          <Card>
            <ActionForm key={quote.submittedAt?.getTime() ?? 0} action={submitQuote} hidden={hidden} buttons={[{ label: quote.status === "quoted" ? "Update quote" : "Send quote" }]}>
              <QuoteFields
                items={items.map((i) => ({ ...i, asks: i.asks.flatMap((k) => PARAMS[k as ParamKey]?.label ?? []) }))}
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
              hidden={hidden}
              className="mt-6"
              buttons={[{ label: "I can't quote for this", variant: "ghost", confirm: "Tell the studio you can't quote?" }]}
            />
          )}
        </>
      )}
    </main>
    </SayIn>
  );
}
