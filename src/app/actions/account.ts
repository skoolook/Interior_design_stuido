"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import * as svc from "@/lib/account-service";
import { requirePermission, requireUser } from "@/lib/auth";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError } from "@/lib/procurement-service";
import { getSession, setSession } from "@/lib/session";
import type { FormState } from "./auth";

const word = (fd: FormData, key: string) => { const v = fd.get(key); return typeof v === "string" ? v.slice(0, 500) : ""; };
async function answer<T>(run: () => Promise<T>): Promise<{ error: string } | { got: T }> {
  try { return { got: await run() }; } catch (e) { if (e instanceof ProcurementError) return { error: e.message }; throw e; }
}
export async function newPassword(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const before = await getSession();
  if (word(fd, "next") !== word(fd, "again")) return { error: "The two new passwords are not the same" };
  const r = await answer(() => svc.changePassword(user.id, word(fd, "current"), word(fd, "next")));
  if ("error" in r) return r;
  await setSession(before);
  revalidatePath("/account");
  return { ok: "Your password is changed. Every other phone and computer is signed out. Make a new recovery code too." };
}

export async function endOthers(): Promise<FormState> {
  const user = await requireUser();
  const before = await getSession();
  const r = await answer(() => svc.endOthers(user.id));
  if ("error" in r) return r;
  // This browser stays signed in.
  await setSession(before);
  return { ok: "Every other phone and computer is signed out." };
}
export async function saveMe(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const p = z.object({ name: z.string().trim().min(2, "Enter your name").max(80), phone: z.string().trim().max(30).regex(/^[+\d\s()-]*$/, "Enter a phone number") }).safeParse({ name: fd.get("name"), phone: fd.get("phone") ?? "" });
  if (!p.success) return { error: p.error.issues[0].message };
  const r = await answer(() => svc.saveName(user.id, p.data.name, p.data.phone || null));
  if ("error" in r) return r;
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}
export async function newCode(_: (FormState & { code?: string }) | undefined, fd: FormData): Promise<FormState & { code?: string }> {
  const user = await requireUser();
  const r = await answer(() => svc.makeCode(user.id, word(fd, "current")));
  return "error" in r ? r : { ok: "Write this code down now. It isn't shown again.", code: r.got };
}
export async function newLink(_: (FormState & { link?: string }) | undefined, fd: FormData): Promise<FormState & { link?: string }> {
  const ctx = await requirePermission("manage_team");
  const id = z.uuid().safeParse(fd.get("membershipId"));
  if (!id.success) return { error: "Person not found" };
  const r = await answer(() => svc.makeLink(actorOf(ctx), id.data));
  const speaks = await tongue();
  return "error" in r ? { ...r, error: r.error && readable(speaks, r.error) } : { ok: readable(speaks, "Send this link to them only. It works once, for 24 hours."), link: `/reset/${r.got}` };
}
export async function followLink(_: FormState, fd: FormData): Promise<FormState> {
  const r = await answer(() => svc.followLink(word(fd, "token"), word(fd, "next")));
  if ("error" in r) return r;
  // A manager's link never stands in for the phone.
  if (r.got.twoStep) redirect("/login?new=1");
  await setSession({ userId: r.got.id });
  redirect("/dashboard");
}
export async function recover(_: FormState, fd: FormData): Promise<FormState> {
  const email = z.string().trim().toLowerCase().email("Enter a valid email address").safeParse(fd.get("email"));
  if (!email.success) return { error: email.error.issues[0].message };
  const r = await answer(() => svc.recover(email.data, word(fd, "code"), word(fd, "next")));
  if ("error" in r) return r;
  await setSession({ userId: r.got });
  redirect("/account?back=1");
}

type TwoStep = (NonNullable<FormState> & { secret?: string; link?: string; code?: string }) | undefined;
export async function twoStep(_: TwoStep, fd: FormData): Promise<TwoStep> {
  const user = await requireUser();
  if (fd.get("intent") === "start") {
    const r = await answer(() => svc.startTwoStep(user.id, word(fd, "current")));
    return "error" in r ? r : r.got;
  }
  const before = await getSession();
  const r = await answer(() => svc.confirmTwoStep(user.id, word(fd, "code")));
  if ("error" in r) return { error: r.error, secret: word(fd, "secret"), link: word(fd, "link") };
  await setSession(before);
  return { ok: "Two-step sign-in is on. Every other phone and computer is signed out.", code: r.got };
}
export async function twoStepOff(_: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const r = await answer(() => svc.endTwoStep(user.id, word(fd, "current"), word(fd, "code")));
  if ("error" in r) return r;
  revalidatePath("/account");
  return { ok: "Two-step sign-in is off" };
}
export async function dropTwoStep(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_team");
  const id = z.uuid().safeParse(fd.get("membershipId"));
  if (!id.success) return { error: "Person not found" };
  const r = await answer(() => svc.dropTwoStep(actorOf(ctx), id.data));
  if ("error" in r) return r;
  revalidatePath("/team");
  return { ok: "Switched off. They sign in with their password alone until they set it up again." };
}
