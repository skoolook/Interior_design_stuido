"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { formAmount, formDay, formInt, formQty, formText } from "@/lib/form-values";
import { readable } from "@/lib/made";
import { sentOf } from "@/lib/once";
import * as tax from "@/lib/company-tax-service";
import * as svc from "@/lib/pay-service";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

/** Salaries and corporate tax. The services check who may do what. */
const id = z.string().uuid("Something went wrong. Reload the page and try again.");
async function save(ok: string, work: (actor: Actor) => Promise<unknown>): Promise<FormState> {
  const actor = actorOf(await requireStudio()), speaks = await tongue();
  try {
    await work(actor);
    revalidatePath("/", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}

export async function savePayPerson(_: FormState, fd: FormData): Promise<FormState> {
  const who = fd.get("id") ? String(fd.get("id")) : null;
  if (who && fd.get("intent") === "drop") return save("Removed", (a) => svc.dropPerson(a, id.parse(who)));
  return save(who ? "Saved" : "Added", (a) => svc.savePerson(a, who && id.parse(who), {
    name: String(fd.get("name") ?? ""), job: formText.parse(fd.get("job")), userId: fd.get("userId") ? id.parse(fd.get("userId")) : null,
    joinedOn: formDay("first day").parse(fd.get("joinedOn")) ?? "", leftOn: formDay("last day").parse(fd.get("leftOn")),
    basicFils: formAmount("The basic pay").parse(fd.get("basic")) ?? 0, allowanceFils: formAmount("The allowances").parse(fd.get("allowance")) ?? 0,
    hoursPerDay: formInt("Hours a day", 1, 12).parse(fd.get("hours")) ?? 8,
  }, sentOf(fd)));
}
export async function startPay(_: FormState, fd: FormData): Promise<FormState> {
  return save("Worked out. Check each salary below.", (a) => svc.startRun(a, String(fd.get("month"))));
}
export async function savePayLine(_: FormState, fd: FormData): Promise<FormState> {
  return save("Saved", (a) => {
    const halves = (formQty("Unpaid days").parse(fd.get("unpaid") || "0") ?? 0) * 2;
    if (!Number.isInteger(halves)) throw new ProcurementError("Enter whole or half days");
    return svc.saveLine(a, id.parse(fd.get("id")), {
      unpaidHalves: halves, overtimeMinutes: Math.round((formQty("Extra hours").parse(fd.get("overtime") || "0") ?? 0) * 60),
      extraFils: formAmount("The extra").parse(fd.get("extra")) ?? 0, lessFils: formAmount("The deduction").parse(fd.get("less")) ?? 0, note: formText.parse(fd.get("note")),
    });
  });
}
export async function movePay(_: FormState, fd: FormData): Promise<FormState> {
  const intent = String(fd.get("intent")), run = String(fd.get("id"));
  if (intent === "ask") return save("Sent to the owner", (a) => svc.askApproval(a, run));
  if (intent === "yes") return save("Approved. Now they can be paid.", (a) => svc.approveRun(a, run, z.coerce.number().int().parse(fd.get("saw"))));
  if (intent === "back") return save("Open again for changes", (a) => svc.reopenRun(a, run));
  if (intent === "drop") return save("Removed", (a) => svc.dropRun(a, run));
  return { error: "Something went wrong. Reload the page and try again." };
}
export async function payPay(_: FormState, fd: FormData): Promise<FormState> {
  return save("Paid. Everyone with a sign-in can open their payslip.", (a) => svc.payRun(a, String(fd.get("id")), { on: formDay("payment date").parse(fd.get("on")) ?? "", ref: String(fd.get("ref") ?? "") }));
}

export async function saveTax(_: FormState, fd: FormData): Promise<FormState> {
  return save("Saved", (a) => tax.saveTax(a, String(fd.get("from")), { otherFils: formAmount("Other costs").parse(fd.get("other")) ?? 0, relief: fd.get("relief") === "on" }));
}
export async function saveTaxStart(_: FormState, fd: FormData): Promise<FormState> {
  return save("Saved", (a) => tax.saveTaxStart(a, Number(fd.get("month"))));
}
export async function fileTax(_: FormState, fd: FormData): Promise<FormState> {
  return save("Noted", (a) => tax.fileTax(a, String(fd.get("from")), formDay("day").parse(fd.get("on")) ?? ""));
}
