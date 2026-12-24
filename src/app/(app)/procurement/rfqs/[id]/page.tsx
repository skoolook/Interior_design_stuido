import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelRfq, inviteToRfq } from "@/app/actions/procurement";
import { getStudioSettings } from "@/lib/lead-data";
import { timeAgo } from "@/lib/leads";
import { dayText, qtyText, today } from "@/lib/procurement";
import { activeSuppliers, getRfq, listSuppliers, procurementContext } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { ShareLink } from "@/components/share-link";
import { Card, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../../leads/badges";
import { Empty, PoTag, Section, Table, linkClass, num, td } from "../../parts";
import { AwardForm } from "./award-form";

export const metadata: Metadata = { title: "Quote request" };

export default async function RfqPage({ params }: PageProps<"/procurement/rfqs/[id]">) {
  const { ctx, studioId, manage } = await procurementContext("view_costs");
  const data = await getRfq(studioId, (await params).id);
  if (!data) notFound();
  const { rfq, items, quotes, job, orders } = data;
  const [settings, scored, options] = await Promise.all([
    getStudioSettings(studioId),
    listSuppliers(studioId),
    manage ? activeSuppliers(studioId) : [],
  ]);
  const open = rfq.status === "open";
  const quoted = quotes.filter((q) => q.status === "quoted");
  const others = options.filter((o) => !quotes.some((q) => q.supplierId === o.id));

  return (
    <>
      <Link href={`/procurement/projects/${rfq.leadId}`} className="text-sm text-stone-600 hover:text-stone-900">← {job}</Link>
      <div className="mt-2" />
      <PageHeader
        title={`${rfq.number}: ${rfq.title}`}
        description={`Quotes due by ${dayText(rfq.dueOn)}`}
        actions={<Tag tone={open ? "violet" : rfq.status === "awarded" ? "teal" : "stone"}>{{ open: "Open", awarded: "Awarded", cancelled: "Cancelled" }[rfq.status]}</Tag>}
      />

      {orders.length > 0 && (
        <Section title="Orders from this request">
          <ul className="divide-y divide-stone-100">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <Link className={linkClass} href={`/procurement/orders/${o.id}`}>{o.number}</Link> <PoTag status={o.status} />
              </li>
            ))}
          </ul>
          {rfq.awardReason && <p className="border-t border-stone-100 px-5 py-3 text-sm">Reason given: {rfq.awardReason}</p>}
        </Section>
      )}

      <Section title="Suppliers" aside={open && <span className="text-sm text-stone-500">Send each supplier their own link</span>}>
        <ul className="divide-y divide-stone-100">
          {quotes.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="text-sm">
                <Link className={linkClass} href={`/procurement/suppliers/${q.supplierId}`}>{q.supplier.name}</Link>{" "}
                <Tag tone={q.status === "quoted" ? "teal" : q.status === "declined" ? "red" : "stone"}>
                  {q.status === "quoted" ? "Quoted" : q.status === "declined" ? "Declined" : q.viewedAt ? "Opened the link" : "Waiting"}
                </Tag>
                {q.submittedAt && <span className="ml-2 text-xs text-stone-500">{timeAgo(q.submittedAt)}</span>}
                {q.note && <p className="mt-1 text-stone-600">{q.note}</p>}
                {q.paymentTerms && <p className="mt-1 text-xs text-stone-500">Terms: {q.paymentTerms}</p>}
              </div>
              {open && manage && (
                <div className="flex flex-wrap items-center gap-3">
                  <ShareLink
                    path={`/rfq/${q.token}`}
                    subject={`Quote request ${rfq.number} from ${ctx.studio.name}`}
                    message={`Hello, ${ctx.studio.name} would like your quote for ${rfq.title} (${rfq.number}) by ${dayText(rfq.dueOn)}. Please enter your prices here:`}
                    phone={q.supplier.phone}
                    email={q.supplier.email}
                  />
                  <Link className="text-xs font-medium text-teal-700 hover:underline" href={`/procurement/quotes/${q.id}`}>
                    {q.status === "quoted" ? "Edit quote" : "Enter quote"}
                  </Link>
                </div>
              )}
            </li>
          ))}
        </ul>
        {open && manage && others.length > 0 && (
          <div className="border-t border-stone-100 p-5">
            <ActionForm action={inviteToRfq} hidden={{ id: rfq.id }} buttons={[{ label: "Add supplier", variant: "secondary" }]}>
              <Select name="supplierId" aria-label="Another supplier" defaultValue="" required className="max-w-xs">
                <option value="" disabled>Ask another supplier</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </ActionForm>
          </div>
        )}
      </Section>

      {quoted.length > 0 ? (
        <Section title="Compare quotes">
          <AwardForm
            // Starts the selection afresh when another quote arrives.
            key={quoted.map((q) => `${q.id}${q.submittedAt?.getTime()}`).join()}
            rfqId={rfq.id}
            items={items}
            minQuotes={settings.minQuotes}
            todayDay={today()}
            editable={open && manage}
            quotes={quoted.map((q) => ({
              id: q.id,
              supplier: q.supplier.name,
              score: scored.find((s) => s.id === q.supplierId)?.score.overall ?? null,
              validUntil: q.validUntil,
              deliveryFils: q.deliveryFils,
              leadTimeDays: q.leadTimeDays,
              rates: Object.fromEntries(q.lines.map((l) => [l.rfqItemId, l.rateFils])),
              notes: Object.fromEntries(q.lines.map((l) => [l.rfqItemId, l.note])),
            }))}
          />
        </Section>
      ) : (
        <Section title="Items">
          <Table label="Items" head={["Item", "Specification", { label: "Quantity", right: true }]}>
            {items.map((i) => (
              <tr key={i.id}>
                <td className={`${td} font-medium`}>{i.name}</td>
                <td className={td}>{i.spec ?? "—"}</td>
                <td className={num}>{qtyText(i.quantity, i.unit)}</td>
              </tr>
            ))}
          </Table>
          <Empty>Quotes appear here side by side as they come in.</Empty>
        </Section>
      )}
      {open && manage && (
        <Card>
          <ActionForm action={cancelRfq} hidden={{ id: rfq.id }} buttons={[{ label: "Cancel this request", variant: "danger", confirm: "Cancel this quote request? Suppliers won't be able to answer it." }]} />
        </Card>
      )}
    </>
  );
}
