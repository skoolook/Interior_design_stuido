"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { MOST_LINES } from "@/lib/bank";
import * as svc from "@/lib/bank-service";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { plural } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import type { FormState } from "./auth";

async function save(work: (actor: Actor) => Promise<string>): Promise<FormState> {
  const ctx = await requireStudio(), speaks = await tongue();
  try {
    const ok = await work(actorOf(ctx));
    revalidatePath("/", "layout");
    return { ok: readable(speaks, ok) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: speaks.t("This statement can't be read. Try another export from your bank.") };
    throw e;
  }
}
const kindOf = z.enum(["client", "refund", "bill", "expense"]);
const linesOf = z.array(z.object({ day: z.string(), text: z.string(), fils: z.number() })).max(MOST_LINES);
export async function addStatement(lines: unknown): Promise<FormState> {
  return save(async (a) => {
    const r = await svc.addStatement(a, linesOf.parse(lines));
    return [r.added ? `${plural(r.added, "new line")} added.` : "Nothing new in this statement.", r.known && r.added ? `${plural(r.known, "line")} we had already.` : "", r.tied ? `${plural(r.tied, "line")} matched what you had marked as paid.` : ""].filter(Boolean).join(" ");
  });
}
export async function sortLine(_: FormState, fd: FormData): Promise<FormState> {
  const line = String(fd.get("lineId")), intent = String(fd.get("intent"));
  return save(async (a) => {
    if (intent === "name") { await svc.nameLine(a, line, String(fd.get("label"))); return "Noted"; }
    if (intent === "undo") { await svc.untie(a, line); return "Back on the list"; }
    if (intent.startsWith("part:")) { await svc.tiePart(a, line, intent.slice(5)); return "Noted as a part. The rest is still open."; }
    const picks = (intent === "several" ? fd.getAll("pick").map(String) : intent.split(",")).map((x) => { const [kind, id] = x.split(":"); return { kind: kindOf.parse(kind), id: z.uuid().parse(id) }; });
    const paid = (await svc.tie(a, line, picks)).filter((p) => !p.settledOn);
    return paid.length ? `${paid.map((p) => p.no).join(", ")} marked as paid` : "Matched";
  });
}
export async function dropOpen(): Promise<FormState> {
  return save(async (a) => `${plural(await svc.dropOpen(a), "line")} taken out`);
}
