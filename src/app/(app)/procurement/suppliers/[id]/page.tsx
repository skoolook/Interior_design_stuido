import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { gradeOf } from "@/lib/bargain";
import { priceRecord } from "@/lib/bargain-service";
import { TRADE_LABEL, dayText, moneyShort, plural } from "@/lib/procurement";
import { getSupplier, listOrders, procurementContext } from "@/lib/procurement-data";
import { Alert, Card, PageHeader } from "@/components/ui";
import { Empty, OrdersTable, Section, Stat } from "../../parts";
import { supplierSide } from "@/lib/supplier-link";
import { peopleWithRecord } from "@/lib/supply-service";
import { People } from "./people";
import { LiveSide } from "./live-side";
import { SupplierForm } from "../supplier-form";

export const metadata: Metadata = { title: "Supplier" };

export default async function SupplierPage({ params }: PageProps<"/procurement/suppliers/[id]">) {
  const { studioId, manage } = await procurementContext("view_costs");
  const s = await getSupplier(studioId, (await params).id);
  if (!s) notFound();
  const [orders, side, prices, people] = await Promise.all([listOrders(studioId, { supplierId: s.id }), supplierSide(studioId, s.id), priceRecord(studioId), peopleWithRecord(studioId, s.id)]);
  const p = prices.get(s.id);
  const grade = gradeOf(s.score.overall, p?.above ?? null);
  const pct = (v: number | null) => (v == null ? "—" : `${v}%`);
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
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Rating" value={grade ? `${grade.letter}, ${s.score.overall} / 100` : "—"} alert={grade?.letter === "D"} hint={!grade ? "Needs a finished delivery" : `${grade.says}. ${moneyShort(s.spendFils)} over ${s.orders} orders`} />
        <Stat label="Delivered on time" value={pct(s.score.onTime)} hint="In full, by the date you ordered for" />
        <Stat label="Goods accepted" value={pct(s.score.quality)} hint="Of all quantity delivered" />
        <Stat label="Answers quote requests" value={pct(s.score.response)} />
      </div>
      {p && (p.compared > 0 || p.asked > 0) && <div className="mb-6 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Against the lowest quote" value={p?.above == null ? "—" : p.above ? `+${p.above}%` : "Lowest"} hint={p?.compared ? `Lowest on ${p.lowest} of ${plural(p.compared, "price")}` : "No quotes to compare yet"} />
        <Stat label="Lowers prices when asked" value={p?.asked ? `${p.lowered} of ${p.asked}` : "—"} hint={p?.cutPct ? `By ${p.cutPct}% on average` : "You haven't asked yet"} />
        <Stat label="Saved by asking" value={p?.savedFils ? moneyShort(p.savedFils) : "—"} hint="On their quotes, before you chose" />
      </div>}
      <People supplierId={s.id} main={{ name: s.contactName, phone: s.phone }} rows={people} edit={manage} />
      <LiveSide s={s} side={side} edit={manage} />
      <Section title="Orders">
        {orders.length ? <OrdersTable orders={orders} costs /> : <Empty>No orders yet.</Empty>}
      </Section>
      {manage && <Card><h2 className="mb-4 font-semibold">Details</h2><SupplierForm supplier={s} /></Card>}
    </>
  );
}
