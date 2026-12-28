import { paymentAction, startPayments } from "@/app/actions/work";
import type { PartRow, PaymentRow } from "@/lib/client-money";
import type { CreditRow } from "@/lib/credit-service";
import { gotNet, leftNet, mostCredit, owedOf } from "@/lib/owing";
import type { Tongue } from "@/lib/say";
import { EMIRATES, billProblem, type BillTo } from "@/lib/billing";
import { money, today } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Field, Input, Select } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section } from "../procurement/parts";

/** The stages the client pays in. Whoever looks after money can invoice and record them. */
export function Payments({ say: { t, day, list }, leadId, rows, credits, parts, contractFils, plannedFils, manage, vatPct, handedOver, bill }: { say: Tongue; /** Only for whoever looks after money. */ bill: { billTo: BillTo | null; name: string; company: string | null } | null; handedOver: boolean; leadId: string; rows: PaymentRow[]; credits: CreditRow[]; parts: PartRow[]; contractFils: number; plannedFils: number; manage: boolean; vatPct: number }) {
  const now = today(), missing = bill && billProblem(bill.billTo);
  const paid = rows.reduce((s, r) => s + gotNet(r), 0);
  const fields = (p?: PaymentRow) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("Stage")}><Input name="name" required maxLength={120} defaultValue={p?.name} /></Field>
      <Field label={t("Amount before VAT, AED")}><Input name="amount" inputMode="decimal" required defaultValue={p ? (p.netFils + p.heldFils) / 100 : ""} /></Field>
      <Field label={t("Due")}><Input name="dueOn" type="date" required defaultValue={p?.dueOn} /></Field>
      <Field label={t("VAT")}><Select name="vatPct" defaultValue={p ? (p.vatFils ? "5" : "0") : String(vatPct)}><option value="5">5%</option><option value="0">{t("No VAT")}</option></Select></Field>
    </div>
  );
  return (
    <Section id="payments" title={t("Client payments")} aside={rows.length > 0 && <span className="text-sm tabular-nums text-neutral-600">{t("{sum} of {all} received", { sum: money(paid), all: money(plannedFils) })}</span>}>
      {rows.length === 0 ? (
        <>
          <Empty>{t("No payment stages yet.")}</Empty>
          {manage && contractFils > 0 && <div className="flex justify-center pb-6"><ActionForm action={startPayments} hidden={{ leadId }} buttons={[{ label: "Plan them from the payment terms" }]} /></div>}
        </>
      ) : (
        <>
          <span role="img" aria-label={t("{n}% received", { n: plannedFils ? Math.round((paid / plannedFils) * 100) : 0 })} className="mx-5 mt-5 block h-2 rounded-full bg-neutral-200"><span className="grow-x block h-2 rounded-full bg-neutral-900" style={{ width: `${plannedFils ? (paid / plannedFils) * 100 : 0}%` }} /></span>
          {bill && (
            <details id="bill-to" className="mx-5 mt-5 rounded-2xl bg-neutral-50 p-4 text-sm">
              <summary className="gap-3 font-medium"><span className="flex flex-wrap items-center gap-2">{t("Invoices go to {who}", { who: bill.billTo?.name || bill.company || bill.name })} {missing && <Tag tone="amber">{t("Not complete")}</Tag>}</span></summary>
              {missing && <p className="mt-2 text-neutral-700">{t("Missing: {what}. Without it a tax invoice may be refused by the client's accountant.", { what: t(missing) })}</p>}
              <ActionForm key={JSON.stringify(bill.billTo)} action={paymentAction} hidden={{ leadId }} buttons={[{ label: "Save", intent: "billto" }]} className="mt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label={t("Who pays")}><Select name="kind" defaultValue={bill.billTo?.kind ?? (bill.company ? "company" : "person")}><option value="company">{t("A company")}</option><option value="person">{t("A private person")}</option></Select></Field>
                  <Field label={t("Name on the invoice")} hint={t("For a company, as on its trade licence")}><Input name="name" maxLength={300} defaultValue={bill.billTo?.name ?? (bill.company || bill.name)} /></Field>
                  <Field label={t("Address")}><Input name="address" maxLength={500} defaultValue={bill.billTo?.address ?? ""} /></Field>
                  <Field label={t("Emirate")}><Select name="emirate" defaultValue={bill.billTo?.emirate ?? ""}><option value="">{t("Choose")}</option>{EMIRATES.map((e) => <option key={e} value={e}>{t(e)}</option>)}</Select></Field>
                  <Field label={t("VAT number (TRN)")} hint={t("15 digits. Only for a company.")}><Input name="trn" inputMode="numeric" maxLength={24} defaultValue={bill.billTo?.trn ?? ""} /></Field>
                  <label className="flex items-center gap-2 self-center"><input type="checkbox" name="noTrn" defaultChecked={bill.billTo?.kind === "company" && bill.billTo.noTrn} className="h-4 w-4 accent-neutral-900" /> {t("They aren't registered for VAT")}</label>
                </div>
              </ActionForm>
              <p className="mt-3 text-neutral-600">{t("Used on new invoices. Those already made stay as they are.")}</p>
            </details>
          )}
          <ul className="mt-2 divide-y divide-neutral-100">
            {rows.map((p) => {
              const open = leftNet(p) > 0, late = !p.paidOn && open && p.dueOn < now, notes = credits.filter((c) => c.paymentId === p.id), came = parts.filter((c) => c.paymentId === p.id);
              return (
                <li key={p.id} className="p-5 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-medium"><bdi>{t(p.name)}</bdi> {p.paidOn ? <Tag tone="solid">{t("Paid")}</Tag> : !open ? <Tag>{t("Credited")}</Tag> : late ? <Tag tone="red">{t("Late")}</Tag> : p.receivedFils ? <Tag tone="outline">{t("Paid in part")}</Tag> : p.invoicedOn ? <Tag tone="outline">{t("Invoiced")}</Tag> : <Tag>{t("Planned")}</Tag>}</p>
                      <p className="mt-0.5 text-neutral-600">{list([p.invoiceNo, p.paidOn ? t("paid {day}, ref {no}", { day: day(p.paidOn), no: p.paymentRef ?? "" }) : t("due {day}", { day: day(p.dueOn) })])}</p>
                    </div>
                    <p className="text-end font-medium tabular-nums">{money(p.netFils + p.vatFils)}{p.vatFils > 0 && <span className="block text-xs font-normal text-neutral-600">{t("with {sum} VAT", { sum: money(p.vatFils) })}</span>}{p.heldFils > 0 && <span className="block text-xs font-normal text-neutral-600">{t("{sum} kept back", { sum: money(p.heldFils) })}</span>}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-start gap-2">
                    {p.invoicedOn && <><CopyLink path={`/invoice/${p.token}`} label={t("Copy the client's link")} /><a href={`/invoice/${p.token}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 font-medium">{t("Open invoice")}</a></>}
                    {manage && !p.invoicedOn && (!p.hold || handedOver) && <ActionForm action={paymentAction} hidden={{ id: p.id }} buttons={[{ label: "Make the invoice", intent: "invoice", confirm: t("Invoice {sum}? The amount can't change after this.", { sum: money(p.netFils + p.vatFils) }) }]} />}
                  </div>
                  {notes.length + came.length > 0 && (
                    <ul className="mt-3 space-y-3 rounded-2xl bg-neutral-50 p-4">
                      {notes.map((c) => (
                        <li key={c.id}>
                          <div className="flex flex-wrap justify-between gap-x-6"><span><span className="font-medium"><bdi>{c.number}</bdi></span>, <bdi>{c.reason}</bdi></span><span className="font-medium tabular-nums"><bdi>−{money(c.netFils + c.vatFils)}</bdi></span></div>
                          <p className="text-neutral-600">{list([day(c.madeOn), c.refund && (c.refundedOn ? t("sent back {day}, ref {no}", { day: day(c.refundedOn), no: c.refundRef ?? "" }) : t("has to go back to the client"))])}</p>
                          <div className="mt-2 flex flex-wrap gap-2"><CopyLink path={`/credit/${c.token}`} label="Copy the credit note's link" /><a href={`/credit/${c.token}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 font-medium">{t("Open credit note")}</a></div>
                          {manage && c.refund && !c.refundedOn && (
                            <details className="mt-2">
                              <summary className="font-medium">{t("Record that the money went back")}</summary>
                              <ActionForm action={paymentAction} hidden={{ id: c.id }} buttons={[{ label: "Sent back", intent: "back" }]} className="mt-3">
                                <div className="grid gap-4 sm:grid-cols-2"><Field label={t("Sent on")}><Input name="on" type="date" required max={now} defaultValue={now} /></Field><Field label={t("Bank reference")}><Input name="ref" required maxLength={100} /></Field></div>
                              </ActionForm>
                            </details>
                          )}
                        </li>
                      ))}
                      {came.map((c) => (
                        <li key={c.id}>
                          <div className="flex flex-wrap justify-between gap-x-6"><span><span className="font-medium">{t("A part came in")}</span>, <span className="text-neutral-600">{list([day(c.receivedOn), c.ref])}</span></span><span className="font-medium tabular-nums"><bdi>−{money(c.fils)}</bdi></span></div>
                          {manage && !p.paidOn && <ActionForm action={paymentAction} hidden={{ id: c.id }} buttons={[{ label: "This is wrong, remove it", intent: "unpart", variant: "ghost", confirm: t("Remove {sum} from this invoice?", { sum: money(c.fils) }) }]} />}
                        </li>
                      ))}
                      {!p.paidOn && open && <li className="flex justify-between border-t border-neutral-200 pt-3 font-medium"><span>{t("Still to pay")}</span><span className="tabular-nums">{money(owedOf(p))}</span></li>}
                    </ul>
                  )}
                  {manage && p.invoicedOn && !p.paidOn && open && (
                    <details className="mt-3">
                      <summary className="font-medium">{t("Record the payment")}</summary>
                      <ActionForm action={paymentAction} hidden={{ id: p.id }} key={p.receivedFils} buttons={[{ label: "Record it", intent: "paid" }]} className="mt-3">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label={t("Amount received, AED")} hint={t("Change it when they paid a part. The rest stays open.")}><Input name="amount" inputMode="decimal" required defaultValue={owedOf(p) / 100} /></Field>
                          <Field label={t("Received on")}><Input name="paidOn" type="date" required max={now} defaultValue={now} /></Field>
                          <Field label={t("Bank reference or receipt")}><Input name="paymentRef" required maxLength={100} /></Field>
                        </div>
                      </ActionForm>
                    </details>
                  )}
                  {manage && p.invoicedOn && open && (
                    <details className="mt-3">
                      <summary className="text-neutral-700">{t("Make a credit note")}</summary>
                      <ActionForm action={paymentAction} hidden={{ id: p.id }} buttons={[{ label: "Make the credit note", intent: "credit", variant: "secondary", confirm: t("Make this credit note? It can't be changed afterwards.") }]} className="mt-3" resetOnOk>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label={t("Amount before VAT, AED")} hint={`${t("{sum} at most", { sum: money(mostCredit(p)) })}${p.vatFils ? `. ${t("The VAT is taken off with it.")}` : ""}`}><Input name="amount" inputMode="decimal" required /></Field>
                          <Field label={t("What for?")} hint={t("The client reads this")}><Input name="reason" required maxLength={300} /></Field>
                        </div>
                      </ActionForm>
                    </details>
                  )}
                  {manage && !p.invoicedOn && !p.hold && (
                    <details className="mt-3">
                      <summary className="text-neutral-700">{t("Change")}</summary>
                      <ActionForm action={paymentAction} hidden={{ id: p.id, leadId }} buttons={[{ label: "Save", intent: "save", variant: "secondary" }, { label: "Remove", intent: "remove", variant: "danger", confirm: t("Remove “{what}”?", { what: p.name }) }]} className="mt-3">{fields(p)}</ActionForm>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
          {contractFils !== plannedFils && <p className="border-t border-neutral-100 px-5 py-3 text-sm text-neutral-700">{t("The stages add up to {sum}, the contract is {all}.", { sum: money(plannedFils), all: money(contractFils) })}</p>}
        </>
      )}
      {manage && (
        <details className="border-t border-neutral-200 p-5">
          <summary className="text-sm font-semibold">{t("Add a stage")}</summary>
          <ActionForm action={paymentAction} hidden={{ leadId }} buttons={[{ label: "Add stage", intent: "save" }]} className="mt-4" resetOnOk>{fields()}</ActionForm>
        </details>
      )}
    </Section>
  );
}
