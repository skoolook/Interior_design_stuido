import Link from "next/link";
import type { ReactNode } from "react";
import { PO_STATUS_LABEL, PROGRESS_LABEL, moneyShort } from "@/lib/procurement";
import type { PoStatus } from "@/db/schema";
import type { OrderRow } from "@/lib/procurement-data";
import { timeAgo } from "@/lib/leads";
import { ENGLISH, type Tongue } from "@/lib/say";
import { Card, cx } from "@/components/ui";
import { Tag } from "../leads/badges";

export function PoTag({ status, speaks = ENGLISH }: { status: PoStatus; speaks?: Tongue }) {
  const tone = (
    {
      draft: "quiet",
      pending_approval: "amber",
      approved: "outline",
      sent: "outline",
      acknowledged: "outline",
      closed: "quiet",
      cancelled: "red",
    } as const
  )[status];
  return <Tag tone={tone}>{speaks.t(PO_STATUS_LABEL[status])}</Tag>;
}

/** A table that scrolls sideways on a phone instead of breaking the page. */
export function Table({ head, children, label }: { head: (string | { label: string; right: true })[]; children: ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className="w-full text-start text-sm">
        <thead>
          <tr className="border-b border-neutral-200 text-xs text-neutral-500">
            {head.map((h) => {
              const right = typeof h !== "string";
              const text = right ? h.label : h;
              return (
                <th key={text} scope="col" className={cx("whitespace-nowrap px-4 py-2.5 font-medium", right ? "text-end" : "text-start")}>
                  {text}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100 [&_td]:min-w-32 [&>tr]:transition-colors [&>tr:hover]:bg-neutral-50">{children}</tbody>
      </table>
    </div>
  );
}
export const td = "px-4 py-3 align-top";
export const num = "px-4 py-3 align-top text-end tabular-nums whitespace-nowrap";

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-8 text-center text-sm text-neutral-500">{children}</p>;
}

export function Section({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <Card className="mb-6 p-0" id={id}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-5 py-3">
        <h2 className="font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </Card>
  );
}

export function Stat({ label, value, hint, alert }: { label: string; value: string; hint?: string; alert?: boolean }) {
  return (
    <div className={cx("stat min-w-0 rounded-[1.75rem] border p-4 shadow-card backdrop-blur-xl sm:p-6", alert ? "stat-hot border-transparent" : "border-white/60 bg-white/75")}>
      <p className={cx("text-sm font-medium", alert ? "" : "text-neutral-600")}>{label}</p>
      <p className="mt-2 text-xl font-semibold tracking-[-0.03em] tabular-nums sm:text-2xl xl:text-[1.7rem]">{value}</p>
      {hint && <p className={cx("mt-1.5 text-xs", alert ? "" : "text-neutral-600")}>{hint}</p>}
    </div>
  );
}

export const linkClass = "link";
export const buttonLink = "inline-flex items-center press rounded-full px-5 py-2 text-sm font-medium";

export function OrdersTable({ orders, costs, showJob = true, speaks = ENGLISH }: { orders: OrderRow[]; costs: boolean; showJob?: boolean; speaks?: Tongue }) {
  const { t } = speaks;
  return (
    <Table
      label={t("Purchase orders")}
      head={[t("Order"), t("Delivery date"), t("Supplier"), ...(showJob ? [t("Job")] : []), t("Status"), ...(costs ? [{ label: t("Before VAT"), right: true as const }] : [])]}
    >
      {orders.map((o) => (
        <tr key={o.id}>
          <td className={td}>
            <Link href={`/procurement/orders/${o.id}`} className={cx(linkClass, "whitespace-nowrap")}>{o.number}</Link>
          </td>
          <td className={td}><DeliveryText order={o} speaks={speaks} /></td>
          <td className={td}><bdi>{o.supplier}</bdi></td>
          {showJob && <td className={td}><bdi>{o.job}</bdi></td>}
          <td className={td}><PoTag status={o.status} speaks={speaks} /></td>
          {costs && <td className={num}>{moneyShort(o.netFils)}</td>}
        </tr>
      ))}
    </Table>
  );
}

export function DeliveryText({ order: o, speaks: { t, day } = ENGLISH }: { order: OrderRow; speaks?: Tongue }) {
  if (o.delivery === "full") return <Tag tone="solid">{t("Delivered")}</Tag>;
  if (o.status === "cancelled" || o.status === "closed") return <span className="text-neutral-500">—</span>;
  return (
    <div className="space-y-1">
      <p className="whitespace-nowrap">{o.due ? t("Due on {day}", { day: day(o.due) }) : t("No date set")}</p>
      <p className="flex flex-wrap gap-1">
        {o.daysLate > 0 && <Tag tone="red">{t("{n} days late", { n: o.daysLate })}</Tag>}
        {o.daysLate === 0 && o.slipDays > 0 && <Tag tone="amber">{t("{n} days after your date", { n: o.slipDays })}</Tag>}
        {o.delivery === "part" && <Tag>{t("Part delivered")}</Tag>}
        {o.open && o.progress !== "not_started" && <Tag>{t(PROGRESS_LABEL[o.progress])}</Tag>}
      </p>
    </div>
  );
}

export function EventLog({ events, ago = timeAgo, none = "Nothing yet." }: { /** Read with `readDone` first where the page speaks Arabic. */ events: { id: string; actor: string; body: string; createdAt: Date }[]; ago?: (d: Date) => string; none?: string }) {
  if (events.length === 0) return <Empty>{none}</Empty>;
  return (
    <ol className="space-y-4 p-5 text-sm">
      {events.map((e) => (
        <li key={e.id}>
          <p className="text-xs text-neutral-500">
            <span className="font-medium text-neutral-700"><bdi>{e.actor}</bdi></span> · {ago(e.createdAt)}
          </p>
          <p dir="auto" className="rtl:text-right">{e.body}</p>
        </li>
      ))}
    </ol>
  );
}
