import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { endOthers, newPassword, saveMe, twoStepOff } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { Alert, Card, Field, Input, PageHeader } from "@/components/ui";
import { studioOf } from "@/lib/auth";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { RecoveryCode } from "./code";
import { TwoStep } from "./two-step";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const { user } = await studioOf();
  const { back, two } = await searchParams;
  const [me] = await db.select({ phone: users.phone, code: users.recoveryHash, twoStep: users.twoStepAt }).from(users).where(eq(users.id, user.id));
  const demo = isDemo(user.email);
  return (
    <>
      <PageHeader title="My account" description="Your name, your password, and your way back in." />
      <div className="max-w-xl">
      {back && <div className="mb-6"><Alert kind="ok">You are back in. The code you used no longer works, so make a new one below.</Alert></div>}
      {two && !me.twoStep && <p role="status" className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">Your studio asks everyone who approves, sees money or manages people to use two-step sign-in. Switch it on below, and you can go on.</p>}
      {demo && <p className="mb-6 rounded-xl bg-neutral-200/70 px-4 py-3 text-sm">{DEMO_LIMIT}</p>}
      <Card>
        <h2 className="font-semibold">About me</h2>
        <p className="mb-4 mt-1 text-sm text-neutral-600">You sign in as {user.email}</p>
        <ActionForm action={saveMe} buttons={[{ label: "Save" }]} className="space-y-4">
          <Field label="Name"><Input name="name" autoComplete="name" defaultValue={user.name} required /></Field>
          <Field label="Phone"><Input name="phone" type="tel" autoComplete="tel" defaultValue={me.phone ?? ""} /></Field>
        </ActionForm>
      </Card>
      <Card className="mt-6">
        <h2 className="mb-1 font-semibold">If you forget your password</h2>
        <p className="mb-4 text-sm text-neutral-600">{me.code ? "You have a recovery code. A new one takes its place." : "Make a recovery code and keep it somewhere safe. With it you get back in by yourself."} A manager can also make a link for people in their team.</p>
        <RecoveryCode has={!!me.code} />
      </Card>
      <Card className="mt-6">
        <h2 className="mb-4 font-semibold">New password</h2>
        <ActionForm action={newPassword} resetOnOk buttons={[{ label: "Change password" }]} className="space-y-4">
          <Field label="Password you have now"><Input name="current" type="password" autoComplete="current-password" required /></Field>
          <Field label="New password" hint="At least 8 characters"><Input name="next" type="password" autoComplete="new-password" minLength={8} required /></Field>
          <Field label="New password again"><Input name="again" type="password" autoComplete="new-password" minLength={8} required /></Field>
        </ActionForm>
      </Card>
      <Card className="mt-6">
        <h2 className="mb-1 font-semibold">Two-step sign-in</h2>
        <p className="mb-4 text-sm text-neutral-600">{me.twoStep ? "It is on. After your password, Fitwise asks for a code from your phone." : "After your password, Fitwise also asks for a code from your phone. Someone who learns your password still can't get in."}</p>
        {me.twoStep && !me.code && <p className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">You have no recovery code. Make one above, or a lost phone locks you out.</p>}
        <TwoStep on={!!me.twoStep}>
          <details>
            <summary className="text-sm font-medium">Switch it off</summary>
            <ActionForm action={twoStepOff} buttons={[{ label: "Switch it off", variant: "secondary" }]} className="mt-4 space-y-4">
              <Field label="Your password"><Input name="current" type="password" autoComplete="current-password" required /></Field>
              <Field label="Code from the app"><Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required /></Field>
            </ActionForm>
          </details>
        </TwoStep>
      </Card>
      <Card className="mt-6">
        <h2 className="mb-1 font-semibold">Lost a phone?</h2>
        <p className="mb-4 text-sm text-neutral-600">This ends your sign-in everywhere except here.</p>
        <ActionForm action={endOthers} buttons={[{ label: "Sign out everywhere else", variant: "secondary" }]} />
      </Card>
      </div>
    </>
  );
}
