"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { projectTypeEnum, scopeEnum } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { cleanAnswers } from "@/lib/funnel";
import * as svc from "@/lib/lead-service";
import { PROJECT_TYPE_LABEL } from "@/lib/leads";
import { LANGS, type Lang } from "@/lib/messages";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { SLOW_DOWN, tooMany } from "@/lib/throttle";
import type { FormState } from "./auth";

/** Actions for the enquiry page, site visits and ready messages. Those a client uses need only their private link. */
const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const text = (max: number) => z.string().trim().max(max, "That is too long").nullish().transform((v) => v || null);
const number = (label: string, max: number) =>
  z.string().nullish().transform((v) => (v ?? "").replace(/[,\s]/g, "")).refine((v) => v === "" || (/^\d+$/.test(v) && Number(v) <= max), `Check the ${label}. Use whole numbers`).transform((v) => (v === "" || Number(v) === 0 ? null : Number(v)));

async function attempt(ok: string, work: () => Promise<unknown>): Promise<FormState> {
  try {
    await work();
    return { ok };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
async function save(ok: string, work: (actor: Actor) => Promise<unknown>) {
  const actor = actorOf(await requireStudio());
  const r = await attempt(ok, () => work(actor));
  if (r && "ok" in r) revalidatePath("/", "layout");
  return r;
}

const enquiry = z
  .object({
    name: z.string().trim().min(2, "Please enter your name").max(200, "That name is too long"),
    phone: text(40).refine((v) => !v || v.replace(/\D/g, "").length >= 7, "Please check the phone number"),
    email: z.union([z.literal(""), z.string().trim().toLowerCase().max(200).email("Please check the email address")]).nullish().transform((v) => v || null),
    projectType: z.enum(projectTypeEnum.enumValues, "Please choose the kind of space"),
    scope: z.enum(scopeEnum.enumValues),
    community: text(200),
    areaSqft: number("size", 10_000_000),
    budgetMaxAed: number("budget", 2_000_000_000),
    timelineWeeks: number("weeks", 520),
    notes: text(3000),
  })
  .refine((d) => d.phone || d.email, "Please leave a phone number or an email, so we can answer");

export async function sendEnquiry(_: FormState, fd: FormData): Promise<FormState> {
  // A field that people can't see. Only a robot fills it in.
  if (fd.get("website")) return { ok: "Thank you" };
  let next = "";
  const r = await attempt("Thank you", async () => {
    // An exhibition stand sends many from one address, a robot sends more.
    if (await tooMany("enquiry", 60)) throw new ProcurementError(SLOW_DOWN);
    const { name, phone, email, ...d } = enquiry.parse(Object.fromEntries(fd));
    const what = PROJECT_TYPE_LABEL[d.projectType].toLowerCase();
    const ad = (await svc.enquiryStudio(String(fd.get("token"))))?.campaign;
    next = await svc.enquire(String(fd.get("token")), { ...d, segment: ad?.segment ?? null, answers: ad ? cleanAnswers(ad.segment, Object.fromEntries([...fd].flatMap(([k, v]) => (k.startsWith("q-") ? [[k.slice(2), v]] : [])))) : {}, title: `${name}, ${what}${d.community ? ` in ${d.community}` : ""}`, friend: String(fd.get("friend") ?? "") || null, client: { name, phone, email, company: null } });
  });
  if (next) redirect(`/visit/${next}?thanks=1`);
  return r;
}

export async function bookVisit(_: FormState, fd: FormData): Promise<FormState> {
  const token = id.safeParse(fd.get("token"));
  const at = new Date(String(fd.get("at")));
  if (!token.success || Number.isNaN(at.getTime())) return { error: "Please choose a time" };
  const r = await attempt("Booked", () => svc.clientBooks(token.data, at));
  revalidatePath(`/visit/${token.data}`);
  return r;
}
export async function planVisit(_: FormState, fd: FormData): Promise<FormState> {
  return save("Visit planned", (actor) => {
    const at = new Date(`${fd.get("day")}T${fd.get("time")}:00+04:00`);
    if (Number.isNaN(at.getTime())) throw new ProcurementError("Choose a day and a time");
    return svc.teamBooks(actor, id.parse(fd.get("leadId")), at);
  });
}
export async function saveVisitHours(_: FormState, fd: FormData): Promise<FormState> {
  const hour = z.coerce.number().int().min(0).max(24);
  return save("Saved", (actor) => svc.saveVisitHours(actor, { days: z.array(z.coerce.number().int().min(0).max(6)).parse(fd.getAll("days")), from: hour.parse(fd.get("from")), to: hour.parse(fd.get("to")) }));
}
export async function switchEnquiryPage(_: FormState, fd: FormData): Promise<FormState> {
  const on = fd.get("intent") === "on";
  return save(on ? "The page is on" : "The page is off", (actor) => svc.setEnquiryPage(actor, on));
}

const lang = z.enum(Object.keys(LANGS) as [Lang, ...Lang[]]);
export async function saveMessage(_: FormState, fd: FormData): Promise<FormState> {
  const reset = fd.get("intent") === "reset";
  return save(reset ? "Back to the usual text" : "Saved", (actor) => svc.saveMessage(actor, String(fd.get("key")), lang.parse(fd.get("lang")), reset ? null : z.string().trim().min(5, "Write a message first").max(1500, "Keep it under 1,500 characters").parse(fd.get("body"))));
}
export async function logMessage(leadId: string, by: "whatsapp" | "email", body: string): Promise<FormState> {
  return save("Kept on the lead", (actor) => svc.logMessage(actor, id.parse(leadId), z.enum(["whatsapp", "email"]).parse(by), z.string().trim().min(1).max(3000).parse(body)));
}
