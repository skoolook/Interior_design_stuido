import { saveSupplier } from "@/app/actions/procurement";
import type { Supplier } from "@/db/schema";
import { TRADES, TRADE_LABEL } from "@/lib/procurement";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";

export function SupplierForm({ supplier: s }: { supplier?: Supplier }) {
  return (
    <ActionForm action={saveSupplier} hidden={s ? { id: s.id } : {}} buttons={[{ label: s ? "Save supplier" : "Add supplier" }]} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company name"><Input name="name" defaultValue={s?.name} required maxLength={200} /></Field>
        <Field label="Status">
          <Select name="status" defaultValue={s?.status ?? "active"}>
            <option value="active">Active</option>
            <option value="on_hold">On hold</option>
            <option value="blocked">Blocked</option>
          </Select>
        </Field>
        <Field label="Contact person"><Input name="contactName" defaultValue={s?.contactName ?? ""} /></Field>
        <Field label="Phone / WhatsApp" hint="Include the country code, e.g. +971 50 123 4567">
          <Input name="phone" type="tel" defaultValue={s?.phone ?? ""} />
        </Field>
        <Field label="Email"><Input name="email" type="email" defaultValue={s?.email ?? ""} /></Field>
        <Field label="Country"><Input name="country" defaultValue={s?.country ?? "UAE"} /></Field>
      </div>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label="Write to them in"><Select name="lang" defaultValue={s?.lang ?? "en"}><option value="en">English</option><option value="ar">Arabic</option></Select></Field>
        <label className="flex cursor-pointer items-start gap-3 text-sm sm:pt-8"><input type="checkbox" name="whatsapp" defaultChecked={s?.whatsapp} className="mt-0.5 h-4 w-4 accent-neutral-900" /><span>They agreed to get WhatsApp messages about prices and orders that Fitwise sends by itself</span></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Address" hint="With the area, such as Al Quoz or Mussafah. Trips are planned from it."><Input name="address" defaultValue={s?.address ?? ""} /></Field>
        <Field label="How goods come"><Select name="collect" defaultValue={s?.collect ? "yes" : "no"}><option value="no">They deliver</option><option value="yes">We collect</option></Select></Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">What they supply</legend>
        <div className="flex flex-wrap gap-2">
          {TRADES.map((t) => (
            <label key={t} className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-300 px-3 py-1 text-sm transition-colors has-checked:border-neutral-900 has-checked:bg-neutral-100">
              <input type="checkbox" name="trades" value={t} defaultChecked={s?.trades.includes(t)} className="accent-neutral-900" />
              {TRADE_LABEL[t]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="VAT number (TRN)" hint="Leave blank if not VAT registered. Orders then carry no VAT.">
          <Input name="trn" inputMode="numeric" defaultValue={s?.trn ?? ""} />
        </Field>
        <Field label="Trade licence no."><Input name="licenceNo" defaultValue={s?.licenceNo ?? ""} /></Field>
        <Field label="Licence expiry" hint="Orders need approval once it has expired.">
          <Input name="licenceExpiry" type="date" defaultValue={s?.licenceExpiry ?? ""} />
        </Field>
        <Field label="Usual lead time (days)"><Input name="leadTimeDays" type="number" min={0} max={730} defaultValue={s?.leadTimeDays ?? ""} /></Field>
        <Field label="Advance (%)" hint="Paid before delivery."><Input name="advancePct" type="number" min={0} max={100} defaultValue={s?.advancePct ?? 0} /></Field>
        <Field label="Payment terms"><Input name="paymentTerms" defaultValue={s?.paymentTerms ?? ""} placeholder="30 days from invoice" /></Field>
      </div>
      <Field label="Notes"><Textarea name="notes" rows={3} defaultValue={s?.notes ?? ""} /></Field>
    </ActionForm>
  );
}
