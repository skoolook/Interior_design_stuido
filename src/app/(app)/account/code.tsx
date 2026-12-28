"use client";

import { newCode } from "@/app/actions/account";
import { CopyText } from "@/components/copy-text";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input } from "@/components/ui";
import { useSay } from "@/components/say";
import { useSaving } from "@/components/use-saving";

export function RecoveryCode({ has }: { has: boolean }) {
  const t = useSay();
  const [state, action, pending, formAction] = useSaving(newCode);
  if (state?.code)
    return (
      <div className="space-y-3">
        <Alert kind="ok">{t(state.ok!)}</Alert>
        <CopyText label={t("Recovery code")} value={state.code} />
      </div>
    );
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4">
      <Field label={t("Your password")}><Input name="current" type="password" autoComplete="current-password" required /></Field>
      {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
      <Button disabled={pending} variant="secondary">{t(has ? "Make a new code" : "Make a recovery code")}</Button>
    </form>
  );
}
