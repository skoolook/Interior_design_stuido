"use client";

import { newLink } from "@/app/actions/account";
import { CopyText } from "@/components/copy-text";
import { keepValues } from "@/components/action-form";
import { Alert, Button } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

/** For someone who forgot their password. */
export function NewPassword({ membershipId, name }: { membershipId: string; name: string }) {
  const [state, action, pending, formAction] = useSaving(newLink);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className={state?.link || state?.error ? "order-last basis-full space-y-2" : undefined}>
      <input type="hidden" name="membershipId" value={membershipId} />
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.link ? <><Alert kind="ok">{state.ok}</Alert><CopyText label={`Password link for ${name}`} value={state.link} link /></> : <Button variant="ghost" className="px-3" disabled={pending} aria-label={`New password link for ${name}`}>New password</Button>}
    </form>
  );
}
