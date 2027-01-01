import type { Metadata } from "next";
import Link from "next/link";
import { addDays, daysBetween, moneyShort, today } from "@/lib/procurement";
import { holdUps } from "@/lib/profit";
import { asideNow } from "@/lib/instead-service";
import { getOverview, procurementContext } from "@/lib/procurement-data";
import { Material } from "@/components/material";
import { readMore } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { DeliveryText, Empty, OrdersTable, Section, Stat, Table, linkClass, num, td } from "./parts";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Procurement" };

export default async function ProcurementPage({ searchParams }: PageProps<"/procurement">) {
  const { studioId, costs, approve, manage } = await procurementContext();
  const [{ projects, orders, items, invoices, openRfqs, committed }, aside] = await Promise.all([getOverview(studioId), asideNow(studioId)]);
  const now = today();
  const speaks = await tongue(), { t, day, qty, list, around } = speaks;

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
  const cut = longer(await searchParams, t), yes = cut("approve", waiting, { step: 15 }), asks = cut("requests", openRfqs, { step: 15, text: (r) => `${r.number} ${r.title} ${r.job}` }), jobs = cut("jobs", projects, { text: (p) => `${p.title} ${p.client}` }), swaps = cut("aside", aside, { step: 15 });
  const jobOf = (leadId: string) => projects.find((p) => p.leadId === leadId)?.title ?? "";

  return (
    <div {...around}>
      <PageHeader title={t("Procurement")} description={t("Everything your jobs need to buy, from the first quote request to the paid invoice.")} />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("Items to order now")} value={String(urgent.length)} hint={t("{n} already past the order date", { n: urgent.filter((i) => i.urgency === "late").length })} alert={urgent.some((i) => i.urgency === "late")} />
        <Stat label={t("Late deliveries")} value={String(late.length)} hint={t(deliveries.length === 1 ? "{n} order on the way" : "{n} orders on the way", { n: deliveries.length })} alert={late.length > 0} />
        {costs && (
          <>
            <Stat label={t("Orders to approve")} value={String(waiting.length)} hint={moneyShort(waiting.reduce((s, o) => s + o.netFils, 0))} />
            <Stat
              label={t("Invoices to pay")}
              value={moneyShort(toPay.reduce((s, i) => s + i.netFils + i.vatFils, 0))}
              hint={t("{n} approved, {m} to check", { n: toPay.length, m: pending.length })}
            />
          </>
        )}
      </div>

      {aside.length > 0 && (
        <Section title={t("Not what the client approved")} aside={<span className="text-sm text-neutral-600">{t("Set aside")}</span>}>
          <ul className="divide-y divide-neutral-100">
            {swaps.rows.map((a) => (
              <li key={a.receiptId + a.lineId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <div><Link className={linkClass} href={`/procurement/orders/${a.poId}#aside`}>{t("{a} came in place of {b}", { a: a.instead!, b: a.name })}</Link><p className="text-neutral-600"><bdi>{a.supplier}, {a.number}, {a.job}</bdi></p></div>
                <Tag tone="amber">{a.outcome === "asked" ? a.dueOn ? t("Client answers by {day}", { day: day(a.dueOn) }) : t("Client answers") : t("To decide")}</Tag>
              </li>
            ))}
          </ul>
          {swaps.more}
        </Section>
      )}

      {stuck.length > 0 && (
        <Section title={t("Stuck: act on these first")} aside={<span className="text-sm text-neutral-500">{t("{n} waiting too long", { n: stuck.length })}</span>}>
          <Table label={t("Work that is stuck")} head={[t("What"), t("Who acts"), { label: t("Waiting"), right: true }, { label: t("Before VAT"), right: true }]}>
            {stuck.slice(0, 10).map((h) => (
              <tr key={h.key}>
                <td className={td}><Link className={linkClass} href={h.href}><bdi>{readMore(speaks, h.what)}</bdi></Link></td>
                <td className={td}><bdi>{readMore(speaks, h.who)}</bdi></td>
                <td className={num}>{t(h.days === 1 ? "{n} day" : "{n} days", { n: h.days })}</td>
                <td className={num}>{h.valueFils ? moneyShort(h.valueFils) : "—"}</td>
              </tr>
            ))}
          </Table>
          {stuck.length > 10 && <p className="px-5 py-3 text-sm text-neutral-500">{t("And {n} more.", { n: stuck.length - 10 })}</p>}
        </Section>
      )}

      {costs && waiting.length > 0 && (
        <Section title={approve ? t("Waiting for your approval") : t("Waiting for approval")}>
          <Table label={t("Orders waiting for approval")} head={[t("Order"), t("Supplier"), t("Job"), { label: t("Before VAT"), right: true }]}>
            {yes.rows.map((o) => (
              <tr key={o.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/orders/${o.id}`}>{o.number}</Link></td>
                <td className={td}><bdi>{o.supplier}</bdi></td>
                <td className={td}><bdi>{o.job}</bdi></td>
                <td className={num}>{moneyShort(o.netFils)}</td>
              </tr>
            ))}
          </Table>
          {yes.more}
        </Section>
      )}

      {manage && unfinished.length > 0 && (
        <Section title={t("Finish these orders")} aside={<span className="text-sm text-neutral-500">{t("Drafts, and approved orders not sent yet")}</span>}>
          <OrdersTable orders={unfinished.slice(0, 15)} costs={costs} speaks={speaks} />
          {unfinished.length > 15 && <p className="px-5 py-3 text-sm"><Link className={linkClass} href="/procurement/orders">{t("See all {n}", { n: unfinished.length })}</Link></p>}
        </Section>
      )}

      {urgent.length > 0 && (
        <Section title={t("Order these now")}>
          <Table label={t("Items to order now")} head={[t("Item"), t("Job"), { label: t("To order"), right: true }, t("Order by"), t("Needed on site")]}>
            {urgent.slice(0, 15).map((i) => (
              <tr key={i.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/projects/${i.leadId}`}><bdi>{i.name}</bdi></Link>{i.stage === "preparing" && <> <Tag tone="amber">{t("Order not sent yet")}</Tag></>}</td>
                <td className={td}><bdi>{jobOf(i.leadId)}</bdi></td>
                <td className={num}>{qty(i.unplaced, i.unit)}</td>
                <td className={td}>
                  <span className="me-2 whitespace-nowrap">{day(i.orderByDay)}</span>
                  {i.urgency === "late" && <Tag tone="red">{t("{n} days late", { n: daysBetween(i.orderByDay!, now) })}</Tag>}
                </td>
                <td className={`${td} whitespace-nowrap`}>{day(i.requiredOn)}</td>
              </tr>
            ))}
          </Table>
          {urgent.length > 15 && <p className="px-5 py-3 text-sm text-neutral-500">{t("And {n} more on the job pages.", { n: urgent.length - 15 })}</p>}
        </Section>
      )}

      <Section title={t("Deliveries on the way")} aside={<Link className={`text-sm ${linkClass}`} href="/procurement/orders">{t("All orders")}</Link>}>
        {deliveries.length === 0 ? (
          <Empty>{t("No orders are with suppliers right now.")}</Empty>
        ) : (
          <Table label={t("Deliveries")} head={[t("Order"), t("Delivery date"), t("Supplier"), t("Job")]}>
            {deliveries.slice(0, 10).map((o) => (
              <tr key={o.id}>
                <td className={td}><Link className={`${linkClass} whitespace-nowrap`} href={`/procurement/orders/${o.id}`}>{o.number}</Link></td>
                <td className={td}><DeliveryText order={o} speaks={speaks} /></td>
                <td className={td}><bdi>{o.supplier}</bdi></td>
                <td className={td}><bdi>{o.job}</bdi></td>
              </tr>
            ))}
          </Table>
        )}
      </Section>

      {costs && openRfqs.length > 0 && (
        <Section title={t("Open quote requests")}>
          {asks.find}
          <Table label={t("Open quote requests")} head={[t("Request"), t("Job"), t("Quotes in"), t("Deadline")]}>
            {asks.rows.map((r) => (
              <tr key={r.id}>
                <td className={td}><Link className={linkClass} href={`/procurement/rfqs/${r.id}`}>{r.number}</Link> <bdi>{r.title}</bdi></td>
                <td className={td}><bdi>{r.job}</bdi></td>
                <td className={td}>{t("{n} of {all}", { n: r.quoted, all: r.invited })}</td>
                <td className={td}>
                  <span className="me-2 whitespace-nowrap">{day(r.dueOn)}</span>
                  {r.dueOn < now ? <Tag tone="amber">{t("Ready to award")}</Tag> : r.answered === r.invited ? <Tag tone="solid">{t("All answered")}</Tag> : null}
                </td>
              </tr>
            ))}
          </Table>
          {asks.more}
        </Section>
      )}

      <Section title={t("Jobs")}>
        {projects.length === 0 ? (
          <Empty>{t("Jobs show up here once a lead is marked as won.")}</Empty>
        ) : (
          <>{jobs.find}<ul className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
            {jobs.rows.map((p) => {
              const spent = committed.get(p.leadId) ?? 0;
              const over = !!p.budgetFils && spent > p.budgetFils;
              return (
                <li key={p.leadId}>
                  <Link href={`/procurement/projects/${p.leadId}`} className="lift block h-full overflow-hidden rounded-2xl border border-black/5 bg-white text-sm shadow-card">
                    <Material id={p.leadId} className="h-20" />
                    <span className="block p-4">
                      <span className="flex items-start justify-between gap-2">
                        <span className="font-medium"><bdi>{p.title}</bdi></span>
                        {!p.started ? <Tag>{t("Not started")}</Tag> : over && <Tag tone="red">{t("Over budget")}</Tag>}
                      </span>
                      <span className="mt-1 block text-neutral-600">{list([p.client, p.handoverDate && t("Handover {day}", { day: day(p.handoverDate) })])}</span>
                      {costs && !!p.budgetFils && (
                        <>
                          <span className="mt-4 block h-1.5 overflow-hidden rounded-full bg-neutral-200">
                            <span className={`grow-x block h-full rounded-full ${over ? "bg-red-700" : "bg-neutral-900"}`} style={{ width: `${Math.min(100, (spent / p.budgetFils) * 100)}%` }} />
                          </span>
                          <span className="mt-2 block tabular-nums text-neutral-600">{t("{a} ordered of {b}", { a: moneyShort(spent), b: moneyShort(p.budgetFils) })}</span>
                        </>
                      )}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>{jobs.more}</>
        )}
      </Section>
    </div>
  );
}
