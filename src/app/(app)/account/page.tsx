import type { Metadata } from "next";
import Link from "next/link";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users } from "@/db/schema";
import { endOthers, newPassword, saveMe, twoStepOff } from "@/app/actions/account";
import { ActionForm } from "@/components/action-form";
import { Alert, Card, Field, Input, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { studioOf } from "@/lib/auth";
import { myPayslips } from "@/lib/pay-service";
import { money } from "@/lib/procurement";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { RecoveryCode } from "./code";
import { TwoStep } from "./two-step";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const { user, studio } = await studioOf();
  const { back, two } = await searchParams;
  const [me] = await db.select({ phone: users.phone, code: users.recoveryHash, twoStep: users.twoStepAt }).from(users).where(eq(users.id, user.id));
  const demo = isDemo(user.email);
  const { t, day, month, around } = await tongue();
  const slips = await myPayslips(studio.id, user.id);
  return (
    <div {...around}>
      <PageHeader title={t("My account")} description={t("Your name, your password, and your way back in.")} />
      <div className="max-w-xl">
      {back && <div className="mb-6"><Alert kind="ok">{t("You are back in. The code you used no longer works, so make a new one below.")}</Alert></div>}
      {two && !me.twoStep && <p role="status" className="mb-6 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">{t("Your studio asks everyone who approves, sees money or manages people to use two-step sign-in. Switch it on below, and you can go on.")}</p>}
      {demo && <p className="mb-6 rounded-xl bg-neutral-200/70 px-4 py-3 text-sm">{t(DEMO_LIMIT)}</p>}
      <Card>
        <h2 className="font-semibold">{t("About me")}</h2>
        <p className="mb-4 mt-1 text-sm text-neutral-600">{t("You sign in as {email}", { email: user.email })}</p>
        <ActionForm action={saveMe} buttons={[{ label: "Save" }]} className="space-y-4">
          <Field label={t("Name")}><Input name="name" autoComplete="name" defaultValue={user.name} required /></Field>
          <Field label={t("Phone")}><Input name="phone" type="tel" dir="ltr" autoComplete="tel" defaultValue={me.phone ?? ""} /></Field>
        </ActionForm>
      </Card>
      {slips.length > 0 && (
        <Card className="mt-6" id="payslips">
          <h2 className="mb-1 font-semibold">{t("Your payslips")}</h2>
          <p className="mb-3 text-sm text-neutral-600">{t("Only you, the owner and the accountant can open them.")}</p>
          <ul className="divide-y divide-neutral-100">{slips.map((s) => <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-3 text-sm"><Link className="link" href={`/payslip/${s.id}`}>{month(s.month)}</Link><span className="text-neutral-600"><span className="tabular-nums">{money(s.netFils)}</span>{t(", ")}{t("paid {day}", { day: day(s.paidOn) })}</span></li>)}</ul>
        </Card>
      )}
      <Card className="mt-6">
        <h2 className="mb-1 font-semibold">{t("If you forget your password")}</h2>
        <p className="mb-4 text-sm text-neutral-600">{t(me.code ? "You have a recovery code. A new one takes its place." : "Make a recovery code and keep it somewhere safe. With it you get back in by yourself.")} {t("A manager can also make a link for people in their team.")}</p>
        <RecoveryCode has={!!me.code} />
      </Card>
      <Card className="mt-6">
        <h2 className="mb-4 font-semibold">{t("New password")}</h2>
        <ActionForm action={newPassword} resetOnOk buttons={[{ label: "Change password" }]} className="space-y-4">
          <Field label={t("Password you have now")}><Input name="current" type="password" autoComplete="current-password" required /></Field>
          <Field label={t("New password")} hint={t("At least 8 characters")}><Input name="next" type="password" autoComplete="new-password" minLength={8} required /></Field>
          <Field label={t("New password again")}><Input name="again" type="password" autoComplete="new-password" minLength={8} required /></Field>
        </ActionForm>
      </Card>
      <Card className="mt-6">
        <h2 className="mb-1 font-semibold">{t("Two-step sign-in")}</h2>
        <p className="mb-4 text-sm text-neutral-600">{t(me.twoStep ? "It is on. After your password, Fitwise asks for a code from your phone." : "After your password, Fitwise also asks for a code from your phone. Someone who learns your password still can't get in.")}</p>
        {me.twoStep && !me.code && <p className="mb-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">{t("You have no recovery code. Make one above, or a lost phone locks you out.")}</p>}
        <TwoStep on={!!me.twoStep}>
          <details>
            <summary className="text-sm font-medium">{t("Switch it off")}</summary>
            <ActionForm action={twoStepOff} buttons={[{ label: "Switch it off", variant: "secondary" }]} className="mt-4 space-y-4">
              <Field label={t("Your password")}><Input name="current" type="password" autoComplete="current-password" required /></Field>
              <Field label={t("Code from the app")}><Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required /></Field>
            </ActionForm>
          </details>
        </TwoStep>
      </Card>
      <Card className="mt-6">
        <h2 className="mb-1 font-semibold">{t("Lost a phone?")}</h2>
        <p className="mb-4 text-sm text-neutral-600">{t("This ends your sign-in everywhere except here.")}</p>
        <ActionForm action={endOthers} buttons={[{ label: "Sign out everywhere else", variant: "secondary" }]} />
      </Card>
      </div>
    </div>
  );
}
