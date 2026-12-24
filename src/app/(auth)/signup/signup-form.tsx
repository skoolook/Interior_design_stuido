"use client";

import Link from "next/link";
import { useState } from "react";
import { signup } from "@/app/actions/auth";
import { keepValues } from "@/components/action-form";
import { Alert, Button, Card, Field, Input, cx } from "@/components/ui";
import { useSaving } from "@/components/use-saving";

const types = [
  { value: "studio", title: "Design studio", text: "A company with a team" },
  { value: "freelance", title: "Freelance project manager", text: "Working on your own" },
] as const;

export function SignupForm() {
  const [state, action, pending, formAction] = useSaving(signup);
  const [type, setType] = useState<"studio" | "freelance">("studio");
  return (
    <Card>
      <h1 className="text-xl font-semibold">Create your Fitwise account</h1>
      <p className="mt-1 text-sm text-neutral-600">Free during the pilot.</p>
      <form action={formAction} onSubmit={keepValues(action)} className="mt-6 space-y-4">
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="sr-only">Account type</legend>
          {types.map((t) => (
            <label
              key={t.value}
              className={cx(
                "cursor-pointer rounded-xl border p-3 text-sm",
                type === t.value ? "border-neutral-900 bg-white ring-1 ring-neutral-900" : "border-neutral-300 bg-white",
              )}
            >
              <input
                type="radio"
                name="accountType"
                value={t.value}
                checked={type === t.value}
                onChange={() => setType(t.value)}
                className="sr-only"
              />
              <span className="block font-medium">{t.title}</span>
              <span className="block text-neutral-500">{t.text}</span>
            </label>
          ))}
        </fieldset>
        <Field label="Your name">
          <Input name="name" autoComplete="name" required />
        </Field>
        <Field
          label={type === "studio" ? "Studio name" : "Business name (optional)"}
          hint={type === "freelance" ? "Shown on your proposals. Leave blank to use your own name." : undefined}
        >
          <Input name="studioName" required={type === "studio"} />
        </Field>
        <Field label="Work email">
          <Input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" hint="At least 8 characters">
          <Input name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        {state?.error && <Alert kind="error">{state.error}</Alert>}
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating…" : "Create account"}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-neutral-600">
        Already have an account?{" "}
        <Link href="/login" className="link">
          Sign in
        </Link>
      </p>
    </Card>
  );
}
