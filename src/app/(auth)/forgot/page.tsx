import type { Metadata } from "next";
import Link from "next/link";
import { recover } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPage() {
  return (
    <Card>
      <h1 className="text-xl font-semibold">Forgot your password?</h1>
      <p className="mt-3 text-sm text-neutral-600"><strong className="font-medium text-neutral-900">Ask your manager.</strong> They open Team, press New password next to your name and send you the link.</p>
      <p className="mt-3 text-sm text-neutral-600"><strong className="font-medium text-neutral-900">Or use your recovery code</strong>, if you made one in My account.</p>
      <ActionForm action={recover} buttons={[{ label: "Set new password" }]} className="mt-6 space-y-4">
        <Field label="Email"><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label="Recovery code"><Input name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} required className="font-mono" /></Field>
        <Field label="New password" hint="At least 8 characters"><Input name="next" type="password" autoComplete="new-password" minLength={8} required /></Field>
      </ActionForm>
      <p className="mt-6 text-center text-sm"><Link href="/login" className="link">Back to sign in</Link></p>
    </Card>
  );
}
