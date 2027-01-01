import type { Metadata } from "next";
import Link from "next/link";
import { tradeEnum, type Trade } from "@/db/schema";
import { openPages } from "@/app/actions/procurement";
import { readMore } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { writesIn } from "@/lib/supplier-tongue";
import { ActionForm } from "@/components/action-form";
import { ShareLink } from "@/components/share-link";
import { TRADES, TRADE_LABEL, addDays, moneyShort, today } from "@/lib/procurement";
import { getStudioSettings } from "@/lib/lead-data";
import { TIER, byRating, placesOf, weightsFrom, type Tier } from "@/lib/vendor-rating";
import { listSuppliers, procurementContext } from "@/lib/procurement-data";
import { Button, Card, Input, PageHeader, Select, cx } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { TierTag, WeightsForm } from "./rating";
import { Empty, Table, buttonLink, linkClass, num, td } from "../parts";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage({ searchParams }: PageProps<"/procurement/suppliers">) {
  const { ctx, studioId, manage, approve } = await procurementContext("view_costs");
  const speaks = await tongue(), { t, ago, lang, around } = speaks, comma = lang === "ar" ? "، " : ", ";
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const trade = tradeEnum.enumValues.find((x) => x === params.trade) as Trade | undefined;
  const [all, settings] = await Promise.all([listSuppliers(studioId), getStudioSettings(studioId)]);
  const tier = typeof params.tier === "string" && params.tier in TIER ? (params.tier as Tier) : undefined;
  const closed = all.filter((s) => s.status === "active" && !s.token).length, week = addDays(today(), -14);
  // Whoever answered in the past two weeks needn't be asked again.
  const fresh = (s: (typeof all)[number]) => !!s.answeredAt && today(s.answeredAt) >= week;
  const places = placesOf(all), tiers = (Object.keys(TIER) as Tier[]).flatMap((k) => { const n = all.filter((s) => s.rating.tier === k).length; return n ? [[k, n] as const] : []; });
  const to = (k?: Tier) => `/procurement/suppliers?${new URLSearchParams(Object.entries({ q, trade: trade ?? "", tier: k ?? "" }).filter(([, v]) => v))}`;
  const rows = all.filter((s) => s.name.toLowerCase().includes(q.toLowerCase()) && (!trade || s.trades.includes(trade)) && (!tier || s.rating.tier === tier)).sort(byRating);
  const cut = longer(params, t), shown = cut("suppliers", rows, { step: 60 }), quiet = cut("quiet", all.filter((s) => s.token && s.status === "active" && !fresh(s)), { step: 60, text: (s) => s.name, box: "py-4" });
  const part = (s: (typeof all)[number], key: string) => { const p = s.rating.parts.find((x) => x.key === key)!; return <td key={key} className={num} title={readMore(speaks, p.say)}>{p.score ?? "—"}</td>; };
  return (
    <div {...around}>
      <PageHeader
        title={t("Suppliers")}
        description={t("The best come first. Scores come from real deliveries, quotes and bills, not opinions.")}
        actions={manage && <Link href="/procurement/suppliers/new" className={cx(buttonLink, "bg-neutral-900 text-white hover:bg-neutral-700")}>{t("Add supplier")}</Link>}
      />
      {tiers.length > 1 && <nav aria-label={t("Which suppliers")} className="mb-4 flex flex-wrap gap-2 text-sm font-medium">{[[undefined, all.length] as const, ...tiers].map(([k, n]) => <Link key={k ?? "all"} href={to(k)} aria-current={k === tier || undefined} className={cx("press rounded-full px-3.5 py-1.5", k === tier ? "bg-neutral-900 text-white" : "bg-neutral-200 hover:bg-neutral-300")}>{t(k ? TIER[k].label : "All")} {n}</Link>)}</nav>}
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={t("Search by name")} aria-label={t("Search by name")} className="max-w-xs" />
        <Select name="trade" defaultValue={trade ?? ""} aria-label={t("Trade")} className="max-w-48">
          <option value="">{t("All trades")}</option>
          {TRADES.map((k) => <option key={k} value={k}>{t(TRADE_LABEL[k])}</option>)}
        </Select>
        {tier && <input type="hidden" name="tier" value={tier} />}
        <Button variant="secondary">{t("Filter")}</Button>
      </form>
      <Card className="p-0">
        {rows.length === 0 ? (
          <Empty>{t(all.length ? "No supplier matches." : "Add the suppliers you buy from to start collecting quotes.")}</Empty>
        ) : (
          <Table
            label={t("Suppliers")}
            head={[t("Supplier"), t("Supplies"), ...["Score", "On time", "Quality", "Prices", "Bills", "Answers", "Bought so far"].map((label) => ({ label: t(label), right: true as const }))]}
          >
            {shown.rows.map((s) => (
              <tr key={s.id}>
                <td className={`${td} min-w-52`}>
                  <Link className={linkClass} href={`/procurement/suppliers/${s.id}`}><bdi>{s.name}</bdi></Link>
                  <span className="mt-1 flex flex-wrap gap-1">
                    <TierTag t={t} tier={s.rating.tier} />
                    {s.status === "blocked" && <Tag tone="red">{t("Blocked")}</Tag>}
                    {s.status === "on_hold" && <Tag tone="amber">{t("On hold")}</Tag>}
                    {s.licenceExpired && <Tag tone="amber">{t("Licence expired")}</Tag>}
                  </span>
                </td>
                <td className={`${td} text-neutral-600`}>{s.trades.map((k) => t(TRADE_LABEL[k])).join(comma) || "—"}{places.get(s.id)?.some((p) => p.place === 1 && p.of > 1) && <span className="block text-xs">{t("Best for {trades}", { trades: places.get(s.id)!.filter((p) => p.place === 1 && p.of > 1).map((p) => { const l = TRADE_LABEL[p.trade as Trade]; return lang === "ar" ? t(l) : l.toLowerCase(); }).join(comma) })}</span>}</td>
                <td className={`${num} font-semibold`}>{s.rating.points ?? "—"}</td>
                {["delivery", "quality", "price", "bills", "answers"].map((k) => part(s, k))}
                <td className={num}>{moneyShort(s.spendFils)}</td>
              </tr>
            ))}
          </Table>
        )}
        {shown.more}
      </Card>
      {manage && all.length > 0 && (
        <Card className="mt-6 p-5"><details open={quiet.on}><summary className="font-medium">{t("Get live prices and stock from your suppliers")}</summary><div className="mt-4 space-y-4">
          <p className="max-w-2xl text-sm text-neutral-600">{t("Each supplier gets a private page to confirm stock and prices. What they say reaches your quotations in the same moment. From there they can also open their own shop on the marketplace. They never see each other, or what you charge.")}</p>
          {closed > 0 && <ActionForm action={openPages} buttons={[{ label: t(closed === all.length ? "Open a page for all {n}" : "Open a page for the other {n}", { n: closed }) }]} />}
          {quiet.find}
          <ul className="divide-y divide-neutral-200 text-sm">{quiet.rows.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><span><bdi>{s.name}</bdi><span className="block text-xs text-neutral-600">{s.answeredAt ? t("Last answer {ago}", { ago: ago(s.answeredAt) }) : t(s.seenAt ? "Opened it, no answer yet" : "Not opened yet")}</span></span><ShareLink path={`/supplier/${s.token}`} speak subject={writesIn(s.lang).t("Your products at {studio}", { studio: ctx.studio.name })} message={writesIn(s.lang).t("Hello, please confirm your stock and prices for {studio} here. It takes a few minutes:", { studio: ctx.studio.name })} phone={s.phone} email={s.email} /></li>)}</ul>{quiet.more}
        </div></details></Card>
      )}
      {approve && <div className="mt-6"><WeightsForm t={t} weights={weightsFrom(settings.vendorWeights)} /></div>}
    </div>
  );
}
