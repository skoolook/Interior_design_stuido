import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { runMarket } from "@/app/actions/market";
import { ORDER_LABEL, SHOP_LABEL, orderNo } from "@/lib/marketplace";
import { desk } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { timeAgo } from "@/lib/leads";
import { dayText, money, moneyShort } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { Stars } from "@/components/market/bits";
import { Card, Field, Input, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Marketplace desk", robots: { index: false } };

/** For whoever runs the marketplace: which shops may sell, what goes wrong, and what it earns. */
export default async function DeskPage() {
  const { operator } = await viewer();
  if (!operator) notFound();
  const d = await desk(operator);
  const waiting = d.shops.filter((s) => s.shop.status === "pending");
  const due = d.shops.reduce((s, x) => s + Math.max(0, x.dueFils), 0);
  return (
    <>
      <PageHeader title="Marketplace desk" description="Shops, orders and what the marketplace earns." />
      <dl className="mb-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {[["Delivered this month", moneyShort(d.sales)], ["Earned this month", moneyShort(d.commission)], ["Commission to collect", moneyShort(due)], ["Orders open", String(d.open)]].map(([t, v]) => <Card key={t} className="p-5"><dt className="text-sm text-neutral-600">{t}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd></Card>)}
      </dl>
      {waiting.length > 0 && <section aria-labelledby="waiting" className="mb-10"><h2 id="waiting" className="mb-3 text-xl font-semibold tracking-tight">Waiting for you</h2><ul className="grid gap-3 sm:grid-cols-2">{waiting.map((s) => <li key={s.shop.id}><Link href={`/market/desk/${s.shop.id}`} className="lift block rounded-3xl bg-white p-5 shadow-card"><span className="font-semibold">{s.shop.name}</span><span className="block text-sm text-neutral-600">Licence {s.shop.licenceNo}, until {dayText(s.shop.licenceExpiry)}. {s.listings} products ready.</span></Link></li>)}</ul></section>}
      {d.stuck.length > 0 && (
        <section aria-labelledby="stuck" className="mb-10">
          <h2 id="stuck" className="mb-3 text-xl font-semibold tracking-tight">Orders in trouble</h2>
          <Card className="p-0"><ul className="divide-y divide-neutral-200">{d.stuck.map((o) => <li key={o.id} className="px-5 py-4 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><span><strong>{orderNo(o.number)}</strong>, {o.shop}, {money(o.totalFils)}<span className="block text-red-700">{o.status === "placed" ? `No answer since ${timeAgo(o.createdAt)}` : `Promised for ${dayText(o.promisedOn)}, still ${ORDER_LABEL[o.status].toLowerCase()}`}</span></span><a href={`tel:${o.phone}`} className="link">Call the shop</a></div><details className="mt-2"><summary className="font-medium">Cancel it</summary><div className="mt-3 max-w-md"><ActionForm action={runMarket} hidden={{ id: o.id }} buttons={[{ label: "Cancel the order", intent: "cancelled", variant: "danger" }]}><Field label="Reason, for the buyer"><Input name="note" required maxLength={500} /></Field></ActionForm></div></details></li>)}</ul></Card>
        </section>
      )}
      <section aria-labelledby="all" className="mb-10">
        <h2 id="all" className="mb-3 text-xl font-semibold tracking-tight">Shops</h2>
        <Card className="overflow-x-auto p-0" tabIndex={0} role="region" aria-label="Shops">
          <table className="w-full min-w-[46rem] text-sm"><thead><tr className="border-b border-neutral-200 text-left text-neutral-600">{["Shop", "Status", "Rating"].map((h) => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}{["Products", "Orders", "Delivered", "Share", "To collect"].map((h) => <th key={h} className="px-3 py-3 text-right font-medium last:pr-5">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-neutral-200">{d.shops.map((s) => <tr key={s.shop.id} className="tabular-nums"><td className="px-5 py-3"><Link href={`/market/desk/${s.shop.id}`} className="font-medium hover:underline">{s.shop.name}</Link></td><td className="px-5 py-3">{SHOP_LABEL[s.shop.status]}</td><td className="whitespace-nowrap px-5 py-3"><Stars stars={s.stars} reviews={s.reviews} /></td><td className="px-3 text-right">{s.listings.toLocaleString("en-US")}</td><td className="px-3 text-right">{s.orders}</td><td className="whitespace-nowrap px-3 text-right">{moneyShort(s.sales)}</td><td className="px-3 text-right">{s.shop.commissionBp / 100}%</td><td className="whitespace-nowrap px-3 pr-5 text-right">{moneyShort(s.dueFils)}</td></tr>)}</tbody></table>
          {d.shops.length === 0 && <p className="p-8 text-neutral-600">No shop has applied yet. Send sellers to the “Sell here” page.</p>}
        </Card>
      </section>
      {d.reviews.length > 0 && <section aria-labelledby="reviews"><h2 id="reviews" className="mb-3 text-xl font-semibold tracking-tight">Latest reviews</h2><Card className="p-0"><ul className="divide-y divide-neutral-200">{d.reviews.map((r) => <li key={r.orderId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm"><span className="min-w-0"><Stars stars={r.stars} /> {r.shop}{r.body && <span className="block text-neutral-600">{r.body}</span>}</span><ActionForm action={runMarket} hidden={{ id: r.orderId }} buttons={[r.hidden ? { label: "Show", intent: "show", variant: "ghost" } : { label: "Hide", intent: "hide", variant: "ghost" }]} /></li>)}</ul></Card></section>}
    </>
  );
}
