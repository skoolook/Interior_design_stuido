"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { requireStudio } from "@/lib/auth";
import { formDay, formText } from "@/lib/form-values";
import { HANDOVER } from "@/lib/lifecycle";
import * as svc from "@/lib/lifecycle-service";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
async function attempt(work: () => Promise<string>): Promise<FormState> {
  try {
    return { ok: await work() };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
async function save(work: (actor: Actor) => Promise<string>) {
  const actor = actorOf(await requireStudio());
  const r = await attempt(() => work(actor));
  revalidatePath("/", "layout");
  const speaks = await tongue();
  return r && { ...r, ok: r.ok && readable(speaks, r.ok), error: r.error && readable(speaks, r.error) };
}

export async function setCloseOn(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => { const day = formDay("day").parse(fd.get("closeOn")); await svc.setCloseOn(actor, id.parse(fd.get("leadId")), day); return day ? "Saved. You get a reminder on that day" : "Saved"; });
}
export async function saveHandover(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => { await svc.saveHandover(actor, id.parse(fd.get("leadId")), Object.fromEntries(Object.keys(HANDOVER).map((k) => [k, String(fd.get(k) ?? "")]))); return "The project team has it"; });
}
export async function setCommission(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const v = String(fd.get("pct") ?? "").trim().replace(",", ".").replace("%", "");
    if (v && !/^\d{1,2}(\.\d{1,2})?$/.test(v)) throw new ProcurementError("Enter a percentage, like 2 or 1.5");
    await svc.setCommission(actor, id.parse(fd.get("userId")), Math.round(Number(v || 0) * 100));
    return "Saved";
  });
}
/** From the client's page, which needs only its private link. */
export async function sendReview(_: FormState, fd: FormData): Promise<FormState> {
  const token = id.safeParse(fd.get("token"));
  if (!token.success) return { error: "Something went wrong. Reload the page and try again." };
  const r = await attempt(async () => {
    const stars = z.coerce.number({ error: "Choose the stars" }).int().min(1, "Choose the stars").max(5).parse(fd.get("stars") ?? 0);
    const name = z.string().trim().min(2, "Enter your name").max(200).parse(fd.get("name"));
    await svc.review(token.data, { stars, name, body: formText.parse(fd.get("body"))?.slice(0, 2_000) ?? null, mayShow: fd.get("mayShow") === "on" });
    return "Thank you";
  });
  revalidatePath(`/job/${token.data}`);
  return r;
}
