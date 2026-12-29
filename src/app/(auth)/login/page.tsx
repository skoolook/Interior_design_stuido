import type { Metadata } from "next";
import { demoOn } from "@/lib/demo-account";
import { Alert } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { DemoButton } from "@/components/demo-button";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, new: fresh } = await searchParams, { t } = await tongue();
  return (
    <>
      {fresh && <div className="mb-6"><Alert kind="ok">{t("Your new password is set. Sign in with it and the code from your phone.")}</Alert></div>}
      <LoginForm next={typeof next === "string" ? next : undefined} />
      {demoOn() && (
        <div className="mt-6 text-center">
          <DemoButton />
          <p className="mt-2 text-xs text-neutral-600">{t("Sample data. No account needed.")}</p>
        </div>
      )}
    </>
  );
}
