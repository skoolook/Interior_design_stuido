import type { Metadata } from "next";
import Link from "next/link";
import { ORDER_LABEL, orderNo } from "@/lib/marketplace";
import { myOrders } from "@/lib/marketplace-service";
import { requireUser } from "@/lib/auth";
import { timeAgo } from "@/lib/leads";
import { money } from "@/lib/procurement";
import { StatusPill } from "@/components/market/bits";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Your orders", robots: { index: false } };

export default async function MyOrders() {
  const rows = await myOrders((await requireUser()).id);
  return (
    <>
      <PageHeader title="Your orders" />
      <Card className="p-0">
        {rows.length === 0 ? <p className="p-8 text-neutral-600">Nothing ordered yet.</p> : (
          <ul className="divide-y divide-neutral-200">{rows.map((o) => <li key={o.number}><Link href={`/market/orders/${o.token}`} className="press flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-neutral-50"><span><span className="block font-medium">{o.shop}</span><span className="text-sm text-neutral-600">{orderNo(o.number)}, {timeAgo(o.createdAt)}</span></span><span className="flex items-center gap-4"><span className="tabular-nums">{money(o.totalFils)}</span><StatusPill status={o.status} label={ORDER_LABEL[o.status]} /></span></Link></li>)}</ul>
        )}
      </Card>
    </>
  );
}
