import type { Metadata } from "next";
import { TRADE_LABEL, money, today } from "@/lib/procurement";
import { priceBook, procurementContext } from "@/lib/procurement-data";
import type { Tongue } from "@/lib/say";
import { tongue } from "@/lib/tongue";
import { Button, Card, Input, PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Table, num, td } from "../parts";

export const metadata: Metadata = { title: "Price book" };

export default async function PricesPage({ searchParams }: PageProps<"/procurement/prices">) {
  const { studioId } = await procurementContext("view_costs");
  const speaks = await tongue(), { t, around, lang } = speaks;
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const all = await priceBook(studioId);
  const rows = all.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <div {...around}>
      <PageHeader title={t("Price book")} description={t("What you really paid, from approved orders. Use it to check new quotes and to price the next job.")} />
      <form className="mb-4 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder={t("Search items")} aria-label={t("Search items")} className="max-w-xs" />
        <Button variant="secondary">{t("Search")}</Button>
      </form>
      <Card className="p-0">
        {rows.length === 0 ? (
          <Empty>{t(all.length ? "No item matches." : "Prices appear here once orders are approved.")}</Empty>
        ) : (
          <Table
            label={t("Price book")}
            head={[t("Item"), t("Trade"), { label: t("Last rate"), right: true }, t("Last supplier"), t("Over time"), { label: t("Lowest rate"), right: true }, t("Lowest supplier"), { label: t("Times bought"), right: true }]}
          >
            {rows.map((r) => {
              const change = r.previous ? Math.round(((r.last.rateFils - r.previous.rateFils) / r.previous.rateFils) * 100) : 0;
              return (
                <tr key={`${r.name}|${r.unit}`}>
                  <td className={`${td} font-medium`}><bdi>{r.name}</bdi></td>
                  <td className={td}>{t(TRADE_LABEL[r.trade])}</td>
                  <td className={num}>
                    {money(r.last.rateFils)} / {lang === "ar" ? t(r.unit) : r.unit}{" "}
                    {change !== 0 && <Tag tone={change > 0 ? "red" : "solid"}><bdi dir="ltr">{change > 0 ? "+" : ""}{change}%</bdi></Tag>}
                  </td>
                  <td className={td}><bdi>{r.last.supplier}</bdi></td>
                  <td className={td}><Trail speaks={speaks} buys={r.buys} /></td>
                  <td className={num}>{money(r.best.rateFils)}</td>
                  <td className={td}><bdi>{r.best.supplier}</bdi></td>
                  <td className={num}>{r.buys.length}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </div>
  );
}

/** The last eight prices, oldest on the left. Each bar says when, from whom and how much. */
function Trail({ buys, speaks: { t, day } }: { speaks: Tongue; buys: { rateFils: number; supplier: string; at: Date | null }[] }) {
  if (buys.length < 2) return <span className="text-neutral-500">{t("Bought once")}</span>;
  const last = buys.slice(0, 8).reverse();
  const top = Math.max(...last.map((b) => b.rateFils));
  const words = last.map((b) => `${money(b.rateFils)}, ${b.supplier}${b.at ? `, ${day(today(b.at))}` : ""}`);
  return (
    <span role="img" aria-label={t("Prices over time: {what}", { what: words.join("; ") })} className="flex h-10 items-end gap-0.5">
      {last.map((b, n) => <span key={n} title={words[n]} className="flex h-full w-3 items-end"><span className={`block w-full rounded-t-[4px] ${n === last.length - 1 ? "bg-[var(--cash-in)]" : "bg-neutral-300"}`} style={{ height: `${Math.max(8, (b.rateFils / top) * 100)}%` }} /></span>)}
    </span>
  );
}
