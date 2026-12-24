"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { leadChannelEnum, leadStageEnum, projectTypeEnum } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { afterCall, putOff } from "@/lib/day";
import { sameClient } from "@/lib/lead-data";
import { SALES_DESK, STAGE_LABEL } from "@/lib/leads";
import { DO, MAX_STEPS, WHEN_KEYS, whenInfo, type Do, type OwnRule } from "@/lib/own-rules";
import * as own from "@/lib/own-rule-service";
import { dayText, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { readTask } from "@/lib/read-text";
import { can } from "@/lib/roles";
import { createTask, setTaskDone } from "@/lib/studio-service";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { FormState } from "./auth";

/** Actions for the focus view, quick notes and the studio's own automations. The services check who may do what. */
const id = z.string().uuid("Something went wrong. Reload the page and try again.");

async function save(ok: string, work: (actor: Actor) => Promise<unknown>): Promise<FormState> {
  const actor = actorOf(await requireStudio());
  try {
    await work(actor);
    revalidatePath("/", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
const later = z.coerce.number().int().min(1).max(60);

export async function finishTask(_: FormState, fd: FormData): Promise<FormState> {
  return save("Done", (actor) => setTaskDone(actor, id.parse(fd.get("taskId")), true));
}
export async function putTaskOff(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  return save("Moved", () => putOff(ctx, id.parse(fd.get("taskId")), later.parse(fd.get("days"))));
}
export async function logCall(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  return save("Saved", () =>
    afterCall(ctx, {
      leadId: id.parse(fd.get("leadId")),
      taskId: fd.get("taskId") ? id.parse(fd.get("taskId")) : null,
      talked: fd.get("talked") === "1",
      note: z.string().trim().max(2000, "Keep it under 2,000 letters").transform((v) => v || null).parse(fd.get("note") ?? ""),
      again: fd.get("again") ? later.parse(fd.get("again")) : null,
    }),
  );
}

/** A task in one line, from the search box. */
export async function addQuickTask(text: string): Promise<{ ok?: string; error?: string }> {
  const t = readTask(String(text).slice(0, 400), today());
  if (t.title.length < 3) return { error: "Say what needs doing" };
  const done = await save("", (actor) => createTask(actor, { title: t.title, note: null, assigneeId: actor.userId, leadId: null, dueOn: t.dueOn, kind: "task" }));
  return done?.error ? { error: done.error } : { ok: `On your list for ${t.dueOn === today() ? "today" : dayText(t.dueOn)}: ${t.title}` };
}

/** Do we know this person already? Whoever may not open the lead only hears who looks after it. */
export async function knownClient(phone: string, email: string): Promise<{ title: string; stage: string; by: string | null; href: string | null }[]> {
  const ctx = await requireStudio();
  if (!SALES_DESK.includes(ctx.role)) return [];
  const rows = await sameClient(db, ctx.studio.id, { phone: String(phone).slice(0, 40) || null, email: String(email).trim().slice(0, 200) || null });
  if (!rows.length) return [];
  const people = await db.select({ id: users.id, name: users.name }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(eq(memberships.studioId, ctx.studio.id));
  return rows.slice(0, 3).map((r) => {
    const sees = can(ctx.role, "view_all_leads") || r.ownerId === ctx.user.id;
    return { title: sees ? r.title : "Someone your studio already talks to", stage: STAGE_LABEL[r.stage], by: r.ownerId === ctx.user.id ? null : (people.find((p) => p.id === r.ownerId)?.name ?? null), href: sees ? `/leads/${r.id}` : null };
  });
}

// Own automations ---------------------------------------------------------------------

const ruleShape = z
  .object({
    name: z.string().trim().min(2, "Give it a name").max(80, "Keep the name under 80 letters"),
    trigger: z.object({ when: z.enum(WHEN_KEYS, { error: "Choose what starts it" }), stage: z.enum(leadStageEnum.enumValues).optional(), days: z.number({ error: "Enter a number of days" }).int("Enter whole days").min(1, "Choose 1 to 120 days").max(120, "Choose 1 to 120 days").optional() }),
    only: z.object({ types: z.array(z.enum(projectTypeEnum.enumValues)).max(10).optional(), channel: z.enum(leadChannelEnum.enumValues).optional(), fromAed: z.number({ error: "Enter an amount in AED" }).int("Enter whole dirhams").min(1, "Enter an amount above 0").max(1e9, "That is too much").optional() }),
    steps: z.array(z.object({ do: z.enum(Object.keys(DO) as [Do, ...Do[]]), who: z.string().max(60), text: z.string().trim().max(160, "Keep each step under 160 letters"), days: z.number({ error: "Enter a number of days" }).int("Enter whole days").min(0, "Choose 0 to 120 days").max(120, "Choose 0 to 120 days") })).min(1, "Add at least one step").max(MAX_STEPS),
  })
  .superRefine((r, c) => {
    const w = whenInfo(r.trigger.when);
    if (w.stage && (!r.trigger.stage || (r.trigger.when === "stuck" && ["won", "lost"].includes(r.trigger.stage)))) c.addIssue({ code: "custom", message: "Choose the step" });
    if (w.days && !r.trigger.days) c.addIssue({ code: "custom", message: "Enter a number of days" });
    if (r.steps.some((s) => s.do !== "give" && s.text.length < 3)) c.addIssue({ code: "custom", message: "Say what each step asks for" });
  });
function ruleFrom(fd: FormData): OwnRule {
  let raw: unknown;
  try { raw = JSON.parse(String(fd.get("rule"))); } catch { raw = null; }
  const r = ruleShape.parse(raw);
  const w = whenInfo(r.trigger.when);
  return { ...r, trigger: { when: r.trigger.when, ...(w.stage ? { stage: r.trigger.stage } : {}), ...(w.days ? { days: r.trigger.days } : {}) } };
}
export async function saveOwnRule(_: FormState, fd: FormData): Promise<FormState> {
  const from = String(fd.get("id") ?? "");
  return save("Saved. It is on from now.", (actor) => own.saveOwnRule(actor, from ? id.parse(from) : null, ruleFrom(fd)));
}
export async function ownRuleAction(_: FormState, fd: FormData): Promise<FormState> {
  const intent = String(fd.get("intent"));
  return save(intent === "delete" ? "Deleted" : intent === "on" ? "On" : "Off", (actor) => (intent === "delete" ? own.deleteOwnRule(actor, id.parse(fd.get("id"))) : own.switchOwnRule(actor, id.parse(fd.get("id")), intent === "on")));
}
export type Trial = Awaited<ReturnType<typeof own.tryOwnRule>>;
export async function tryOwnRule(rule: string): Promise<{ trial?: Trial; error?: string }> {
  const actor = actorOf(await requireStudio());
  const fd = new FormData();
  fd.set("rule", String(rule).slice(0, 20_000));
  try {
    return { trial: await own.tryOwnRule(actor, ruleFrom(fd)) };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
