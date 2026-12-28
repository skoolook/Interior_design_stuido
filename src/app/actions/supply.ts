"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { tradeEnum } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { formDay, formText } from "@/lib/form-values";
import { readable } from "@/lib/made";
import { moves } from "@/lib/move-service";
import { PROGRESS_STEPS } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import * as supply from "@/lib/supply-service";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

/** What people do on the supplier desk. The service checks who may do it. */
const uuid = z.string().uuid("Something went wrong. Reload the page and try again.");
async function save(ok: string, work: (a: Actor) => Promise<unknown>, moved = false): Promise<FormState> {
  const actor = actorOf(await requirePermission("view_procurement")), speaks = await tongue();
  try {
    await work(actor);
    // A new day moves the truck and the gate pass with it.
    if (moved) await moves(actor.studioId).catch((e) => console.error("Planning deliveries failed:", e instanceof Error ? e.message : e));
    await supply.followUp(actor.studioId).catch((e) => console.error("Following up on orders failed:", e instanceof Error ? e.message : e));
    revalidatePath("/procurement", "layout");
    return { ok: speaks.t(ok) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}
export const messageSent = async (id: string): Promise<FormState> => save("Marked as sent", (a) => supply.wasSent(a, uuid.parse(id)));
export const sayCalled = async (_: FormState, fd: FormData): Promise<FormState> =>
  save("Written down", (a) => supply.called(a, uuid.parse(fd.get("id")), z.enum(["yes", "day", "none", "cannot"]).parse(fd.get("intent")), formDay("day").parse(fd.get("day"))), true);
export const pasteReply = async (_: FormState, fd: FormData): Promise<FormState> => save("Read. Check below what it means.", (a) => supply.addReply(a, uuid.parse(fd.get("id")), formText.parse(fd.get("text")) ?? ""));
export const moveReply = async (_: FormState, fd: FormData): Promise<FormState> => save("Moved", (a) => supply.moveReply(a, uuid.parse(fd.get("id")), String(fd.get("about") ?? "")));
export const savePerson = async (_: FormState, fd: FormData): Promise<FormState> =>
  save("Saved", (a) => supply.savePerson(a, uuid.parse(fd.get("supplierId")), fd.get("id") ? uuid.parse(fd.get("id")) : null, {
    name: z.string().trim().min(2, "Enter their name").max(120).parse(fd.get("name") ?? ""), phone: z.string().trim().max(40).parse(fd.get("phone") ?? ""), trades: z.array(z.enum(tradeEnum.enumValues)).parse(fd.getAll("trades")),
    lang: fd.get("lang") === "ar" ? "ar" : "en", whatsapp: fd.get("whatsapp") === "on", awayUntil: formDay("day").parse(fd.get("awayUntil")),
  }));
export const removePerson = async (_: FormState, fd: FormData): Promise<FormState> => save("Removed", (a) => supply.removePerson(a, uuid.parse(fd.get("id"))));
export const settleReply = async (_: FormState, fd: FormData): Promise<FormState> =>
  save(fd.get("intent") === "use" ? "The order is up to date" : "Put away", (a) => supply.takeReply(a, uuid.parse(fd.get("id")), fd.get("intent") === "use" ? { day: formDay("day").parse(fd.get("day")), progress: z.union([z.literal("").transform(() => null), z.enum(PROGRESS_STEPS as [string, ...string[]])]).parse(fd.get("progress") ?? "") as supply.Heard["progress"], yes: true } : null), true);
