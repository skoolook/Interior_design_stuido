"use client";

import { BrandField } from "./brand-field";
import { saveAccountsSettings, saveLevels, saveProcurementSettings, setAccountsKey, updateStudio } from "@/app/actions/settings";
import { saveSpeedToLead } from "@/app/actions/leads";
import { useSay } from "@/components/say";
import { ActionForm, keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input, Select, Textarea } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

type Props = { trn: string | null; address: string | null; name: string; brandColor: string; logoUrl: string | null; minMarginPct: number; paymentTerms: string };

export function SettingsForm(props: Props) {
  const t = useSay();
  const [state, action, pending, formAction] = useSaving(updateStudio);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-5">
      <Field label={t("Studio name")}>
        <Input name="name" defaultValue={props.name} required />
      </Field>
      <BrandField value={props.brandColor} studio={props} />
      <Field label={t("VAT number (TRN)")} hint={t("15 digits. Printed on purchase orders with your address.")}>
        <Input name="trn" inputMode="numeric" defaultValue={props.trn ?? ""} />
      </Field>
      <Field label={t("Address")}>
        <Input name="address" defaultValue={props.address ?? ""} />
      </Field>
      <Field label={t("Minimum margin (%)")} hint={t("Discounts that take a quotation below this need a manager's approval.")}>
        <Input name="minMarginPct" type="number" min={0} max={90} defaultValue={props.minMarginPct} className="w-32" />
      </Field>
      <Field label={t("Default payment terms")} hint={t("For example: 40% advance, 40% on progress, 20% on handover. When the shares add up to 100%, each becomes a payment stage of the job.")}>
        <Textarea name="paymentTerms" rows={2} defaultValue={props.paymentTerms} />
      </Field>
      {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
      {state?.ok && <Alert kind="ok">{t(state.ok)}</Alert>}
      <Button type="submit" disabled={pending}>
        {t(pending ? "Saving…" : "Save settings")}
      </Button>
    </form>
  );
}

export function ProcurementSettingsForm({ limit, minQuotes }: { limit: number; minQuotes: number }) {
  const t = useSay();
  return (
    <ActionForm action={saveProcurementSettings} buttons={[{ label: "Save" }]}>
      <Field label={t("Approve orders above (AED, before VAT)")} hint={t("Orders up to this amount go straight through if the job is within budget. Set 0 to approve every order.")}>
        <Input name="poApprovalLimitAed" type="number" min={0} max={100_000_000} defaultValue={limit} required className="w-40" />
      </Field>
      <Field label={t("Quotes to collect")} hint={t("Awarding with fewer needs a written reason.")}>
        <Input name="minQuotes" type="number" min={1} max={10} defaultValue={minQuotes} required className="w-32" />
      </Field>
    </ActionForm>
  );
}

/** Who may say yes to how much. An empty amount means that one manager is enough. */
export function LevelsForm({ order, quote, standIn, until, managers }: { order: number | null; quote: number | null; standIn: string | null; until: string | null; managers: { id: string; name: string }[] }) {
  const t = useSay();
  return (
    <ActionForm action={saveLevels} buttons={[{ label: "Save" }]}>
      <Field label={t("The owner approves orders above (AED, before VAT)")} hint={t("A manager can check them first. Leave it empty if one manager is enough for any order.")}>
        <Input name="ownerOrderAed" type="number" min={0} max={1_000_000_000} defaultValue={order ?? ""} className="w-44" />
      </Field>
      <Field label={t("The owner approves quotations and changes above (AED, before VAT)")} hint={t("They wait for the owner before the client can see them. Leave it empty if only the margin counts.")}>
        <Input name="ownerQuoteAed" type="number" min={0} max={1_000_000_000} defaultValue={quote ?? ""} className="w-44" />
      </Field>
      {managers.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("While the owner is away")} hint={t("This person's yes counts as the owner's.")}>
            <Select name="standInId" defaultValue={standIn ?? ""}><option value="">{t("Nobody")}</option>{managers.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>
          </Field>
          <Field label={t("Until (last day)")}><Input name="standInUntil" type="date" defaultValue={until ?? ""} /></Field>
        </div>
      )}
    </ActionForm>
  );
}

type AccountsProps = { autoApproveBillsAed: number; codeMaterials: string; codeInputVat: string; codePayables: string; codeBank: string; codeCosts: string };

export function AccountsSettingsForm(p: AccountsProps) {
  const t = useSay();
  return (
    <ActionForm action={saveAccountsSettings} buttons={[{ label: "Save" }]}>
      <Field
        label={t("Approve bills automatically up to (AED, including VAT)")}
        hint={t("Only bills that pass every check. A person still makes the payment. Set 0 to have someone approve every bill.")}
      >
        <Input name="autoApproveBillsAed" type="number" min={0} max={10_000_000} defaultValue={p.autoApproveBillsAed} required className="w-40" />
      </Field>
      <fieldset>
        <legend className="mb-3 text-sm text-neutral-600">{t("Account codes from your own chart of accounts")}</legend>
        <div className="grid grid-cols-2 gap-4">
          <Field label={t("Materials")}><Input name="codeMaterials" defaultValue={p.codeMaterials} required maxLength={20} /></Field>
          <Field label={t("Input VAT")}><Input name="codeInputVat" defaultValue={p.codeInputVat} required maxLength={20} /></Field>
          <Field label={t("Accounts payable")}><Input name="codePayables" defaultValue={p.codePayables} required maxLength={20} /></Field>
          <Field label={t("Bank")}><Input name="codeBank" defaultValue={p.codeBank} required maxLength={20} /></Field>
          <Field label={t("Job and office costs")}><Input name="codeCosts" defaultValue={p.codeCosts} required maxLength={20} /></Field>
        </div>
      </fieldset>
    </ActionForm>
  );
}

export function AccountsKeyForm({ active }: { active: boolean }) {
  const t = useSay();
  const [state, action, pending, formAction] = useSaving(setAccountsKey);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4 text-sm">
      <p className="text-neutral-600">
        {t("With a key, your accountant or a tool such as Zapier can read your journal at this address. It can read bills and payments only, never change them.")} <code className="font-mono text-xs" dir="ltr">/api/accounts</code>
      </p>
      {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
      {state?.ok && <Alert kind="ok">{t(state.ok)}</Alert>}
      {state?.key && <Input readOnly value={state.key} aria-label={t("Accounts key")} className="font-mono" onFocus={(e) => e.target.select()} />}
      <div className="flex flex-wrap gap-2">
        <Button name="intent" value="new" variant="secondary" disabled={pending}>{t(active ? "Replace key" : "Create key")}</Button>
        {active && <Button name="intent" value="off" variant="danger" disabled={pending}>{t("Turn off access")}</Button>}
      </div>
    </form>
  );
}

export function SpeedToLeadForm({ minutes }: { minutes: number }) {
  const t = useSay();
  const [state, action, pending, formAction] = useSaving(saveSpeedToLead);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4">
      <Field
        label={t("Reach new leads within (minutes)")}
        hint={t("New leads not contacted in this time are flagged in red on the board and the dashboard.")}
      >
        <Input name="speedToLeadMinutes" type="number" min={1} max={1440} defaultValue={minutes} className="w-32" />
      </Field>
      {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
      {state?.ok && <Alert kind="ok">{t(state.ok)}</Alert>}
      <Button type="submit" disabled={pending}>
        {t(pending ? "Saving…" : "Save")}
      </Button>
    </form>
  );
}
