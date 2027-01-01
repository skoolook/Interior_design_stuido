import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { priceRecord } from "@/lib/bargain-service";
import { TRADE_LABEL, moneyShort } from "@/lib/procurement";
import { tongue } from "@/lib/tongue";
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
  const p = prices.get(s.id), speaks = await tongue(), { t, day, lang, around, back } = speaks;
  return (
    <div {...around}>
      <Link href="/procurement/suppliers" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Suppliers")}</Link>
      <div className="mt-2" />
      <PageHeader title={s.name} description={s.trades.map((k) => t(TRADE_LABEL[k])).join(lang === "ar" ? "، " : ", ")} />
      {s.licenceExpired && (
        <div className="mb-6">
          <Alert kind="error">{t("Trade licence expired on {day}. Ask for the renewed copy; orders need approval until then.", { day: day(s.licenceExpiry) })}</Alert>
        </div>
      )}
      <RatingCard speaks={speaks} id={s.id} rating={s.rating} weights={weightsFrom(settings.vendorWeights)} story={story!} why={s.preferWhy} by={s.preferBy} decide={approve} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label={t("Ordered from them")} value={moneyShort(s.spendFils)} hint={s.orders === 1 ? t("One order") : t("{n} orders", { n: s.orders })} />
        <Stat label={t("Lowers prices when asked")} value={p?.asked ? t("{n} of {m}", { n: p.lowered, m: p.asked }) : "—"} hint={p?.cutPct ? t("By {n}% on average", { n: p.cutPct }) : p?.asked ? t("Never lowered so far") : t("You haven't asked yet")} />
        <Stat label={t("Saved by asking")} value={p?.savedFils ? moneyShort(p.savedFils) : "—"} hint={t("On their quotes, before you chose")} />
      </div>
      <People speaks={speaks} supplierId={s.id} main={{ name: s.contactName, phone: s.phone }} rows={people} edit={manage} />
      <LiveSide speaks={speaks} s={s} side={side} edit={manage} />
      <Section title={t("Orders")}>
        {orders.length ? <OrdersTable speaks={speaks} orders={orders} costs /> : <Empty>{t("No orders yet.")}</Empty>}
      </Section>
      {manage && <Card><h2 className="mb-4 font-semibold">{t("Details")}</h2><SupplierForm t={t} supplier={s} /></Card>}
    </div>
  );
}
