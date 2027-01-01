"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import * as svc from "@/lib/library-service";
import { readable } from "@/lib/made";
import { can } from "@/lib/roles";
import { formDay, formText } from "@/lib/form-values";
import * as mar from "@/lib/submittal-service";
import type { Word } from "@/lib/papers";
import { today } from "@/lib/procurement";
import type { Trade } from "@/db/schema";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { followUp } from "@/lib/supply-service";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

/** Actions that keep the library true. The service checks who may do what. */

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const many = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;
async function save(work: (actor: Actor) => Promise<string>): Promise<FormState> {
  const actor = actorOf(await requireStudio()), speaks = await tongue();
  try {
    const ok = await work(actor);
    // The message to the supplier is written now, not tonight.
    await followUp(actor.studioId).catch((e) => console.error("Writing to suppliers failed:", e instanceof Error ? e.message : e));
    revalidatePath("/", "layout");
    return { ok: readable(speaks, ok) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}
export async function askAboutQuote(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const r = await svc.askAboutQuote(actor, id.parse(fd.get("id")));
    return [r.asked && `Asked ${many(r.suppliers, "supplier")} about ${many(r.asked, "product")}. Their answers show here.`, r.without && `No supplier page for ${many(r.without, "product")}. Procurement can open one.`].filter(Boolean).join(" ");
  });
}
export async function askForPapers(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const r = await svc.askPapers(actor, z.array(id).max(200).parse(String(fd.get("ids") ?? "").split(",").filter(Boolean)));
    return [r.papers && `Asked for ${many(r.papers, "paper")} from ${many(r.suppliers, "supplier")}.`, r.without && `${many(r.without, "supplier")} will be asked once procurement opens a page for them.`].filter(Boolean).join(" ");
  });
}
export async function swapLine(_: FormState, fd: FormData): Promise<FormState> {
  const quote = id.parse(fd.get("id"));
  const r = await save(async (actor) => { await svc.swapLine(actor, quote, id.parse(fd.get("line")), id.parse(fd.get("productId"))); return "Changed"; });
  // The editor below holds the old line, so it starts again from what is saved.
  if (r?.ok) redirect(`/quotes/${quote}?swap=${Date.now()}#check`);
  return r;
}

// Taking something from the library ------------------------------------------------------------------------------------

export type Found = { id: string; name: string; spec: string | null; unit: string; trade: Trade; fils: number; days: number | null; word: Word; supplier: string | null };
/** For whoever writes the schedule: the best price that can really be had comes first. */
export async function findInLibrary(q: string): Promise<Found[]> {
  const ctx = await requireStudio();
  if (!can(ctx.role, "manage_procurement") || typeof q !== "string" || q.trim().length < 2) return [];
  return svc.toBuy(ctx.studio.id, q.slice(0, 100));
}

// Material approval requests -------------------------------------------------------------------------------------------

const text = (label: string, max = 300) => z.string({ error: `Enter ${label}` }).trim().min(1, `Enter ${label}`).max(max, "That text is too long");
const fields = (fd: FormData): mar.Fields => ({
  name: text("the material").parse(fd.get("name")), spec: formText.parse(fd.get("spec")), maker: formText.parse(fd.get("maker")), place: formText.parse(fd.get("place")), sentTo: formText.parse(fd.get("sentTo")),
  reference: formText.parse(fd.get("reference")), differs: formText.parse(fd.get("differs")), sample: fd.get("sample") === "on",
});
export async function startSubmittals(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const r = await mar.startAll(actor, id.parse(fd.get("leadId")));
    return `Prepared ${many(r.made, "request")}.${r.papers ? ` The suppliers were asked for ${many(r.papers, "missing paper")}.` : ""}`;
  });
}
export async function addSubmittal(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => { await mar.addOne(actor, id.parse(fd.get("leadId")), fields(fd)); return "Added"; });
}
export async function saveSubmittal(_: FormState, fd: FormData): Promise<FormState> {
  const one = id.parse(fd.get("id")), what = String(fd.get("intent") ?? "save");
  return save(async (actor) => {
    if (what === "remove") { await mar.dropOne(actor, one); return "Removed"; }
    const f = fields(fd);
    if (what === "sent" && !f.sentTo) throw new ProcurementError("Say who it goes to");
    await mar.saveOne(actor, one, f);
    if (what !== "sent") return "Saved";
    await mar.sendOne(actor, one, f.sentTo!, today());
    return "Marked as sent. Fitwise reminds you to ask for the answer.";
  });
}
export async function answerSubmittal(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    await mar.answerOne(actor, id.parse(fd.get("id")), z.enum(["approved", "noted", "resubmit", "rejected"], { error: "Choose the answer" }).parse(fd.get("status")), formDay("the day").parse(fd.get("answeredOn")) ?? today(), formText.parse(fd.get("answer")));
    return "Saved";
  });
}
export async function reviseSubmittal(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => { await mar.reviseOne(actor, id.parse(fd.get("id"))); return "The next revision is ready to change"; });
}
