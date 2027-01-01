import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { buyerOrder } from "@/app/actions/market";
import { ORDER_LABEL, PAY_LABEL, isOpen, orderNo, type OrderStatus } from "@/lib/marketplace";
import { ordersByToken } from "@/lib/marketplace-service";
import { dayText } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { KeepFresh } from "@/components/keep-fresh";
import { StatusPill } from "@/components/market/bits";
import { OrderLines, OrderTalk } from "@/components/market/order-parts";
import { Alert, Card, Field, Input, PageHeader, Textarea, cx } from "@/components/ui";

export const metadata: Metadata = { title: "Your order", robots: { index: false, follow: false } };
const STEPS: OrderStatus[] = ["placed", "accepted", "on_the_way", "delivered"];
const STEP_LABEL = ["Ordered", "Accepted", "On the way", "Delivered"];

/** The buyer's private page for one basket. No account is needed to follow, ask, cancel or review. */
export default async function OrderPage({ params, searchParams }: PageProps<"/market/orders/[token]">) {
  const [{ token }, find] = await Promise.all([params, searchParams]);
  const orders = await ordersByToken(token);
  if (!orders.length) notFound();
  return (
    <>
      <KeepFresh />
      <PageHeader title={find.new ? "Thank you" : "Your order"} description={find.new ? "The shop has your order and will confirm the delivery day here." : undefined} actions={<CopyLink path={`/market/orders/${token}`} label="Copy this page's link" />} />
      {find.new && <div className="mb-6"><Alert kind="ok">Keep this page&apos;s link. It is the way back to your order, and anyone who has it can see the order too.</Alert></div>}
      <div className="space-y-6">
        {orders.map((o) => {
          const at = STEPS.indexOf(o.status);
          return (
            <Card key={o.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-xl font-semibold tracking-tight">{o.shop.name}</h2><p className="text-sm text-neutral-600">{orderNo(o.number)}{o.promisedOn && isOpen(o.status) && `, delivery on ${dayText(o.promisedOn)}`}</p></div>
                <StatusPill status={o.status} label={ORDER_LABEL[o.status]} />
              </div>
              {at >= 0 ? <ol className="my-6 grid grid-cols-4 gap-2 text-xs sm:text-sm">{STEP_LABEL.map((s, n) => <li key={s} aria-current={n === at ? "step" : undefined} className={n <= at ? "font-medium" : "text-neutral-600"}><span aria-hidden className={cx("mb-2 block h-1.5 rounded-full", n <= at ? "bg-neutral-900" : "bg-neutral-200")} />{s}</li>)}</ol> : o.statusNote && <p className="my-4">{o.statusNote}</p>}
              <div className="grid gap-8 lg:grid-cols-2">
                <div>
                  <OrderLines {...o} />
                  <dl className="mt-4 space-y-1 text-sm [&_dt]:inline [&_dt]:text-neutral-600 [&_dd]:inline">
                    <div><dt>Goes to </dt><dd>{o.buyerName}, {o.address}, {o.area}</dd></div>
                    <div><dt>Payment </dt><dd>{PAY_LABEL[o.payBy]}{o.paidAt && ", received"}</dd></div>
                    {o.payBy === "transfer" && !o.paidAt && (o.status === "accepted" || o.status === "on_the_way") && <div><dt>Transfer to </dt><dd className="whitespace-pre-wrap">{o.shop.bankDetails}. Write {orderNo(o.number)} on it.</dd></div>}
                    <div><dt>Shop&apos;s phone </dt><dd><a href={`tel:${o.shop.phone}`} className="link">{o.shop.phone}</a></dd></div>
                    <div><dt>Sold by </dt><dd>{o.shop.name}, licence {o.shop.licenceNo}{o.shop.trn && `, TRN ${o.shop.trn}`}</dd></div>
                    {o.shop.returnsNote && <div><dt>Returns </dt><dd>{o.shop.returnsNote}</dd></div>}
                  </dl>
                  {o.status === "placed" && <ActionForm action={buyerOrder} hidden={{ token, id: o.id }} buttons={[{ label: "Cancel this order", intent: "cancel", variant: "danger", confirm: "Cancel this order?" }]} className="mt-4" />}
                </div>
                <div>
                  <h3 className="mb-3 font-semibold">With the shop</h3>
                  <OrderTalk events={o.events} me="buyer" />
                  <ActionForm action={buyerOrder} hidden={{ token, id: o.id }} buttons={[{ label: "Send", intent: "message", variant: "secondary" }]} resetOnOk className="mt-4"><Field label="Message to the shop"><Input name="body" required maxLength={1000} /></Field></ActionForm>
                  {o.status === "delivered" && (
                    <ActionForm action={buyerOrder} hidden={{ token, id: o.id }} buttons={[{ label: o.review ? "Change the review" : "Send the review", intent: "review" }]} className="mt-6 border-t border-neutral-200 pt-5">
                      <fieldset><legend className="mb-2 font-semibold">How was it?</legend><div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="press cursor-pointer rounded-full border border-neutral-300 px-3.5 py-2 text-sm font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:outline-2"><input type="radio" name="stars" value={n} defaultChecked={o.review?.stars === n} className="sr-only" />{n} <span aria-hidden>★</span><span className="sr-only">of 5 stars</span></label>)}</div></fieldset>
                      <Field label="In your words (optional)"><Textarea name="body" rows={2} maxLength={1000} defaultValue={o.review?.body ?? ""} /></Field>
                      {o.review?.reply && <p className="text-sm text-neutral-600">{o.shop.name}: {o.review.reply}</p>}
                      {o.shop.sample && <p className="text-xs text-neutral-600">Practice reviews are not shown in the shop.</p>}
                    </ActionForm>
                  )}
                </div>
              </div>
            </Card>
          );
        })}
      </div>
      <p className="mt-8 text-sm"><Link href="/market" className="link">Back to the marketplace</Link></p>
    </>
  );
}
