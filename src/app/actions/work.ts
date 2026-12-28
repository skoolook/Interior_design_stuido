"use server";

import * as billing from "@/lib/billing-service";
import type { Emirate } from "@/lib/billing";
import * as credit from "@/lib/credit-service";
import { sentOf } from "@/lib/once";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { requireStudio } from "@/lib/auth";
import { saveRule, sweep } from "@/lib/automation-service";
import { autopilot } from "@/lib/autopilot";
import * as coach from "@/lib/coach-service";
import { saveDept, setAutoAll } from "@/lib/department-service";
import * as money from "@/lib/client-money";
import { isDemo } from "@/lib/demo-account";
import { formAmount, formDay, formText } from "@/lib/form-values";
import { SELLING_ROLES } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, fail, need, type Actor } from "@/lib/procurement-service";
import { setSession } from "@/lib/session";
import type { FormState } from "./auth";

/** Actions for automations, targets and what clients pay. The services check who may do what. */
const id = z.string().uuid("Something went wrong. Reload the page and try again.");

async function save(ok: string, work: (actor: Actor) => Promise<unknown>): Promise<FormState> {
  const actor = actorOf(await requireStudio()), speaks = await tongue();
  try {
    await work(actor);
    revalidatePath("/", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: readable(speaks, e.issues[0].message) };
    throw e;
  }
}

export async function saveAutomation(_: FormState, fd: FormData): Promise<FormState> {
  const on = fd.get("on") === "on";
  const days = fd.get("days");
  return save(on ? "On" : "Off", async (actor) => {
    await saveRule(actor, String(fd.get("key")), { on, days: days ? z.coerce.number({ error: "Enter a number of days" }).int("Enter whole days").parse(days) : null });
    if (on) await sweep(actor.studioId);
  });
}

/** Who does a department's work, and whether Fitwise does its routine steps alone. */
export async function saveDepartment(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  const actor = actorOf(ctx);
  const who = String(fd.get("who") ?? "team");
  const auto = fd.get("auto") === "on";
  let moved = 0, did = 0;
  const state = await save("Saved", async () => {
    moved = await saveDept(actor, String(fd.get("dept")), { closed: who !== "team", coverId: who === "team" || who === "share" ? null : id.parse(who), auto });
    if (auto) did = await autopilot(actor.studioId);
  });
  if (!state?.ok) return state;
  if (moved || did) revalidatePath("/", "layout");
  return { ok: readable(await tongue(), ["Saved.", moved && `${moved} open ${moved === 1 ? "thing" : "things"} handed over.`, did && `Fitwise did ${did} ${did === 1 ? "step" : "steps"} just now.`].filter(Boolean).join(" ")) };
}

/** Every department at once: Fitwise does the routine steps, or waits for a yes again. */
export async function runAll(_: FormState, fd: FormData): Promise<FormState> {
  const on = fd.get("intent") === "on";
  let did = 0;
  const state = await save(on ? "On" : "Off", async (actor) => {
    await setAutoAll(actor, on);
    if (on) did = await autopilot(actor.studioId);
  });
  if (!state?.ok || !on) return state?.ok ? { ok: readable(await tongue(), "Off. The routine steps wait for a yes again.") } : state;
  if (did) revalidatePath("/", "layout");
  return { ok: readable(await tongue(), did ? `On. Fitwise did ${did} ${did === 1 ? "step" : "steps"} just now.` : "On. It looks every ten minutes.") };
}

export async function saveTarget(_: FormState, fd: FormData): Promise<FormState> {
  return save("Saved", async (actor) => {
    need(actor, "manage_team");
    const value = String(fd.get("target") ?? "").replace(/[,\s]/g, "");
    const target = value === "" ? null : z.coerce.number({ error: "Enter an amount in AED" }).int("Enter whole dirhams").min(1, "Enter an amount above 0").max(1e9, "That is too much").parse(value);
    const [m] = await db.select().from(memberships).where(and(eq(memberships.id, id.parse(fd.get("id"))), eq(memberships.studioId, actor.studioId)));
    if (!m || !SELLING_ROLES.includes(m.role)) fail("Only people who sell have a target");
    await db.update(memberships).set({ monthlyTargetAed: target }).where(eq(memberships.id, m.id));
  });
}

export async function startPayments(_: FormState, fd: FormData): Promise<FormState> {
  return save("Planned", (actor) => money.startPayments(actor, id.parse(fd.get("leadId"))));
}
export async function paymentAction(_: FormState, fd: FormData): Promise<FormState> {
  const intent = fd.get("intent");
  const pay = () => id.parse(fd.get("id"));
  if (intent === "invoice") return save("Invoiced. Copy the link for your client.", (a) => money.invoicePayment(a, pay()));
  if (intent === "remove") return save("Removed", (a) => money.removePayment(a, pay()));
  if (intent === "billto")
    return save("Saved. New invoices use these details.", (a) => billing.saveBillTo(a, id.parse(fd.get("leadId")), {
      kind: fd.get("kind") === "person" ? "person" : "company", name: (formText.parse(fd.get("name") ?? "") ?? "").slice(0, 300), address: (formText.parse(fd.get("address") ?? "") ?? "").slice(0, 500),
      emirate: (String(fd.get("emirate") ?? "") || null) as Emirate | null, trn: String(fd.get("trn") ?? "").replace(/[\s-]/g, "") || null, noTrn: fd.get("noTrn") === "on",
    }));
  if (intent === "credit")
    return save("Credit note made. Copy its link for your client.", (a) => credit.creditInvoice(a, pay(), { netFils: formAmount("The amount").parse(fd.get("amount")) ?? fail("Enter an amount"), reason: String(fd.get("reason") ?? "") }, sentOf(fd)));
  if (intent === "back")
    return save("Noted", (a) => credit.sendBack(a, pay(), { on: formDay("date").parse(fd.get("on")) ?? fail("Enter the date"), ref: z.string().trim().min(1, "Enter the bank reference").max(100).parse(fd.get("ref") ?? "") }));
  if (intent === "paid")
    {
    let part = false;
    const r = await save("Paid", async (a) => { part = !!(await money.receivePayment(a, pay(), { fils: formAmount("The amount").parse(fd.get("amount")) ?? undefined, paidOn: formDay("payment date").parse(fd.get("paidOn")) ?? fail("Enter the payment date"), paymentRef: z.string().trim().min(1, "Enter the bank reference or receipt number").max(100).parse(fd.get("paymentRef") ?? "") }, sentOf(fd))); });
    return part && r && "ok" in r ? { ok: (await tongue()).t("Noted. The rest is still to pay.") } : r;
  }
  if (intent === "unpart") return save("Removed", (a) => money.dropReceipt(a, pay()));
  return save("Saved", (a) =>
    money.savePayment(a, id.parse(fd.get("leadId")), fd.get("id") ? pay() : null, {
      name: z.string().trim().min(1, "Name this stage").max(120).parse(fd.get("name") ?? ""),
      netFils: formAmount("The amount").parse(fd.get("amount")) ?? fail("Enter an amount"),
      vatPct: z.coerce.number().refine((n) => n === 0 || n === 5, "VAT is 0 or 5%").parse(fd.get("vatPct")),
      dueOn: formDay("due date").parse(fd.get("dueOn")) ?? fail("Enter when it is due"),
    }),
  );
}

/** In the shared demo only: look at the studio through the eyes of one of its sample people. */
export async function viewAs(fd: FormData) {
  const ctx = await requireStudio();
  const target = id.safeParse(fd.get("userId"));
  if (!isDemo(ctx.user.email) || !target.success) return;
  const [m] = await db.select({ userId: users.id, email: users.email }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, ctx.studio.id), eq(memberships.userId, target.data)));
  if (!m || !isDemo(m.email)) return;
  await setSession({ userId: m.userId, studioId: ctx.studio.id });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

// The company at a glance ---------------------------------------------------------------

/** Gives one move, or all that are shown, to the people whose job they are. */
export async function giveMoves(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  const key = fd.get("key") ? z.string().max(200).parse(fd.get("key")) : null;
  let got = { n: 0, who: [] as string[] };
  const r = await save("", async () => { got = await coach.giveOut(ctx, key ? [key] : null); });
  return r?.error ? r : { ok: got.n ? readable(await tongue(), `Given to ${got.who.join(", ")}`) : "Already with someone" };
}
export async function askPerson(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  return save("Asked, for today", () => coach.askPerson(ctx, id.parse(fd.get("userId"))));
}
export async function coachSwitch(_: FormState, fd: FormData): Promise<FormState> {
  const on = fd.get("intent") === "on";
  return save(on ? "On" : "Off", (actor) => coach.saveCoach(actor, fd.get("what") === "weekly" ? { weeklyReports: on } : { giveOut: on }));
}
const line = z.string().trim().max(1500, "Keep it under 1,500 letters").transform((v) => v || null);
export async function sendWeekly(_: FormState, fd: FormData): Promise<FormState> {
  return save("Sent", (actor) => coach.sendReport(actor, { week: z.iso.date().parse(fd.get("week")), held: line.parse(fd.get("held") ?? ""), next: line.parse(fd.get("next") ?? "") }));
}
export async function askWeekly(): Promise<FormState> {
  let n = 0;
  const r = await save("", async (actor) => { n = await coach.askReports(actor, null); });
  return r?.error ? r : { ok: n ? (await tongue()).t(n === 1 ? "Asked {n} person" : "Asked {n} people", { n }) : "Everyone was asked already" };
}
export async function answerWeekly(_: FormState, fd: FormData): Promise<FormState> {
  return save("Sent", (actor) => coach.replyReport(actor, id.parse(fd.get("id")), z.string().trim().min(1, "Write something first").max(1000, "Keep it under 1,000 letters").parse(fd.get("body") ?? "")));
}
