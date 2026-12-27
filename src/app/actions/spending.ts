"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import * as svc from "@/lib/expense-service";
import { formAmount, formDay, formText } from "@/lib/form-values";
import { sentOf } from "@/lib/once";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");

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
async function fileOf(fd: FormData) {
  const f = fd.get("receipt");
  return f instanceof File && f.size ? Buffer.from(await f.arrayBuffer()) : null;
}
export async function noteSpending(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const leadId = fd.get("leadId");
    await svc.addExpense(actor, {
      leadId: leadId ? id.parse(leadId) : null, kind: String(fd.get("kind")),
      what: z.string().trim().min(2, "Say what it was for").max(120, "Say it in fewer words").parse(fd.get("what")),
      paidTo: formText.parse(fd.get("paidTo"))?.slice(0, 120) ?? null, spentOn: formDay("day").parse(fd.get("spentOn")) ?? "",
      grossFils: formAmount("The amount").parse(fd.get("amount")) ?? 0, taxInvoice: fd.get("taxInvoice") === "on", ownPocket: fd.get("from") !== "studio", receipt: await fileOf(fd),
    }, sentOf(fd));
    return "Noted. It counts in the job's costs from now on.";
  });
}
export async function sendReceipt(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const f = await fileOf(fd);
    if (!f) throw new ProcurementError("Take the photo first");
    await svc.addReceipt(actor, id.parse(fd.get("id")), f, fd.get("taxInvoice") === "on");
    return "The receipt is there";
  });
}
export async function dropSpending(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => (await svc.removeExpense(actor, id.parse(fd.get("id"))), "Taken off"));
}
export async function decideSpending(_: FormState, fd: FormData): Promise<FormState> {
  const yes = fd.get("intent") === "yes";
  return save(async (actor) => (await svc.decideExpense(actor, id.parse(fd.get("id")), yes, formText.parse(fd.get("reason"))), yes ? "Approved" : "Not approved. They have been told why."));
}
export async function payBack(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => (await svc.repay(actor, id.parse(fd.get("byId")), z.coerce.number().int().min(1).parse(fd.get("fils")), formDay("day").parse(fd.get("on")) ?? ""), "Paid back. They have been told."));
}
