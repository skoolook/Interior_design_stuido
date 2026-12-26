import type { Metadata } from "next";
import Link from "next/link";
import { addDays, dayText, daysBetween, moneyShort, qtyText, today } from "@/lib/procurement";
import { holdUps } from "@/lib/profit";
import { asideNow } from "@/lib/instead-service";
import { getOverview, procurementContext } from "@/lib/procurement-data";
import { Material } from "@/components/material";
import { PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { DeliveryText, Empty, OrdersTable, Section, Stat, Table, linkClass, num, td } from "./parts";

export const metadata: Metadata = { title: "Procurement" };

export default async function ProcurementPage() {
  const { studioId, costs, approve, manage } = await procurementContext();
  const [{ projects, orders, items, invoices, openRfqs, committed }, aside] = await Promise.all([getOverview(studioId), asideNow(studioId)]);
  const now = today();

  const waiting = orders.filter((o) => o.status === "pending_approval");
  const unfinished = orders.filter((o) => o.status === "draft" || o.status === "approved");
  const deliveries = orders.filter((o) => o.open).sort((a, b) => (a.due ?? "9999").localeCompare(b.due ?? "9999"));
  const late = deliveries.filter((o) => o.daysLate > 0);
  const urgent = items
    .filter((i) => i.urgency !== "ok")
    .sort((a, b) => a.orderByDay!.localeCompare(b.orderByDay!));
  const stuck = costs
    ? holdUps({
        orders,
        invoices,
        rfqs: openRfqs.map((r) => ({
          ...r,
          // Ready once everyone has answered, or the day after the deadline if any quote came in.
          ready:
            r.quoted === 0
              ? null
              : r.answered === r.invited && r.lastAnswer
                ? new Date(r.lastAnswer)
                : r.dueOn < now
                  ? new Date(`${addDays(r.dueOn, 1)}T00:00:00+04:00`)
                  : null,
        })),
      })
    : [];
  const toPay = invoices.filter((i) => i.status === "approved");
  const pending = invoices.filter((i) => i.status === "pending");
  const jobOf = (leadId: string) => projects.find((p) => p.leadId === leadId)?.title ?? "";

  return (
    <>
      <PageHeader title="Procurement" description="Everything your jobs need to buy, from the first quote request to the paid invoice." />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Items to order now" value={String(urgent.length)} hint={`${urgent.filter((i) => i.urgency === "late").length} already past the order date`} alert={urgent.some((i) => i.urgency === "late")} />
        <Stat label="Late deliveries" value={String(late.length)} hint={`${deliveries.length} ${deliveries.length === 1 ? "order" : "orders"} on the way`} alert={late.length > 0} />
        {costs && (
          <>
            <Stat label="Orders to approve" value={String(waiting.length)} hint={moneyShort(waiting.reduce((s, o) => s + o.netFils, 0))} />
            <Stat
              label="Invoices to pay"
              value={moneyShort(toPay.reduce((s, i) => s + i.netFils + i.vatFils, 0))}
              hint={`${toPay.length} approved, ${pending.length} to check`}
            />
          </>
        )}
      </div>

      {aside.length > 0 && (
        <Section title="Not what the client approved" aside={<span className="text-sm text-neutral-600">Set aside</span>}>
          <ul className="divide-y divide-neutral-100">
            {aside.map((a) => (
              <li key={a.receiptId + a.lineId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div><Link className={linkClass} href={`/procurement/orders/${a.poId}#aside`}>{a.instead} came in place of {a.name}</Link><p className="text-neutral-600">{a.supplier}, {a.number}, {a.job}</p></div>
                <Tag tone="amber">{a.outcome === "asked" ? `Client answers${a.dueOn ? ` by ${dayText(a.dueOn)}` : ""}` : "To decide"}</Tag>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {stuck.length > 0 && (
        <Section title="Stuck: act on these first" aside={<span className="text-sm text-neutral-500">{stuck.length} waiting too long</span>}>
          <Table label="Work that is stuck" head={["What", "Who acts", { label: "Waiting", right: true }, { label: "Before VAT", right: true }]}>
            {stuck.slice(0, 10).map((h) => (
              <tr key={h.key}>
                <td className={td}><Link className={linkClass} href={h.href}>{h.what}</Link></td>
                <td className={td}>{h.who}</td>
                <td className={num}>{h.days} {h.days === 1 ? "day" : "days"}</td>
                <td className={num}>{h.valueFils ? moneyShort(h.valueFils) : "—"}</td>
              </tr>
            ))}
          </Table>
          {stuck.length > 10 && <p className="px-5 py-3 text-sm text-neutral-500">And {stuck.length - 10} more.</p>}
        </Section>
      )}

      {costs && waiting.length > 0 && (
        <Section title={approve ? "Waiting for your approval" : "Waiting for approval"}>
          <Table label="Orders waiting for approval" head={["Order", "Supplier", "Job", { label: "Before VAT", right: true }]}>
            {waiting.map((o) => (
              <tr key={o.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/orders/${o.id}`}>{o.number}</Link></td>
                <td className={td}>{o.supplier}</td>
                <td className={td}>{o.job}</td>
                <td className={num}>{moneyShort(o.netFils)}</td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      {manage && unfinished.length > 0 && (
        <Section title="Finish these orders" aside={<span className="text-sm text-neutral-500">Drafts, and approved orders not sent yet</span>}>
          <OrdersTable orders={unfinished.slice(0, 15)} costs={costs} />
          {unfinished.length > 15 && <p className="px-5 py-3 text-sm"><Link className={linkClass} href="/procurement/orders">See all {unfinished.length}</Link></p>}
        </Section>
      )}

      {urgent.length > 0 && (
        <Section title="Order these now">
          <Table label="Items to order now" head={["Item", "Job", { label: "To order", right: true }, "Order by", "Needed on site"]}>
            {urgent.slice(0, 15).map((i) => (
              <tr key={i.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/projects/${i.leadId}`}>{i.name}</Link>{i.stage === "preparing" && <> <Tag tone="amber">Order not sent yet</Tag></>}</td>
                <td className={td}>{jobOf(i.leadId)}</td>
                <td className={num}>{qtyText(i.unplaced, i.unit)}</td>
                <td className={td}>
                  <span className="mr-2 whitespace-nowrap">{dayText(i.orderByDay)}</span>
                  {i.urgency === "late" && <Tag tone="red">{daysBetween(i.orderByDay!, now)} days late</Tag>}
                </td>
                <td className={`${td} whitespace-nowrap`}>{dayText(i.requiredOn)}</td>
              </tr>
            ))}
          </Table>
          {urgent.length > 15 && <p className="px-5 py-3 text-sm text-neutral-500">And {urgent.length - 15} more on the job pages.</p>}
        </Section>
      )}

      <Section title="Deliveries on the way" aside={<Link className={`text-sm ${linkClass}`} href="/procurement/orders">All orders</Link>}>
        {deliveries.length === 0 ? (
          <Empty>No orders are with suppliers right now.</Empty>
        ) : (
          <Table label="Deliveries" head={["Order", "Supplier", "Job", "Delivery"]}>
            {deliveries.slice(0, 10).map((o) => (
              <tr key={o.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/orders/${o.id}`}>{o.number}</Link></td>
                <td className={td}>{o.supplier}</td>
                <td className={td}>{o.job}</td>
                <td className={td}><DeliveryText order={o} /></td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      {costs && openRfqs.length > 0 && (
        <Section title="Open quote requests">
          <Table label="Open quote requests" head={["Request", "Job", "Quotes in", "Deadline"]}>
            {openRfqs.map((r) => (
              <tr key={r.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/rfqs/${r.id}`}>{r.number}</Link> {r.title}</td>
                <td className={td}>{r.job}</td>
                <td className={td}>{r.quoted} of {r.invited}</td>
                <td className={td}>
                  <span className="mr-2 whitespace-nowrap">{dayText(r.dueOn)}</span>
                  {r.dueOn < now ? <Tag tone="amber">Ready to award</Tag> : r.answered === r.invited ? <Tag tone="solid">All answered</Tag> : null}
                </td>
              </tr>
            ))}
          </Table>
        </Section>
      )}

      <Section title="Jobs">
        {projects.length === 0 ? (
          <Empty>Jobs show up here once a lead is marked as won.</Empty>
        ) : (
          <ul className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
            {projects.map((p) => {
              const spent = committed.get(p.leadId) ?? 0;
              const over = !!p.budgetFils && spent > p.budgetFils;
              return (
                <li key={p.leadId}>
                  <Link href={`/procurement/projects/${p.leadId}`} className="lift block h-full overflow-hidden rounded-2xl border border-black/5 bg-white text-sm shadow-card">
                    <Material id={p.leadId} className="h-20" />
                    <span className="block p-4">
                      <span className="flex items-start justify-between gap-2">
                        <span className="font-medium">{p.title}</span>
                        {!p.started ? <Tag>Not started</Tag> : over && <Tag tone="red">Over</Tag>}
                      </span>
                      <span className="mt-1 block text-neutral-600">{p.client}{p.handoverDate && `, handover ${dayText(p.handoverDate)}`}</span>
                      {costs && !!p.budgetFils && (
                        <>
                          <span className="mt-4 block h-1.5 overflow-hidden rounded-full bg-neutral-200">
                            <span className={`grow-x block h-full rounded-full ${over ? "bg-red-700" : "bg-neutral-900"}`} style={{ width: `${Math.min(100, (spent / p.budgetFils) * 100)}%` }} />
                          </span>
                          <span className="mt-2 block tabular-nums text-neutral-600">{moneyShort(spent)} ordered of {moneyShort(p.budgetFils)}</span>
                        </>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}
