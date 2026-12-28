"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import * as svc from "@/lib/library-service";
import { readable } from "@/lib/made";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { followUp } from "@/lib/supply-service";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

/** Actions that keep the library true. The service checks who may do what. */

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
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
    return [r.asked && `Asked ${r.suppliers} supplier(s) about ${r.asked} product(s). Their answers show here.`, r.without && `No supplier page for ${r.without} product(s). Procurement can open one.`].filter(Boolean).join(" ");
  });
}
export async function askForPapers(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const r = await svc.askPapers(actor, z.array(id).max(200).parse(String(fd.get("ids") ?? "").split(",").filter(Boolean)));
    return `Asked for ${r.papers} paper(s) from ${r.suppliers} supplier(s)`;
  });
}
export async function swapLine(_: FormState, fd: FormData): Promise<FormState> {
  const quote = id.parse(fd.get("id"));
  const r = await save(async (actor) => { await svc.swapLine(actor, quote, id.parse(fd.get("line")), id.parse(fd.get("productId"))); return "Changed"; });
  // The editor below holds the old line, so it starts again from what is saved.
  if (r?.ok) redirect(`/quotes/${quote}?swap=${Date.now()}#check`);
  return r;
}
