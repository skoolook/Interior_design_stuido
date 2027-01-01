"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { formAmount, formInt, formText } from "@/lib/form-values";
import { sentOf } from "@/lib/once";
import * as opt from "@/lib/options-service";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { getSession } from "@/lib/session";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { SIDE_KEYS, readSize, type Sizes } from "@/lib/survey";
import * as svc from "@/lib/survey-service";
import type { FormState } from "./auth";

/** Actions for the site survey and the design options. The services check who may do what. */

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const required = (message: string, max = 200) => z.string({ error: message }).trim().min(1, message).max(max, "That text is too long");

async function answer(work: () => Promise<string>): Promise<{ ok?: string; error?: string }> {
  try {
    return { ok: await work() };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
const staff = async (work: (actor: Actor) => Promise<string>) => {
  const said = await answer(async () => {
    const ok = await work(actorOf(await requireStudio()));
    revalidatePath("/", "layout");
    return ok;
  });
  const speaks = await tongue();
  return { ok: said.ok && readable(speaks, said.ok), error: said.error && readable(speaks, said.error) };
};

export async function saveSiteAnswers(leadId: string, answers: Record<string, string>) {
  return staff(async (actor) => {
    await svc.saveAnswers(actor, id.parse(leadId), z.record(z.string().max(40), z.string().max(40)).parse(answers));
    return "Saved";
  });
}
export async function saveSiteNote(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    await svc.saveAnswers(actor, id.parse(fd.get("leadId")), {}, formText.parse(fd.get("note")));
    return "Saved";
  });
}
export async function saveSurveyRoom(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const leadId = id.parse(fd.get("leadId"));
    const roomId = fd.get("id") ? id.parse(fd.get("id")) : null;
    if (fd.get("intent") === "remove") {
      if (roomId) await svc.removeSurveyRoom(actor, leadId, roomId);
      return "Removed";
    }
    const sizes = {} as Sizes;
    for (const s of SIDE_KEYS)
      for (const k of [s, `${s}2`] as const) {
        const v = readSize(String(fd.get(k) ?? ""), s);
        if (typeof v === "string") throw new ProcurementError(v);
        sizes[k] = v;
      }
    await svc.saveSurveyRoom(actor, leadId, roomId, {
      ...sizes, name: required("Name the room", 80).parse(fd.get("name")), kind: String(fd.get("kind")),
      doors: formInt("Doors", 0, 50).parse(fd.get("doors")), windows: formInt("Windows", 0, 50).parse(fd.get("windows")), note: formText.parse(fd.get("note")),
    }, sentOf(fd));
    return "Saved";
  });
}
export async function sendSurveyPhoto(fd: FormData) {
  return staff(async (actor) => {
    const file = fd.get("photo");
    if (!(file instanceof File) || !file.size) throw new ProcurementError("Take the photo again");
    return svc.savePhoto(actor, id.parse(fd.get("leadId")), fd.get("roomId") ? id.parse(fd.get("roomId")) : null, String(fd.get("slot")), Buffer.from(await file.arrayBuffer()), sentOf(fd));
  });
}
export async function closeSurvey(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const leadId = id.parse(fd.get("leadId"));
    if (fd.get("intent") === "reopen") {
      await svc.reopenSurvey(actor, leadId);
      return "Open again";
    }
    await svc.finishSurvey(actor, leadId);
    return "The survey is through. The designer has been told.";
  });
}

// Design options ---------------------------------------------------------------------------------

export async function makeOptions(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const target = formAmount("The budget").parse(fd.get("target"));
    const n = await opt.makeOptions(actor, id.parse(fd.get("leadId")), { targetFils: target || null, note: formText.parse(fd.get("note")) });
    return `${n} designs are ready to look at`;
  });
}
export async function shareOptions(_: FormState, fd: FormData): Promise<FormState> {
  const on = fd.get("intent") !== "close";
  return staff(async (actor) => {
    await opt.shareOptions(actor, id.parse(fd.get("leadId")), on);
    return on ? "The client's link is open" : "The link is closed";
  });
}
export async function takeOption(_: FormState, fd: FormData): Promise<FormState> {
  let quote: string | null = null;
  const r = await staff(async (actor) => {
    quote = await opt.takeOption(actor, id.parse(fd.get("leadId")), String(fd.get("key")));
    return "Chosen. The rooms are ready to work on.";
  });
  if (quote) redirect(`/quotes/${quote}`);
  return r;
}

// The client's side. The token in the link is the only credential.
const tokenOf = z.string().min(20).max(100);
export async function chooseOption(_: FormState, fd: FormData): Promise<FormState> {
  return answer(async () => {
    const token = tokenOf.parse(fd.get("token"));
    const none = fd.get("intent") === "none";
    await opt.chooseOption(token, { key: none ? null : String(fd.get("key")), name: required("Enter your name").parse(fd.get("name")), comment: formText.parse(fd.get("comment"))?.slice(0, 2_000) ?? null, madeAt: Number(fd.get("madeAt")) });
    revalidatePath(`/options/${token}`);
    return none ? "Thank you. The studio will change the designs." : "Thank you. The studio is preparing your quotation.";
  });
}
export async function markOptionsOpened(token: string) {
  if (!tokenOf.safeParse(token).success || (await getSession()).userId) return;
  await opt.optionsOpened(token);
}
