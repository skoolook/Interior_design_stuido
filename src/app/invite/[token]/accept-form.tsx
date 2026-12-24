"use client";

import { useActionState } from "react";
import { acceptInvite } from "@/app/actions/auth";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Field, Input } from "@/components/ui";

export function AcceptForm({ token, needsAccount }: { token: string; needsAccount: boolean }) {
  const [state, action, pending] = useActionState(acceptInvite, undefined);
  return (
    <form action={action} onSubmit={keepValues(action)} className="mt-6 space-y-4">
      <input type="hidden" name="token" value={token} />
      {needsAccount && (
        <>
          <Field label="Your name">
            <Input name="name" autoComplete="name" required />
          </Field>
          <Field label="Choose a password" hint="At least 8 characters">
            <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
          </Field>
        </>
      )}
      {state?.error && <Alert kind="error">{state.error}</Alert>}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Joining…" : "Join the team"}
      </Button>
    </form>
  );
}
