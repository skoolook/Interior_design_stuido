"use server";

import { redirect } from "next/navigation";
import { freshDemoUser } from "@/lib/demo";
import { demoOn } from "@/lib/demo-account";
import { tooMany } from "@/lib/throttle";
import { setSession } from "@/lib/session";

export async function tryDemo() {
  if (!demoOn()) redirect("/signup");
  if (await tooMany("demo", 40)) redirect("/slow");
  await setSession({ userId: await freshDemoUser() });
  redirect("/dashboard");
}
