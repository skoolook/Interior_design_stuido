"use client";

import { BrandField } from "./brand-field";
import { saveAccountsSettings, saveProcurementSettings, setAccountsKey, updateStudio } from "@/app/actions/settings";
import { saveSpeedToLead } from "@/app/actions/leads";
import { ActionForm, keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

type Props = { trn: string | null; address: string | null; name: string; brandColor: string; logoUrl: string | null; minMarginPct: number; paymentTerms: string };

export function SettingsForm(props: Props) {
  const [state, action, pending, formAction] = useSaving(updateStudio);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-5">
      <Field label="Studio name">
        <Input name="name" defaultValue={props.name} required />
      </Field>
      <BrandField value={props.brandColor} studio={props} />
      <Field label="VAT number (TRN)" hint="15 digits. Printed on purchase orders with your address.">
        <Input name="trn" inputMode="numeric" defaultValue={props.trn ?? ""} />
      </Field>
      <Field label="Address">
        <Input name="address" defaultValue={props.address ?? ""} />
      </Field>
      <Field label="Minimum margin (%)" hint="Discounts that take a quotation below this need a manager's approval.">
        <Input name="minMarginPct" type="number" min={0} max={90} defaultValue={props.minMarginPct} className="w-32" />
      </Field>
      <Field label="Default payment terms" hint="For example: 40% advance, 40% on progress, 20% on handover. When the shares add up to 100%, each becomes a payment stage of the job.">
        <Textarea name="paymentTerms" rows={2} defaultValue={props.paymentTerms} />
      </Field>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && <Alert kind="ok">{state.ok}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save settings"}
      </Button>
    </form>
  );
}

export function ProcurementSettingsForm({ limit, minQuotes }: { limit: number; minQuotes: number }) {
  return (
    <ActionForm action={saveProcurementSettings} buttons={[{ label: "Save" }]}>
      <Field label="Approve orders above (AED, before VAT)" hint="Orders up to this amount go straight through if the job is within budget. Set 0 to approve every order.">
        <Input name="poApprovalLimitAed" type="number" min={0} max={100_000_000} defaultValue={limit} required className="w-40" />
      </Field>
      <Field label="Quotes to collect" hint="Awarding with fewer needs a written reason.">
        <Input name="minQuotes" type="number" min={1} max={10} defaultValue={minQuotes} required className="w-32" />
      </Field>
    </ActionForm>
  );
}

type AccountsProps = { autoApproveBillsAed: number; codeMaterials: string; codeInputVat: string; codePayables: string; codeBank: string; codeCosts: string };

export function AccountsSettingsForm(p: AccountsProps) {
  return (
    <ActionForm action={saveAccountsSettings} buttons={[{ label: "Save" }]}>
      <Field
        label="Approve bills automatically up to (AED, including VAT)"
        hint="Only bills that pass every check. A person still makes the payment. Set 0 to have someone approve every bill."
      >
        <Input name="autoApproveBillsAed" type="number" min={0} max={10_000_000} defaultValue={p.autoApproveBillsAed} required className="w-40" />
      </Field>
      <fieldset>
        <legend className="mb-3 text-sm text-neutral-600">Account codes from your own chart of accounts</legend>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Materials"><Input name="codeMaterials" defaultValue={p.codeMaterials} required maxLength={20} /></Field>
          <Field label="Input VAT"><Input name="codeInputVat" defaultValue={p.codeInputVat} required maxLength={20} /></Field>
          <Field label="Accounts payable"><Input name="codePayables" defaultValue={p.codePayables} required maxLength={20} /></Field>
          <Field label="Bank"><Input name="codeBank" defaultValue={p.codeBank} required maxLength={20} /></Field>
          <Field label="Job and office costs"><Input name="codeCosts" defaultValue={p.codeCosts} required maxLength={20} /></Field>
        </div>
      </fieldset>
    </ActionForm>
  );
}

export function AccountsKeyForm({ active }: { active: boolean }) {
  const [state, action, pending, formAction] = useSaving(setAccountsKey);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4 text-sm">
      <p className="text-neutral-600">
        With a key, your accountant or a tool such as Zapier can read your journal at <code className="font-mono text-xs">/api/accounts</code>. It can
        read bills and payments only, never change them.
      </p>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && <Alert kind="ok">{state.ok}</Alert>}
      {state?.key && <Input readOnly value={state.key} aria-label="Accounts key" className="font-mono" onFocus={(e) => e.target.select()} />}
      <div className="flex flex-wrap gap-2">
        <Button name="intent" value="new" variant="secondary" disabled={pending}>{active ? "Replace key" : "Create key"}</Button>
        {active && <Button name="intent" value="off" variant="danger" disabled={pending}>Turn off access</Button>}
      </div>
    </form>
  );
}

export function SpeedToLeadForm({ minutes }: { minutes: number }) {
  const [state, action, pending, formAction] = useSaving(saveSpeedToLead);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4">
      <Field
        label="Reach new leads within (minutes)"
        hint="New leads not contacted in this time are flagged in red on the board and the dashboard."
      >
        <Input name="speedToLeadMinutes" type="number" min={1} max={1440} defaultValue={minutes} className="w-32" />
      </Field>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && <Alert kind="ok">{state.ok}</Alert>}
      <Button type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
