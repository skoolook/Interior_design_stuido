import type { Metadata } from "next";
import Link from "next/link";
import { followLink } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input } from "@/components/ui";
import { linkOf } from "@/lib/account-service";

export const metadata: Metadata = { title: "New password", robots: { index: false } };

export default async function ResetPage({ params }: PageProps<"/reset/[token]">) {
  const { token } = await params;
  const link = await linkOf(token);
  if (!link)
    return (
      <Card>
        <h1 className="text-xl font-semibold">This link is over</h1>
        <p className="mt-2 text-sm text-neutral-600">It has expired or was already used. Ask your manager for a new one.</p>
        <p className="mt-6 text-sm"><Link href="/login" className="link">Back to sign in</Link></p>
      </Card>
    );
  return (
    <Card>
      <h1 className="text-xl font-semibold">Choose a new password</h1>
      <p className="mt-2 text-sm text-neutral-600">For {link.name} ({link.email}) at {link.studio}.</p>
      <ActionForm action={followLink} hidden={{ token }} buttons={[{ label: "Save and sign in" }]} className="mt-6 space-y-4">
        <Field label="New password" hint="At least 8 characters"><Input name="next" type="password" autoComplete="new-password" minLength={8} required /></Field>
      </ActionForm>
    </Card>
  );
}
