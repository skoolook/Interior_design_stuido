import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addToBasket, takeProduct } from "@/app/actions/market";
import { Picture } from "@/app/(app)/catalogue/picture";
import { PAY_LABEL, readyText, wholeOnly } from "@/lib/marketplace";
import { browse, inCatalogue, listingPage } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { can } from "@/lib/roles";
import { lowestOf, priceStory } from "@/lib/feed-service";
import { timeAgo } from "@/lib/leads";
import { NOT_PLACED } from "@/lib/shapes";
import { ActionForm } from "@/components/action-form";
import { per, price, Products, Stars } from "@/components/market/bits";
import { ProductView } from "@/components/room/product-view";
import { Card, Field, Input } from "@/components/ui";

export async function generateMetadata({ params }: PageProps<"/market/p/[id]">): Promise<Metadata> {
  const [{ side }, { id }] = await Promise.all([viewer(), params]);
  const row = await listingPage(side, id);
  return row ? { title: row.p.name, description: row.p.description ?? row.p.spec ?? undefined } : {};
}

export default async function MarketProduct({ params }: PageProps<"/market/p/[id]">) {
  const [{ side, studio }, { id }] = await Promise.all([viewer(), params]);
  const row = await listingPage(side, id);
  if (!row) notFound();
  const { p, shop, photos } = row;
  const buyer = !!studio && can(studio.role, "manage_catalogue") && (!side.sample || !!side.demo);
  const [story, low, more, taken] = await Promise.all([priceStory(id), lowestOf(p, side.sample), browse(side, { category: p.category }), buyer ? inCatalogue(studio.studioId, id) : null]);
  const drawing = <Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-full" />;
  const in3d = !p.image && p.shape && p.w && p.d && p.h && !NOT_PLACED.has(p.shape);
  const sold = p.stock != null && p.stock < p.minQty;
  return (
    <>
      <Link href={`/market?${new URLSearchParams({ category: p.category })}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {p.category}</Link>
      <div className="mt-4 grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        <div>
          {in3d ? <ProductView p={{ id: p.id, name: p.name, shape: p.shape!, w: p.w!, d: p.d!, h: p.h! }} finishes={[]} fallback={drawing} /> : <div className="h-72 overflow-hidden rounded-3xl bg-white sm:h-[30rem]">{drawing}</div>}
          {photos.length > 1 && (
            <ul className="mt-3 grid grid-cols-4 gap-3">
              {photos.map((src, n) => (
                // eslint-disable-next-line @next/next/no-img-element -- small stored photos
                <li key={src}><a href={src}><img src={src} alt={`${p.name}, photo ${n + 1}`} loading="lazy" className="aspect-square w-full rounded-2xl object-cover" /></a></li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">{p.name}</h1>
          {p.brand && <p className="mt-1 text-neutral-600">{p.brand}</p>}
          <p className="mt-4 text-2xl font-semibold tabular-nums">{price(p.priceFils)}<span className="text-base font-normal text-neutral-600">{per(p.unit)}</span></p>
          <p className="text-sm text-neutral-600">{shop.trn ? "Including VAT" : "This shop charges no VAT"}</p>
          <p className="mt-1 text-sm text-neutral-600">Price confirmed {timeAgo(p.updatedAt)}{story.lowest != null && (p.priceFils <= story.lowest ? ", the lowest in 90 days" : `, lowest in 90 days ${price(story.lowest)}`)}{low.n > 1 && (p.priceFils <= (low.fils ?? 0) ? `. Lowest of ${low.n} shops` : `. From ${price(low.fils!)} in another shop`)}</p>
          <p className="mt-3 font-medium">{readyText(p)}</p>
          {!sold && (
            <ActionForm action={addToBasket} hidden={{ id }} buttons={[{ label: "Add to basket" }]} className="mt-5">
              <Field label={`How many (${p.unit})`} hint={p.minQty > 1 ? `From ${p.minQty}` : undefined}><Input name="quantity" type="number" min={p.minQty} step={wholeOnly(p.unit) ? 1 : "any"} max={p.stock ?? undefined} defaultValue={p.minQty} required className="w-32" /></Field>
            </ActionForm>
          )}
          {p.description && <p className="mt-6 text-pretty text-lg">{p.description}</p>}
          {p.spec && <p className="mt-3 text-neutral-600">{p.spec}</p>}
          {(p.w || p.d || p.h) && <dl className="mt-5 flex gap-8 border-y border-neutral-200 py-4">{([["Width", p.w], ["Depth", p.d], ["Height", p.h]] as const).map(([k, v]) => v && <div key={k}><dt className="text-sm text-neutral-600">{k}</dt><dd className="font-semibold tabular-nums">{v} mm</dd></div>)}</dl>}
          <Card className="mt-6 p-5 text-sm">
            <p className="flex flex-wrap items-center justify-between gap-2"><Link href={`/market/shops/${shop.slug}`} className="text-base font-semibold hover:underline">{shop.name}</Link><Stars stars={shop.stars} reviews={shop.reviews} /></p>
            <dl className="mt-3 space-y-1.5 [&_dt]:inline [&_dt]:text-neutral-600 [&_dd]:inline">
              <div><dt>Delivers to </dt><dd>{shop.areas.join(", ")}</dd></div>
              <div><dt>Delivery </dt><dd>{shop.deliveryFils ? price(shop.deliveryFils) : "free"}{!!shop.deliveryFils && shop.freeFromFils != null && `, free from ${price(shop.freeFromFils)}`}</dd></div>
              <div><dt>Payment </dt><dd>{shop.payBy.map((x) => PAY_LABEL[x].toLowerCase()).join(" or ")}</dd></div>
              {shop.minOrderFils > 0 && <div><dt>Smallest order </dt><dd>{price(shop.minOrderFils)}</dd></div>}
            </dl>
          </Card>
          {buyer && (
            <Card className="mt-4 p-5">
              <h2 className="font-semibold">Use it at {studio.name}</h2>
              {taken ? <p className="mt-2 text-sm">It is <Link href={`/catalogue/${taken}`} className="link">in your catalogue</Link>. Its cost and stock follow this shop.</p> : (
                <>
                  <p className="mb-3 mt-1 text-sm text-neutral-600">Put it in your catalogue to quote it and place it in 3D rooms. Its cost and stock follow this shop.</p>
                  <ActionForm action={takeProduct} hidden={{ id }} buttons={[{ label: "Add to our catalogue", variant: "secondary" }]}><Field label="Your addition on the cost, %"><Input name="markup" inputMode="numeric" defaultValue={40} className="w-28" /></Field></ActionForm>
                </>
              )}
            </Card>
          )}
        </div>
      </div>
      {more.rows.length > 1 && <section aria-labelledby="more" className="mt-14"><h2 id="more" className="mb-4 text-2xl font-semibold tracking-tight">More in {p.category}</h2><Products rows={more.rows.filter((r) => r.id !== id).slice(0, 4)} /></section>}
    </>
  );
}
