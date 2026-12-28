"use client";

import { newLink } from "@/app/actions/account";
import { CopyText } from "@/components/copy-text";
import { keepValues } from "@/components/action-form";
import { useSay } from "@/components/say";
import { Alert, Button } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

/** For someone who forgot their password. */
export function NewPassword({ membershipId, name }: { membershipId: string; name: string }) {
  const t = useSay();
  const [state, action, pending, formAction] = useSaving(newLink);
  return (
    <form action={formAction} onSubmit={keepValues(action)} className={state?.link || state?.error ? "order-last basis-full space-y-2" : undefined}>
      <input type="hidden" name="membershipId" value={membershipId} />
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      {state?.link ? <><Alert kind="ok">{state.ok}</Alert><CopyText label={t("Password link for {who}", { who: name })} value={state.link} link /></> : <Button variant="ghost" className="px-3" disabled={pending} aria-label={t("New password link for {who}", { who: name })}>{t("New password")}</Button>}
    </form>
  );
}
