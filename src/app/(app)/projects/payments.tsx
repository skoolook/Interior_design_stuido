import { paymentAction, startPayments } from "@/app/actions/work";
import type { PaymentRow } from "@/lib/client-money";
import type { CreditRow } from "@/lib/credit-service";
import { leftNet, leftOf } from "@/lib/owing";
import { EMIRATES, billProblem, type BillTo } from "@/lib/billing";
import { dayText, money, today } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { Field, Input, Select } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Section } from "../procurement/parts";

/** The stages the client pays in. Whoever looks after money can invoice and record them. */
export function Payments({ leadId, rows, credits, contractFils, plannedFils, manage, vatPct, handedOver, bill }: { /** Only for whoever looks after money. */ bill: { billTo: BillTo | null; name: string; company: string | null } | null; handedOver: boolean; leadId: string; rows: PaymentRow[]; credits: CreditRow[]; contractFils: number; plannedFils: number; manage: boolean; vatPct: number }) {
  const now = today(), missing = bill && billProblem(bill.billTo);
  const paid = rows.filter((r) => r.paidOn).reduce((s, r) => s + leftNet(r), 0);
  const fields = (p?: PaymentRow) => (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Stage"><Input name="name" required maxLength={120} defaultValue={p?.name} /></Field>
      <Field label="Amount before VAT, AED"><Input name="amount" inputMode="decimal" required defaultValue={p ? (p.netFils + p.heldFils) / 100 : ""} /></Field>
      <Field label="Due"><Input name="dueOn" type="date" required defaultValue={p?.dueOn} /></Field>
      <Field label="VAT"><Select name="vatPct" defaultValue={p ? (p.vatFils ? "5" : "0") : String(vatPct)}><option value="5">5%</option><option value="0">No VAT</option></Select></Field>
    </div>
  );
  return (
    <Section id="payments" title="Client payments" aside={rows.length > 0 && <span className="text-sm tabular-nums text-neutral-600">{money(paid)} of {money(plannedFils)} received</span>}>
      {rows.length === 0 ? (
        <>
          <Empty>No payment stages yet.</Empty>
          {manage && contractFils > 0 && <div className="flex justify-center pb-6"><ActionForm action={startPayments} hidden={{ leadId }} buttons={[{ label: "Plan them from the payment terms" }]} /></div>}
        </>
      ) : (
        <>
          <span role="img" aria-label={`${plannedFils ? Math.round((paid / plannedFils) * 100) : 0}% received`} className="mx-5 mt-5 block h-2 rounded-full bg-neutral-200"><span className="grow-x block h-2 rounded-full bg-neutral-900" style={{ width: `${plannedFils ? (paid / plannedFils) * 100 : 0}%` }} /></span>
          {bill && (
            <details id="bill-to" className="mx-5 mt-5 rounded-2xl bg-neutral-50 p-4 text-sm">
              <summary className="gap-3 font-medium"><span className="flex flex-wrap items-center gap-2">Invoices go to {bill.billTo?.name || bill.company || bill.name} {missing && <Tag tone="amber">Not complete</Tag>}</span></summary>
              {missing && <p className="mt-2 text-neutral-700">Missing: {missing}. Without it a tax invoice may be refused by the client&apos;s accountant.</p>}
              <ActionForm key={JSON.stringify(bill.billTo)} action={paymentAction} hidden={{ leadId }} buttons={[{ label: "Save", intent: "billto" }]} className="mt-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Who pays"><Select name="kind" defaultValue={bill.billTo?.kind ?? (bill.company ? "company" : "person")}><option value="company">A company</option><option value="person">A private person</option></Select></Field>
                  <Field label="Name on the invoice" hint="For a company, as on its trade licence"><Input name="name" maxLength={300} defaultValue={bill.billTo?.name ?? (bill.company || bill.name)} /></Field>
                  <Field label="Address"><Input name="address" maxLength={500} defaultValue={bill.billTo?.address ?? ""} /></Field>
                  <Field label="Emirate"><Select name="emirate" defaultValue={bill.billTo?.emirate ?? ""}><option value="">Choose</option>{EMIRATES.map((e) => <option key={e}>{e}</option>)}</Select></Field>
                  <Field label="VAT number (TRN)" hint="15 digits. Only for a company."><Input name="trn" inputMode="numeric" maxLength={24} defaultValue={bill.billTo?.trn ?? ""} /></Field>
                  <label className="flex items-center gap-2 self-center"><input type="checkbox" name="noTrn" defaultChecked={bill.billTo?.kind === "company" && bill.billTo.noTrn} className="h-4 w-4 accent-neutral-900" /> They aren&apos;t registered for VAT</label>
                </div>
              </ActionForm>
              <p className="mt-3 text-neutral-600">Used on new invoices. Those already made stay as they are.</p>
            </details>
          )}
          <ul className="mt-2 divide-y divide-neutral-100">
            {rows.map((p) => {
              const open = leftNet(p) > 0, late = !p.paidOn && open && p.dueOn < now, notes = credits.filter((c) => c.paymentId === p.id);
              return (
                <li key={p.id} className="p-5 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                    <div>
                      <p className="flex flex-wrap items-center gap-2 font-medium">{p.name} {p.paidOn ? <Tag tone="solid">Paid</Tag> : !open ? <Tag>Credited</Tag> : late ? <Tag tone="red">Late</Tag> : p.invoicedOn ? <Tag tone="outline">Invoiced</Tag> : <Tag>Planned</Tag>}</p>
                      <p className="mt-0.5 text-neutral-600">{[p.invoiceNo, p.paidOn ? `paid ${dayText(p.paidOn)}, ref ${p.paymentRef}` : `due ${dayText(p.dueOn)}`].filter(Boolean).join(" · ")}</p>
                    </div>
                    <p className="text-right font-medium tabular-nums">{money(p.netFils + p.vatFils)}{p.vatFils > 0 && <span className="block text-xs font-normal text-neutral-600">with {money(p.vatFils)} VAT</span>}{p.heldFils > 0 && <span className="block text-xs font-normal text-neutral-600">{money(p.heldFils)} kept back</span>}</p>
                  </div>
                  <div className="mt-3 flex flex-wrap items-start gap-2">
                    {p.invoicedOn && <><CopyLink path={`/invoice/${p.token}`} label="Copy the client's link" /><a href={`/invoice/${p.token}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 font-medium">Open invoice</a></>}
                    {manage && !p.invoicedOn && (!p.hold || handedOver) && <ActionForm action={paymentAction} hidden={{ id: p.id }} buttons={[{ label: "Make the invoice", intent: "invoice", confirm: `Invoice ${money(p.netFils + p.vatFils)}? The amount can't change after this.` }]} />}
                  </div>
                  {notes.length > 0 && (
                    <ul className="mt-3 space-y-3 rounded-2xl bg-neutral-50 p-4">
                      {notes.map((c) => (
                        <li key={c.id}>
                          <div className="flex flex-wrap justify-between gap-x-6"><span><span className="font-medium">{c.number}</span>, {c.reason}</span><span className="font-medium tabular-nums">−{money(c.netFils + c.vatFils)}</span></div>
                          <p className="text-neutral-600">{dayText(c.madeOn)}{c.refund && (c.refundedOn ? ` · sent back ${dayText(c.refundedOn)}, ref ${c.refundRef}` : " · has to go back to the client")}</p>
                          <div className="mt-2 flex flex-wrap gap-2"><CopyLink path={`/credit/${c.token}`} label="Copy the credit note's link" /><a href={`/credit/${c.token}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 font-medium">Open credit note</a></div>
                          {manage && c.refund && !c.refundedOn && (
                            <details className="mt-2">
                              <summary className="font-medium">Record that the money went back</summary>
                              <ActionForm action={paymentAction} hidden={{ id: c.id }} buttons={[{ label: "Sent back", intent: "back" }]} className="mt-3">
                                <div className="grid gap-4 sm:grid-cols-2"><Field label="Sent on"><Input name="on" type="date" required max={now} defaultValue={now} /></Field><Field label="Bank reference"><Input name="ref" required maxLength={100} /></Field></div>
                              </ActionForm>
                            </details>
                          )}
                        </li>
                      ))}
                      {!p.paidOn && <li className="flex justify-between border-t border-neutral-200 pt-3 font-medium"><span>Still to pay</span><span className="tabular-nums">{money(leftOf(p))}</span></li>}
                    </ul>
                  )}
                  {manage && p.invoicedOn && !p.paidOn && open && (
                    <details className="mt-3">
                      <summary className="font-medium">Record the payment</summary>
                      <ActionForm action={paymentAction} hidden={{ id: p.id }} buttons={[{ label: "Mark as paid", intent: "paid" }]} className="mt-3">
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label="Received on"><Input name="paidOn" type="date" required max={now} defaultValue={now} /></Field>
                          <Field label="Bank reference or receipt"><Input name="paymentRef" required maxLength={100} /></Field>
                        </div>
                      </ActionForm>
                    </details>
                  )}
                  {manage && p.invoicedOn && open && (
                    <details className="mt-3">
                      <summary className="text-neutral-700">Make a credit note</summary>
                      <ActionForm action={paymentAction} hidden={{ id: p.id }} buttons={[{ label: "Make the credit note", intent: "credit", variant: "secondary", confirm: "Make this credit note? It can't be changed afterwards." }]} className="mt-3" resetOnOk>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label="Amount before VAT, AED" hint={`${money(leftNet(p))} at most${p.vatFils ? ". The VAT is taken off with it." : ""}`}><Input name="amount" inputMode="decimal" required /></Field>
                          <Field label="What for?" hint="The client reads this"><Input name="reason" required maxLength={300} /></Field>
                        </div>
                      </ActionForm>
                    </details>
                  )}
                  {manage && !p.invoicedOn && !p.hold && (
                    <details className="mt-3">
                      <summary className="text-neutral-700">Change</summary>
                      <ActionForm action={paymentAction} hidden={{ id: p.id, leadId }} buttons={[{ label: "Save", intent: "save", variant: "secondary" }, { label: "Remove", intent: "remove", variant: "danger", confirm: `Remove "${p.name}"?` }]} className="mt-3">{fields(p)}</ActionForm>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
          {contractFils !== plannedFils && <p className="border-t border-neutral-100 px-5 py-3 text-sm text-neutral-700">The stages add up to {money(plannedFils)}, the contract is {money(contractFils)}.</p>}
        </>
      )}
      {manage && (
        <details className="border-t border-neutral-200 p-5">
          <summary className="text-sm font-semibold">Add a stage</summary>
          <ActionForm action={paymentAction} hidden={{ leadId }} buttons={[{ label: "Add stage", intent: "save" }]} className="mt-4" resetOnOk>{fields()}</ActionForm>
        </details>
      )}
    </Section>
  );
}
