"use client";

import type { ReactNode } from "react";
import { twoStep } from "@/app/actions/account";
import { keepValues } from "@/components/action-form";
import { CopyText } from "@/components/copy-text";
import { Qr } from "@/components/qr";
import { Alert, Button, Field, Input } from "@/components/ui";
import { useSay } from "@/components/say";
import { useSaving } from "@/components/use-saving";

/** Password, then the picture to scan, then a first code. Only that code switches it on. */
export function TwoStep({ on, children }: { on: boolean; /** What to show once it is on. */ children: ReactNode }) {
  const t = useSay();
  const [state, action, pending, formAction] = useSaving(twoStep);
  if (state?.code)
    return (
      <div className="space-y-3">
        <Alert kind="ok">{t(state.ok!)}</Alert>
        <p className="text-sm">{t("Keep this recovery code away from your phone. It is the way in when the phone is lost, and it isn't shown again. It takes the place of any earlier one.")}</p>
        <CopyText label={t("Recovery code")} value={state.code} />
      </div>
    );
  // Below the code on purpose: the page draws itself again the moment it is switched on, and the code has to stay.
  if (on) return children;
  if (state?.link && state.secret)
    return (
      <form action={formAction} onSubmit={keepValues(action)} className="space-y-4">
        <ol className="list-decimal space-y-1 ps-5 text-sm"><li>{t("Open an authenticator app on your phone, such as Google or Microsoft Authenticator")}</li><li>{t("Add an account and scan this")}</li><li>{t("Type the 6 numbers it shows")}</li></ol>
        <Qr text={state.link} label={t("Scan this with your authenticator app")} className="w-52" />
        <details className="text-sm"><summary>{t("I can't scan it")}</summary><p className="mb-2 mt-2 text-neutral-600">{t("Type this key into the app instead.")}</p><CopyText label={t("Key")} value={state.secret} /></details>
        <input type="hidden" name="secret" value={state.secret} /><input type="hidden" name="link" value={state.link} />
        <Field label={t("Code from the app")}><Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required /></Field>
        {state.error && <Alert kind="error">{t(state.error)}</Alert>}
        <Button disabled={pending}>{t("Switch it on")}</Button>
      </form>
    );
  return (
    <form action={formAction} onSubmit={keepValues(action)} className="space-y-4">
      <input type="hidden" name="intent" value="start" />
      <Field label={t("Your password")}><Input name="current" type="password" autoComplete="current-password" required /></Field>
      {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
      <Button disabled={pending} variant="secondary">{t("Set it up")}</Button>
    </form>
  );
}
