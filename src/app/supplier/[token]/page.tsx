import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { timeAgo } from "@/lib/leads";
import { availabilityText } from "@/lib/materials";
import { moneyShort, qtyText } from "@/lib/procurement";
import { getSession } from "@/lib/session";
import { byToken, categoryNames, markSeen, supplierPage, type Listed } from "@/lib/supplier-link";
import { feedPreview } from "@/lib/feed-service";
import { KeepFresh } from "@/components/keep-fresh";
import { Button, Card, Input, cx, StudioMark } from "@/components/ui";
import { AddForm, ListForm, StockForm } from "./stock-form";

export const metadata: Metadata = { title: "Your products", robots: { index: false, follow: false } };

const state = (i: Listed) =>
  i.pending ? "Waiting for the studio" : !i.at || !i.status ? "Not confirmed yet" : `${i.status === "available" && i.quantity != null ? `${qtyText(i.quantity, i.unit)} in stock` : availabilityText({ status: i.status, leadDays: i.days })}, ${timeAgo(i.at)}`;

function Item({ i, children }: { i: Listed; children?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- a small stored photo */}
      {i.image ? <img src={i.image} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" /> : i.colour && <span aria-hidden className="h-12 w-12 shrink-0 rounded-xl border border-black/10" style={{ background: i.colour }} />}
      <div className="min-w-0"><p className="font-medium">{i.name}</p><p className="break-words text-sm text-neutral-600">{i.code}, {moneyShort(i.costFils)}</p>{children}</div>
    </div>
  );
}

/** For one supplier, without a login: what they are asked, what they sell here, and what they want to add. */
export default async function SupplierPage({ params, searchParams }: PageProps<"/supplier/[token]">) {
  const [{ token }, find] = await Promise.all([params, searchParams]);
  const row = await byToken(token);
  if (!row) notFound();
  const { supplier, studio } = row;
  if (!(await getSession()).userId) await markSeen(supplier.id);
  const q = typeof find.q === "string" ? find.q.trim().slice(0, 100) : "";
  const page = Math.max(1, Number(find.page) || 1);
  const [feed, first, categories] = await Promise.all([feedPreview(token), supplierPage(supplier.id, { q, page, type: find.show === "finish" ? "finish" : "product" }), categoryNames(studio.id)]);
  // A fabric house has no furniture, so it starts on its fabrics.
  const type = find.show === "finish" || (!find.show && !first.counts.product && first.counts.finish) ? "finish" : "product";
  const list = type === "finish" && find.show !== "finish" ? await supplierPage(supplier.id, { q, page, type }) : first;
  const to = (x: Record<string, string>) => `?${new URLSearchParams({ show: type, ...(q && { q }), ...x })}#list`;
  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-4xl px-4 py-8 sm:py-12">
      <KeepFresh />
      <header className="letterhead mb-8"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span>{studio.name}</span></div>
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl">{supplier.name}</h1>
        <p className="mt-2 max-w-xl text-neutral-600">Tell {studio.name} what you have. Your answer reaches their designers and salespeople straight away.</p>
      </header>

      <section aria-labelledby="asked" className="mb-10">
        <h2 id="asked" className="mb-3 text-xl font-semibold tracking-tight">Do you have these?</h2>
        {list.questions.length === 0 ? <Card><p className="text-neutral-600">No questions right now. New ones show here by themselves.</p></Card> : (
          <ul className="space-y-3">
            {list.questions.map(({ item, quantity, since }) => (
              <li key={item.id}><Card className="space-y-4 p-5"><Item i={item}><p className="mt-1 text-sm">They need <strong>{qtyText(quantity, item.unit)}</strong>, asked {timeAgo(since)}</p></Item><StockForm token={token} item={{ ...item, quantity: null, days: null, status: null }} /></Card></li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="add" className="mb-10">
        <h2 id="add" className="mb-3 text-xl font-semibold tracking-tight">Add your products</h2>
        <Card className="space-y-4">
          <AddForm token={token} categories={categories} />
          <details className="border-t border-neutral-200 pt-4"><summary className="font-medium">Send a whole price list</summary><div className="mt-4"><ListForm token={token} /></div></details>
        </Card>
      </section>

      <section aria-labelledby="list">
        <h2 id="list" className="mb-3 scroll-mt-6 text-xl font-semibold tracking-tight">Your list</h2>
        <nav aria-label="Your list" className="mb-3 flex flex-wrap gap-2 text-sm font-medium">
          {([["product", "Products"], ["finish", "Fabrics and finishes"]] as const).map(([k, label]) => <Link key={k} href={`?show=${k}#list`} aria-current={k === type ? "page" : undefined} className={cx("press rounded-full px-3.5 py-1.5", k === type ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300")}>{label} ({list.counts[k].toLocaleString("en-US")})</Link>)}
        </nav>
        <form role="search" className="mb-3 flex gap-2"><input type="hidden" name="show" value={type} /><Input name="q" defaultValue={q} aria-label="Search your list" placeholder="Search by name or code" /><Button variant="secondary">Search</Button></form>
        <Card className="p-0">
          {list.rows.length === 0 ? <p className="p-6 text-neutral-600">{q ? "Nothing matches." : "Nothing here yet."}</p> : (
            <ul className="divide-y divide-neutral-200">
              {list.rows.map((i) => (
                <li key={i.id} className="p-4">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-3"><Item i={i} /><span className="text-sm text-neutral-600">{state(i)}</span></summary>
                    <div className="mt-4"><StockForm token={token} item={i} /></div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {(page > 1 || list.more) && <nav aria-label="Pages" className="mt-4 flex gap-4 text-sm font-medium">{page > 1 && <Link href={to({ page: String(page - 1) })} className="underline underline-offset-4">Back</Link>}{list.more && <Link href={to({ page: String(page + 1) })} className="underline underline-offset-4">More</Link>}</nav>}
      </section>
      <Card className="mt-10">
        <h2 className="text-xl font-semibold tracking-tight">{feed?.feed ? "Your marketplace shop is filled from here" : "Sell these to everyone too"}</h2>
        <p className="mt-2 max-w-xl text-neutral-600">{feed?.feed ? "What you confirm on this page, stock and price, shows in your shop in the same moment." : `${feed?.ready ? `${feed.ready} of your products can go into a shop of your own in one step.` : "Products you have priced yourself can go into a shop of your own in one step."} You set the public price. What you agreed with ${studio.name} stays between you.`}</p>
        <Link href={feed?.feed ? "/sell" : `/sell?from=${token}`} className="press mt-4 inline-flex rounded-full bg-neutral-900 px-5 py-2 text-sm font-medium text-white hover:bg-neutral-700">{feed?.feed ? "Go to your shop" : "Open your shop"}</Link>
      </Card>
    </main>
  );
}
