"use client";

import Link from "next/link";
import { login } from "@/app/actions/auth";
import { keepValues } from "@/components/action-form";
import { useSay } from "@/components/say";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

export function LoginForm({ next }: { next?: string }) {
  const [state, action, pending, formAction] = useSaving(login);
  const t = useSay();
  const code = state?.step === "code";
  return (
    <Card>
      <h1 className="text-xl font-semibold">{t("Sign in")}</h1>
      <form action={formAction} onSubmit={keepValues(action)} className="mt-6 space-y-4">
        {next && <input type="hidden" name="next" value={next} />}
        {code && (
          <Field label={t("Code from your authenticator app")} hint={t("Lost your phone? Use your recovery code under I forgot my password.")}>
            <Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required autoFocus />
          </Field>
        )}
        <div className={code ? "hidden" : "space-y-4"}>
        <Field label={t("Email")}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label={t("Password")}>
          <Input name="password" type="password" autoComplete="current-password" required />
        </Field>
        </div>
        {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
        <Button type="submit" disabled={pending} className="w-full">
          {t(pending ? "Signing in…" : "Sign in")}
        </Button>
      </form>
      <p className="mt-4 text-center text-sm"><Link href="/forgot" className="link">{t("I forgot my password")}</Link></p>
      <p className="mt-4 text-center text-sm text-neutral-600">
        {t("New to Fitwise?")}{" "}
        <Link href="/signup" className="link">
          {t("Create your studio")}
        </Link>
      </p>
    </Card>
  );
}
