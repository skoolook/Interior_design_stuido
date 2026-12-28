"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { leadChannelEnum } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import * as svc from "@/lib/contact-service";
import { RESULTS, isSource, phoneKey, readContacts, type Result } from "@/lib/contacts";
import { formDay, formText, numberedFields } from "@/lib/form-values";
import { HOW, cleanAnswers, isSegment, type How, type PlanStep } from "@/lib/funnel";
import { saveLeadAnswers } from "@/lib/lead-service";
import { MESSAGE_KEYS, type MessageKey } from "@/lib/messages";
import { parseDelimited } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { segmentInfo, type Segment } from "@/lib/segments";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const required = (message: string, max = 200) => z.string({ error: message }).trim().min(1, message).max(max, "That text is too long");
const segment = z.union([z.literal(""), z.null(), z.string().refine(isSegment, "Choose a kind of customer")]).transform((v) => (v || null) as Segment | null);
const whole = (label: string, max = 1e9) => z.preprocess((v) => String(v ?? "").replace(/[,\s]/g, ""), z.string().refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= max), `Check ${label}. Use whole numbers`)).transform((v) => (v === "" ? null : Number(v)));

async function save(work: (actor: Actor) => Promise<string>): Promise<{ ok?: string; error?: string }> {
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
const people = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "person" : "people"}`;

export async function importContacts(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const file = fd.get("file");
    const pasted = String(fd.get("text") ?? "");
    if (file instanceof File && file.size > 3_000_000) throw new ProcurementError("The file can be up to 3 MB");
    const text = file instanceof File && file.size ? new TextDecoder().decode(await file.arrayBuffer()) : pasted;
    if (!text.trim()) throw new ProcurementError("Choose a file, or paste your list");
    if (text.includes("\0")) throw new ProcurementError("Save the sheet as CSV first, then choose that file");
    const source = z.string().refine(isSource, "Say where the list comes from").parse(fd.get("source"));
    // Some spreadsheets save with semicolons.
    const clean = text.replace(/^\uFEFF/, "");
    const first = clean.split("\n", 1)[0];
    const read = readContacts(parseDelimited(first.includes(";") && !first.includes(",") ? clean.replaceAll(";", ",") : clean), { segment: segment.parse(fd.get("segment")), agreed: fd.get("agreed") === "on" });
    if (read.error) throw new ProcurementError(read.error);
    const done = await svc.addContacts(actor, read.items, source, null);
    const left = [done.double && `${done.double} were here already`, done.client && `${done.client} are clients or leads already`, read.skipped.length && `${read.skipped.length} left out, for example ${read.skipped[0].who}: ${read.skipped[0].why}`].filter(Boolean);
    return `${people(done.added)} added${left.length ? `. ${left.join(". ")}` : ""}`;
  });
}
export async function addContact(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const phone = formText.parse(fd.get("phone"));
    if (phone && !phoneKey(phone)) throw new ProcurementError("Check the phone number");
    const email = z.union([z.literal(""), z.null(), z.string().trim().toLowerCase().email("Check the email address")]).parse(fd.get("email")) || null;
    if (!phone && !email) throw new ProcurementError("Add a phone number or an email");
    const done = await svc.addContacts(actor, [{ name: required("Enter a name").parse(fd.get("name")), company: formText.parse(fd.get("company")), phone, email, segment: segment.parse(fd.get("segment")), community: formText.parse(fd.get("community")), agreed: fd.get("agreed") === "on", note: formText.parse(fd.get("note")) }], z.string().refine(isSource).parse(fd.get("source")), fd.get("mine") === "on" ? actor.userId : null);
    if (done.client) throw new ProcurementError("They are a client or a lead already");
    if (done.double) throw new ProcurementError("They are in the database already");
    return "Added";
  });
}
export async function addPastClients(): Promise<FormState> {
  return save(async (actor) => { const n = await svc.addPast(actor); return n ? `${people(n)} added from past jobs and lost leads` : "Everyone from past jobs is here already"; });
}
export async function shareOut(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => `${people(await svc.shareOut(actor, { segment: segment.parse(fd.get("segment")), people: fd.getAll("people").map(String), each: whole("the number", 1_000).parse(fd.get("each")) || 50 }))} shared out`);
}
export async function takeBack(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => `${people(await svc.takeBack(actor, id.parse(fd.get("userId"))))} can be shared out again`);
}
export async function changeContact(_: FormState, fd: FormData): Promise<FormState> {
  const intent = fd.get("intent");
  return save(async (actor) => {
    await svc.changeContact(actor, id.parse(fd.get("id")), intent === "remove" ? { remove: true } : intent === "no" ? { status: "no" } : { segment: segment.parse(fd.get("segment")), ownerId: fd.get("ownerId") ? id.parse(fd.get("ownerId")) : null });
    return intent === "remove" ? "Removed" : "Saved";
  });
}
export async function logCall(_: FormState, fd: FormData): Promise<FormState> {
  let lead: string | null = null;
  const r = await save(async (actor) => {
    const result = z.string().refine((v): v is Result => v in RESULTS, "Choose what happened").parse(fd.get("intent")) as Result;
    lead = await svc.logCall(actor, id.parse(fd.get("id")), { result, note: formText.parse(fd.get("note")), nextOn: formDay("day").parse(fd.get("nextOn")) });
    return "Saved";
  });
  if (lead) redirect(`/leads/${lead}`);
  return r;
}

export async function saveCampaign(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const intent = fd.get("intent");
    if (intent === "on" || intent === "off") {
      await svc.switchCampaign(actor, id.parse(fd.get("id")), intent === "on");
      return intent === "on" ? "The page is open" : "The page is closed";
    }
    const kind = segment.parse(fd.get("segment"));
    if (!kind) throw new ProcurementError("Choose a kind of customer");
    await svc.saveCampaign(actor, fd.get("id") ? id.parse(fd.get("id")) : null, { name: required("Name the campaign", 120).parse(fd.get("name")), segment: kind, channel: z.enum(leadChannelEnum.enumValues).parse(fd.get("channel")), costAed: whole("the cost", 1e8).parse(fd.get("cost")) ?? 0 });
    return "Saved";
  });
}
export async function savePlan(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const kind = segment.parse(fd.get("segment"));
    if (!kind) throw new ProcurementError("Choose a kind of customer");
    if (fd.get("intent") === "usual") {
      await svc.savePlan(actor, kind, null);
      return "Back to the usual plan";
    }
    const [days, hows, says, messages] = ["day", "how", "say", "message"].map((n) => numberedFields(fd, n));
    const steps = Object.keys(days).flatMap((n): PlanStep[] => {
      const say = (says[n] ?? "").trim();
      if (!say) return [];
      const day = Number(days[n]);
      if (!Number.isInteger(day) || day < 1 || day > 365) throw new ProcurementError("Each step needs a day from 1 to 365");
      return [{ day, how: hows[n] in HOW ? (hows[n] as How) : "call", say: say.slice(0, 300), ...(MESSAGE_KEYS.includes(messages[n] as MessageKey) && { message: messages[n] as MessageKey }) }];
    });
    await svc.savePlan(actor, kind, steps);
    return `The plan for ${segmentInfo(kind).label.toLowerCase()} is saved`;
  });
}
export async function saveAnswers(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const kind = segment.parse(fd.get("segment"));
    if (kind) await saveLeadAnswers(actor, id.parse(fd.get("leadId")), cleanAnswers(kind, Object.fromEntries([...fd].flatMap(([k, v]) => (k.startsWith("q-") ? [[k.slice(2), v]] : [])))));
    return "Saved";
  });
}

export async function saveTargets(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const parts = Object.fromEntries([...fd].flatMap(([k, v]) => (k.startsWith("s-") && isSegment(k.slice(2)) ? [[k.slice(2), whole(segmentInfo(k.slice(2) as Segment).label).parse(v)]] : [])).filter(([, v]) => v));
    await svc.saveTargets(actor, id.parse(fd.get("userId")), String(fd.get("month")), { wonAed: whole("the sales").parse(fd.get("wonAed")), talks: whole("the calls", 10_000).parse(fd.get("talks")), quotes: whole("the quotations", 10_000).parse(fd.get("quotes")) }, parts);
    return `Saved for ${svc.monthName(String(fd.get("month")))}`;
  });
}
export async function shareTarget(_: FormState, fd: FormData): Promise<FormState> {
  return save(async (actor) => {
    const total = whole("the amount").parse(fd.get("total"));
    if (!total) throw new ProcurementError("Enter what the team should sell");
    const n = await svc.shareTeamTarget(actor, String(fd.get("month")), total, fd.get("how") === "won" ? "won" : "even");
    return `Shared between ${people(n)}`;
  });
}
