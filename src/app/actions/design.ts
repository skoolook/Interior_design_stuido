"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { APPROVAL_STATUS, DESIGN_KINDS, PLACES, STAGES, type Place } from "@/lib/approvals";
import { requireStudio } from "@/lib/auth";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import * as svc from "@/lib/design-service";
import { cleanFileName } from "@/lib/files";
import { formDay, formText } from "@/lib/form-values";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

/** Actions for approvals and design files. The service checks who may do what. */

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const maybeId = z.union([z.literal(""), z.null(), z.undefined(), id]).transform((v) => v || null);
const required = (message: string, max = 200) => z.string({ error: message }).trim().min(1, message).max(max, "That text is too long");

async function save(ok: string | ((v: unknown) => string), work: (actor: Actor) => Promise<unknown>): Promise<FormState> {
  const actor = actorOf(await requireStudio()), speaks = await tongue();
  try {
    const value = await work(actor);
    revalidatePath("/", "layout");
    return { ok: readable(speaks, typeof ok === "string" ? ok : ok(value)) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}

export async function startApprovals(_: FormState, fd: FormData): Promise<FormState> {
  return save((n) => (n ? `${n} approvals added` : "Everything on the usual list is already here"), (actor) =>
    svc.startApprovals(actor, id.parse(fd.get("leadId")), z.enum(Object.keys(PLACES) as [Place, ...Place[]], "Choose where the job is").parse(fd.get("place"))),
  );
}

export async function saveApproval(_: FormState, fd: FormData): Promise<FormState> {
  if (fd.get("intent") === "delete") return save("Removed", (actor) => svc.deleteApproval(actor, id.parse(fd.get("id"))));
  return save("Saved", (actor) => {
    const names = z.array(z.string().trim().max(200)).max(60).parse(fd.getAll("doc"));
    const done = new Set(fd.getAll("docDone").map(String));
    const more = String(fd.get("moreDocs") ?? "").split("\n").map((t) => t.trim().slice(0, 200)).filter(Boolean);
    // A paper whose name is cleared is dropped from the list.
    const docs = [...names.map((name, n) => ({ name, done: done.has(String(n)) })).filter((d) => d.name), ...more.filter((m) => !names.includes(m)).map((name) => ({ name, done: false }))].slice(0, 60);
    return svc.saveApproval(actor, maybeId.parse(fd.get("id")), maybeId.parse(fd.get("leadId")), {
      name: required("Name the approval").parse(fd.get("name")),
      authority: required("Enter who approves it").parse(fd.get("authority")),
      stage: z.enum(STAGES).parse(fd.get("stage")),
      status: z.enum(APPROVAL_STATUS).parse(fd.get("status")),
      docs,
      reference: formText.parse(fd.get("reference")),
      submittedOn: formDay("submitted date").parse(fd.get("submittedOn")),
      approvedOn: formDay("approved date").parse(fd.get("approvedOn")),
      expiresOn: formDay("expiry date").parse(fd.get("expiresOn")),
      note: formText.parse(fd.get("note")),
      assigneeId: maybeId.parse(fd.get("assigneeId")),
    });
  });
}

export async function addDesignFile(_: FormState, fd: FormData): Promise<FormState> {
  if (isDemo((await requireStudio()).user.email)) return { error: DEMO_LIMIT };
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file" };
  return save("File added", async (actor) => {
    const productId = maybeId.parse(fd.get("productId"));
    const target = productId ? { productId } : { leadId: id.parse(fd.get("leadId")), approvalId: maybeId.parse(fd.get("approvalId")) };
    return svc.addDesignFile(actor, target, { kind: z.enum(DESIGN_KINDS).parse(fd.get("kind")), name: cleanFileName(file.name), data: Buffer.from(await file.arrayBuffer()), expiresOn: formDay("last day").parse(fd.get("expiresOn")) });
  });
}
export async function deleteDesignFile(_: FormState, fd: FormData): Promise<FormState> {
  const back = String(fd.get("back") ?? "");
  const r = await save("File removed", (actor) => svc.deleteDesignFile(actor, id.parse(fd.get("id"))));
  if (r && "ok" in r && r.ok && /^\/(design|catalogue)\/[0-9a-f-]{36}$/.test(back)) redirect(back);
  return r;
}
