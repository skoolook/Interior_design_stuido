"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { ALLY_STATUS, isKind } from "@/lib/allies";
import * as svc from "@/lib/ally-service";
import { requireStudio } from "@/lib/auth";
import { formDay, formText } from "@/lib/form-values";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const maybeId = z.union([z.literal(""), z.null(), id]).transform((v) => v || null);
const text = (fd: FormData, key: string, max = 200) => { const v = formText.parse(fd.get(key)); if (v && v.length > max) throw new ProcurementError("That text is too long"); return v; };
const number = (fd: FormData, key: string, label: string, max: number) => {
  const v = String(fd.get(key) ?? "").replace(/[,%\s]/g, "");
  if (v && (!/^\d+(\.\d{1,2})?$/.test(v) || Number(v) > max)) throw new ProcurementError(`Check ${label}`);
  return Number(v || 0);
};
async function save(work: (actor: Actor) => Promise<string>): Promise<FormState> {
  const actor = actorOf(await requireStudio()), speaks = await tongue();
  try {
    const ok = readable(speaks, await work(actor));
    revalidatePath("/", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}

export async function saveAlly(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const email = text(fd, "email");
    if (email && !z.email().safeParse(email).success) throw new ProcurementError("Check the email address");
    await svc.saveAlly(actor, maybeId.parse(fd.get("id")), {
      kind: z.string().refine(isKind, "Choose what they are").parse(fd.get("kind")), name: text(fd, "name", 120) ?? "", person: text(fd, "person", 120), phone: text(fd, "phone", 40), email,
      places: String(fd.get("places") ?? "").split(/[\n,;]+/), status: z.enum(Object.keys(ALLY_STATUS) as (keyof typeof ALLY_STATUS)[]).catch("idea").parse(fd.get("status")),
      rewardBps: Math.round(number(fd, "pct", "the percentage", 20) * 100), rewardAed: Math.round(number(fd, "aed", "the amount", 1_000_000)),
      listedUntil: formDay("date").parse(fd.get("listedUntil")), nextOn: formDay("date").parse(fd.get("nextOn")), ownerId: maybeId.parse(fd.get("ownerId")), note: text(fd, "note", 1_000),
    });
    return "Saved";
  });
}
export async function startPlay(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => `${await svc.startPlay(actor, id.parse(fd.get("id")))} steps are in the diary`);
}
export async function setSender(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => { await svc.setSender(actor, id.parse(fd.get("leadId")), maybeId.parse(fd.get("allyId"))); return "Saved"; });
}
export async function saveProgramme(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => { await svc.saveProgramme(actor, { rewardAed: Math.round(number(fd, "aed", "the amount", 100_000)), gift: text(fd, "gift", 160) }); return "Saved"; });
}
export async function payReward(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => { await svc.payReward(actor, id.parse(fd.get("leadId")), { paidOn: formDay("date").parse(fd.get("paidOn")) ?? today(), ref: text(fd, "ref", 120) ?? "" }); return "Marked as paid"; });
}
