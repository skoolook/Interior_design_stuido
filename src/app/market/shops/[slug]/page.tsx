import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PAY_LABEL } from "@/lib/marketplace";
import { browse, categories, reviewsOf, shopFront } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { timeAgo } from "@/lib/leads";
import { price, Products, Stars } from "@/components/market/bits";
import { Button, Card, Input, cx } from "@/components/ui";

export async function generateMetadata({ params }: PageProps<"/market/shops/[slug]">): Promise<Metadata> {
  const shop = await shopFront((await viewer()).side, (await params).slug);
  return shop ? { title: shop.name, description: shop.about ?? undefined } : {};
}
export default async function ShopPage({ params, searchParams }: PageProps<"/market/shops/[slug]">) {
  const [{ side }, { slug }, raw] = await Promise.all([viewer(), params, searchParams]);
  const shop = await shopFront(side, slug);
  if (!shop) notFound();
  const q = typeof raw.q === "string" ? raw.q.slice(0, 100) : "";
  const category = typeof raw.category === "string" ? raw.category : "";
  const [found, cats, reviews] = await Promise.all([browse(side, { shopId: shop.id, q, category: category || undefined, page: Number(raw.page) || 1 }), categories(side, shop.id), reviewsOf(shop.id)]);
  const to = (x: Record<string, string>) => `/market/shops/${slug}?${new URLSearchParams(Object.entries({ q, category, ...x }).filter(([, v]) => v))}`;
  return (
    <>
      <header className="letterhead mb-8" style={brandStyle(shop.brandColor, shop.name)}>
        <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">{shop.name}</h1>
        <p className="mt-2"><Stars stars={shop.stars} reviews={shop.reviews} /></p>
        {shop.about && <p className="mt-4 max-w-2xl text-lg text-pretty text-neutral-700">{shop.about}</p>}
        <dl className="mt-5 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3 [&_dt]:text-neutral-600 [&_dd]:font-medium">
          <div><dt>Delivers to</dt><dd>{shop.areas.join(", ")}</dd></div>
          <div><dt>Delivery</dt><dd>{shop.deliveryFils ? price(shop.deliveryFils) : "Free"}{!!shop.deliveryFils && shop.freeFromFils != null && `, free from ${price(shop.freeFromFils)}`}</dd></div>
          <div><dt>Payment</dt><dd>{shop.payBy.map((x) => PAY_LABEL[x]).join(", ")}</dd></div>
          {shop.returnsNote && <div className="sm:col-span-2"><dt>Returns</dt><dd>{shop.returnsNote}</dd></div>}
          <div><dt>Trade licence</dt><dd>{shop.licenceNo}{shop.trn && `, TRN ${shop.trn}`}</dd></div>
        </dl>
      </header>
      {cats.length > 1 && <nav aria-label="Categories" className="mb-4 flex flex-wrap gap-2">{[{ name: "", n: 0 }, ...cats].map((c) => <Link key={c.name} href={to({ category: c.name, page: "" })} aria-current={c.name === category || undefined} className={cx("press rounded-full px-3.5 py-1.5 text-sm font-medium", c.name === category ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300")}>{c.name || "Everything"}</Link>)}</nav>}
      <form className="mb-6 flex max-w-md gap-2">{category && <input type="hidden" name="category" value={category} />}<Input name="q" type="search" defaultValue={q} aria-label={`Search ${shop.name}`} placeholder="Search this shop" /><Button variant="secondary">Search</Button></form>
      {found.rows.length ? <Products rows={found.rows} showShop={false} /> : <p className="rounded-3xl bg-white p-10 text-center text-neutral-600">Nothing matches.</p>}
      {found.pages > 1 && <nav aria-label="Pages" className="mt-8 flex justify-between text-sm font-medium">{found.page > 1 ? <Link href={to({ page: String(found.page - 1) })} className="link">Previous</Link> : <span />}<span className="text-neutral-600">Page {found.page} of {found.pages}</span>{found.page < found.pages ? <Link href={to({ page: String(found.page + 1) })} className="link">Next</Link> : <span />}</nav>}
      {reviews.length > 0 && (
        <section aria-labelledby="reviews" className="mt-14">
          <h2 id="reviews" className="mb-1 text-2xl font-semibold tracking-tight">Reviews</h2>
          <p className="mb-4 text-sm text-neutral-600">{side.sample ? "Sample reviews." : "Only from buyers whose order was delivered."}</p>
          <ul className="grid gap-4 sm:grid-cols-2">{reviews.map((r, n) => <li key={n}><Card className="h-full p-5"><p className="flex justify-between gap-2"><Stars stars={r.stars} /><span className="text-sm text-neutral-600">{timeAgo(r.at)}</span></p>{r.body && <p className="mt-2">{r.body}</p>}{r.reply && <p className="mt-3 border-l-2 border-neutral-300 pl-3 text-sm text-neutral-600">{shop.name}: {r.reply}</p>}</Card></li>)}</ul>
        </section>
      )}
    </>
  );
}
