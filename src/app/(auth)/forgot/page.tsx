import type { Metadata } from "next";
import Link from "next/link";
import { recover } from "@/app/actions/account";
import { tongue } from "@/lib/tongue";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPage() {
  const { t } = await tongue();
  return (
    <Card>
      <h1 className="text-xl font-semibold">{t("Forgot your password?")}</h1>
      <p className="mt-3 text-sm text-neutral-600"><strong className="font-medium text-neutral-900">{t("Ask your manager.")}</strong> {t("They open Team, press New password next to your name and send you the link.")}</p>
      <p className="mt-3 text-sm text-neutral-600"><strong className="font-medium text-neutral-900">{t("Or use your recovery code.")}</strong> {t("It works if you made one in My account.")}</p>
      <ActionForm action={recover} buttons={[{ label: "Set new password" }]} className="mt-6 space-y-4">
        <Field label={t("Email")}><Input name="email" type="email" autoComplete="email" required /></Field>
        <Field label={t("Recovery code")}><Input name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false} required className="font-mono" /></Field>
        <Field label={t("New password")} hint={t("At least 8 characters")}><Input name="next" type="password" autoComplete="new-password" minLength={8} required /></Field>
      </ActionForm>
      <p className="mt-6 text-center text-sm"><Link href="/login" className="link">{t("Back to sign in")}</Link></p>
    </Card>
  );
}
