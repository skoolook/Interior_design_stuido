import { brandStyle } from "@/lib/brand";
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
import { acknowledgeOrder, reportProgress, sayItComes, sendBill } from "@/app/actions/supplier-portal";
import { PROGRESS_LABEL, PROGRESS_STEPS, dayText, lineTotal, money, qtyText, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { billsFor } from "@/lib/bill-service";
import { FILE_ACCEPT } from "@/lib/files";
import { getSession } from "@/lib/session";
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

export default async function SupplierOrderPage({ params }: PageProps<"/po/[token]">) {
  const { token } = await params;
  const [row] = await db
    .select({ po: purchaseOrders, supplier: suppliers, studio: studios, site: procurementProjects })
    .from(purchaseOrders)
    .innerJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId))
    .innerJoin(studios, eq(studios.id, purchaseOrders.studioId))
    .innerJoin(procurementProjects, eq(procurementProjects.leadId, purchaseOrders.leadId))
    .where(eq(purchaseOrders.token, token));
  if (!row) notFound();
  const { po, supplier, studio, site } = row;
  const staff = await isStaff(studio.id);
  if (!po.sentAt && !staff) notFound();
  const lines = await db.select().from(poLines).where(eq(poLines.poId, po.id)).orderBy(asc(poLines.position));
  const now = today();
  const live = !!po.sentAt && (po.status === "sent" || po.status === "acknowledged");
  const [trip, pass] = live ? await Promise.all([supplier.collect ? pickupOf(po.id) : null, supplier.collect ? null : passForOrder(po.id)]) : [null, null];
  const coming = await asksIfComing(po);
  const bills = po.sentAt && po.status !== "cancelled" ? await billsFor(po) : null;
  const party = "text-sm text-neutral-600 [&>strong]:block [&>strong]:text-neutral-900";

  return (
    <main style={brandStyle(studio.brandColor, studio.name)} className="mx-auto max-w-4xl px-4 py-8 sm:py-12 print:p-0">
      <div className="mb-6 space-y-3 print:hidden">
        {!po.sentAt && <Alert kind="error">Preview. The supplier can&apos;t open this link until the order is approved and marked as sent.</Alert>}
        {po.status === "cancelled" && <Alert kind="error">This order has been cancelled. Please don&apos;t supply it.</Alert>}
        {po.status === "closed" && <Alert kind="ok">This order is closed.</Alert>}
        <PrintButton />
      </div>

      <Card className="print:border-0 print:p-0 print:shadow-none">
        <header className="letterhead flex flex-wrap justify-between gap-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span aria-hidden>{studio.name}</span></div>
          <div className={party}>
            <strong className="text-lg">{studio.name}</strong>
            {studio.address}
            {studio.trn && <span className="block">TRN {studio.trn}</span>}
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-semibold">Purchase order {po.number}</h1>
            <p className="text-sm text-neutral-600">{dayText((po.approvedAt ? today(po.approvedAt) : null) ?? today(po.createdAt))}</p>
            {po.status === "cancelled" && <p className="font-semibold text-red-700">CANCELLED</p>}
            {!po.approvedAt && <p className="font-semibold text-red-700">NOT APPROVED</p>}
          </div>
        </header>
        <div className="my-8 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
          <div className={party}>
            <strong>Supplier</strong>
            {supplier.name}
            {supplier.address && <span className="block">{supplier.address}</span>}
            {supplier.trn && <span className="block">TRN {supplier.trn}</span>}
          </div>
          <div className={party}>
            <strong>{supplier.collect ? "We collect from you" : "Deliver to"}</strong>
            {supplier.collect ? supplier.address : po.deliveryAddress ?? "To be confirmed"}
            {!supplier.collect && site.siteContact && <span className="block">{site.siteContact} {site.siteContactPhone}</span>}
            <span className="block">{supplier.collect ? "Ready by" : "By"} {dayText(po.expectedOn)}</span>
            {!supplier.collect && site.deliveryNotes && <span className="block whitespace-pre-wrap">{site.deliveryNotes}</span>}
          </div>
        </div>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Order lines">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-300 text-xs text-neutral-600">
                <th scope="col" className="py-2 pr-3">Item</th>
                <th scope="col" className="px-3 py-2 text-right">Quantity</th>
                <th scope="col" className="px-3 py-2 text-right">Rate</th>
                <th scope="col" className="py-2 pl-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 tabular-nums">
              {lines.map((l) => (
                <tr key={l.id} className="break-inside-avoid">
                  <td className="py-3 pr-3"><span className="font-medium">{l.name}</span>{l.spec && <span className="block text-neutral-600">{l.spec}</span>}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">{qtyText(l.quantity, l.unit)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-right">{money(l.rateFils)}</td>
                  <td className="whitespace-nowrap py-3 pl-3 text-right">{money(lineTotal(l.quantity, l.rateFils))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="ml-auto mt-4 max-w-xs space-y-1 text-sm tabular-nums [&>div]:flex [&>div]:justify-between">
          {po.discountFils > 0 && <div><dt>Discount</dt><dd>−{money(po.discountFils)}</dd></div>}
          {po.deliveryFils > 0 && <div><dt>Delivery</dt><dd>{money(po.deliveryFils)}</dd></div>}
          <div><dt>Total before VAT</dt><dd>{money(po.netFils)}</dd></div>
          <div><dt>VAT {po.vatPct}%</dt><dd>{money(po.vatFils)}</dd></div>
          <div className="border-t border-neutral-300 pt-1 text-base font-semibold"><dt>Total</dt><dd>{money(po.totalFils)}</dd></div>
        </dl>
        <div className="mt-8 space-y-2 text-sm">
          {po.paymentTerms && <p><strong>Payment terms:</strong> {po.paymentTerms}</p>}
          {po.advancePct > 0 && <p><strong>Advance:</strong> {po.advancePct}% of the order, the balance against goods accepted on site.</p>}
          {po.notes && <p className="whitespace-pre-wrap"><strong>Notes:</strong> {po.notes}</p>}
          <p className="text-neutral-600">Quote {po.number} on your delivery note and invoice. Goods are inspected on site, and only accepted goods are paid for.</p>
        </div>
      </Card>

      {trip && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">We collect on {dayText(trip.day)}{trip.time && ` at ${trip.time}`}</h2>
          <p className="mt-1 text-sm text-neutral-600">{[TRUCKS[trip.kind].label, trip.plate, trip.driver].filter(Boolean).join(", ")}. Please have everything packed and ready to load. If the date you give below changes, the truck is planned again.</p>
        </Card>
      )}
      {pass && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">The site has a gate: who is coming?</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">{pass.status === "approved" ? `The pass for ${dayText(pass.day)} is approved${pass.ref ? `, number ${pass.ref}` : ""}.` : `We arrange the pass for ${dayText(pass.day)}. Please fill this in by ${dayText(pass.askBy < now ? now : pass.askBy)}.`}{pass.hours && ` ${pass.hours}`}</p>
          <ActionForm action={supplierSaysWho} hidden={{ token }} buttons={[{ label: "Send" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Driver"><Input name="driverName" required maxLength={120} defaultValue={pass.driverName ?? ""} /></Field>
              <Field label="Driver's mobile"><Input name="driverPhone" type="tel" required maxLength={40} defaultValue={pass.driverPhone ?? ""} /></Field>
              <Field label="Number plate"><Input name="plate" required maxLength={40} defaultValue={pass.plate ?? ""} /></Field>
              {pass.needsId && <Field label="Driver's Emirates ID number" hint={pass.hasId ? "We have it. Enter it again only for another driver." : "Only used for this gate. Removed 90 days later."}><Input name="driverIdNo" inputMode="numeric" maxLength={20} autoComplete="off" /></Field>}
            </div>
          </ActionForm>
        </Card>
      )}

      {coming && !coming.said && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">{supplier.collect ? `Is it ready to collect on ${dayText(coming.due)}?` : `Is it coming on ${dayText(coming.due)}?`}</h2>
          <p className="mb-4 mt-1 text-sm text-neutral-600">People and a truck are planned around it. If the day changes, give us the new one below.</p>
          <ActionForm action={sayItComes} hidden={{ token }} buttons={[{ label: "Yes, that day is right" }]} />
        </Card>
      )}
      {po.status === "sent" && (
        <Card className="mt-6 print:hidden">
          <h2 className="mb-4 font-semibold">Confirm this order</h2>
          <ActionForm action={acknowledgeOrder} hidden={{ token }} buttons={[{ label: "Confirm order" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Your name"><Input name="name" required autoComplete="name" /></Field>
              <Field label={supplier.collect ? "Ready to collect on" : "You will deliver on"}><Input name="promisedOn" type="date" min={now} required defaultValue={po.expectedOn && po.expectedOn >= now ? po.expectedOn : ""} /></Field>
            </div>
          </ActionForm>
        </Card>
      )}
      {po.status === "acknowledged" && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">Update the delivery</h2>
          <p className="mb-4 text-sm text-neutral-600">Confirmed by {po.acknowledgedBy}. {supplier.collect ? "Ready on" : "Delivery promised for"} {dayText(po.promisedOn)}.</p>
          <ActionForm action={reportProgress} hidden={{ token }} buttons={[{ label: "Send update" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Progress">
                <Select name="progress" defaultValue={po.progress}>{PROGRESS_STEPS.map((p) => <option key={p} value={p}>{PROGRESS_LABEL[p]}</option>)}</Select>
              </Field>
              <Field label="Delivery date, if it changed"><Input name="promisedOn" type="date" min={now} /></Field>
            </div>
            <Field label="Message"><Input name="note" /></Field>
          </ActionForm>
        </Card>
      )}
      {bills && (
        <Card className="mt-6 print:hidden">
          <h2 className="font-semibold">Your bills</h2>
          {bills.rows.length > 0 && (
            <ul className="mt-3 divide-y divide-neutral-100">
              {bills.rows.map((b) => (
                <li key={b.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
                  <span><span className="font-medium">{b.no}</span><span className="block text-sm text-neutral-600">{dayText(b.on)}</span></span>
                  <span className="text-right"><span className="block font-medium tabular-nums">{money(b.totalFils)}</span><Tag tone={b.state === "paid" ? "solid" : b.state === "rejected" ? "red" : b.state === "pending" ? "quiet" : "outline"}>{b.says}</Tag></span>
                </li>
              ))}
            </ul>
          )}
          {bills.left > 0 ? (
            <>
              <p className="mb-4 mt-2 text-sm text-neutral-600">{bills.now ? `You can bill ${money(bills.now)} before VAT now.` : "You can send your bill now. It is accepted once the goods have been checked on site."}</p>
              <ActionForm key={bills.rows.length} action={sendBill} hidden={{ token }} buttons={[{ label: "Send bill" }]} resetOnOk>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Bill number"><Input name="invoiceNo" required maxLength={60} /></Field>
                  <Field label="Date of the bill"><Input name="invoicedOn" type="date" required max={now} defaultValue={now} /></Field>
                  <Field label="Amount before VAT, AED"><Input name="netFils" inputMode="decimal" required defaultValue={((bills.now || bills.left) / 100).toFixed(2)} /></Field>
                  <Field label="VAT, AED"><Input name="vatFils" inputMode="decimal" required defaultValue={(bills.vat / 100).toFixed(2)} /></Field>
                </div>
                <Field label="The bill" hint="A PDF or a photo, up to 5 MB"><Input name="file" type="file" accept={FILE_ACCEPT} required /></Field>
              </ActionForm>
            </>
          ) : <p className="mt-2 text-sm text-neutral-600">Everything on this order has been billed.</p>}
        </Card>
      )}
    </main>
  );
}
