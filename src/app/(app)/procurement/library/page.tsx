import type { Metadata } from "next";
import Link from "next/link";
import { openPages } from "@/app/actions/procurement";
import { libraryHealth } from "@/lib/library-service";
import { money } from "@/lib/procurement";
import { procurementContext } from "@/lib/procurement-data";
import { tongue } from "@/lib/tongue";
import { ActionForm } from "@/components/action-form";
import { Card, PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Picture } from "../../catalogue/picture";
import { Empty, Section, Stat, Table, linkClass, num, td } from "../parts";

export const metadata: Metadata = { title: "Living library" };

/** How true the product library is today, and what suppliers want to sell now. */
export default async function LibraryPage() {
  const { studioId, manage } = await procurementContext("view_costs");
  const [{ suppliers, all, offers, papers }, speaks] = await Promise.all([libraryHealth(studioId), tongue()]), { t, ago, day, around, unit } = speaks;
  const share = (n: number, m: number) => (m ? Math.round((n / m) * 100) : 0), closed = suppliers.filter((s) => !s.token).length;
  return (
    <div {...around}>
      <PageHeader title={t("Living library")} description={t("Suppliers confirm their own lists in turn. What they no longer sell disappears from the experience centre by itself.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Confirmed this month")} value={`${share(all.fresh, all.n - all.without)}%`} hint={t("{n} of {m} that have a supplier", { n: all.fresh.toLocaleString("en-US"), m: (all.n - all.without).toLocaleString("en-US") })} />
        <Stat label={t("Not available")} value={all.gone.toLocaleString("en-US")} hint={t("Hidden from clients")} />
        <Stat label={t("No supplier set")} value={all.without.toLocaleString("en-US")} hint={t("Nobody can confirm these")} />
        <Stat label={t("Papers asked for")} value={papers.toLocaleString("en-US")} hint={t("Data sheets and certificates")} />
      </div>
      {manage && closed > 0 && <Card className="mb-6 flex flex-wrap items-center justify-between gap-4 p-6"><p className="min-w-0 flex-1 basis-72">{t("{n} supplier(s) can't confirm anything yet, because they have no page of their own.", { n: closed })}</p><ActionForm action={openPages} buttons={[{ label: "Open a page for each" }]} /></Card>}
      {offers.length > 0 && (
        <Section title={t("Offers from suppliers")}>
          <ul className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {offers.map((o) => (
              <li key={o.id}><Link href={`/catalogue/${o.id}`} className="lift block h-full overflow-hidden rounded-2xl border border-black/5 bg-white shadow-card">
                <Picture p={{ name: o.name, imageUrl: o.image, shape: o.shape, widthMm: o.w, depthMm: o.d, heightMm: o.h }} className="h-28" />
                <span className="block p-4 text-sm"><span className="block font-medium leading-snug"><bdi>{o.name}</bdi></span><span className="block text-neutral-600"><bdi>{o.supplier}</bdi></span>
                  <span className="mt-2 flex flex-wrap items-center gap-2"><strong className="tabular-nums">{money(o.fils!)}</strong>{o.unit !== "pcs" && <span>{t("per {unit}", { unit: unit(o.unit) })}</span>}<Tag tone="solid"><bdi dir="ltr">−{Math.round((1 - o.fils! / o.usual) * 100)}%</bdi></Tag></span>
                  <span className="mt-1 block text-neutral-600">{t("until {day}", { day: day(o.until!) })}</span></span>
              </Link></li>
            ))}
          </ul>
        </Section>
      )}
      <Section title={t("Supplier by supplier")}>
        {suppliers.length === 0 ? <Empty>{t("Set a supplier on your products, and they can keep them right for you.")}</Empty> : (
          <Table label={t("Supplier by supplier")} head={[t("Supplier"), t("Last answer"), ...["Products", "Confirmed", "Not available", "Prices held", "Offers", "Papers to come"].map((l) => ({ label: t(l), right: true as const }))]}>
            {suppliers.map((s) => (
              <tr key={s.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/suppliers/${s.id}`}><bdi>{s.name}</bdi></Link></td>
                <td className={td}>{!s.token ? t("No page yet") : s.answeredAt ? ago(s.answeredAt) : t("Never")}</td>
                <td className={num}>{s.n.toLocaleString("en-US")}</td><td className={num}>{share(s.fresh, s.n)}%</td><td className={num}>{s.gone || "—"}</td><td className={num}>{s.held || "—"}</td><td className={num}>{s.offers || "—"}</td><td className={num}>{s.papers || "—"}</td>
              </tr>
            ))}
          </Table>
        )}
      </Section>
    </div>
  );
}
