import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { answerReview } from "@/app/actions/market";
import { orderNo } from "@/lib/marketplace";
import { shopReviews, statement } from "@/lib/marketplace-service";
import { viewer } from "@/lib/market-viewer";
import { timeAgo } from "@/lib/leads";
import { money } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { Stars } from "@/components/market/bits";
import { Card, Field, Input } from "@/components/ui";

export const metadata: Metadata = { title: "Sales and commission" };
const monthText = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

export default async function ShopMoney() {
  const { shop } = await viewer();
  if (!shop) redirect("/sell");
  const [s, reviews] = await Promise.all([statement(shop.id), shopReviews(shop.id)]);
  return (
    <>
      <dl className="mb-8 grid gap-4 sm:grid-cols-3">
        {[["You owe the marketplace", money(Math.max(0, s.dueFils)), s.dueFils < 0 ? `You have ${money(-s.dueFils)} in credit` : `${shop.commissionBp / 100}% of delivered goods, before VAT`], ["Buyers owe you", money(s.unpaid), "Delivered, not marked as paid"], ["Commission paid so far", money(s.paid), "All time"]].map(([t, v, d]) => <Card key={t} className="p-5"><dt className="text-sm text-neutral-600">{t}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{v}</dd><dd className="mt-1 text-sm text-neutral-600">{d}</dd></Card>)}
      </dl>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <h2 className="mb-4 text-lg font-semibold">By month</h2>
          {s.months.length === 0 ? <p className="text-neutral-600">Your first delivered order shows here.</p> : (
            <table className="w-full text-sm"><thead><tr className="text-left text-neutral-600"><th className="pb-2 font-medium">Month</th><th className="pb-2 text-right font-medium">Orders</th><th className="pb-2 text-right font-medium">Sales</th><th className="pb-2 text-right font-medium">Commission</th></tr></thead><tbody className="divide-y divide-neutral-200">{s.months.map((m) => <tr key={m.month} className="tabular-nums"><td className="py-2.5">{monthText(m.month)}</td><td className="text-right">{m.orders}</td><td className="text-right">{money(m.salesFils)}</td><td className="text-right">{money(m.commissionFils)}</td></tr>)}</tbody></table>
          )}
          {s.payments.length > 0 && <><h3 className="mb-2 mt-6 font-semibold">Paid to the marketplace</h3><ul className="divide-y divide-neutral-200 text-sm">{s.payments.map((p) => <li key={p.id} className="flex justify-between py-2"><span>{timeAgo(p.at)}{p.note && `, ${p.note}`}</span><span className="tabular-nums">{money(p.amountFils)}</span></li>)}</ul></>}
        </Card>
        <Card>
          <h2 className="mb-4 flex flex-wrap items-center justify-between gap-2 text-lg font-semibold">Reviews <Stars stars={s.stars} reviews={s.reviews} /></h2>
          {reviews.length === 0 ? <p className="text-neutral-600">Buyers can review an order once it is delivered.</p> : (
            <ul className="divide-y divide-neutral-200">{reviews.map((r) => <li key={r.orderId} className="py-4 first:pt-0"><p className="flex justify-between gap-2 text-sm"><Stars stars={r.stars} /><span className="text-neutral-600">{orderNo(r.number)}, {timeAgo(r.at)}</span></p>{r.body && <p className="mt-2">{r.body}</p>}<details className="mt-2 text-sm"><summary className="font-medium">{r.reply ? "Your answer" : "Answer"}</summary><div className="mt-3"><ActionForm action={answerReview} hidden={{ id: r.orderId }} buttons={[{ label: "Save", variant: "secondary" }]}><Field label="Everyone can read it"><Input name="reply" maxLength={1000} defaultValue={r.reply ?? ""} /></Field></ActionForm></div></details></li>)}</ul>
          )}
        </Card>
      </div>
    </>
  );
}
