import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, gt, ilike, sql } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { LEVELS, LEVEL_LABEL } from "@/lib/levels";
import { can } from "@/lib/roles";
import { segmentInfo, type Segment } from "@/lib/segments";
import { CHECKED, FIT_OUT, MARKET_RATES, type MarketRate } from "@/lib/uae";
import { PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Section } from "../../procurement/parts";

export const metadata: Metadata = { title: "UAE market prices" };
const n = (v: number) => Math.round(v).toLocaleString("en-US");
const SHOWN: [Segment, string][] = [["apartment", "Apartment"], ["family_home", "Villa"], ["small_office", "Office"], ["shop", segmentInfo("shop").label], ["restaurant", segmentInfo("restaurant").label]];

export default async function MarketPricesPage() {
  const { studio, role } = await requirePermission("view_catalogue");
  const costs = can(role, "view_costs");
  const own = new Map<MarketRate, number>();
  if (costs)
    await Promise.all(MARKET_RATES.map(async (r) => {
      if (!r.mine) return;
      const [x] = await db.select({ mid: sql<string | null>`percentile_cont(0.5) within group (order by ${products.costFils})` }).from(products).where(and(eq(products.studioId, studio.id), products.active, eq(products.category, r.mine.category), gt(products.costFils, 0), eq(products.unit, r.unit === "piece" ? "pcs" : r.unit), r.mine.word ? ilike(products.name, `%${r.mine.word}%`) : undefined));
      if (x.mid != null) own.set(r, Number(x.mid) / 100);
    }));
  const { t, around, back } = await tongue();
  return (
    <div {...around}>
      <Link href="/materials" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Materials")}</Link>
      <div className="mt-3"><PageHeader title={t("UAE market prices")} description={t("What shops and contractors in the UAE published up to {mon}. Wide ranges to check a rate or a budget against, not prices to sell at.", { mon: t(CHECKED) })} /></div>
      <Section title={t("A full fit-out, AED per square foot")}>
        <div className="overflow-x-auto"><table className="w-full min-w-[34rem] text-sm">
          <thead><tr className="border-b border-neutral-200 text-start text-neutral-600"><th className="px-5 py-3 text-start font-medium">{t("Space")}</th>{LEVELS.map((l) => <th key={l} className="px-5 py-3 text-end font-medium">{t(LEVEL_LABEL[l])}</th>)}</tr></thead>
          <tbody>{SHOWN.map(([s, label]) => <tr key={s} className="border-b border-neutral-100 last:border-0"><th scope="row" className="px-5 py-3 text-start font-medium">{t(label)}</th>{LEVELS.map((l) => <td key={l} className="px-5 py-3 text-end tabular-nums">{t("{a} to {b}", { a: n(FIT_OUT[s]![l][0]), b: n(FIT_OUT[s]![l][1]) })}</td>)}</tr>)}</tbody>
        </table></div>
      </Section>
      {[...new Set(MARKET_RATES.map((r) => r.group))].map((g) => (
        <Section key={g} title={t(g)}>
          <ul className="divide-y divide-neutral-100">
            {MARKET_RATES.filter((r) => r.group === g).map((r) => {
              const mine = own.get(r);
              return (
                <li key={`${r.name}${r.fitted}`} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4 text-sm">
                  <span className="min-w-0 flex-1 basis-56"><span className="block font-medium">{t(r.name)}</span><span className="block text-neutral-600">{t(r.fitted ? "Supplied and fitted" : "Supply only")}{r.note && `. ${t(r.note)}`}</span></span>
                  {mine != null && <span className="flex items-center gap-2 text-neutral-600">{t("You pay about {sum}", { sum: `AED ${n(mine)}` })}{mine > r.to ? <Tag tone="red">{t("Above")}</Tag> : mine < r.from ? <Tag tone="quiet">{t("Below")}</Tag> : <Tag tone="quiet">{t("In range")}</Tag>}</span>}
                  <span className="font-semibold tabular-nums">{t("AED {a} to {b}", { a: n(r.from), b: n(r.to) })} <span className="font-normal text-neutral-600">{t(({ sheet: "a sheet", sqm: "a m²", piece: "a piece", person: "a person" } as Record<string, string>)[r.unit] ?? r.unit)}</span></span>
                </li>
              );
            })}
          </ul>
        </Section>
      ))}
      <p className="text-sm text-neutral-600">{t("Published prices don't always say whether VAT is included, and a trade account usually pays less. Ask your own suppliers before you quote.")}</p>
    </div>
  );
}
