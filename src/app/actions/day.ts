"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { leadChannelEnum, leadStageEnum, projectTypeEnum } from "@/db/schema";
import { requirePermission, requireStudio } from "@/lib/auth";
import type { Intent } from "@/lib/ask";
import { inEnglish } from "@/lib/ask-ar";
import { readAnswer, readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { carryOut, type Reply } from "@/lib/ask-service";
import { claudeCheck, converse, switchClaude, type Past } from "@/lib/claude-service";
import * as habits from "@/lib/habit-service";
import { doIdea } from "@/lib/idea-service";
import { sendNote, taskFromNote } from "@/lib/note-service";
import { afterCall, putOff } from "@/lib/day";
import { sameClient } from "@/lib/lead-data";
import { SALES_DESK, STAGE_LABEL } from "@/lib/leads";
import { DO, MAX_STEPS, WHEN_KEYS, whenInfo, type Do, type OwnRule } from "@/lib/own-rules";
import * as own from "@/lib/own-rule-service";
import { dayText, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { clockOf, momentOf, spokenTime } from "@/lib/assistant";
import { readTask } from "@/lib/read-text";
import { can } from "@/lib/roles";
import { createTask, setTaskDone } from "@/lib/studio-service";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { eq } from "drizzle-orm";
import type { FormState } from "./auth";
import { changeStage } from "./leads";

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
  const t = readTask(String(text).slice(0, 400), today(), clockOf(new Date()));
  if (t.title.length < 3) return { error: "Say what needs doing" };
  const done = await save("", (actor) => createTask(actor, { title: t.title, note: null, assigneeId: actor.userId, leadId: null, dueOn: t.dueOn, kind: "task", remindAt: t.at ? momentOf(t.dueOn, t.at) : null }));
  const { t: say, lang, day, hour } = await tongue();
  if (lang === "ar" && !done?.error) return { ok: say(`On your list for ${t.dueOn === today() ? "today" : "{day}"}${t.at ? " at {time}" : ""}: {a}`, { day: day(t.dueOn), time: t.at ? hour(t.at) : "", a: t.title }) };
  return done?.error ? { error: done.error } : { ok: `On your list for ${t.dueOn === today() ? "today" : dayText(t.dueOn)}${t.at ? ` at ${spokenTime(t.at)}` : ""}: ${t.title}` };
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

// The box on the first page ------------------------------------------------------------

const short = z.string().trim().min(1).max(2000);
const lead = z.object({ leadId: id, name: z.string().max(400) });
const planShape = z.discriminatedUnion("do", [
  z.object({ do: z.literal("task"), title: short.max(200), dueOn: z.iso.date(), lead: lead.nullable(), to: z.object({ id, name: z.string().max(200) }).nullable(), call: z.boolean(), at: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish() }),
  z.object({ do: z.literal("shift") }),
  z.object({ do: z.literal("chase") }),
  z.object({ do: z.literal("spent"), fils: z.number().int().min(1).max(1e11), what: short.max(120), lead: lead.nullable() }),
  z.object({ do: z.literal("off"), fromOn: z.iso.date(), toOn: z.iso.date() }),
  z.object({ do: z.literal("track") }),
  z.object({ do: z.literal("award"), rfqs: z.array(id).length(1), supplierId: id.nullable(), totalFils: z.number().int().min(1).max(1e13) }),
  z.object({ do: z.literal("pickup"), orders: z.array(id).length(1), day: z.iso.date(), at: z.string().regex(/^\d\d:\d\d$/) }),
  z.object({ do: z.literal("place"), orders: z.array(id).length(1) }),
  z.object({ do: z.literal("askSupplier"), supplierId: id, name: z.string().max(200), body: short.max(600) }),
  z.object({ do: z.literal("report"), to: z.object({ id, name: z.string().max(200) }).nullable(), every: z.boolean() }),
  z.object({ do: z.literal("repeat"), title: short.max(200), every: z.enum(["day", "week", "month"]), from: z.iso.date() }),
  z.object({ do: z.literal("said"), lead, talked: z.boolean(), note: short.nullable(), again: later.nullable() }),
  z.object({ do: z.literal("note"), lead, note: short }),
  z.object({ do: z.literal("tell"), to: z.object({ id, name: z.string().max(200) }).nullable(), body: short.max(1000), lead: lead.nullable() }),
  z.object({ do: z.literal("move"), lead, from: z.enum(leadStageEnum.enumValues), stage: z.enum(leadStageEnum.enumValues) }),
]);
const pastShape = z.array(z.object({ you: z.string().max(4000), back: z.string().max(8000) })).max(20);
/** The answer as the reader's screen says it. What Claude writes itself is in the language it was asked in. */
async function inTheirWords(r: Reply): Promise<Reply> {
  const speaks = await tongue();
  if (speaks.lang === "en") return r;
  const s = (x: string | undefined) => (x == null ? x : readAnswer(speaks, x));
  return {
    ...r, say: readAnswer(speaks, r.say), detail: s(r.detail), yes: s(r.yes), go: r.go && { ...r.go, label: readAnswer(speaks, r.go.label) },
    rows: r.rows?.map((x) => ({ ...x, title: readAnswer(speaks, x.title), detail: readAnswer(speaks, x.detail) })), next: r.next?.map((x) => ({ ask: x.ask, say: readAnswer(speaks, x.say) })), ideas: r.ideas?.map((x) => ({ ...x, say: readAnswer(speaks, x.say), why: readAnswer(speaks, x.why), yes: readAnswer(speaks, x.yes) })),
  };
}
const didWords = async (d: Did): Promise<Did> => { const speaks = await tongue(); return { ...d, ok: d.ok && readable(speaks, d.ok), error: d.error && readable(speaks, d.error) }; };
export async function ask(text: string, chosen?: string, near?: string, past?: Past): Promise<Reply> {
  const said = String(text).slice(0, 4000);
  return inTheirWords(await answerTo((await tongue()).lang === "ar" ? (inEnglish(said) ?? said) : said, chosen, near, past));
}
async function answerTo(text: string, chosen?: string, near?: string, past?: Past): Promise<Reply> {
  try {
    return await converse(await requireStudio(), text, { chosen: chosen ? id.parse(chosen) : undefined, near: near ? id.parse(near) : undefined, past: pastShape.safeParse(past).data });
  } catch (e) {
    if (e instanceof ProcurementError) return { say: e.message };
    throw e;
  }
}
export type Did = { ok?: string; error?: string; undo?: { task?: string; plan?: Intent } };
export async function doPlan(plan: Intent): Promise<Did> {
  return didWords(await carry(plan));
}
async function carry(plan: Intent): Promise<Did> {
  const ctx = await requireStudio();
  const p = planShape.safeParse(plan);
  if (!p.success) return { error: "Something went wrong. Type it again." };
  const d = p.data;
  if (d.do === "move") {
    const fd = new FormData();
    fd.set("leadId", d.lead.leadId);
    fd.set("stage", d.stage);
    const r = await changeStage(undefined, fd);
    return r?.error ? { error: r.error } : { ok: `${d.lead.name} is now in ${STAGE_LABEL[d.stage]}.`, undo: { plan: { ...d, from: d.stage, stage: d.from } } };
  }
  let out: { ok: string; taskId?: string } | undefined;
  const r = await save("ok", async () => { out = await carryOut(ctx, d); });
  return r?.error ? { error: r.error } : { ok: out!.ok, undo: out!.taskId ? { task: out!.taskId } : undefined };
}
/** A yes to one piece of ready work, given in the box. */
export async function sayYes(key: string): Promise<Did> {
  return didWords(await agree(key));
}
async function agree(key: string): Promise<Did> {
  const ctx = await requireStudio();
  try {
    await doIdea(ctx, z.string().min(5).max(2000).parse(key));
    revalidatePath("/", "layout");
    return { ok: "Done." };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    throw e;
  }
}

export async function undoTask(taskId: string): Promise<{ error?: string }> {
  const r = await save("ok", (actor) => habits.takeBack(actor, id.parse(taskId)));
  return { error: r?.error };
}

// Ideas and messages ------------------------------------------------------------------

export async function ideaAction(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  const key = z.string().min(1).max(400).parse(fd.get("key"));
  if (fd.get("intent") === "no") return save("Fine.", (actor) => habits.leaveHabit(actor, key));
  return save("Done", () => doIdea(ctx, key));
}
export async function writeNote(_: FormState, fd: FormData): Promise<FormState> {
  const p = z.object({ to: z.union([id, z.literal("all")]), body: z.string().trim().min(1, "Write something first").max(1000, "Keep it under 1,000 letters") }).safeParse(Object.fromEntries(fd));
  if (!p.success) return { error: p.error.issues[0].message };
  return save("Sent", (actor) => sendNote(actor, { ...p.data, leadId: null }));
}
export async function noteToTask(_: FormState, fd: FormData): Promise<FormState> {
  return save("It is on your list", (actor) => taskFromNote(actor, id.parse(fd.get("id"))));
}

// Habits ------------------------------------------------------------------------------

export async function habitAction(_: FormState, fd: FormData): Promise<FormState> {
  const yes = fd.get("intent") === "yes";
  const key = z.string().min(1).max(400).parse(fd.get("key"));
  return save(yes ? "Done. From now on it is on your list by itself." : "Fine, I won't ask again.", (actor) => (yes ? habits.takeOver(actor, key) : habits.leaveHabit(actor, key)));
}
export async function helperAction(_: FormState, fd: FormData): Promise<FormState> {
  const to = z.enum(["on", "off", "delete"]).parse(fd.get("intent"));
  return save(to === "delete" ? "Deleted" : to === "on" ? "On" : "Off", (actor) => habits.switchHelper(actor, z.enum(["rule", "repeat"]).parse(fd.get("kind")), id.parse(fd.get("id")), to));
}
export async function turnDown(_: FormState, fd: FormData): Promise<FormState> {
  return save("Taken off your list", (actor) => habits.notNeeded(actor, id.parse(fd.get("taskId"))));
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

export async function claudeSwitch(_: FormState, fd: FormData): Promise<FormState> {
  const intent = String(fd.get("intent"));
  if (intent === "check") { await requirePermission("manage_settings"); const problem = await claudeCheck(); return problem ? { error: problem } : { ok: "Claude answers" }; }
  return save(intent === "on" ? "On" : "Off", (actor) => switchClaude(actor, intent === "on"));
}
