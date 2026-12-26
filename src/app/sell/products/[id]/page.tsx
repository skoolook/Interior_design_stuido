import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { productPhoto } from "@/app/actions/market";
import { shopListing } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { ActionForm } from "@/components/action-form";
import { Alert, Card } from "@/components/ui";
import { PhotoForm, ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Product" };

export default async function ShopProduct({ params, searchParams }: PageProps<"/sell/products/[id]">) {
  const [{ shop }, { id }, find] = await Promise.all([viewer(), params, searchParams]);
  if (!shop) redirect("/sell");
  const l = id === "new" ? null : await shopListing(shop.id, id);
  if (!l && id !== "new") notFound();
  return (
    <>
      <Link href="/sell/products" className="text-sm text-neutral-600 hover:text-neutral-900">← Products</Link>
      <h2 className="mb-6 mt-3 text-2xl font-semibold tracking-tight">{l?.name ?? "Add a product"}</h2>
      {find.new && <div className="mb-6"><Alert kind="ok">Added. Buyers see it {shop.status === "live" ? "now" : "once your shop is open"}.</Alert></div>}
      {l?.status === "blocked" && <div className="mb-6"><Alert kind="error">The marketplace stopped this product{l.statusNote && `: ${l.statusNote}`}</Alert></div>}
      <div className="grid items-start gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card><ProductForm key={l?.updatedAt.toISOString()} l={l ?? undefined} vat={!!shop.trn} /></Card>
        {l && (
          <Card>
            <h3 className="mb-4 font-semibold">Photos</h3>
            {l.photos.length > 0 && <ul className="mb-4 grid grid-cols-2 gap-3">{l.photos.map((p, n) => (
              // eslint-disable-next-line @next/next/no-img-element -- small stored photos
              <li key={p.id}><img src={`/market/photo/${p.id}`} alt={`Photo ${n + 1}`} className="aspect-square w-full rounded-2xl object-cover" /><ActionForm action={productPhoto} hidden={{ id: l.id, photoId: p.id }} buttons={[{ label: "Remove", variant: "ghost" }]} className="mt-1" /></li>
            ))}</ul>}
            {shop.sample ? <p className="text-sm text-neutral-600">Photos are switched off in the shared demo. Without one, buyers see a drawing made from the sizes.</p> : <PhotoForm id={l.id} />}
          </Card>
        )}
      </div>
    </>
  );
}
