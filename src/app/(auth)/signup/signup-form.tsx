"use client";

import Link from "next/link";
import { useState } from "react";
import { signup } from "@/app/actions/auth";
import { keepValues } from "@/components/action-form";
import { useSay } from "@/components/say";
import { Alert, Button, Card, Field, Input, cx } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

const types = [
  { value: "studio", title: "Design studio", text: "A company with a team" },
  { value: "freelance", title: "Freelance project manager", text: "Working on your own" },
] as const;

export function SignupForm() {
  const [state, action, pending, formAction] = useSaving(signup);
  const t = useSay();
  const [type, setType] = useState<"studio" | "freelance">("studio");
  return (
    <Card>
      <h1 className="text-xl font-semibold">{t("Create your Fitwise account")}</h1>
      <p className="mt-1 text-sm text-neutral-600">{t("Free during the pilot.")}</p>
      <form action={formAction} onSubmit={keepValues(action)} className="mt-6 space-y-4">
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="sr-only">{t("Account type")}</legend>
          {types.map((x) => (
            <label
              key={x.value}
              className={cx(
                "cursor-pointer rounded-xl border p-3 text-sm",
                type === x.value ? "border-neutral-900 bg-white ring-1 ring-neutral-900" : "border-neutral-300 bg-white",
              )}
            >
              <input
                type="radio"
                name="accountType"
                value={x.value}
                checked={type === x.value}
                onChange={() => setType(x.value)}
                className="sr-only"
              />
              <span className="block font-medium">{t(x.title)}</span>
              <span className="block text-neutral-500">{t(x.text)}</span>
            </label>
          ))}
        </fieldset>
        <Field label={t("Your name")}>
          <Input name="name" autoComplete="name" required />
        </Field>
        <Field
          label={t(type === "studio" ? "Studio name" : "Business name (optional)")}
          hint={type === "freelance" ? t("Shown on your proposals. Leave blank to use your own name.") : undefined}
        >
          <Input name="studioName" required={type === "studio"} />
        </Field>
        <Field label={t("Work email")}>
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label={t("Password")} hint={t("At least 8 characters")}>
          <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        {state?.error && <Alert kind="error">{t(state.error)}</Alert>}
        <Button type="submit" disabled={pending} className="w-full">
          {t(pending ? "Creating…" : "Create account")}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-neutral-600">
        {t("Already have an account?")}{" "}
        <Link href="/login" className="link">
          {t("Sign in")}
        </Link>
      </p>
    </Card>
  );
}
