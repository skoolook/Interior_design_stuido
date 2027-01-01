import type { Metadata } from "next";
import Link from "next/link";
import { listOrders, procurementContext } from "@/lib/procurement-data";
import { Button, Card, Input, PageHeader, cx } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Empty, OrdersTable, linkClass } from "../parts";

export const metadata: Metadata = { title: "Purchase orders" };

const PAGE_SIZE = 50;
const FILTERS = [
  ["all", "All"],
  ["approval", "Needs approval"],
  ["send", "Ready to send"],
  ["open", "With suppliers"],
  ["late", "Late"],
] as const;

export default async function OrdersPage({ searchParams }: PageProps<"/procurement/orders">) {
  const { studioId, costs } = await procurementContext();
  const speaks = await tongue(), { t, around, back, lang } = speaks;
  const params = await searchParams;
  const { show = "all" } = params;
  const q = typeof params.q === "string" ? params.q.trim() : "";
  const all = (await listOrders(studioId)).filter((o) =>
    `${o.number} ${o.supplier} ${o.job}`.toLowerCase().includes(q.toLowerCase()),
  );
  const test: Record<string, (o: (typeof all)[number]) => boolean> = {
    all: () => true,
    approval: (o) => o.status === "pending_approval",
    send: (o) => o.status === "approved",
    open: (o) => o.open,
    late: (o) => o.daysLate > 0,
  };
  const current = typeof show === "string" && test[show] ? show : "all";
  const matching = all.filter(test[current]);
  const pages = Math.max(1, Math.ceil(matching.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page)) || 1));
  const rows = matching.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const href = (to: { show?: string; page?: number }) =>
    `/procurement/orders?${new URLSearchParams({ show: to.show ?? current, ...(q ? { q } : {}), ...(to.page ? { page: String(to.page) } : {}) })}`;
  return (
    <div {...around}>
      <PageHeader title={t("Purchase orders")} description={t("Orders are created from a job's schedule or an awarded quote request.")} />
      <form className="mb-4 flex gap-2" role="search">
        <input type="hidden" name="show" value={current} />
        <Input name="q" defaultValue={q} placeholder={t("Order number, supplier or job")} aria-label={t("Search orders")} className="max-w-xs" />
        <Button variant="secondary">{t("Search")}</Button>
      </form>
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map(([key, label]) => (
          <Link
            key={key}
            href={href({ show: key })}
            aria-current={current === key ? "true" : undefined}
            className={cx(
              "rounded-full border px-3 py-1 text-sm font-medium",
              current === key ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-50",
            )}
          >
            {t(label)} ({all.filter(test[key]).length})
          </Link>
        ))}
      </div>
      <Card className="p-0">{rows.length ? <OrdersTable orders={rows} costs={costs} speaks={speaks} /> : <Empty>{t("No orders here.")}</Empty>}</Card>
      {pages > 1 && (
        <nav aria-label={t("Pages")} className="mt-4 flex items-center justify-between text-sm">
          {page > 1 ? <Link className={linkClass} href={href({ page: page - 1 })}>{back} {t("Newer")}</Link> : <span />}
          <span className="text-neutral-600">{t("Page {n} of {all}", { n: page, all: pages })}</span>
          {page < pages ? <Link className={linkClass} href={href({ page: page + 1 })}>{t("Older")} {lang === "ar" ? "←" : "→"}</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
