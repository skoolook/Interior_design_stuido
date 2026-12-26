"use client";

import Link from "next/link";
import { login } from "@/app/actions/auth";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending, formAction] = useSaving(login);
  return (
    <Card>
      <h1 className="text-xl font-semibold">Sign in</h1>
      <form action={formAction} onSubmit={keepValues(action)} className="mt-6 space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        <Field label="Email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password">
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        {state?.error && <Alert kind="error">{state.error}</Alert>}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm"><Link href="/forgot" className="link">I forgot my password</Link></p>
      <p className="mt-4 text-center text-sm text-neutral-600">
        New to Fitwise?{" "}
        <Link href="/signup" className="link">
          Create your studio
        </Link>
      </p>
    </Card>
  );
}
