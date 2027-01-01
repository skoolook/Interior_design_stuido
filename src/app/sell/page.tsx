import Link from "next/link";
import { redirect } from "next/navigation";
import { byToken } from "@/lib/supplier-link";
import { shopOrder } from "@/app/actions/market";
import { ORDER_LABEL, PAY_LABEL, isOpen, orderNo } from "@/lib/marketplace";
import { ORDER_VIEWS, shopOrders } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { timeAgo } from "@/lib/leads";
import { addDays, dayText, today } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { KeepFresh } from "@/components/keep-fresh";
import { StatusPill } from "@/components/market/bits";
import { OrderLines, OrderTalk } from "@/components/market/order-parts";
import { Card, Field, Input, cx } from "@/components/ui";
import { ShopForm } from "./shop-form";

export default async function SellPage({ searchParams }: PageProps<"/sell">) {
  const [{ shop, user }, raw] = await Promise.all([viewer(), searchParams]);
  const from = typeof raw.from === "string" ? raw.from.slice(0, 100) : "", known = from ? await byToken(from) : null;
  if (shop && known) redirect(`/sell/products?from=${from}`);
  if (!shop)
    return (
      <div className="mx-auto max-w-3xl">
        <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">Open your shop</h1>
        <p className="mt-4 max-w-xl text-lg text-neutral-600">Sell to studios, builders and homes across the GCC. Opening is free. You keep your own prices, and buyers pay you directly.</p>
        <ol className="my-8 grid gap-4 sm:grid-cols-3">{[["Tell us who you are", "Your trade licence, where you deliver and how you are paid."], ["Send your products", "One by one, or your whole price list as a file."], ["Take orders", "Accept, deliver and get paid. Your stock counts itself down."]].map(([t, d], n) => <li key={t} className="rounded-3xl bg-white p-6 shadow-card"><span className="text-sm text-neutral-600">{n + 1}</span><p className="mt-1 font-semibold">{t}</p><p className="mt-1 text-sm text-neutral-600">{d}</p></li>)}</ol>
        {!user && <p className="mb-4 text-sm">Do you have an account already? <Link href={`/login?next=${encodeURIComponent(known ? `/sell?from=${from}` : "/sell")}`} className="link">Sign in first</Link></p>}
        {known && <p role="status" className="mb-4 rounded-2xl bg-white px-5 py-4 text-sm shadow-card">Your products at {known.studio.name} come along. Nothing is shown before you set your public prices.</p>}
        <Card><ShopForm account={!user} from={known ? from : undefined} start={known ? { name: known.supplier.name, contactName: known.supplier.contactName ?? "", phone: known.supplier.phone ?? "", email: known.supplier.email ?? "", licenceNo: known.supplier.licenceNo ?? "", licenceExpiry: known.supplier.licenceExpiry ?? "", trn: known.supplier.trn } : undefined} /></Card>
      </div>
    );
  const view = (typeof raw.view === "string" && raw.view in ORDER_VIEWS ? raw.view : "open") as keyof typeof ORDER_VIEWS;
  const page = Math.max(1, Number(raw.page) || 1);
  const { rows, more } = await shopOrders(shop.id, view, page);
  const now = today();
  return (
    <>
      <KeepFresh />
      <nav aria-label="Which orders" className="mb-5 flex gap-2 text-sm font-medium">{Object.entries(ORDER_VIEWS).map(([k, label]) => <Link key={k} href={`/sell?view=${k}`} aria-current={k === view || undefined} className={cx("press rounded-full px-3.5 py-1.5", k === view ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300")}>{label}</Link>)}</nav>
      {rows.length === 0 && <Card className="py-14 text-center text-neutral-600">{view === "open" ? "No orders to do. New ones show here by themselves." : "Nothing here yet."}</Card>}
      <ul className="space-y-4">
        {rows.map((o) => {
          const late = isOpen(o.status) && !!o.promisedOn && o.promisedOn < now;
          const act = { action: shopOrder, hidden: { id: o.id } };
          return (
            <li key={o.id}>
              <Card>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div><h2 className="text-lg font-semibold">{orderNo(o.number)}, {o.buyerName}</h2><p className="text-sm text-neutral-600">{timeAgo(o.createdAt)}, {o.area}{o.promisedOn && isOpen(o.status) && <span className={late ? "font-medium text-red-700" : ""}>, promised for {dayText(o.promisedOn)}</span>}</p></div>
                  <StatusPill status={o.status} label={o.status === "placed" ? "New" : ORDER_LABEL[o.status]} />
                </div>
                <div className="grid gap-8 lg:grid-cols-2">
                  <div>
                    <OrderLines {...o} />
                    <dl className="mt-4 space-y-1 text-sm [&_dt]:inline [&_dt]:text-neutral-600 [&_dd]:inline">
                      <div><dt>Deliver to </dt><dd>{o.address}, {o.area}</dd></div>
                      <div><dt>Phone </dt><dd><a href={`tel:${o.buyerPhone}`} className="link">{o.buyerPhone}</a>{o.buyerEmail && `, ${o.buyerEmail}`}</dd></div>
                      {o.buyerTrn && <div><dt>Their VAT number </dt><dd>{o.buyerTrn}</dd></div>}
                      <div><dt>Payment </dt><dd>{PAY_LABEL[o.payBy]}{o.paidAt && ", received"}</dd></div>
                      {o.note && <div><dt>Note </dt><dd>{o.note}</dd></div>}
                      {o.statusNote && <div><dt>Reason </dt><dd>{o.statusNote}</dd></div>}
                    </dl>
                  </div>
                  <div className="space-y-5">
                    {o.status === "placed" && (
                      <>
                        <ActionForm {...act} buttons={[{ label: "Accept", intent: "accepted" }]}><Field label="You deliver on"><Input name="promisedOn" type="date" min={now} defaultValue={addDays(now, 3)} required className="max-w-48" /></Field></ActionForm>
                        <details><summary className="text-sm font-medium">Decline</summary><div className="mt-3"><ActionForm {...act} buttons={[{ label: "Decline the order", intent: "declined", variant: "danger" }]}><Field label="Reason, for the buyer"><Input name="reason" required maxLength={500} /></Field></ActionForm></div></details>
                      </>
                    )}
                    {(o.status === "accepted" || o.status === "on_the_way") && (
                      <>
                        <ActionForm {...act} buttons={[...(o.status === "accepted" ? [{ label: "On the way", intent: "on_the_way" }] : []), { label: "Delivered", intent: "delivered" }]} />
                        <details><summary className="text-sm font-medium">Can&apos;t deliver</summary><div className="mt-3"><ActionForm {...act} buttons={[{ label: "Cancel the order", intent: "cancelled", variant: "danger" }]}><Field label="Reason, for the buyer"><Input name="reason" required maxLength={500} /></Field></ActionForm></div></details>
                      </>
                    )}
                    {(isOpen(o.status) || o.status === "delivered") && o.status !== "placed" && <ActionForm {...act} buttons={[o.paidAt ? { label: "Not paid after all", intent: "unpaid", variant: "ghost" } : { label: "Payment received", intent: "paid", variant: "secondary" }]} />}
                    <div>
                      <h3 className="mb-3 font-semibold">With the buyer</h3>
                      <OrderTalk events={o.events} me="shop" />
                      <ActionForm {...act} buttons={[{ label: "Send", intent: "message", variant: "secondary" }]} resetOnOk className="mt-3"><Field label="Message to the buyer"><Input name="body" required maxLength={1000} /></Field></ActionForm>
                    </div>
                  </div>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {(page > 1 || more) && <nav aria-label="Pages" className="mt-6 flex justify-between text-sm font-medium">{page > 1 ? <Link href={`/sell?view=${view}&page=${page - 1}`} className="link">Previous</Link> : <span />}{more && <Link href={`/sell?view=${view}&page=${page + 1}`} className="link">Next</Link>}</nav>}
    </>
  );
}
