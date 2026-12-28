import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { priceRecord } from "@/lib/bargain-service";
import { TRADE_LABEL, dayText, moneyShort, plural } from "@/lib/procurement";
import { getStudioSettings } from "@/lib/lead-data";
import { weightsFrom } from "@/lib/vendor-rating";
import { vendorStory } from "@/lib/vendor-rating-service";
import { getSupplier, listOrders, procurementContext } from "@/lib/procurement-data";
import { Alert, Card, PageHeader } from "@/components/ui";
import { Empty, OrdersTable, Section, Stat } from "../../parts";
import { supplierSide } from "@/lib/supplier-link";
import { peopleWithRecord } from "@/lib/supply-service";
import { People } from "./people";
import { LiveSide } from "./live-side";
import { RatingCard } from "../rating";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Supplier" };

export default async function SupplierPage({ params }: PageProps<"/procurement/suppliers/[id]">) {
  const { studioId, manage, approve } = await procurementContext("view_costs");
  const s = await getSupplier(studioId, (await params).id);
  if (!s) notFound();
  const [orders, side, prices, people, story, settings] = await Promise.all([listOrders(studioId, { supplierId: s.id }), supplierSide(studioId, s.id), priceRecord(studioId), peopleWithRecord(studioId, s.id), vendorStory(studioId, s.id), getStudioSettings(studioId)]);
  const p = prices.get(s.id);
  return (
    <>
      <Link href="/procurement/suppliers" className="text-sm text-neutral-600 hover:text-neutral-900">← Suppliers</Link>
      <div className="mt-2" />
      <PageHeader title={s.name} description={s.trades.map((t) => TRADE_LABEL[t]).join(", ")} />
      {s.licenceExpired && (
        <div className="mb-6">
          <Alert kind="error">Trade licence expired on {dayText(s.licenceExpiry)}. Ask for the renewed copy; orders need approval until then.</Alert>
        </div>
      )}
      <RatingCard id={s.id} rating={s.rating} weights={weightsFrom(settings.vendorWeights)} story={story!} why={s.preferWhy} by={s.preferBy} decide={approve} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Ordered from them" value={moneyShort(s.spendFils)} hint={plural(s.orders, "order")} />
        <Stat label="Lowers prices when asked" value={p?.asked ? `${p.lowered} of ${p.asked}` : "—"} hint={p?.cutPct ? `By ${p.cutPct}% on average` : "You haven't asked yet"} />
        <Stat label="Saved by asking" value={p?.savedFils ? moneyShort(p.savedFils) : "—"} hint="On their quotes, before you chose" />
      </div>
      <People supplierId={s.id} main={{ name: s.contactName, phone: s.phone }} rows={people} edit={manage} />
      <LiveSide s={s} side={side} edit={manage} />
      <Section title="Orders">
        {orders.length ? <OrdersTable orders={orders} costs /> : <Empty>No orders yet.</Empty>}
      </Section>
      {manage && <Card><h2 className="mb-4 font-semibold">Details</h2><SupplierForm supplier={s} /></Card>}
    </>
  );
}
