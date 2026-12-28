"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { formDay, formText } from "@/lib/form-values";
import { sentOf } from "@/lib/once";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import * as svc from "@/lib/time-off-service";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const someone = (v: FormDataEntryValue | null) => (v ? id.parse(v) : null);

async function save(work: (actor: Actor) => Promise<string>): Promise<FormState> {
  const ctx = await requireStudio(), speaks = await tongue();
  try {
    const ok = await work(actorOf(ctx));
    revalidatePath("/", "layout");
    return { ok: readable(speaks, ok) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}
export async function askTimeOff(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const userId = someone(fd.get("userId")), fromOn = formDay("first day").parse(fd.get("fromOn")) ?? "";
    await svc.askOff(actor, { userId, fromOn, toOn: formDay("last day").parse(fd.get("toOn")) ?? fromOn, coverId: someone(fd.get("coverId")), unpaid: fd.get("unpaid") === "on" }, sentOf(fd) ?? undefined);
    return actor.role === "owner" || (userId && userId !== actor.userId) ? "Saved. New work goes to others in those days." : "Asked. You hear as soon as it is decided.";
  });
}
export async function decideTimeOff(_: FormState, fd: FormData): Promise<FormState> {
  const yes = fd.get("intent") === "yes";
  return save(async (actor) => (await svc.decideOff(actor, id.parse(fd.get("id")), yes, { coverId: yes ? someone(fd.get("coverId")) : undefined, unpaid: yes ? fd.get("unpaid") === "on" : undefined, reply: formText.parse(fd.get("reply")) }), yes ? "Approved. They have been told." : "Not approved. They have been told why."));
}
export async function endTimeOff(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => (await svc.endOff(actor, id.parse(fd.get("id"))), "Taken back"));
}
