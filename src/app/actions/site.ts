"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStudio } from "@/lib/auth";
import { formAmount, formDay, formInt, formText, numberedFields } from "@/lib/form-values";
import { addDays, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { CREW, type Crew, type CrewKey } from "@/lib/site";
import { isCause, type CauseKey } from "@/lib/terms";
import * as questions from "@/lib/question-service";
import * as site from "@/lib/site-service";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const required = (message: string, max = 300) => z.string({ error: message }).trim().min(1, message).max(max, "That text is too long");
const photosOf = (fd: FormData) => Promise.all(fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 12).map(async (f) => Buffer.from(await f.arrayBuffer())));
const trade = z.union([z.literal(""), z.null(), z.string().refine((v) => v in CREW, "Choose a trade")]).transform((v) => (v || null) as CrewKey | null);
const person = z.union([z.literal(""), z.null(), id]).transform((v) => v || null);

/** The number of a form that can arrive twice, and how long ago it was written. */
const sentOf = (fd: FormData) => (fd.get("sendId") ? { id: String(fd.get("sendId")), at: new Date(Date.now() - (Number(fd.get("age")) || 0)) } : null);
/** From a tap on the plan. Empty without one. */
const pinOf = (fd: FormData): site.Pin | null => {
  const [kind, planId, x, y] = String(fd.get("pin") ?? "").split(":");
  return planId ? { kind: kind === "file" ? "file" : "room", id: planId, x: Number(x), y: Number(y) } : null;
};

async function answer(work: () => Promise<string>): Promise<FormState> {
  try {
    return { ok: await work() };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
const staff = (work: (actor: Actor) => Promise<string>) =>
  answer(async () => {
    const said = await work(actorOf(await requireStudio()));
    revalidatePath("/", "layout");
    return said;
  });

export async function saveReport(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const crew: Crew = {};
    for (const [k, v] of Object.entries(numberedFields(fd, "crew"))) {
      const n = k in CREW ? formInt("People", 0, 500).parse(v) : null;
      if (n) crew[k as CrewKey] = n;
    }
    await site.saveReport(actor, id.parse(fd.get("leadId")), {
      day: formDay("date").parse(fd.get("day")) ?? today(), crew, done: required("Say what was done today", 4_000).parse(fd.get("done")),
      heldUp: formText.parse(fd.get("heldUp")), shared: fd.get("shared") === "on", photos: await photosOf(fd), cause: isCause(fd.get("cause")) ? (fd.get("cause") as CauseKey) : null,
    }, sentOf(fd));
    return "Report saved";
  });
}
export async function removePhoto(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => (await site.removePhoto(actor, id.parse(fd.get("id"))), "Photo removed"));
}

export async function addSnag(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const input = { place: required("Where is it?", 120).parse(fd.get("place")), title: required("What is wrong?").parse(fd.get("title")), trade: trade.parse(fd.get("trade")), assigneeId: person.parse(fd.get("assigneeId")), dueOn: formDay("date").parse(fd.get("dueOn")), pin: pinOf(fd) };
    await site.addSnag(actor, id.parse(fd.get("leadId")), input, await photosOf(fd), sentOf(fd));
    return "Added to the list";
  });
}
export async function snagAction(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const [snag, to] = [id.parse(fd.get("id")), String(fd.get("intent"))];
    if (to === "plan") {
      await site.planSnag(actor, snag, { trade: trade.parse(fd.get("trade")), assigneeId: person.parse(fd.get("assigneeId")), dueOn: formDay("date").parse(fd.get("dueOn")) });
      return "Saved";
    }
    const move = z.enum(["fixed", "closed", "open"]).parse(to);
    await site.moveSnag(actor, snag, move, { note: formText.parse(fd.get("note")), photos: await photosOf(fd) });
    return { fixed: "Marked as fixed", closed: "Closed", open: "Sent back" }[move];
  });
}

export async function changeAction(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const change = fd.get("id") ? id.parse(fd.get("id")) : null;
    switch (fd.get("intent")) {
      case "send":
        await site.sendChange(actor, id.parse(change));
        return "The client can answer it on their page now";
      case "withdraw":
        await site.withdrawChange(actor, id.parse(change));
        return "Taken back";
      case "remove":
        await site.removeChange(actor, id.parse(change));
        return "Removed";
    }
    const sign = fd.get("way") === "less" ? -1 : 1;
    await site.saveChange(actor, id.parse(fd.get("leadId")), change, {
      title: required("Say what changes").parse(fd.get("title")), reason: formText.parse(fd.get("reason")),
      netFils: sign * (formAmount("The price").parse(fd.get("price")) ?? 0) || 0, costFils: sign * (formAmount("The cost").parse(fd.get("cost")) ?? 0) || 0, extraDays: formInt("Extra days", 0, 365).parse(fd.get("extraDays")) ?? 0,
    });
    return "Saved";
  });
}

// From the client's page ---------------------------------------------------------------------

const client = (fd: FormData, work: (token: string, name: string) => Promise<string>) =>
  answer(async () => {
    const token = id.parse(fd.get("token"));
    const said = await work(token, required("Enter your name", 200).parse(fd.get("name")));
    revalidatePath(`/job/${token}`);
    return said;
  });
export async function answerChange(_: FormState, fd: FormData): Promise<FormState> {
  return client(fd, async (token, name) => {
    const accept = fd.get("intent") === "accept";
    await site.answerChange(token, id.parse(fd.get("id")), { accept, name, note: formText.parse(fd.get("note")), sentAt: Number(fd.get("sentAt")) });
    return accept ? "Approved. Thank you." : "Thank you for letting us know.";
  });
}
export async function clientSnag(_: FormState, fd: FormData): Promise<FormState> {
  return client(fd, async (token, name) => {
    await site.clientSnag(token, { name, place: required("Where is it?", 120).parse(fd.get("place")), title: required("What did you notice?").parse(fd.get("title")), pin: pinOf(fd) }, await photosOf(fd));
    return "Thank you. It is on our list.";
  });
}
export async function acceptHandover(_: FormState, fd: FormData): Promise<FormState> {
  return client(fd, async (token, name) => (await site.acceptHandover(token, name), "Thank you. Enjoy your new space."));
}

export async function askClient(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => {
    const kind = fd.get("kind") === "material" ? "material" as const : "question" as const;
    await questions.ask(actor, id.parse(fd.get("leadId")), {
      kind, title: required(kind === "material" ? "Which material?" : "What do you want to know?").parse(fd.get("title")), detail: formText.parse(fd.get("detail")),
      itemId: kind === "material" ? person.parse(fd.get("itemId")) : null, dueOn: formDay("day").parse(fd.get("dueOn")) ?? addDays(today(), 3),
    }, await photosOf(fd));
    return "On the client's page now";
  });
}
export async function takeBackQuestion(_: FormState, fd: FormData): Promise<FormState> {
  return staff(async (actor) => (await questions.takeBack(actor, id.parse(fd.get("id"))), "Taken back"));
}
export async function answerQuestion(_: FormState, fd: FormData): Promise<FormState> {
  return client(fd, async (token, name) => {
    await questions.answerQuestion(token, id.parse(fd.get("id")), { accept: fd.get("intent") === "accept", name, answer: formText.parse(fd.get("answer")), sentAt: Number(fd.get("sentAt")) });
    return "Thank you. The team has your answer.";
  });
}
