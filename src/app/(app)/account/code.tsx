"use client";

import { newCode } from "@/app/actions/account";
import { CopyText } from "@/components/copy-text";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

export function RecoveryCode({ has }: { has: boolean }) {
  const [state, action, pending, formAction] = useSaving(newCode);
  if (state?.code)
    return (
      <div className="space-y-3">
        <Alert kind="ok">{state.ok}</Alert>
        <CopyText label="Recovery code" value={state.code} />
      </div>
    );
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4">
      <Field label="Your password"><Input name="current" type="password" autoComplete="current-password" required /></Field>
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      <Button disabled={pending} variant="secondary">{has ? "Make a new code" : "Make a recovery code"}</Button>
    </form>
  );
}
