import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelRfq, inviteToRfq } from "@/app/actions/procurement";
import { getStudioSettings } from "@/lib/lead-data";
import { readMore } from "@/lib/made";
import { writesIn } from "@/lib/supplier-tongue";
import { tongue } from "@/lib/tongue";
import { TierTag } from "../../suppliers/rating";
import type { Tongue } from "@/lib/say";
import type { Advice } from "@/lib/bargain";
import { analyse } from "@/lib/bargain-service";
import { checkOffer, differsText, POINT_LABEL } from "@/lib/spec-check";
import { lineTotal, moneyShort, today } from "@/lib/procurement";
import { activeSuppliers, getRfq, listSuppliers, procurementContext } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { ShareLink } from "@/components/share-link";
import { Card, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../../leads/badges";
import { Empty, PoTag, Section, Table, linkClass, num, td } from "../../parts";
import { AskForm } from "./ask-form";
import { AwardForm } from "./award-form";

export const metadata: Metadata = { title: "Quote request" };

/** Why the dearer ones were chosen, in the words of whoever reads it. */
const reasonIn = (speaks: Tongue, items: { id: string; name: string }[], a: Advice) =>
  items.filter((i) => a.notes[i.id] && a.notes[i.id] !== "Lowest price").map((i) => `${i.name}: ${readMore(speaks, a.notes[i.id])}`).join(". ") || speaks.t("Lowest price for every item");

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
  const speaks = await tongue(), { t, day, qty, ago, lang, around, back } = speaks, comma = lang === "ar" ? "، " : ", ";
  const names = (all: string[]) => [...new Set(all)].join(lang === "ar" ? " و" : " and "), point = (p: keyof typeof POINT_LABEL) => (lang === "ar" ? t(POINT_LABEL[p]) : POINT_LABEL[p].toLowerCase());
  const open = rfq.status === "open";
  const nameOf = (quoteId: string) => quotes.find((q) => q.id === quoteId)!.supplier.name;
  const asks = found.asks.map((a) => { const i = items.find((x) => x.id === a.itemId)!; return { ...a, why: readMore(speaks, a.why), supplier: nameOf(a.quoteId), name: i.name, unit: i.unit, quantity: i.quantity }; });
  const canAsk = open && manage && rfq.dueOn >= today();
  const first = Object.fromEntries(found.asked.map((a) => [`${a.quoteId}:${a.rfqItemId}`, a.rateFils]));
  const budget = found.advice ? items.reduce((s, i) => s + (found.advice!.picks[i.id] && i.budgetRateFils ? lineTotal(i.quantity, i.budgetRateFils) : 0), 0) : 0;
  const quoted = quotes.filter((q) => q.status === "quoted");
  const others = options.filter((o) => !quotes.some((q) => q.supplierId === o.id));

  return (
    <div {...around}>
      <Link href={`/procurement/projects/${rfq.leadId}`} className="text-sm text-neutral-600 hover:text-neutral-900">{back} <bdi>{job}</bdi></Link>
      <div className="mt-2" />
      <PageHeader
        title={`${rfq.number}: ${rfq.title}`}
        description={t("Quotes due by {day}", { day: day(rfq.dueOn) })}
        actions={<Tag tone={open ? "outline" : rfq.status === "awarded" ? "solid" : "quiet"}>{t({ open: "Still open", awarded: "Awarded", cancelled: "Cancelled" }[rfq.status])}</Tag>}
      />

      {orders.length > 0 && (
        <Section title={t("Orders from this request")}>
          <ul className="divide-y divide-neutral-100">
            {orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                <Link className={linkClass} href={`/procurement/orders/${o.id}`}>{o.number}</Link> <PoTag speaks={speaks} status={o.status} />
              </li>
            ))}
          </ul>
          {rfq.awardReason && <p className="border-t border-neutral-100 px-5 py-3 text-sm">{t("Reason given:")} <bdi>{rfq.awardReason}</bdi></p>}
        </Section>
      )}

      {found.advice && open && (
        <section aria-label={t("What the quotes say")} className="mb-6 rounded-3xl bg-neutral-900 p-6 text-white shadow-card sm:p-8">
          <p className="text-neutral-300">{t("Best buy from {names}", { names: names(Object.values(found.advice.picks).map(nameOf)) })}</p>
          <p className="mt-1 text-4xl font-semibold tracking-[-0.03em] tabular-nums sm:text-5xl">{moneyShort(found.advice.totalFils)}</p>
          <ul className="mt-3 space-y-1 text-neutral-300">
            {budget > 0 && <li>{t(budget >= found.advice.totalFils ? "{money} under your budget, delivery included." : "{money} over your budget, delivery included.", { money: moneyShort(Math.abs(budget - found.advice.totalFils)) })}</li>}
            {found.loweredFils > 0 && <li>{t("Asking has brought prices down by {money}.", { money: moneyShort(found.loweredFils) })}</li>}
            {found.waiting.length > 0 && <li>{t(found.waiting.length === 1 ? "One price asked about, still waiting: {names}." : "{n} prices asked about, still waiting: {names}.", { n: found.waiting.length, names: [...new Set(found.waiting.map((w) => nameOf(w.quoteId)))].join(comma) })}</li>}
            {canAsk && found.couldSaveFils > 0 && <li className="font-medium text-white">{t("Asking for better prices could save {money} more.", { money: moneyShort(found.couldSaveFils) })}</li>}
          </ul>
        </section>
      )}
      {canAsk && asks.length + found.terms.length > 0 && <Section title={t(asks.length ? "Ask for a better price" : "Ask for more time to pay")}><AskForm key={asks.map((a) => `${a.quoteId}${a.itemId}${a.rateFils}`).join() + found.terms.length} rfqId={rfq.id} rows={asks} terms={found.terms} /></Section>}

      <Section title={t("Suppliers")} aside={open && <span className="text-sm text-neutral-500">{t("Send each supplier their own link")}</span>}>
        <ul className="divide-y divide-neutral-100">
          {quotes.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="text-sm">
                <Link className={linkClass} href={`/procurement/suppliers/${q.supplierId}`}><bdi>{q.supplier.name}</bdi></Link>{" "}
                <Tag tone={q.status === "quoted" ? "outline" : q.status === "declined" ? "red" : "quiet"}>
                  {t(q.status === "quoted" ? "Has quoted" : q.status === "declined" ? "Declined" : q.viewedAt ? "Opened the link" : "Waiting")}
                </Tag>
                {q.submittedAt && <span className="ms-2 text-xs text-neutral-500">{ago(q.submittedAt)}</span>}
                {(() => { const r = scored.find((s) => s.id === q.supplierId)?.rating; return r && <span className="ms-2 inline-flex flex-wrap items-center gap-2 text-xs text-neutral-600"><TierTag t={t} tier={r.tier} />{r.points != null && t("{n} of 100", { n: r.points })}{(r.weak[0] ?? r.strong[0]) && <span>{readMore(speaks, r.weak[0] ?? r.strong[0])}</span>}</span>; })()}
                {q.note && <p className="mt-1 text-neutral-600" dir="auto">{q.note}</p>}
                {q.paymentTerms && <p className="mt-1 text-xs text-neutral-500">{t("Terms:")} <bdi>{q.paymentTerms}</bdi></p>}
                {q.termsAskedAt && <p className="mt-1 text-xs text-neutral-600">{t(q.termsYes == null ? "Asked for {n} days to pay, no answer yet" : q.termsYes ? "Gave you {n} days to pay" : "Wouldn't give {n} days to pay", { n: q.termsDays ?? 0 })}</p>}
              </div>
              {open && manage && (
                <div className="flex flex-wrap items-center gap-3">
                  <ShareLink
                    speak
                    path={`/rfq/${q.token}`}
                    subject={writesIn(q.supplier.lang).t("Quote request {no} from {studio}", { no: rfq.number, studio: ctx.studio.name })}
                    message={found.waiting.some((w) => w.quoteId === q.id) ? writesIn(q.supplier.lang).t("Hello, {studio} would like to order from you and asks for a better price on {no}. Please answer here:", { studio: ctx.studio.name, no: rfq.number }) : writesIn(q.supplier.lang).t("Hello, {studio} would like your quote for {title} ({no}) by {day}. Please enter your prices here:", { studio: ctx.studio.name, title: rfq.title, no: rfq.number, day: writesIn(q.supplier.lang).day(rfq.dueOn) })}
                    phone={q.supplier.phone}
                    email={q.supplier.email}
                  />
                  <Link className="text-xs link" href={`/procurement/quotes/${q.id}`}>
                    {t(q.status === "quoted" ? "Edit quote" : "Enter quote")}
                  </Link>
                </div>
              )}
            </li>
          ))}
        </ul>
        {open && manage && others.length > 0 && (
          <div className="border-t border-neutral-100 p-5">
            <ActionForm action={inviteToRfq} hidden={{ id: rfq.id }} buttons={[{ label: "Add supplier", variant: "secondary" }]}>
              <Select name="supplierId" aria-label={t("Another supplier")} defaultValue="" required className="max-w-xs">
                <option value="" disabled>{t("Ask another supplier")}</option>
                {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
            </ActionForm>
          </div>
        )}
      </Section>

      {quoted.length > 0 ? (
        <Section title={t("Compare quotes")}>
          <AwardForm
            // Starts the selection afresh when another quote arrives.
            key={quoted.map((q) => `${q.id}${q.submittedAt?.getTime()}`).join() + (found.advice?.totalFils ?? "")}
            rfqId={rfq.id}
            items={items}
            minQuotes={settings.minQuotes}
            todayDay={today()}
            editable={open && manage}
            advice={found.advice && { ...found.advice, reason: lang === "ar" ? reasonIn(speaks, items, found.advice) : found.advice.reason }}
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
                return c ? [[l.rfqItemId, { bad: differsText(c.differs, lang === "ar" ? t : undefined), good: c.same.map(point).join(comma), ask: c.silent.map(point).join(comma) }]] : [];
              })),
            }))}
          />
        </Section>
      ) : (
        <Section title={t("Items")}>
          <Table label={t("Items")} head={[t("Item"), t("Specification"), { label: t("Quantity"), right: true }]}>
            {items.map((i) => (
              <tr key={i.id}>
                <td className={`${td} font-medium`}><bdi>{i.name}</bdi></td>
                <td className={td}><bdi>{i.spec ?? "—"}</bdi></td>
                <td className={num}>{qty(i.quantity, i.unit)}</td>
              </tr>
            ))}
          </Table>
          <Empty>{t("Quotes appear here side by side as they come in.")}</Empty>
        </Section>
      )}
      {open && manage && (
        <Card>
          <ActionForm action={cancelRfq} hidden={{ id: rfq.id }} buttons={[{ label: "Cancel this request", variant: "danger", confirm: t("Cancel this quote request? Suppliers won't be able to answer it.") }]} />
        </Card>
      )}
    </div>
  );
}
