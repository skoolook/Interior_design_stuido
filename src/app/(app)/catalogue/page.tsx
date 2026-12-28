import type { Metadata } from "next";
import Link from "next/link";
import type { Trade } from "@/db/schema";
import { addBought, addStarter, saveProduct } from "@/app/actions/studio";
import { requirePermission } from "@/lib/auth";
import { TRADES, TRADE_LABEL, moneyShort } from "@/lib/procurement";
import { activeSuppliers } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { categories } from "@/lib/room-service";
import { HAVE, PAGE, findProducts, stockSummary, type Have } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { boughtNotListed } from "@/lib/feed-service";
import { Button, Card, Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../leads/badges";
import { Section, Stat, linkClass } from "../procurement/parts";
import { ProductFields } from "./fields";
import { Importer } from "./importer";
import { Picture } from "./picture";
import { WordTag } from "./word";

export const metadata: Metadata = { title: "Catalogue" };

export default async function CataloguePage({ searchParams }: PageProps<"/catalogue">) {
  const { studio, role } = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const trade = TRADES.find((t) => t === one("trade")) as Trade | undefined;
  const category = one("category");
  const stocked = one("stock") === "1";
  const aed = (k: string) => Math.min(10_000_000, Math.max(0, Math.round(Number(one(k).replace(/[, ]/g, "")) || 0)));
  const [min, max] = [aed("min"), aed("max")];
  const have = (Object.keys(HAVE) as Have[]).find((k) => k === one("have"));
  const byPrice = one("sort") === "price";
  const page = Math.max(1, Math.min(200, Number(one("page")) || 1));
  const manage = can(role, "manage_catalogue");
  const costs = can(role, "view_costs");
  const [found, stock, cats, suppliers] = await Promise.all([findProducts(studio.id, { q: one("q"), trade, category, stocked, minFils: min * 100, maxFils: max * 100, have, byPrice, page }), stockSummary(studio.id), categories(studio.id), manage ? activeSuppliers(studio.id) : []]);
  const bought = manage && costs ? (await boughtNotListed(studio.id)).length : 0;
  const filtered = !!(one("q") || trade || category || stocked || min || max || have);
  const link = (n: number) => `/catalogue?${new URLSearchParams({ ...(one("q") && { q: one("q") }), ...(trade && { trade }), ...(category && { category }), ...(stocked && { stock: "1" }), ...(min && { min: String(min) }), ...(max && { max: String(max) }), ...(have && { have }), ...(byPrice && { sort: "price" }), page: String(n) })}`;
  const total = found.total > 10_000 ? "10,000+" : found.total.toLocaleString("en-US");

  const speaks = await tongue(), { t, around, qty, unit } = speaks;
  return (
    <div {...around}>
      <PageHeader title={t("Catalogue")} description={t("Furniture, finishes and labour with your rates, and what you have in stock.")} actions={manage && <a href="#import" className="press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">{t("Import a price list")}</a>} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t(filtered ? "Matching products" : "Products")} value={speaks.list([total])} />
        <Stat label={t("Kept in stock")} value={String(stock.count)} />
        <Stat label={t("Running low")} value={String(stock.low.length)} hint={stock.low.length ? speaks.list(stock.low.slice(0, 2).map((p) => p.name)) : t("Nothing to reorder")} alert={stock.low.length > 0} />
        {costs && <Stat label={t("Stock value")} value={moneyShort(stock.valueFils)} hint={t("At cost")} />}
      </div>
      <form className="mb-6 flex flex-wrap items-center gap-2" role="search">
        <Input name="q" type="search" defaultValue={one("q")} placeholder={t("Search name, code or brand")} aria-label={t("Search the catalogue")} className="min-w-52 flex-1" />
        <Select name="trade" defaultValue={trade ?? ""} aria-label={t("Trade")} className="w-auto"><option value="">{t("All trades")}</option>{TRADES.map((k) => <option key={k} value={k}>{t(TRADE_LABEL[k])}</option>)}</Select>
        <Select name="category" defaultValue={category} aria-label={t("Category")} className="w-auto max-w-full"><option value="">{t("All categories")}</option>{cats.map((c) => <option key={c.name} value={c.name}>{t(c.name)}</option>)}</Select>
        <Input name="min" inputMode="numeric" defaultValue={min || ""} placeholder={t("From AED")} aria-label={t("Lowest price in AED")} className="w-28" />
        <Input name="max" inputMode="numeric" defaultValue={max || ""} placeholder={t("Up to AED")} aria-label={t("Highest price in AED")} className="w-28" />
        <Select name="have" defaultValue={have ?? ""} aria-label={t("Can it be had?")} className="w-auto"><option value="">{t("All, available or not")}</option><option value="now">{t("Available now")}</option><option value="order">{t("To order")}</option><option value="ask">{t("Ask the supplier first")}</option><option value="gone">{t("Not available")}</option></Select>
        <Select name="sort" defaultValue={byPrice ? "price" : ""} aria-label={t("Order")} className="w-auto"><option value="">{t("By name")}</option><option value="price">{t("Lowest price first")}</option></Select>
        <label className="flex items-center gap-2 px-2 text-sm"><input type="checkbox" name="stock" value="1" defaultChecked={stocked} />{t("In stock list")}</label>
        <Button>{t("Search")}</Button>
      </form>

      {bought > 0 && !filtered && (
        <Card className="mb-6 p-5"><details><summary className="font-medium">{t("Add {n} things you already buy", { n: bought.toLocaleString("en-US") })}</summary><div className="mt-4">
          <p className="mb-4 max-w-2xl text-sm text-neutral-600">{t("They were ordered from your suppliers but aren't in the catalogue. Each comes in with its supplier and the price you paid last. Things made to measure stay out, because their price is never the same twice.")}</p>
          <ActionForm action={addBought} buttons={[{ label: "Add them" }]}><Field label={t("Your addition on the cost, %")}><Input name="markup" inputMode="numeric" defaultValue={40} required className="w-28" /></Field></ActionForm>
        </div></details></Card>
      )}
      {found.rows.length === 0 ? (
        <Card className="mb-6 text-center">
          <h2 className="text-xl font-semibold tracking-tight">{t(filtered ? "Nothing matches" : "Your catalogue is empty")}</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">{t(filtered ? "Try fewer words." : "Import a supplier's price list below, or start with a ready-made set of furniture, joinery and finishes at sample rates.")}</p>
          {!filtered && manage && <div className="mt-5 inline-block"><ActionForm action={addStarter} buttons={[{ label: "Add the library" }]} /></div>}
        </Card>
      ) : (
        <ul className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
          {found.rows.map((p) => (
            <li key={p.id}>
              <Link href={`/catalogue/${p.id}`} className="lift block h-full overflow-hidden rounded-2xl border border-black/5 bg-white text-sm shadow-card">
                <Picture p={p} className="h-32 sm:h-36" />
                <span className="block p-3 sm:p-4">
                  <span className="block font-medium leading-snug"><bdi>{p.name}</bdi></span>
                  <span className="mt-0.5 block truncate text-xs text-neutral-600"><bdi>{p.brand ? `${p.brand}, ${p.code}` : p.code}</bdi></span>
                  <span className="mt-2 flex flex-wrap items-baseline justify-between gap-1">
                    <span className="font-semibold tabular-nums">{moneyShort(p.priceFils)}<span className="font-normal text-neutral-600">/{unit(p.unit)}</span></span>
                    {p.word && p.word !== "ask" && !(p.word === "shelf" && p.onHand != null) && <WordTag word={p.word} days={p.supplierDays} t={t} />}
                    {p.onHand != null && <Tag tone={p.reorderAt! > 0 && p.onHand <= p.reorderAt! ? "red" : "quiet"}>{t("{qty} in stock", { qty: qty(p.onHand) })}</Tag>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || found.more) && (
        <nav aria-label={t("Pages")} className="mb-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link className={linkClass} href={link(page - 1)}>{t("Previous")}</Link> : <span />}
          <span className="text-neutral-600">{t("{n} to {m}", { n: ((page - 1) * PAGE + 1).toLocaleString("en-US"), m: ((page - 1) * PAGE + found.rows.length).toLocaleString("en-US") })}</span>
          {found.more && page < 200 ? <Link className={linkClass} href={link(page + 1)}>{t("Next")}</Link> : <span className={cx(page >= 200 && "text-neutral-600")}>{page >= 200 && t("Search to see more")}</span>}
        </nav>
      )}
      {manage && (
        <>
          <Section title={t("Import a price list")} id="import"><div className="p-5"><Importer /></div></Section>
          <Section title={t("Add one product")}>
            <details className="p-5">
              <summary className="text-sm font-medium">{t("New product")}</summary>
              <ActionForm action={saveProduct} buttons={[{ label: "Add product" }]} className="mt-4"><ProductFields t={t} suppliers={suppliers} categories={cats.map((c) => c.name)} /></ActionForm>
            </details>
          </Section>
        </>
      )}
    </div>
  );
}
