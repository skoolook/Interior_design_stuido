"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { formAmount, formDay, formInt, formText } from "@/lib/form-values";
import { today } from "@/lib/procurement";
import { readMore } from "@/lib/made";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, fail, type Actor } from "@/lib/procurement-service";
import { USUAL, isCause } from "@/lib/terms";
import { answerAccount as answerIt, sendAccount as sendIt } from "@/lib/closing-service";
import * as svc from "@/lib/terms-service";
import { tongue } from "@/lib/tongue";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const required = (message: string, max = 500) => z.string({ error: message }).trim().min(1, message).max(max, "That text is too long");
async function answer(work: () => Promise<string>): Promise<FormState> {
  try {
    return { ok: await work() };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
/** The studio's own people read the answer in their language. A client's page has its own. */
const staff = async (work: (actor: Actor) => Promise<string>): Promise<FormState> => {
  const r = await answer(async () => {
    const said = await work(actorOf(await requireStudio()));
    revalidatePath("/", "layout");
    return said;
  }), speaks = await tongue();
  return r?.error ? { error: readMore(speaks, r.error) } : r?.ok ? { ok: readMore(speaks, r.ok) } : r;
};

export async function saveTime(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (a) => {
    await svc.saveTime(a, id.parse(fd.get("leadId")), {
      finishOn: formDay("finish date").parse(fd.get("finishOn")),
      noticeDays: formInt("Days to give notice", 1, 365).parse(fd.get("noticeDays")) ?? USUAL.noticeDays,
      penaltyFils: formAmount("The penalty").parse(fd.get("penalty")) ?? 0,
      penaltyCapPct: formInt("The most it can come to", 0, 100).parse(fd.get("cap")) ?? USUAL.penaltyCapPct,
    });
    return "Saved";
  });
}
export async function saveRetention(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (a) => {
    const pct = z.coerce.number({ error: "Enter a share from 0 to 20%" }).min(0, "Enter a share from 0 to 20%").max(20, "Enter a share from 0 to 20%").parse(String(fd.get("pct") ?? "").trim() || 0);
    await svc.saveRetention(a, id.parse(fd.get("leadId")), { retentionBps: Math.round(pct * 100), defectsMonths: formInt("Months", 0, 60).parse(fd.get("months")) ?? USUAL.defectsMonths });
    return "Saved. The payment stages are worked out again.";
  });
}
const delay = (fd: FormData): svc.DelayInput => {
  const cause = fd.get("cause");
  return { cause: isCause(cause) ? cause : fail("Say what it was down to"), what: required("Say what happened").parse(fd.get("what")), startedOn: formDay("first day").parse(fd.get("startedOn")) ?? today(), endedOn: formDay("last day").parse(fd.get("endedOn")) };
};
export async function addDelay(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (a) => (await svc.addDelay(a, id.parse(fd.get("leadId")), delay(fd)), "On the record"));
}
export async function delayAction(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (a) => {
    const d = id.parse(fd.get("id"));
    switch (fd.get("intent")) {
      case "send": return await svc.sendNotice(a, d, formInt("Days", 1, 730).parse(fd.get("days")) ?? fail("Say how many days you ask for")), "On the client's page now";
      case "end": return await svc.endDelay(a, d, formDay("last day").parse(fd.get("endedOn")) ?? today()), "Saved";
      case "drop": return await svc.dropDelay(a, d), "Saved";
      case "agreed": return await svc.recordAgreed(a, d, { days: formInt("Days", 1, 730).parse(fd.get("days")) ?? fail("Say how many days were agreed"), by: required("Who agreed to it?", 200).parse(fd.get("by")), note: formText.parse(fd.get("note")) }), "Written down. The finish day has moved.";
    }
    await svc.saveDelay(a, d, delay(fd));
    return "Saved";
  });
}

/** From the client's page. */
export async function answerNotice(_: FormState, fd: FormData): Promise<FormState> {
  return answer(async () => {
    const token = id.parse(fd.get("token"));
    const accept = fd.get("intent") === "accept";
    await svc.answerNotice(token, id.parse(fd.get("id")), { accept, name: required("Enter your name", 200).parse(fd.get("name")), note: formText.parse(fd.get("note")), sentAt: Number(fd.get("sentAt")) });
    revalidatePath(`/job/${token}`);
    return accept ? "Thank you. The new finish day is set." : "Thank you. We will call you.";
  });
}

export async function sendAccount(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (a) => (await sendIt(a, id.parse(fd.get("leadId"))), "On the client's page now"));
}
export async function answerAccount(_: FormState, fd: FormData): Promise<FormState> {
  return answer(async () => {
    const token = id.parse(fd.get("token"));
    const accept = fd.get("intent") === "accept";
    await answerIt(token, { accept, name: required("Enter your name", 200).parse(fd.get("name")), note: formText.parse(fd.get("note")), sentAt: Number(fd.get("sentAt")) });
    revalidatePath(`/job/${token}`);
    return accept ? "Agreed. Thank you." : "Thank you. The studio will call you about it.";
  });
}
