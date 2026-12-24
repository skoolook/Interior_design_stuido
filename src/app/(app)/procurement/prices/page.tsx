import type { Metadata } from "next";
import { TRADE_LABEL, money } from "@/lib/procurement";
import { priceBook, procurementContext } from "@/lib/procurement-data";
import { Button, Card, Input, PageHeader } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Table, num, td } from "../parts";

export const metadata: Metadata = { title: "Price book" };

export default async function PricesPage({ searchParams }: PageProps<"/procurement/prices">) {
  const { studioId } = await procurementContext("view_costs");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const all = await priceBook(studioId);
  const rows = all.filter((r) => r.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHeader title="Price book" description="What you really paid, from approved orders. Use it to check new quotes and to price the next job." />
      <form className="mb-4 flex gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search items" aria-label="Search items" className="max-w-xs" />
        <Button variant="secondary">Search</Button>
      </form>
      <Card className="p-0">
        {rows.length === 0 ? (
          <Empty>{all.length ? "No item matches." : "Prices appear here once orders are approved."}</Empty>
        ) : (
          <Table
            label="Price book"
            head={["Item", "Trade", { label: "Last rate", right: true }, "Last supplier", { label: "Lowest rate", right: true }, "Lowest supplier", { label: "Times bought", right: true }]}
          >
            {rows.map((r) => {
              const change = r.previous ? Math.round(((r.last.rateFils - r.previous.rateFils) / r.previous.rateFils) * 100) : 0;
              return (
                <tr key={`${r.name}|${r.unit}`}>
                  <td className={`${td} font-medium`}>{r.name}</td>
                  <td className={td}>{TRADE_LABEL[r.trade]}</td>
                  <td className={num}>
                    {money(r.last.rateFils)} / {r.unit}{" "}
                    {change !== 0 && <Tag tone={change > 0 ? "red" : "solid"}>{change > 0 ? "+" : ""}{change}%</Tag>}
                  </td>
                  <td className={td}>{r.last.supplier}</td>
                  <td className={num}>{money(r.best.rateFils)}</td>
                  <td className={td}>{r.best.supplier}</td>
                  <td className={num}>{r.buys.length}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
