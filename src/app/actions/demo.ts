"use server";

import { redirect } from "next/navigation";
import { freshDemoUser } from "@/lib/demo";
import { demoOn } from "@/lib/demo-account";
import { setSession } from "@/lib/session";

export async function tryDemo() {
  if (!demoOn()) redirect("/signup");
  await setSession({ userId: await freshDemoUser() });
  redirect("/dashboard");
}
