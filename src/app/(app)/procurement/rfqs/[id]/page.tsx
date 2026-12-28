import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelRfq, inviteToRfq } from "@/app/actions/procurement";
import { getStudioSettings } from "@/lib/lead-data";
import { timeAgo } from "@/lib/leads";
import { TierTag } from "../../suppliers/rating";
import { analyse } from "@/lib/bargain-service";
import { checkOffer, differsText, POINT_LABEL } from "@/lib/spec-check";
import { dayText, lineTotal, moneyShort, plural, qtyText, today } from "@/lib/procurement";
import { activeSuppliers, getRfq, listSuppliers, procurementContext } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { ShareLink } from "@/components/share-link";
import { Card, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../../leads/badges";
import { Empty, PoTag, Section, Table, linkClass, num, td } from "../../parts";
import { AskForm } from "./ask-form";
import { AwardForm } from "./award-form";

export const metadata: Metadata = { title: "Quote request" };

export default async function RfqPage({ params }: PageProps<"/procurement/rfqs/[id]">) {
  const { ctx, studioId, manage } = await procurementContext("view_costs");
  const data = await getRfq(studioId, (await params).id);
  if (!data) notFound();
  const { rfq, quotes, job, orders } = data;
  const [settings, scored, options] = await Promise.all([
    getStudioSettings(studioId),
    listSuppliers(studioId),
    manage ? activeSuppliers(studioId) : [],
  ]);
  const found = (await analyse(studioId, rfq.id, { full: data, scored }))!;
  const items = data.items.map((i) => ({ ...i, last: found.items.find((x) => x.id === i.id)!.last }));
  const open = rfq.status === "open";
  const nameOf = (quoteId: string) => quotes.find((q) => q.id === quoteId)!.supplier.name;
  const asks = found.asks.map((a) => { const i = items.find((x) => x.id === a.itemId)!; return { ...a, supplier: nameOf(a.quoteId), name: i.name, unit: i.unit, quantity: i.quantity }; });
  const canAsk = open && manage && rfq.dueOn >= today();
  const first = Object.fromEntries(found.asked.map((a) => [`${a.quoteId}:${a.rfqItemId}`, a.rateFils]));
  const budget = found.advice ? items.reduce((s, i) => s + (found.advice!.picks[i.id] && i.budgetRateFils ? lineTotal(i.quantity, i.budgetRateFils) : 0), 0) : 0;
  const quoted = quotes.filter((q) => q.status === "quoted");
  const others = options.filter((o) => !quotes.some((q) => q.supplierId === o.id));

  return (
    <>
      <Link href={`/procurement/projects/${rfq.leadId}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {job}</Link>
      <div className="mt-2" />
      <PageHeader
        title={`${rfq.number}: ${rfq.title}`}
        description={`Quotes due by ${dayText(rfq.dueOn)}`}
        actions={<Tag tone={open ? "outline" : rfq.status === "awarded" ? "solid" : "quiet"}>{{ open: "Open", awarded: "Awarded", cancelled: "Cancelled" }[rfq.status]}</Tag>}
      />

      {orders.length > 0 && (
        <Section title="Orders from this request">
          <ul className="divide-y divide-neutral-100">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <Link className={linkClass} href={`/procurement/orders/${o.id}`}>{o.number}</Link> <PoTag status={o.status} />
              </li>
            ))}
          </ul>
          {rfq.awardReason && <p className="border-t border-neutral-100 px-5 py-3 text-sm">Reason given: {rfq.awardReason}</p>}
        </Section>
      )}

      {found.advice && open && (
        <section aria-label="What the quotes say" className="mb-6 rounded-3xl bg-neutral-900 p-6 text-white shadow-card sm:p-8">
          <p className="text-neutral-300">Best buy{found.advice && ` from ${[...new Set(Object.values(found.advice.picks))].map(nameOf).join(" and ")}`}</p>
          <p className="mt-1 text-4xl font-semibold tracking-[-0.03em] tabular-nums sm:text-5xl">{moneyShort(found.advice.totalFils)}</p>
          <ul className="mt-3 space-y-1 text-neutral-300">
            {budget > 0 && <li>{moneyShort(Math.abs(budget - found.advice.totalFils))} {budget >= found.advice.totalFils ? "under" : "over"} your budget, delivery included.</li>}
            {found.loweredFils > 0 && <li>Asking has brought prices down by {moneyShort(found.loweredFils)}.</li>}
            {found.waiting.length > 0 && <li>{plural(found.waiting.length, "price")} asked about, still waiting: {[...new Set(found.waiting.map((w) => nameOf(w.quoteId)))].join(", ")}.</li>}
            {canAsk && found.couldSaveFils > 0 && <li className="font-medium text-white">Asking for better prices could save {moneyShort(found.couldSaveFils)} more.</li>}
          </ul>
        </section>
      )}
      {canAsk && asks.length + found.terms.length > 0 && <Section title={asks.length ? "Ask for a better price" : "Ask for more time to pay"}><AskForm key={asks.map((a) => `${a.quoteId}${a.itemId}${a.rateFils}`).join() + found.terms.length} rfqId={rfq.id} rows={asks} terms={found.terms} /></Section>}

      <Section title="Suppliers" aside={open && <span className="text-sm text-neutral-500">Send each supplier their own link</span>}>
        <ul className="divide-y divide-neutral-100">
          {quotes.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="text-sm">
                <Link className={linkClass} href={`/procurement/suppliers/${q.supplierId}`}>{q.supplier.name}</Link>{" "}
                <Tag tone={q.status === "quoted" ? "outline" : q.status === "declined" ? "red" : "quiet"}>
                  {q.status === "quoted" ? "Quoted" : q.status === "declined" ? "Declined" : q.viewedAt ? "Opened the link" : "Waiting"}
                </Tag>
                {q.submittedAt && <span className="ml-2 text-xs text-neutral-500">{timeAgo(q.submittedAt)}</span>}
                {(() => { const r = scored.find((s) => s.id === q.supplierId)?.rating; return r && <span className="ml-2 inline-flex flex-wrap items-center gap-2 text-xs text-neutral-600"><TierTag tier={r.tier} />{r.points != null && `${r.points} of 100`}{(r.weak[0] ?? r.strong[0]) && <span>{r.weak[0] ?? r.strong[0]}</span>}</span>; })()}
                {q.note && <p className="mt-1 text-neutral-600">{q.note}</p>}
                {q.paymentTerms && <p className="mt-1 text-xs text-neutral-500">Terms: {q.paymentTerms}</p>}
                {q.termsAskedAt && <p className="mt-1 text-xs text-neutral-600">{q.termsYes == null ? `Asked for ${q.termsDays} days to pay, no answer yet` : q.termsYes ? `Gave you ${q.termsDays} days to pay` : `Wouldn't give ${q.termsDays} days to pay`}</p>}
              </div>
              {open && manage && (
                <div className="flex flex-wrap items-center gap-3">
                  <ShareLink
                    path={`/rfq/${q.token}`}
                    subject={`Quote request ${rfq.number} from ${ctx.studio.name}`}
                    message={found.waiting.some((w) => w.quoteId === q.id) ? `Hello, ${ctx.studio.name} would like to order from you and asks for a better price on ${rfq.number}. Please answer here:` : `Hello, ${ctx.studio.name} would like your quote for ${rfq.title} (${rfq.number}) by ${dayText(rfq.dueOn)}. Please enter your prices here:`}
                    phone={q.supplier.phone}
                    email={q.supplier.email}
                  />
                  <Link className="text-xs link" href={`/procurement/quotes/${q.id}`}>
                    {q.status === "quoted" ? "Edit quote" : "Enter quote"}
                  </Link>
                </div>
              )}
            </li>
          ))}
        </ul>
        {open && manage && others.length > 0 && (
          <div className="border-t border-neutral-100 p-5">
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
            key={quoted.map((q) => `${q.id}${q.submittedAt?.getTime()}`).join() + (found.advice?.totalFils ?? "")}
            rfqId={rfq.id}
            items={items}
            minQuotes={settings.minQuotes}
            todayDay={today()}
            editable={open && manage}
            advice={found.advice}
            firsts={first}
            quotes={quoted.map((q) => ({
              id: q.id,
              supplier: q.supplier.name,
              score: scored.find((s) => s.id === q.supplierId)?.score.overall ?? null,
              validUntil: q.validUntil,
              deliveryFils: q.deliveryFils,
              leadTimeDays: q.leadTimeDays,
              rates: Object.fromEntries(q.lines.map((l) => [l.rfqItemId, l.rateFils])),
              notes: Object.fromEntries(q.lines.map((l) => [l.rfqItemId, l.note])),
              other: found.other[q.id],
              checks: Object.fromEntries(q.lines.flatMap((l) => {
                const i = items.find((x) => x.id === l.rfqItemId), c = i && l.note ? checkOffer(`${i.name} ${i.spec ?? ""}`, l.note) : null;
                return c ? [[l.rfqItemId, { bad: differsText(c.differs), good: c.same.map((p) => POINT_LABEL[p].toLowerCase()).join(", "), ask: c.silent.map((p) => POINT_LABEL[p].toLowerCase()).join(", ") }]] : [];
              })),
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
