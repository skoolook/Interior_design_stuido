import { saveSupplier } from "@/app/actions/procurement";
import type { Supplier } from "@/db/schema";
import { TRADES, TRADE_LABEL } from "@/lib/procurement";
import type { Say } from "@/lib/say";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";

export function SupplierForm({ supplier: s, t }: { supplier?: Supplier; t: Say }) {
  return (
    <ActionForm action={saveSupplier} hidden={s ? { id: s.id } : {}} buttons={[{ label: s ? "Save supplier" : "Add supplier" }]} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Company name")}><Input name="name" defaultValue={s?.name} required maxLength={200} /></Field>
        <Field label={t("Status")}>
          <Select name="status" defaultValue={s?.status ?? "active"}>
            <option value="active">{t("Active")}</option>
            <option value="on_hold">{t("On hold")}</option>
            <option value="blocked">{t("Blocked")}</option>
          </Select>
        </Field>
        <Field label={t("Contact person")}><Input name="contactName" defaultValue={s?.contactName ?? ""} /></Field>
        <Field label={t("Phone / WhatsApp")} hint={t("Include the country code, e.g. +971 50 123 4567")}>
          <Input name="phone" type="tel" dir="ltr" defaultValue={s?.phone ?? ""} />
        </Field>
        <Field label={t("Email")}><Input name="email" type="email" dir="ltr" defaultValue={s?.email ?? ""} /></Field>
        <Field label={t("Country")}><Input name="country" defaultValue={s?.country ?? "UAE"} /></Field>
      </div>
      <div className="grid items-start gap-4 sm:grid-cols-2">
        <Field label={t("Write to them in")}><Select name="lang" defaultValue={s?.lang ?? "en"}><option value="en">{t("English")}</option><option value="ar">{t("Arabic")}</option></Select></Field>
        <label className="flex cursor-pointer items-start gap-3 text-sm sm:pt-8"><input type="checkbox" name="whatsapp" defaultChecked={s?.whatsapp} className="mt-0.5 h-4 w-4 accent-neutral-900" /><span>{t("They agreed to get WhatsApp messages about prices and orders that Fitwise sends by itself")}</span></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Address")} hint={t("With the area, such as Al Quoz or Mussafah. Trips are planned from it.")}><Input name="address" defaultValue={s?.address ?? ""} /></Field>
        <Field label={t("How goods come")}><Select name="collect" defaultValue={s?.collect ? "yes" : "no"}><option value="no">{t("They deliver")}</option><option value="yes">{t("We collect")}</option></Select></Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-neutral-800">{t("What they supply")}</legend>
        <div className="flex flex-wrap gap-2">
          {TRADES.map((k) => (
            <label key={k} className="flex cursor-pointer items-center gap-2 rounded-full border border-neutral-300 px-3 py-1 text-sm transition-colors has-checked:border-neutral-900 has-checked:bg-neutral-100">
              <input type="checkbox" name="trades" value={k} defaultChecked={s?.trades.includes(k)} className="accent-neutral-900" />
              {t(TRADE_LABEL[k])}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("VAT number (TRN)")} hint={t("Leave blank if not VAT registered. Orders then carry no VAT.")}>
          <Input name="trn" inputMode="numeric" defaultValue={s?.trn ?? ""} />
        </Field>
        <Field label={t("Trade licence no.")}><Input name="licenceNo" defaultValue={s?.licenceNo ?? ""} /></Field>
        <Field label={t("Licence expiry")} hint={t("Orders need approval once it has expired.")}>
          <Input name="licenceExpiry" type="date" defaultValue={s?.licenceExpiry ?? ""} />
        </Field>
        <Field label={t("Usual lead time (days)")}><Input name="leadTimeDays" type="number" min={0} max={730} defaultValue={s?.leadTimeDays ?? ""} /></Field>
        <Field label={t("Advance (%)")} hint={t("Paid before delivery.")}><Input name="advancePct" type="number" min={0} max={100} defaultValue={s?.advancePct ?? 0} /></Field>
        <Field label={t("Payment terms")}><Input name="paymentTerms" defaultValue={s?.paymentTerms ?? ""} placeholder={t("30 days from invoice")} /></Field>
      </div>
      <Field label={t("Notes")}><Textarea name="notes" rows={3} defaultValue={s?.notes ?? ""} /></Field>
    </ActionForm>
  );
}
