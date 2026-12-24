"use client";

import { useActionState } from "react";
import { saveProcurementSettings, updateStudio } from "@/app/actions/settings";
import { saveSpeedToLead } from "@/app/actions/leads";
import { ActionForm, keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";

type Props = { trn: string | null; address: string | null; name: string; brandColor: string; minMarginPct: number; paymentTerms: string };

export function SettingsForm(props: Props) {
  const [state, action, pending] = useActionState(updateStudio, undefined);
  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-5">
      <Field label="Studio name">
        <Input name="name" defaultValue={props.name} required />
      </Field>
      <Field label="Brand colour" hint="Used on proposals and quotations.">
        <Input name="brandColor" type="color" defaultValue={props.brandColor} className="h-10 w-24 p-1" />
      </Field>
      <Field label="VAT number (TRN)" hint="15 digits. Printed on purchase orders with your address.">
        <Input name="trn" inputMode="numeric" defaultValue={props.trn ?? ""} />
      </Field>
      <Field label="Address">
        <Input name="address" defaultValue={props.address ?? ""} />
      </Field>
      <Field label="Minimum margin (%)" hint="Discounts that take a quotation below this need a manager's approval.">
        <Input name="minMarginPct" type="number" min={0} max={90} defaultValue={props.minMarginPct} className="w-32" />
      </Field>
      <Field label="Default payment terms">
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

export function SpeedToLeadForm({ minutes }: { minutes: number }) {
  const [state, action, pending] = useActionState(saveSpeedToLead, undefined);
  return (
    <form action={action} onSubmit={keepValues(action)} className="space-y-4">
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
