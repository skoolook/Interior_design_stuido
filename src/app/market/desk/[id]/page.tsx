import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { runMarket } from "@/app/actions/market";
import { ORDER_LABEL, PAY_LABEL, SHOP_LABEL, orderNo } from "@/lib/marketplace";
import { operatorShop } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { timeAgo } from "@/lib/leads";
import { dayText, money } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { price, StatusPill } from "@/components/market/bits";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";

export const metadata: Metadata = { title: "Shop", robots: { index: false } };

export default async function DeskShop({ params, searchParams }: PageProps<"/market/desk/[id]">) {
  const [{ operator }, { id }, raw] = await Promise.all([viewer(), params, searchParams]);
  if (!operator) notFound();
  const q = typeof raw.q === "string" ? raw.q.slice(0, 100) : "";
  const page = Math.max(1, Number(raw.page) || 1);
  const row = await operatorShop(operator, id, page, q);
  if (!row) notFound();
  const { shop, list, money: m, orders } = row;
  return (
    <>
      <Link href="/market/desk" className="text-sm text-neutral-600 hover:text-neutral-900">← Marketplace desk</Link>
      <h1 className="mb-1 mt-3 text-3xl font-semibold tracking-tight">{shop.name}</h1>
      <p className="mb-6 text-neutral-600">{SHOP_LABEL[shop.status]}{shop.statusNote && `. ${shop.statusNote}`}</p>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-lg font-semibold">What they told us</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm [&_dt]:text-neutral-600">
            {[["Licence", `${shop.licenceNo}, until ${dayText(shop.licenceExpiry)}`], ["VAT number", shop.trn ?? "Not registered"], ["Contact", `${shop.contactName}, ${shop.phone}, ${shop.email}`], ["Delivers to", shop.areas.join(", ")], ["Paid by", shop.payBy.map((x) => PAY_LABEL[x]).join(", ")], ["About", shop.about ?? "Nothing written"]].map(([k, v]) => <div key={k} className="contents"><dt>{k}</dt><dd className="break-words">{v}</dd></div>)}
          </dl>
          <p className="mt-4 text-sm text-neutral-600">Check the licence and VAT number with the authority that issued them. The app can&apos;t do that for you.</p>
        </Card>
        <Card>
          <h2 className="mb-4 text-lg font-semibold">Your decision</h2>
          <ActionForm action={runMarket} hidden={{ id: shop.id }} buttons={[{ label: shop.status === "live" ? "Save" : "Open the shop", intent: "live" }, ...(shop.status === "live" ? [{ label: "Pause", intent: "paused", variant: "secondary" as const }] : []), ...(shop.status !== "closed" ? [{ label: shop.status === "pending" ? "Refuse" : "Close", intent: "closed", variant: "danger" as const }] : [])]}>
            <Field label="Commission, % of goods before VAT" hint="Counts for new orders only"><Input name="commission" inputMode="decimal" required defaultValue={shop.commissionBp / 100} className="w-28" /></Field>
            <Field label="Reason, for the shop" hint="Needed to pause, close or refuse"><Textarea name="note" rows={2} maxLength={500} /></Field>
          </ActionForm>
        </Card>
        <Card>
          <h2 className="text-lg font-semibold">Commission to collect: {money(m.dueFils)}</h2>
          <p className="mb-4 text-sm text-neutral-600">Earned {money(m.earned)}, received {money(m.paid)}.</p>
          <ActionForm action={runMarket} hidden={{ id: shop.id }} buttons={[{ label: "Record the payment", intent: "payment", variant: "secondary" }]} resetOnOk><div className="grid gap-4 sm:grid-cols-2"><Field label="Received, AED"><Input name="amount" inputMode="decimal" required /></Field><Field label="Note"><Input name="note" maxLength={200} placeholder="Bank reference" /></Field></div></ActionForm>
        </Card>
        <Card>
          <h2 className="mb-3 text-lg font-semibold">Latest orders</h2>
          {orders.length === 0 ? <p className="text-neutral-600">No orders yet.</p> : <ul className="divide-y divide-neutral-200 text-sm">{orders.map((o) => <li key={o.id} className="py-2.5"><div className="flex items-center justify-between gap-3"><span>{orderNo(o.number)}, {timeAgo(o.createdAt)}<span className="block text-neutral-600">{money(o.totalFils)}, commission {money(o.commissionFils)}</span></span><StatusPill status={o.status} label={ORDER_LABEL[o.status]} /></div>{o.status === "delivered" && <details><summary className="text-sm font-medium">Returned by the buyer</summary><div className="mt-3"><ActionForm action={runMarket} hidden={{ id: o.id }} buttons={[{ label: "Take back the commission", intent: "returned", variant: "secondary" }]}><Field label="Reason"><Input name="note" required maxLength={500} /></Field></ActionForm></div></details>}</li>)}</ul>}
        </Card>
      </div>
      <section aria-labelledby="products" className="mt-8">
        <h2 id="products" className="mb-3 text-xl font-semibold tracking-tight">Products ({list.counts.n.toLocaleString("en-US")})</h2>
        <form role="search" className="mb-3 flex max-w-md gap-2"><Input name="q" type="search" defaultValue={q} aria-label="Search this shop's products" /><Button variant="secondary">Search</Button></form>
        <Card className="p-0"><ul className="divide-y divide-neutral-200 text-sm">{list.rows.map((l) => <li key={l.id} className="px-5 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><span><span className="font-medium">{l.name}</span><span className="block text-neutral-600">{l.code}, {l.category}, {price(l.priceFils)}{l.statusNote && l.status === "blocked" && `. Stopped: ${l.statusNote}`}</span></span>{l.status === "blocked" && <ActionForm action={runMarket} hidden={{ id: l.id }} buttons={[{ label: "Allow again", intent: "unblock", variant: "secondary" }]} />}</div>{l.status !== "blocked" && <details className="mt-1"><summary>Stop selling it</summary><div className="mt-3 max-w-md"><ActionForm action={runMarket} hidden={{ id: l.id }} buttons={[{ label: "Stop it", intent: "block", variant: "danger" }]}><Field label="Reason, for the shop"><Input name="note" required maxLength={500} /></Field></ActionForm></div></details>}</li>)}</ul></Card>
        {list.pages > 1 && <nav aria-label="Pages" className="mt-4 flex justify-between text-sm">{page > 1 ? <Link href={`?${new URLSearchParams({ q, page: String(page - 1) })}`} className="link">Previous</Link> : <span />}{page < list.pages && <Link href={`?${new URLSearchParams({ q, page: String(page + 1) })}`} className="link">Next</Link>}</nav>}
      </section>
    </>
  );
}
