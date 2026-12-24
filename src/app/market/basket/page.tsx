import type { Metadata } from "next";
import Link from "next/link";
import { changeBasket, checkout } from "@/app/actions/market";
import { AREAS, PAY_LABEL, wholeOnly } from "@/lib/marketplace";
import { basketView } from "@/lib/marketplace-service";
import { getBasket, viewer } from "@/lib/market-viewer";
import { Picture } from "@/app/(app)/catalogue/picture";
import { money } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { per, price } from "@/components/market/bits";
import { Alert, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";

export const metadata: Metadata = { title: "Basket", robots: { index: false } };

export default async function BasketPage() {
  const [{ side, user, studio }, basket] = await Promise.all([viewer(), getBasket()]);
  const { parts, gone, totalFils } = await basketView(side, basket.items);
  if (!parts.length)
    return <><PageHeader title="Basket" /><Card className="py-16 text-center"><p className="text-neutral-600">Your basket is empty.</p><Link href="/market" className="link mt-3 inline-block">Look around</Link></Card></>;
  const blocked = parts.some((p) => p.sum.shortFils || p.lines.some((l) => l.problem));
  const areas = AREAS.filter((a) => parts.every((p) => p.shop.areas.includes(a)));
  return (
    <>
      <PageHeader title="Basket" description={parts.length > 1 ? `${parts.length} shops, so ${parts.length} orders and ${parts.length} deliveries.` : undefined} />
      {gone > 0 && <div className="mb-4"><Alert kind="error">{gone === 1 ? "One product is" : `${gone} products are`} no longer sold and left out.</Alert></div>}
      <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="space-y-6">
          {parts.map(({ shop, lines, sum }) => (
            <Card key={shop.id} className="p-0">
              <h2 className="border-b border-neutral-200 px-5 py-4 font-semibold"><Link href={`/market/shops/${shop.slug}`} className="hover:underline">{shop.name}</Link></h2>
              <ul className="divide-y divide-neutral-200">
                {lines.map(({ l, quantity, problem }) => (
                  <li key={l.id} className="grid grid-cols-[4rem_1fr] items-start gap-4 p-5 sm:grid-cols-[5rem_1fr_auto]">
                    <span className="h-16 overflow-hidden sm:h-20 rounded-2xl bg-neutral-100"><Picture p={{ name: l.name, imageUrl: l.imageUrl, shape: l.shape, widthMm: l.widthMm, depthMm: l.depthMm, heightMm: l.heightMm }} className="h-16 sm:h-20" /></span>
                    <div className="min-w-0">
                      <Link href={`/market/p/${l.id}`} className="font-medium hover:underline">{l.name}</Link>
                      <p className="text-sm text-neutral-600">{price(l.priceFils)}{per(l.unit)}</p>
                      {problem && <p className="mt-1 text-sm text-red-700">{problem}</p>}
                      <ActionForm action={changeBasket} hidden={{ id: l.id }} buttons={[{ label: "Update", intent: "update", variant: "secondary" }, { label: "Remove", intent: "remove", variant: "ghost" }]} className="mt-3 flex flex-wrap items-center gap-2 space-y-0"><Input name="quantity" type="number" min={l.minQty} step={wholeOnly(l.unit) ? 1 : "any"} defaultValue={quantity} key={quantity} aria-label={`How many ${l.name}`} className="w-24" /></ActionForm>
                    </div>
                    <p className="col-start-2 font-semibold sm:col-start-auto tabular-nums">{money(Math.round(l.priceFils * quantity))}</p>
                  </li>
                ))}
              </ul>
              <div className="border-t border-neutral-200 px-5 py-4 text-sm">
                <p className="flex justify-between"><span>Delivery</span><span className="tabular-nums">{sum.deliveryFils ? money(sum.deliveryFils) : "Free"}</span></p>
                {sum.deliveryFils > 0 && shop.freeFromFils != null && <p className="text-neutral-600">Free if you add {money(shop.freeFromFils - sum.itemsFils)}</p>}
                {sum.shortFils > 0 && <p className="mt-1 text-red-700">This shop takes orders from {money(shop.minOrderFils)}. Add {money(sum.shortFils)}.</p>}
              </div>
            </Card>
          ))}
        </div>
        <Card className="lg:sticky lg:top-32">
          <h2 className="text-lg font-semibold tracking-tight">Order</h2>
          <p className="mt-2 flex items-baseline justify-between"><span>Total</span><strong className="text-2xl tabular-nums">{money(totalFils)}</strong></p>
          <p className="mb-5 text-sm text-neutral-600">Including {money(parts.reduce((s, p) => s + p.sum.vatFils, 0))} VAT. You pay each shop, not the marketplace.</p>
          {blocked ? <Alert kind="error">Put right what is marked in red, then order.</Alert> : !areas.length ? <Alert kind="error">These shops don&apos;t deliver to the same place. Order from them one at a time.</Alert> : (
            <ActionForm action={checkout} hidden={{ basketId: basket.id, total: String(totalFils) }} buttons={[{ label: side.sample ? "Place a practice order" : "Place the order" }]}>
              {side.sample && <p className="rounded-xl bg-amber-100 px-4 py-3 text-sm text-amber-950">This is practice. The name, phone and address you type are not kept.</p>}
              <Field label="Name"><Input name="name" autoComplete="name" required defaultValue={side.sample ? "Sample buyer" : [user?.name, studio?.name].filter(Boolean).join(", ")} /></Field>
              <Field label="Phone" hint="The shop calls you on this number"><Input name="phone" type="tel" autoComplete="tel" required defaultValue={side.sample ? "+971 50 000 0000" : ""} /></Field>
              <Field label="Email (optional)"><Input name="email" type="email" autoComplete="email" /></Field>
              <Field label="Deliver to"><Select name="area" required>{areas.map((a) => <option key={a}>{a}</option>)}</Select></Field>
              <Field label="Address"><Textarea name="address" rows={2} required autoComplete="street-address" defaultValue={side.sample ? "Sample address" : ""} /></Field>
              {parts.map(({ shop }) => <Field key={shop.id} label={parts.length > 1 ? `Pay ${shop.name} by` : "Pay by"}><Select name={`pay:${shop.id}`}>{shop.payBy.map((x) => <option key={x} value={x}>{PAY_LABEL[x]}</option>)}</Select></Field>)}
              <details><summary className="text-sm font-medium">Company VAT number or a note</summary><div className="mt-3 space-y-4"><Field label="VAT number (TRN)"><Input name="trn" inputMode="numeric" /></Field><Field label="Note for the shop"><Textarea name="note" rows={2} maxLength={1000} /></Field></div></details>
            </ActionForm>
          )}
        </Card>
      </div>
    </>
  );
}
