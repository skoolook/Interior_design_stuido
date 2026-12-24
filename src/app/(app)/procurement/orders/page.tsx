import type { Metadata } from "next";
import Link from "next/link";
import { listOrders, procurementContext } from "@/lib/procurement-data";
import { Card, PageHeader, cx } from "@/components/ui";
import { Empty, OrdersTable } from "../parts";

export const metadata: Metadata = { title: "Purchase orders" };

const FILTERS = [
  ["all", "All"],
  ["approval", "Needs approval"],
  ["send", "Ready to send"],
  ["open", "With suppliers"],
  ["late", "Late"],
] as const;

export default async function OrdersPage({ searchParams }: PageProps<"/procurement/orders">) {
  const { studioId, costs } = await procurementContext();
  const { show = "all" } = await searchParams;
  const all = await listOrders(studioId);
  const test: Record<string, (o: (typeof all)[number]) => boolean> = {
    all: () => true,
    approval: (o) => o.status === "pending_approval",
    send: (o) => o.status === "approved",
    open: (o) => o.open,
    late: (o) => o.daysLate > 0,
  };
  const current = typeof show === "string" && test[show] ? show : "all";
  const rows = all.filter(test[current]);
  return (
    <>
      <PageHeader title="Purchase orders" description="Orders are created from a job's schedule or an awarded quote request." />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([key, label]) => (
          <Link
            key={key}
            href={`/procurement/orders?show=${key}`}
            aria-current={current === key ? "true" : undefined}
            className={cx(
              "rounded-full border px-3 py-1 text-sm font-medium",
              current === key ? "border-teal-700 bg-teal-50 text-teal-900" : "border-stone-300 bg-white text-stone-600 hover:bg-stone-50",
            )}
          >
            {label} ({all.filter(test[key]).length})
          </Link>
        ))}
      </div>
      <Card className="p-0">{rows.length ? <OrdersTable orders={rows} costs={costs} /> : <Empty>No orders here.</Empty>}</Card>
    </>
  );
}
