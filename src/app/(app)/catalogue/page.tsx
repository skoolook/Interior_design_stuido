import type { Metadata } from "next";
import Link from "next/link";
import type { Trade } from "@/db/schema";
import { addBought, addStarter, saveProduct } from "@/app/actions/studio";
import { requirePermission } from "@/lib/auth";
import { TRADES, TRADE_LABEL, moneyShort, qtyText } from "@/lib/procurement";
import { activeSuppliers } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { categories } from "@/lib/room-service";
import { PAGE, findProducts, stockSummary } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { boughtNotListed } from "@/lib/feed-service";
import { Button, Card, Field, Input, PageHeader, Select, cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Section, Stat, linkClass } from "../procurement/parts";
import { ProductFields } from "./fields";
import { Importer } from "./importer";
import { Picture } from "./picture";

export const metadata: Metadata = { title: "Catalogue" };

export default async function CataloguePage({ searchParams }: PageProps<"/catalogue">) {
  const { studio, role } = await requirePermission("view_catalogue");
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === "string" ? sp[k] : "");
  const trade = TRADES.find((t) => t === one("trade")) as Trade | undefined;
  const category = one("category");
  const stocked = one("stock") === "1";
  const page = Math.max(1, Math.min(200, Number(one("page")) || 1));
  const manage = can(role, "manage_catalogue");
  const costs = can(role, "view_costs");
  const [found, stock, cats, suppliers] = await Promise.all([findProducts(studio.id, { q: one("q"), trade, category, stocked, page }), stockSummary(studio.id), categories(studio.id), manage ? activeSuppliers(studio.id) : []]);
  const bought = manage && costs ? (await boughtNotListed(studio.id)).length : 0;
  const filtered = !!(one("q") || trade || category || stocked);
  const link = (n: number) => `/catalogue?${new URLSearchParams({ ...(one("q") && { q: one("q") }), ...(trade && { trade }), ...(category && { category }), ...(stocked && { stock: "1" }), page: String(n) })}`;
  const total = found.total > 10_000 ? "Over 10,000" : found.total.toLocaleString("en-US");

  return (
    <>
      <PageHeader title="Catalogue" description="Furniture, finishes and labour with your rates, and what you have in stock." actions={manage && <a href="#import" className="press rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium hover:bg-neutral-50">Import a price list</a>} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={filtered ? "Matching products" : "Products"} value={total} />
        <Stat label="Kept in stock" value={String(stock.count)} />
        <Stat label="Running low" value={String(stock.low.length)} hint={stock.low.slice(0, 2).map((p) => p.name).join(", ") || "Nothing to reorder"} alert={stock.low.length > 0} />
        {costs && <Stat label="Stock value" value={moneyShort(stock.valueFils)} hint="At cost" />}
      </div>
      <form className="mb-6 flex flex-wrap items-center gap-2" role="search">
        <Input name="q" type="search" defaultValue={one("q")} placeholder="Search name, code or brand" aria-label="Search the catalogue" className="min-w-52 flex-1" />
        <Select name="trade" defaultValue={trade ?? ""} aria-label="Trade" className="w-auto"><option value="">All trades</option>{TRADES.map((t) => <option key={t} value={t}>{TRADE_LABEL[t]}</option>)}</Select>
        <Select name="category" defaultValue={category} aria-label="Category" className="w-auto max-w-full"><option value="">All categories</option>{cats.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</Select>
        <label className="flex items-center gap-2 px-2 text-sm"><input type="checkbox" name="stock" value="1" defaultChecked={stocked} /> In stock list</label>
        <Button>Search</Button>
      </form>

      {bought > 0 && !filtered && (
        <Card className="mb-6 p-5"><details><summary className="font-medium">Add {bought.toLocaleString("en-US")} things you already buy</summary><div className="mt-4">
          <p className="mb-4 max-w-2xl text-sm text-neutral-600">They were ordered from your suppliers but aren&apos;t in the catalogue. Each comes in with its supplier and the price you paid last. Things made to measure stay out, because their price is never the same twice.</p>
          <ActionForm action={addBought} buttons={[{ label: "Add them" }]}><Field label="Your addition on the cost, %"><Input name="markup" inputMode="numeric" defaultValue={40} required className="w-28" /></Field></ActionForm>
        </div></details></Card>
      )}
      {found.rows.length === 0 ? (
        <Card className="mb-6 text-center">
          <h2 className="text-xl font-semibold tracking-tight">{filtered ? "Nothing matches" : "Your catalogue is empty"}</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">{filtered ? "Try fewer words." : "Import a supplier's price list below, or start with a ready-made set of furniture, joinery and finishes at sample rates."}</p>
          {!filtered && manage && <div className="mt-5 inline-block"><ActionForm action={addStarter} buttons={[{ label: "Add the library" }]} /></div>}
        </Card>
      ) : (
        <ul className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-4">
          {found.rows.map((p) => (
            <li key={p.id}>
              <Link href={`/catalogue/${p.id}`} className="lift block h-full overflow-hidden rounded-2xl border border-black/5 bg-white text-sm shadow-card">
                <Picture p={p} className="h-32 sm:h-36" />
                <span className="block p-3 sm:p-4">
                  <span className="block font-medium leading-snug">{p.name}</span>
                  <span className="mt-0.5 block truncate text-xs text-neutral-600">{p.brand ? `${p.brand}, ${p.code}` : p.code}</span>
                  <span className="mt-2 flex flex-wrap items-baseline justify-between gap-1">
                    <span className="font-semibold tabular-nums">{moneyShort(p.priceFils)}<span className="font-normal text-neutral-600">/{p.unit}</span></span>
                    {p.onHand != null && <Tag tone={p.reorderAt! > 0 && p.onHand <= p.reorderAt! ? "red" : "quiet"}>{qtyText(p.onHand)} in stock</Tag>}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {(page > 1 || found.more) && (
        <nav aria-label="Pages" className="mb-6 flex items-center justify-between text-sm">
          {page > 1 ? <Link className={linkClass} href={link(page - 1)}>Previous</Link> : <span />}
          <span className="text-neutral-600">{((page - 1) * PAGE + 1).toLocaleString("en-US")} to {((page - 1) * PAGE + found.rows.length).toLocaleString("en-US")}</span>
          {found.more && page < 200 ? <Link className={linkClass} href={link(page + 1)}>Next</Link> : <span className={cx(page >= 200 && "text-neutral-600")}>{page >= 200 && "Search to see more"}</span>}
        </nav>
      )}
      {manage && (
        <>
          <Section title="Import a price list" id="import"><div className="p-5"><Importer /></div></Section>
          <Section title="Add one product">
            <details className="p-5">
              <summary className="text-sm font-medium">New product</summary>
              <ActionForm action={saveProduct} buttons={[{ label: "Add product" }]} className="mt-4"><ProductFields suppliers={suppliers} categories={cats.map((c) => c.name)} /></ActionForm>
            </details>
          </Section>
        </>
      )}
    </>
  );
}
