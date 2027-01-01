import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createRoom } from "@/app/actions/rooms";
import { requirePermission } from "@/lib/auth";
import { FITS } from "@/lib/materials";
import { moneyShort } from "@/lib/procurement";
import { browseProducts, productPhotos, sellingMaterials } from "@/lib/room-service";
import { NOT_PLACED, SHAPES } from "@/lib/shapes";
import { designLeads } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { ProductView } from "@/components/room/product-view";
import { Card, Field, Select } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../../leads/badges";
import { Picture } from "../../../catalogue/picture";

export const metadata: Metadata = { title: "Product" };

/** Safe to turn towards the customer: no costs, codes or suppliers. */
export default async function ShowProduct({ params }: PageProps<"/experience/products/[id]">) {
  const ctx = await requirePermission("view_catalogue");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [{ rows: [p] }, photos, mats, leads] = await Promise.all([browseProducts(ctx.studio.id, { id }), productPhotos(id), sellingMaterials(ctx.studio.id), designLeads(ctx)]);
  if (!p) notFound();
  const takes = SHAPES[p.shape]?.takes;
  const finishes = takes ? mats.filter((m) => (FITS[takes] as string[]).includes(m.kind) && m.status !== "unavailable") : [];
  const others = (await browseProducts(ctx.studio.id, { category: p.category ?? undefined })).rows.filter((o) => o.id !== p.id).slice(0, 4);
  const speaks = await tongue(), { t, around, unit, back } = speaks;
  return (
    <div {...around}>
      <Link href={p.category ? `/experience?${new URLSearchParams({ category: p.category })}` : "/experience"} className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t(p.category ?? "Experience centre")}</Link>
      <div className="mt-4 grid gap-8 lg:grid-cols-[1.25fr_1fr]">
        <div>
          {NOT_PLACED.has(p.shape) ? <div className="h-72 overflow-hidden rounded-3xl sm:h-[30rem]"><Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-full" /></div> : <ProductView
            p={{ id: p.id, name: p.name, shape: p.shape, w: p.w, d: p.d, h: p.h }}
            finishes={finishes}
            legs={mats.filter((m) => (FITS.legs as string[]).includes(m.kind) && m.status !== "unavailable")}
            priceFils={p.priceFils}
            fallback={<Picture p={{ name: p.name, imageUrl: p.image, shape: p.shape, widthMm: p.w, depthMm: p.d, heightMm: p.h }} className="h-full" />}
          />}
          {photos.length > 0 && (
            <ul className="mt-3 grid grid-cols-4 gap-3">
              {photos.map((f, n) => (
                // eslint-disable-next-line @next/next/no-img-element -- small stored photos
                <li key={f.id}><a href={`/photo/${f.id}`}><img src={`/photo/${f.id}`} alt={t("{a}, photo {n}", { a: p.name, n: n + 1 })} className="aspect-square w-full rounded-2xl object-cover" /></a></li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h1 className="text-balance text-4xl font-semibold tracking-tight"><bdi>{p.name}</bdi></h1>
          <p className="mt-3 flex flex-wrap items-center gap-3 text-2xl font-semibold tabular-nums">{moneyShort(p.priceFils)} {p.inStock ? <Tag>{t("In stock")}</Tag> : <Tag tone="outline">{p.days ? t("{n} days to order", { n: p.days }) : t("Delivery time on request")}</Tag>}</p>
          <p className="text-sm text-neutral-600">{p.unit === "pcs" ? t("per piece") : t("per {unit}", { unit: unit(p.unit) })} · {t("before VAT")}</p>
          {p.description && <p className="mt-5 text-lg text-pretty" dir="auto">{p.description}</p>}
          {p.spec && <p className="mt-3 text-neutral-600" dir="auto">{p.spec}</p>}
          <dl className="mt-5 flex gap-8 border-y border-neutral-200 py-4">{([["Width", p.w], ["Depth", p.d], ["Height", p.h]] as const).map(([k, v]) => <div key={k}><dt className="text-sm text-neutral-600">{t(k)}</dt><dd className="font-semibold tabular-nums">{v} {t("mm")}</dd></div>)}</dl>
          {!NOT_PLACED.has(p.shape) && <Card className="mt-6 p-5">
            <h2 className="mb-3 text-lg font-semibold tracking-tight">{t("See it in a room")}</h2>
            <ActionForm id="in-room" action={createRoom} hidden={{ scene: "empty", productId: p.id, name: p.name.slice(0, 120) }} buttons={[{ label: "Put it in a room" }]}>
              <Field label={t("Client")}><Select name="leadId"><option value="">{t("No client yet, just showing")}</option>{leads.map((l) => <option key={l.id} value={l.id}>{l.client}: {l.title}</option>)}</Select></Field>
            </ActionForm>
          </Card>}
        </div>
      </div>
      {others.length > 0 && (
        <section aria-labelledby="more" className="mt-12">
          <h2 id="more" className="mb-4 text-2xl font-semibold tracking-tight">{t("More like this")}</h2>
          <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {others.map((o) => <li key={o.id}><Link href={`/experience/products/${o.id}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card"><Picture p={{ name: o.name, imageUrl: o.image, shape: o.shape, widthMm: o.w, depthMm: o.d, heightMm: o.h }} className="h-32" /><span className="block p-4 text-sm"><span className="block font-medium"><bdi>{o.name}</bdi></span><span className="tabular-nums text-neutral-600">{moneyShort(o.priceFils)}</span></span></Link></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
