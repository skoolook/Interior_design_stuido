"use client";

import { savePartnerProfile } from "@/app/actions/leads";
import { keepValues } from "@/components/action-form";
import { Alert, Button } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

export function PartnerForm({
  userId,
  company,
  commissionType,
  commissionValue,
}: {
  userId: string;
  company: string;
  commissionType: "percent" | "fixed";
  commissionValue: number;
}) {
  const [state, action, pending, formAction] = useSaving(savePartnerProfile);
  const input = "rounded-xl border border-neutral-300 px-2 py-1.5 text-sm";
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <input name="company" defaultValue={company} placeholder="Company" aria-label="Company" className={`${input} w-36`} />
      <select name="commissionType" defaultValue={commissionType} aria-label="Commission type" className={input}>
        <option value="percent">% of contract</option>
        <option value="fixed">Fixed AED</option>
      </select>
      <input
        name="commissionValue"
        type="number"
        min={0}
        defaultValue={commissionValue}
        aria-label="Commission value"
        className={`${input} w-24`}
      />
      <Button type="submit" variant="secondary" className="px-3 py-1.5" disabled={pending}>
        Save
      </Button>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.ok && <span className="text-xs font-medium text-neutral-900">Saved</span>}
    </form>
  );
}
