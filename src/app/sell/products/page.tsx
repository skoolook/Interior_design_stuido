import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { fillShop, pricesRight, quickStock, sellCatalogue, sendPriceList } from "@/app/actions/market";
import { STALE_DAYS, feedPreview, feedsOf, staleOf } from "@/lib/feed-service";
import { ownCategories, shopListings } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { can } from "@/lib/roles";
import { Picture } from "@/app/(app)/catalogue/picture";
import { ActionForm } from "@/components/action-form";
import { per, price } from "@/components/market/bits";
import { Alert, Button, Card, Field, Input, Select, cx } from "@/components/ui";

export const metadata: Metadata = { title: "Products" };

export default async function ShopProducts({ searchParams }: PageProps<"/sell/products">) {
  const [{ shop, studio }, raw] = await Promise.all([viewer(), searchParams]);
  if (!shop) redirect("/sell");
  const q = typeof raw.q === "string" ? raw.q.slice(0, 100) : "";
  const show = typeof raw.show === "string" ? raw.show : "";
  const page = Math.max(1, Number(raw.page) || 1);
  const from = typeof raw.from === "string" ? raw.from.slice(0, 100) : "";
  const [offer, feeds, stale, list, own] = await Promise.all([from && !shop.sample ? feedPreview(from) : null, feedsOf(shop.id), shop.sample ? 0 : staleOf(shop.id), shopListings(shop.id, { q, page, show }), studio && can(studio.role, "manage_catalogue") && !shop.sample ? ownCategories(studio.studioId) : []]);
  const to = (x: Record<string, string>) => `/sell/products?${new URLSearchParams(Object.entries({ q, show, ...x }).filter(([, v]) => v))}`;
  return (
    <>
      {raw.new && <div className="mb-6"><Alert kind="ok">Your shop is sent for approval. Add your products while you wait.</Alert></div>}
      {offer && !offer.feed && (
        <Card className="mb-6"><h2 className="text-xl font-semibold tracking-tight">Fill your shop from what you sell to {offer.studio}</h2>
          <p className="mb-4 mt-2 max-w-2xl text-neutral-600">{offer.ready ? `${offer.ready.toLocaleString("en-US")} products with your own price come in now. Later, whatever you confirm on your page there shows here in the same moment.` : "You haven't priced any product on your page there yet. Add your prices there first."}{offer.unpriced > 0 && ` ${offer.unpriced.toLocaleString("en-US")} without a price from you stay out.`} Buyers never see what {offer.studio} pays.</p>
          {offer.ready > 0 && <ActionForm action={fillShop} hidden={{ from }} buttons={[{ label: "Fill my shop" }]}><div className="flex flex-wrap gap-4"><Field label="Public price: your price plus, %" hint={shop.trn ? "VAT is added on top" : undefined}><Input name="uplift" inputMode="numeric" defaultValue={15} required className="w-28" /></Field><Field label="Days to deliver"><Input name="leadDays" inputMode="numeric" defaultValue={3} required className="w-28" /></Field></div></ActionForm>}
        </Card>
      )}
      {stale > 0 && <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-5"><p className="max-w-xl text-sm"><strong className="font-semibold">{stale.toLocaleString("en-US")} {stale === 1 ? "price is" : "prices are"} older than {STALE_DAYS} days.</strong> Buyers see when a price was last confirmed.</p><ActionForm action={pricesRight} buttons={[{ label: "They are still right", variant: "secondary" }]} className="space-y-0" /></Card>}
      {feeds.length > 0 && <Card className="mb-6 p-5"><h2 className="font-medium">Follows your pages at studios</h2><ul className="mt-3 space-y-3">{feeds.map((f) => <li key={f.supplierId} className="flex flex-wrap items-center justify-between gap-3 text-sm"><span>{f.studio}, your price plus {f.upliftPct}%</span><ActionForm action={fillShop} hidden={{ supplier: f.supplierId }} buttons={[{ label: "Stop following", intent: "leave", variant: "ghost" }]} className="space-y-0" /></li>)}</ul></Card>}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Which products" className="flex flex-wrap gap-2 text-sm font-medium">{[["", "All", list.counts.n], ["out", "Sold out", list.counts.out], ["hidden", "Hidden", list.counts.hidden]].map(([k, label, n]) => <Link key={k} href={to({ show: String(k), page: "" })} aria-current={k === show || undefined} className={cx("press rounded-full px-3.5 py-1.5", k === show ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300")}>{label} ({n.toLocaleString("en-US")})</Link>)}</nav>
        <Link href="/sell/products/new" className="press rounded-full bg-neutral-900 px-5 py-2 text-sm font-medium text-white hover:bg-neutral-700">Add a product</Link>
      </div>
      <Card className="mb-6 p-5">
        <details open={list.counts.n === 0}><summary className="font-medium">Send a price list</summary><div className="mt-4">
          <ActionForm action={sendPriceList} buttons={[{ label: "Send the list" }]} resetOnOk>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="CSV file"><Input type="file" name="file" accept=".csv,.tsv,text/csv,text/plain" required /></Field><Field label="Days to deliver"><Input name="leadDays" inputMode="numeric" defaultValue={3} /></Field></div>
            <p className="text-sm text-neutral-600">The first row holds the headings, in any order: name, code, price{shop.trn && " (with VAT)"}, stock, category, unit, brand, sizes and description. Name and price are enough. Send it again to update prices and stock.</p>
          </ActionForm>
        </div></details>
        {own.length > 0 && <details className="mt-4 border-t border-neutral-200 pt-4"><summary className="font-medium">Sell from {studio!.name}&apos;s own catalogue</summary><div className="mt-4"><ActionForm action={sellCatalogue} buttons={[{ label: "Put them in my shop", variant: "secondary" }]}><Field label="Category" hint={shop.trn ? "Your selling price, with 5% VAT added" : "Your selling price"}><Select name="category">{own.map((c) => <option key={c.name} value={c.name}>{c.name} ({c.n.toLocaleString("en-US")})</option>)}</Select></Field></ActionForm></div></details>}
      </Card>
      <form role="search" aria-label="My products" className="mb-4 flex max-w-md gap-2">{show && <input type="hidden" name="show" value={show} />}<Input name="q" type="search" defaultValue={q} aria-label="Search your products" placeholder="Search by name or code" /><Button variant="secondary">Search</Button></form>
      <Card className="p-0">
        {list.rows.length === 0 ? <p className="p-8 text-neutral-600">{q || show ? "Nothing matches." : "Your products show here."}</p> : (
          <ul className="divide-y divide-neutral-200">
            {list.rows.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-4 px-5 py-3">
                <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-neutral-100"><Picture p={l} className="h-14" /></span>
                <span className="min-w-0 flex-1 basis-40"><Link href={`/sell/products/${l.id}`} className="font-medium hover:underline">{l.name}</Link><span className="block text-sm text-neutral-600">{l.code}, {price(l.priceFils)}{per(l.unit)}{l.status !== "live" && <span className="font-medium text-red-700">, {l.status === "blocked" ? "stopped by the marketplace" : "hidden"}</span>}</span></span>
                {l.stock == null ? <span className="text-sm text-neutral-600">Made to order</span> : <ActionForm action={quickStock} hidden={{ id: l.id }} buttons={[{ label: "Save", variant: "secondary" }]} className="flex flex-wrap items-center gap-2 space-y-0"><Input name="stock" inputMode="decimal" key={l.stock} defaultValue={l.stock} required aria-label={`Stock of ${l.name}`} className={cx("w-24", l.stock < l.minQty && "border-red-300")} /></ActionForm>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {list.pages > 1 && <nav aria-label="Pages" className="mt-6 flex justify-between text-sm font-medium">{page > 1 ? <Link href={to({ page: String(page - 1) })} className="link">Previous</Link> : <span />}<span className="text-neutral-600">Page {page} of {list.pages}</span>{page < list.pages ? <Link href={to({ page: String(page + 1) })} className="link">Next</Link> : <span />}</nav>}
    </>
  );
}
