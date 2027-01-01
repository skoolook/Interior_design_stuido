import { brandStyle } from "@/lib/brand";
import { codesOn } from "@/lib/procurement-service";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, poLines, procurementProjects, purchaseOrders, studios, suppliers } from "@/db/schema";
import { supplierSaysWho } from "@/app/actions/moves";
import { pickupOf } from "@/lib/move-service";
import { passForOrder } from "@/lib/pass-service";
import { asksIfComing } from "@/lib/supply-service";
import { TRUCKS } from "@/lib/logistics";
import { acknowledgeOrder, reportWrong, reportProgress, sayItComes, sendBill } from "@/app/actions/supplier-portal";
import { PROGRESS_LABEL, PROGRESS_STEPS, lineTotal, money, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { billsFor } from "@/lib/bill-service";
import { FILE_ACCEPT } from "@/lib/files";
import { getSession } from "@/lib/session";
import { ARABIC } from "@/lib/arabic";
import { readMore } from "@/lib/made";
import { supplierTongue } from "@/lib/supplier-tongue";
import { LanguageButton, SayIn } from "@/components/say";
import { ActionForm } from "@/components/action-form";
import { Alert, Card, Field, Input, Select, StudioMark } from "@/components/ui";
import { Tag } from "@/app/(app)/leads/badges";
import { PrintButton } from "./print-button";

export const metadata: Metadata = { title: "Purchase order", robots: { index: false, follow: false } };

/** Studio staff who may see costs can preview an order before it is sent. */
async function isStaff(studioId: string) {
  const { userId } = await getSession();
  if (!userId) return false;
  const [m] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.studioId, studioId)));
  return !!m && can(m.role, "view_costs");
}

export default async function SupplierOrderPage({ params, searchParams }: PageProps<"/po/[token]">) {
  const [{ token }, asks] = await Promise.all([params, searchParams]);
  const [row] = await db
    .select({ po: purchaseOrders, supplier: suppliers, studio: studios, site: procurementProjects })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(studios, eq(studios.id, purchaseOrders.studioId))
    .innerJoin(procurementProjects, eq(procurementProjects.leadId, purchaseOrders.leadId))
    .where(eq(purchaseOrders.token, token));
  if (!row) notFound();
  const { po, supplier, studio, site } = row;
  const speaks = await supplierTongue(asks.l, supplier.lang), { t, day, qty, list, around, lang } = speaks, hidden = { token, l: lang };
  const staff = await isStaff(studio.id);
  if (!po.sentAt && !staff) notFound();
  const [lines, codes] = await Promise.all([db.select().from(poLines).where(eq(poLines.poId, po.id)).orderBy(asc(poLines.position)), codesOn(db, po.id)]);
  const now = today();
  const live = !!po.sentAt && (po.status === "sent" || po.status === "acknowledged");
  const [trip, pass] = live ? await Promise.all([supplier.collect ? pickupOf(po.id) : null, supplier.collect ? null : passForOrder(po.id)]) : [null, null];
  const coming = await asksIfComing(po);
  const bills = po.sentAt && po.status !== "cancelled" ? await billsFor(po) : null;
  const party = "text-sm text-neutral-600 [&>strong]:block [&>strong]:text-neutral-900";

  return (
    <SayIn words={lang === "ar" ? ARABIC : null}>
    <main {...around} style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-4xl px-4 py-8 sm:py-12 print:p-0">
      <div className="mb-6 space-y-3 print:hidden">
        {!po.sentAt && <Alert kind="error">{t("Preview. The supplier can't open this link until the order is approved and marked as sent.")}</Alert>}
        {po.status === "cancelled" && <Alert kind="error">{t("This order has been cancelled. Please don't supply it.")}</Alert>}
        {po.status === "closed" && <Alert kind="ok">{t("This order is closed.")}</Alert>}
        <div className="flex flex-wrap justify-between gap-3"><PrintButton label={t("Print or save as PDF")} /><LanguageButton arabic={lang === "ar"} className="press min-h-11 rounded-full border border-neutral-300 bg-white px-5 text-sm font-medium" /></div>
      </div>

      <Card className="print:border-0 print:p-0 print:shadow-none">
        <header className="letterhead flex flex-wrap justify-between gap-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span aria-hidden>{studio.name}</span></div>
          <div className={party}>
            <strong className="text-lg"><bdi>{studio.name}</bdi></strong>
            <bdi>{studio.address}</bdi>
            {studio.trn && <span className="block">{t("TRN {no}", { no: studio.trn })}</span>}
          </div>
          <div className="text-end">
            <h1 className="text-2xl font-semibold">{t("Purchase order {no}", { no: po.number })}</h1>
            <p className="text-sm text-neutral-600">{day((po.approvedAt ? today(po.approvedAt) : null) ?? today(po.createdAt))}</p>
            {po.status === "cancelled" && <p className="font-semibold text-red-700">{t("CANCELLED")}</p>}
            {!po.approvedAt && <p className="font-semibold text-red-700">{t("NOT APPROVED")}</p>}
          </div>
        </header>
        <div className="my-8 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
          <div className={party}>
            <strong>{t("Supplier")}</strong>
            <bdi>{supplier.name}</bdi>
            {supplier.address && <span className="block"><bdi>{supplier.address}</bdi></span>}
            {supplier.trn && <span className="block">{t("TRN {no}", { no: supplier.trn })}</span>}
          </div>
          <div className={party}>
            <strong>{t(supplier.collect ? "We collect from you" : "Deliver to")}</strong>
            <bdi>{supplier.collect ? supplier.address : po.deliveryAddress ?? t("To be confirmed")}</bdi>
            {!supplier.collect && site.siteContact && <span className="block"><bdi>{site.siteContact}</bdi> <bdi>{site.siteContactPhone}</bdi></span>}
            <span className="block">{t(supplier.collect ? "Ready by {day}" : "By {day}", { day: day(po.expectedOn) })}</span>
            {!supplier.collect && site.deliveryNotes && <span dir="auto" className="block whitespace-pre-wrap">{site.deliveryNotes}</span>}
          </div>
        </div>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={t("Order lines")}>
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-neutral-300 text-xs text-neutral-600">
                <th scope="col" className="py-2 pe-3 text-start">{t("Item")}</th>
                <th scope="col" className="px-3 py-2 text-end">{t("Quantity")}</th>
                <th scope="col" className="px-3 py-2 text-end">{t("Rate")}</th>
                <th scope="col" className="py-2 ps-3 text-end">{t("Amount")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 tabular-nums">
              {lines.map((l) => (
                <tr key={l.id} className="break-inside-avoid">
                  <td className="py-3 pe-3"><span className="font-medium"><bdi>{l.name}</bdi></span>{l.spec && <span className="block text-neutral-600"><bdi>{l.spec}</bdi></span>}{l.confirmed && <span className="block text-neutral-600">{t("You wrote")}: <bdi>{l.confirmed}</bdi></span>}{codes.get(l.id) && <span className="block text-neutral-600">{t("Your code")}: <bdi>{codes.get(l.id)}</bdi></span>}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-end">{qty(l.quantity, l.unit)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-end">{money(l.rateFils)}</td>
                  <td className="whitespace-nowrap py-3 ps-3 text-end">{money(lineTotal(l.quantity, l.rateFils))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ms-auto mt-4 max-w-xs space-y-1 text-sm tabular-nums [&>div]:flex [&>div]:justify-between">
          {po.discountFils > 0 && <div><dt>{t("Discount")}</dt><dd><bdi dir="ltr">−{money(po.discountFils)}</bdi></dd></div>}
          {po.deliveryFils > 0 && <div><dt>{t("Delivery charge")}</dt><dd>{money(po.deliveryFils)}</dd></div>}
          <div><dt>{t("Total before VAT")}</dt><dd>{money(po.netFils)}</dd></div>
          <div><dt>{t("VAT {n}%", { n: po.vatPct })}</dt><dd>{money(po.vatFils)}</dd></div>
          <div className="border-t border-neutral-300 pt-1 text-base font-semibold"><dt>{t("Total")}</dt><dd>{money(po.totalFils)}</dd></div>
        </dl>
        <div className="mt-8 space-y-2 text-sm">
          {po.paymentTerms && <p><strong>{t("Payment terms:")}</strong> <bdi>{po.paymentTerms}</bdi></p>}
          {po.advancePct > 0 && <p><strong>{t("Advance:")}</strong> {t("{n}% of the order, the balance against goods accepted on site.", { n: po.advancePct })}</p>}
          {po.notes && <p className="whitespace-pre-wrap"><strong>{t("Notes:")}</strong> <bdi>{po.notes}</bdi></p>}
          <p className="text-neutral-600">{t("Quote {no} on your delivery note and invoice. Goods are inspected on site, and only accepted goods are paid for.", { no: po.number })}</p>
        </div>
      </Card>

      {trip && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">{t(trip.time ? "We collect on {day} at {time}" : "We collect on {day}", { day: day(trip.day), time: trip.time ?? "" })}</h2>
          <p className="mt-1 text-sm text-neutral-600">{list([t(TRUCKS[trip.kind].label), trip.plate, trip.driver])}. {t("Please have everything packed and ready to load. If the date you give below changes, the truck is planned again.")}</p>
        </Card>
      )}
      {pass && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">{t("The site has a gate: who is coming?")}</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">{pass.status === "approved" ? t(pass.ref ? "The pass for {day} is approved, number {no}." : "The pass for {day} is approved.", { day: day(pass.day), no: pass.ref ?? "" }) : t("We arrange the pass for {day}. Please fill this in by {day2}.", { day: day(pass.day), day2: day(pass.askBy < now ? now : pass.askBy) })}{pass.hours && <> <bdi>{pass.hours}</bdi></>}</p>
          <ActionForm action={supplierSaysWho} hidden={hidden} buttons={[{ label: "Send" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Driver")}><Input name="driverName" required maxLength={120} defaultValue={pass.driverName ?? ""} /></Field>
              <Field label={t("Driver's mobile")}><Input name="driverPhone" type="tel" required maxLength={40} defaultValue={pass.driverPhone ?? ""} /></Field>
              <Field label={t("Number plate")}><Input name="plate" required maxLength={40} defaultValue={pass.plate ?? ""} /></Field>
              {pass.needsId && <Field label={t("Driver's Emirates ID number")} hint={t(pass.hasId ? "We have it. Enter it again only for another driver." : "Only used for this gate. Removed 90 days later.")}><Input name="driverIdNo" inputMode="numeric" maxLength={20} autoComplete="off" /></Field>}
            </div>
          </ActionForm>
        </Card>
      )}

      {coming && !coming.said && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">{t(supplier.collect ? "Is it ready to collect on {day}?" : "Is it coming on {day}?", { day: day(coming.due) })}</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">{t("People and a truck are planned around it. If the day changes, give us the new one below.")}</p>
          <ActionForm action={sayItComes} hidden={hidden} buttons={[{ label: "Yes, that day is right" }]} />
        </Card>
      )}
      {po.status === "sent" && (
        <Card className="mt-6 print:hidden">
          <h2 className="mb-4 font-semibold">{t("Confirm this order")}</h2>
          <ActionForm action={acknowledgeOrder} hidden={hidden} buttons={[{ label: "Confirm order" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-neutral-200 p-4 text-sm sm:col-span-2">
                <p className="font-medium">{t("Hold each line against what you will send")}</p>
                <ul className="mt-2 list-disc space-y-1 ps-5">{lines.map((l) => <li key={l.id}><bdi>{[l.name, l.spec, l.confirmed].filter(Boolean).join(", ")}</bdi>{t(", ")}{qty(l.quantity, l.unit)}</li>)}</ul>
                <label className="mt-3 flex items-start gap-3 font-medium"><input type="checkbox" name="checked" required className="mt-0.5 size-5 shrink-0 accent-neutral-900" /> {t("The codes, sizes, finishes and quantities are right")}</label>
              </div>
              <Field label={t("Your name")}><Input name="name" required autoComplete="name" /></Field>
              <Field label={t(supplier.collect ? "Ready to collect on" : "You will deliver on")}><Input name="promisedOn" type="date" min={now} required defaultValue={po.expectedOn && po.expectedOn >= now ? po.expectedOn : ""} /></Field>
            </div>
          </ActionForm>
        </Card>
      )}
      {(po.status === "sent" || po.status === "acknowledged") && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">{t(po.query ? "You asked us to look at something" : "Is something not right?")}</h2>
          {po.query ? <p className="mt-2 text-sm"><bdi>{po.query}</bdi><span className="mt-1 block text-neutral-600">{t("The answer comes here. Please don't make or send it yet.")}</span></p> : <>
            {po.queryAnswer && <p className="mt-2 rounded-2xl bg-neutral-100 px-4 py-3 text-sm"><strong>{t("Our answer")}:</strong> <bdi>{po.queryAnswer}</bdi></p>}
            <details className="mt-2">
              <summary className="text-sm">{t("A code, size, finish or quantity is different")}</summary>
              <ActionForm action={reportWrong} hidden={hidden} className="mt-4 space-y-4" buttons={[{ label: "Tell the studio", variant: "secondary" }]} resetOnOk>
                <Field label={t("What is different")}><Input name="text" required maxLength={1000} /></Field>
                <Field label={t("Your name")}><Input name="name" required autoComplete="name" /></Field>
              </ActionForm>
            </details>
          </>}
        </Card>
      )}
      {po.status === "acknowledged" && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">{t("Update the delivery")}</h2>
          <p className="mb-4 text-sm text-neutral-600">{t("Confirmed by {who}.", { who: po.acknowledgedBy ?? "" })} {t(supplier.collect ? "Ready on {day}." : "Delivery promised for {day}.", { day: day(po.promisedOn) })}</p>
          <ActionForm action={reportProgress} hidden={hidden} buttons={[{ label: "Send update" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Progress")}>
                <Select name="progress" defaultValue={po.progress}>{PROGRESS_STEPS.map((p) => <option key={p} value={p}>{t(PROGRESS_LABEL[p])}</option>)}</Select>
              </Field>
              <Field label={t("Delivery date, if it changed")}><Input name="promisedOn" type="date" min={now} /></Field>
            </div>
            <Field label={t("Message")}><Input name="note" /></Field>
          </ActionForm>
        </Card>
      )}
      {bills && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">{t("Your bills")}</h2>
          {bills.rows.length > 0 && (
            <ul className="mt-3 divide-y divide-neutral-100">
              {bills.rows.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
                  <span><span className="font-medium"><bdi>{b.no}</bdi></span><span className="block text-sm text-neutral-600">{day(b.on)}</span></span>
                  <span className="text-end"><span className="block font-medium tabular-nums">{money(b.totalFils)}</span><Tag tone={b.state === "paid" ? "solid" : b.state === "rejected" ? "red" : b.state === "pending" ? "quiet" : "outline"}>{readMore(speaks, b.says)}</Tag></span>
                </li>
              ))}
            </ul>
          )}
          {bills.left > 0 ? (
            <>
              <p className="mb-4 mt-2 text-sm text-neutral-600">{bills.now ? t("You can bill {money} before VAT now.", { money: money(bills.now) }) : t("You can send your bill now. It is accepted once the goods have been checked on site.")}</p>
              <ActionForm key={bills.rows.length} action={sendBill} hidden={hidden} buttons={[{ label: "Send bill" }]} resetOnOk>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("Bill number")}><Input name="invoiceNo" required maxLength={60} /></Field>
                  <Field label={t("Date of the bill")}><Input name="invoicedOn" type="date" required max={now} defaultValue={now} /></Field>
                  <Field label={t("Amount before VAT, AED")}><Input name="netFils" inputMode="decimal" required defaultValue={((bills.now || bills.left) / 100).toFixed(2)} /></Field>
                  <Field label={t("VAT, AED")}><Input name="vatFils" inputMode="decimal" required defaultValue={(bills.vat / 100).toFixed(2)} /></Field>
                </div>
                <Field label={t("The bill")} hint={t("A PDF or a photo, up to 5 MB")}><Input name="file" type="file" accept={FILE_ACCEPT} required /></Field>
              </ActionForm>
            </>
          ) : <p className="mt-2 text-sm text-neutral-600">{t("Everything on this order has been billed.")}</p>}
        </Card>
      )}
    </main>
    </SayIn>
  );
}
