import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ARABIC } from "@/lib/arabic";
import { moneyShort, today } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { getSession } from "@/lib/session";
import { supplierTongue } from "@/lib/supplier-tongue";
import { byToken, categoryNames, markSeen, supplierPage, type Listed } from "@/lib/supplier-link";
import { feedPreview } from "@/lib/feed-service";
import { papersFrom } from "@/lib/library-service";
import type { Paper } from "@/lib/papers";
import { DESIGN_KIND_LABEL } from "@/lib/approvals";
import { KeepFresh } from "@/components/keep-fresh";
import { LanguageButton, SayIn } from "@/components/say";
import { Button, Card, Input, cx, StudioMark } from "@/components/ui";
import { AddForm, ListForm, OfferForm, PaperForm, StillRight, StockForm } from "./stock-form";

export const metadata: Metadata = { title: "Your products", robots: { index: false, follow: false } };

const state = (i: Listed, { t, qty, ago, list }: Tongue) => {
  if (i.pending) return t("Waiting for the studio");
  if (!i.at || !i.status) return t("Not confirmed yet");
  const now = i.status === "available" ? (i.quantity != null ? t("{n} in stock", { n: qty(i.quantity, i.unit) }) : t("In stock")) : i.status === "unavailable" ? t("Not available") : i.days ? t("{n} days to order", { n: i.days }) : t("To order");
  return list([now, ago(i.at)]);
};

function Item({ i, children }: { i: Listed; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small stored photo */}
      {i.image ? <img src={i.image} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" /> : i.colour && <span aria-hidden className="h-12 w-12 shrink-0 rounded-xl border border-black/10" style={{ background: i.colour }} />}
      <div className="min-w-0"><p dir="auto" className="font-medium">{i.name}</p><p className="break-words text-sm text-neutral-600"><bdi>{i.code}</bdi> · <bdi>{moneyShort(i.costFils)}</bdi></p>{children}</div>
    </div>
  );
}

/** For one supplier, without a login: what they are asked, what they sell here, and what they want to add. */
export default async function SupplierPage({ params, searchParams }: PageProps<"/supplier/[token]">) {
  const [{ token }, find] = await Promise.all([params, searchParams]);
  const row = await byToken(token);
  if (!row) notFound();
  const { supplier, studio } = row, speaks = await supplierTongue(find.l, supplier.lang), { t, ago, qty, day, around, lang } = speaks, D = today();
  if (!(await getSession()).userId) await markSeen(supplier.id);
  const q = typeof find.q === "string" ? find.q.trim().slice(0, 100) : "";
  const page = Math.max(1, Number(find.page) || 1);
  const [papers, feed, first, categories] = await Promise.all([papersFrom(supplier.id), feedPreview(token), supplierPage(supplier.id, { q, page, type: find.show === "finish" ? "finish" : "product" }), categoryNames(studio.id)]);
  // A fabric house has no furniture, so it starts on its fabrics.
  const type = find.show === "finish" || (!find.show && !first.counts.product && first.counts.finish) ? "finish" : "product";
  const list = type === "finish" && find.show !== "finish" ? await supplierPage(supplier.id, { q, page, type }) : first;
  const to = (x: Record<string, string>) => `?${new URLSearchParams({ show: type, ...(q && { q }), ...(find.l && { l: lang }), ...x })}#list`;
  return (
    <SayIn words={lang === "ar" ? ARABIC : null}>
    <main {...around} style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <KeepFresh />
      <div className="mb-4 flex justify-end"><LanguageButton arabic={lang === "ar"} className="press min-h-11 rounded-full border border-neutral-300 bg-white px-5 text-sm font-medium" /></div>
      <header className="letterhead mb-8"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><bdi>{studio.name}</bdi></div>
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl"><bdi>{supplier.name}</bdi></h1>
        <p className="mt-2 max-w-xl text-neutral-600">{t("Tell {who} what you have. Your answer reaches their designers and salespeople straight away.", { who: studio.name })}</p>
      </header>

      <section aria-labelledby="asked" className="mb-10">
        <h2 id="asked" className="mb-3 text-xl font-semibold tracking-tight">{t("Do you have these?")}</h2>
        {list.questions.length === 0 ? <Card><p className="text-neutral-600">{t("No questions right now. New ones show here by themselves.")}</p></Card> : (
          <ul className="space-y-3">
            {list.questions.map(({ item, quantity, since, hold }) => (
              <li key={item.id}><Card className="space-y-4 p-5"><Item i={item}><p className="mt-1 text-sm"><strong>{t("They need {n}", { n: qty(quantity, item.unit) })}</strong>, {t("asked {when}", { when: ago(since) })}</p></Item><StockForm token={token} hold={hold && item.type === "product" ? day(hold) : null} item={{ ...item, quantity: null, days: null, status: null }} /></Card></li>
            ))}
          </ul>
        )}
      </section>

      {papers.asked.length > 0 && (
        <section aria-labelledby="papers" className="mb-10">
          <h2 id="papers" className="mb-1 text-xl font-semibold tracking-tight">{t("Papers for approval")}</h2>
          <p className="mb-3 max-w-xl text-neutral-600">{t("Consultants and authorities ask for these before your product can be used. Send each one once and it stays with the product for every job.")}</p>
          <ul className="space-y-3">
            {papers.asked.map((a) => <li key={a.productId + a.kind}><Card className="space-y-4 p-5"><p><strong>{t(DESIGN_KIND_LABEL[a.kind])}</strong><span className="block text-sm text-neutral-600"><bdi>{a.name}</bdi> · <bdi>{a.code}</bdi></span></p><PaperForm token={token} item={a.productId} kind={a.kind as Paper} /></Card></li>)}
          </ul>
        </section>
      )}

      {list.counts.product + list.counts.finish > 0 && (
        <section aria-labelledby="right" className="mb-10">
          <Card className="space-y-4 p-6">
            <div><h2 id="right" className="text-xl font-semibold tracking-tight">{t("Is your list still right?")}</h2>
            <p className="mt-1 max-w-xl text-neutral-600">{supplier.answeredAt ? t("You last answered {when}.", { when: ago(supplier.answeredAt) }) : t("You haven't confirmed it yet.")} {t("One tap says that you still sell all of it at these prices. Change single products in the list below. What you marked as not available stays that way.")}</p></div>
            <StillRight token={token} />
          </Card>
        </section>
      )}

      <section aria-labelledby="add" className="mb-10">
        <h2 id="add" className="mb-3 text-xl font-semibold tracking-tight">{t("Add your products")}</h2>
        <Card className="space-y-4">
          <AddForm token={token} categories={categories} />
          <details className="border-t border-neutral-200 pt-4"><summary className="font-medium">{t("Send a whole price list")}</summary><div className="mt-4"><ListForm token={token} /></div></details>
        </Card>
      </section>

      <section aria-labelledby="list">
        <h2 id="list" className="mb-3 scroll-mt-6 text-xl font-semibold tracking-tight">{t("Your list")}</h2>
        <nav aria-label={t("Your list")} className="mb-3 flex flex-wrap gap-2 text-sm font-medium">
          {([["product", "Products"], ["finish", "Fabrics and finishes"]] as const).map(([k, label]) => <Link key={k} href={`?${new URLSearchParams({ show: k, ...(find.l && { l: lang }) })}#list`} aria-current={k === type ? "page" : undefined} className={cx("press rounded-full px-3.5 py-1.5", k === type ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300")}>{t(label)} ({list.counts[k].toLocaleString("en-US")})</Link>)}
        </nav>
        <form role="search" className="mb-3 flex gap-2"><input type="hidden" name="show" value={type} />{find.l && <input type="hidden" name="l" value={lang} />}<Input name="q" defaultValue={q} aria-label={t("Search your list")} placeholder={t("Search by name or code")} /><Button variant="secondary">{t("Search")}</Button></form>
        <Card className="p-0">
          {list.rows.length === 0 ? <p className="p-6 text-neutral-600">{q ? t("Nothing matches.") : t("Nothing here yet.")}</p> : (
            <ul className="divide-y divide-neutral-200">
              {list.rows.map((i) => (
                <li key={i.id} className="p-4">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3"><Item i={i} /><span className="ms-auto text-sm text-neutral-600">{state(i, speaks)}</span></summary>
                    <div className="mt-4 space-y-5">
                      <StockForm token={token} item={i} />
                      {i.priceUntil && i.priceUntil >= D && <p className="text-sm font-medium">{t("You keep this price until {day}.", { day: day(i.priceUntil) })}</p>}
                      {i.type === "product" && !i.pending && <details className="border-t border-neutral-200 pt-4 text-sm"><summary className="font-medium">{t("Make an offer")}</summary><div className="mt-3"><OfferForm token={token} item={i.id} running={i.offerFils && i.offerUntil && i.offerUntil >= D ? t("{sum} until {day}", { sum: moneyShort(i.offerFils), day: day(i.offerUntil) }) : null} /></div></details>}
                      {i.type === "product" && <details className="border-t border-neutral-200 pt-4 text-sm"><summary className="font-medium">{t("Data sheets and certificates")} ({papers.sent.filter((x) => x.productId === i.id).length})</summary><div className="mt-3 space-y-3">{papers.sent.filter((x) => x.productId === i.id).map((x, n) => <p key={n}>{t(DESIGN_KIND_LABEL[x.kind])}: <bdi>{x.name}</bdi>{x.expiresOn && `, ${t("valid until {day}", { day: day(x.expiresOn) })}`}</p>)}<PaperForm token={token} item={i.id} /></div></details>}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {(page > 1 || list.more) && <nav aria-label={t("Pages")} className="mt-4 flex gap-4 text-sm font-medium">{page > 1 && <Link href={to({ page: String(page - 1) })} className="underline underline-offset-4">{t("Back")}</Link>}{list.more && <Link href={to({ page: String(page + 1) })} className="underline underline-offset-4">{t("More")}</Link>}</nav>}
      </section>
      <Card className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">{feed?.feed ? t("Your marketplace shop is filled from here") : t("Sell these to everyone too")}</h2>
        <p className="mt-2 max-w-xl text-neutral-600">{feed?.feed ? t("What you confirm on this page, stock and price, shows in your shop in the same moment.") : `${feed?.ready ? t("Your products ready for a shop of your own: {n}. It takes one step.", { n: feed.ready }) : t("Products you have priced yourself can go into a shop of your own in one step.")} ${t("You set the public price. What you agreed with {who} stays between you.", { who: studio.name })}`}</p>
        <Link href={feed?.feed ? "/sell" : `/sell?from=${token}`} className="press mt-4 inline-flex rounded-full bg-neutral-900 px-5 py-2 text-sm font-medium text-white hover:bg-neutral-700">{feed?.feed ? t("Go to your shop") : t("Open your shop")}</Link>
      </Card>
    </main>
    </SayIn>
  );
}
