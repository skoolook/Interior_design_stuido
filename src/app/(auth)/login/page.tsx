import type { Metadata } from "next";
import { demoOn } from "@/lib/demo-account";
import { DemoButton } from "@/components/demo-button";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next } = await searchParams;
  return (
    <>
      <LoginForm next={typeof next === "string" ? next : undefined} />
      {demoOn() && (
        <div className="mt-6 text-center">
          <DemoButton />
          <p className="mt-2 text-xs text-neutral-600">Sample data. No account needed.</p>
        </div>
      )}
    </>
  );
}
