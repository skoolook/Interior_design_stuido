"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { formAmount, formDay, formQty, formText, numberedFields } from "@/lib/form-values";
import { readable } from "@/lib/made";
import { moves } from "@/lib/move-service";
import { sentOf } from "@/lib/once";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { tongue } from "@/lib/tongue";
import { BUILD_STAGES } from "@/lib/workshop";
import * as shop from "@/lib/workshop-service";
import type { FormState } from "./auth";

/** What people do in the workshop. The service checks who may do it. */
const uuid = z.string().uuid("Something went wrong. Reload the page and try again.");
const day = (label: string, v: unknown) => formDay(label).parse(v) ?? today();
const maybe = (v: unknown) => (v ? uuid.parse(v) : null);
const minutes = (v: unknown) => Math.round(formQty("Hours").parse(v) * 60);
async function save(work: (a: Actor) => Promise<string>): Promise<FormState> {
  const actor = actorOf(await requirePermission("view_procurement")), speaks = await tongue();
  try {
    const say = await work(actor);
    // What is finished needs a truck.
    await moves(actor.studioId).catch((e) => console.error("Planning deliveries failed:", e instanceof Error ? e.message : e));
    revalidatePath("/procurement", "layout");
    return { ok: speaks.t(say) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}
export const setRate = async (_: FormState, fd: FormData) => save(async (a) => { await shop.setRate(a, formAmount("The hour").parse(fd.get("rate"))); return "Saved. Hours written from now on cost this much."; });
export const startBuilds = async (_: FormState, fd: FormData) => save(async (a) => {
  const hours = numberedFields(fd, "hours"), boards = numberedFields(fd, "materials");
  await shop.startBuilds(a, uuid.parse(fd.get("leadId")), Object.entries(hours).map(([id, h]) => ({ itemId: uuid.parse(id), minutes: minutes(h), materialsFils: formAmount("Materials").parse(boards[id]) ?? 0 })), day("day", fd.get("dueOn")), maybe(fd.get("assigneeId")));
  return "On the workshop's list. It won't be bought.";
});
export const moveBuild = async (_: FormState, fd: FormData) => save(async (a) => {
  const to = z.enum(BUILD_STAGES).parse(fd.get("intent") || fd.get("to"));
  await shop.moveBuild(a, uuid.parse(fd.get("id")), to, formText.optional().parse(fd.get("note") ?? undefined) ?? null);
  return to === "stopped" ? "Stopped. It is on the list to buy again." : "Saved";
});
export const changePlan = async (_: FormState, fd: FormData) => save(async (a) => {
  await shop.changePlan(a, uuid.parse(fd.get("id")), { minutes: minutes(fd.get("hours")), materialsFils: formAmount("Materials").parse(fd.get("materials")) ?? 0, dueOn: day("day", fd.get("dueOn")), assigneeId: maybe(fd.get("assigneeId")) });
  return "Saved";
});
export const addHours = async (_: FormState, fd: FormData) => save(async (a) => {
  await shop.addHours(a, uuid.parse(fd.get("id")), { who: z.string().trim().min(1, "Write who worked on it").max(80).parse(fd.get("who")), day: day("day", fd.get("day")), minutes: minutes(fd.get("hours")) }, sentOf(fd));
  return "Hours written down";
});
export const removeHours = async (_: FormState, fd: FormData) => save(async (a) => { await shop.removeHours(a, uuid.parse(fd.get("id"))); return "Taken off"; });
export const takeFor = async (_: FormState, fd: FormData) => save(async (a) => { await shop.takeFor(a, uuid.parse(fd.get("id")), z.string().trim().min(1, "Choose what you take").max(80).parse(fd.get("code")), formQty("Quantity").parse(fd.get("quantity"))); return "Taken from the store"; });
