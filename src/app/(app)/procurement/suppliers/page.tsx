import type { Metadata } from "next";
import Link from "next/link";
import { tradeEnum, type Trade } from "@/db/schema";
import { TRADES, TRADE_LABEL, moneyShort } from "@/lib/procurement";
import { gradeOf } from "@/lib/bargain";
import { priceRecord } from "@/lib/bargain-service";
import { listSuppliers, procurementContext } from "@/lib/procurement-data";
import { Button, Card, Input, PageHeader, Select, cx } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Table, buttonLink, linkClass, num, td } from "../parts";

export const metadata: Metadata = { title: "Suppliers" };

export default async function SuppliersPage({ searchParams }: PageProps<"/procurement/suppliers">) {
  const { studioId, manage } = await procurementContext("view_costs");
  const params = await searchParams;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const trade = tradeEnum.enumValues.find((t) => t === params.trade) as Trade | undefined;
  const [all, prices] = await Promise.all([listSuppliers(studioId), priceRecord(studioId)]);
  const grade = (s: (typeof all)[number]) => gradeOf(s.score.overall, prices.get(s.id)?.above ?? null);
  const rows = all.filter((s) => s.name.toLowerCase().includes(q.toLowerCase()) && (!trade || s.trades.includes(trade)));
  const pct = (v: number | null) => (v == null ? "—" : `${v}%`);
  return (
    <>
      <PageHeader
        title="Suppliers"
        description="Scores come from real deliveries and quote requests, not opinions."
        actions={manage && <Link href="/procurement/suppliers/new" className={cx(buttonLink, "bg-neutral-900 text-white hover:bg-neutral-700")}>Add supplier</Link>}
      />
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <Input name="q" defaultValue={q} placeholder="Search by name" aria-label="Search by name" className="max-w-xs" />
        <Select name="trade" defaultValue={trade ?? ""} aria-label="Trade" className="max-w-48">
          <option value="">All trades</option>
          {TRADES.map((t) => <option key={t} value={t}>{TRADE_LABEL[t]}</option>)}
        </Select>
        <Button variant="secondary">Filter</Button>
      </form>
      <Card className="p-0">
        {rows.length === 0 ? (
          <Empty>{all.length ? "No supplier matches." : "Add the suppliers you buy from to start collecting quotes."}</Empty>
        ) : (
          <Table
            label="Suppliers"
            head={["Supplier", "Supplies", { label: "Rating", right: true }, { label: "Score", right: true }, { label: "On time", right: true }, { label: "Accepted", right: true }, { label: "Above lowest price", right: true }, { label: "Answers RFQs", right: true }, { label: "Ordered", right: true }]}
          >
            {rows.map((s) => (
              <tr key={s.id}>
                <td className={td}>
                  <Link className={linkClass} href={`/procurement/suppliers/${s.id}`}>{s.name}</Link>
                  <span className="ml-2 inline-flex gap-1">
                    {s.status === "blocked" && <Tag tone="red">Blocked</Tag>}
                    {s.status === "on_hold" && <Tag tone="amber">On hold</Tag>}
                    {s.licenceExpired && <Tag tone="amber">Licence expired</Tag>}
                  </span>
                </td>
                <td className={`${td} text-neutral-600`}>{s.trades.map((t) => TRADE_LABEL[t]).join(", ") || "—"}</td>
                <td className={`${num} font-semibold`} title={grade(s)?.says}>{grade(s)?.letter ?? "—"}</td>
                <td className={num}>{s.score.overall ?? "—"}</td>
                <td className={num}>{pct(s.score.onTime)}</td>
                <td className={num}>{pct(s.score.quality)}</td>
                <td className={num}>{(() => { const a = prices.get(s.id)?.above; return a == null ? "—" : a ? `+${a}%` : "Lowest"; })()}</td>
                <td className={num}>{pct(s.score.response)}</td>
                <td className={num}>{moneyShort(s.spendFils)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
