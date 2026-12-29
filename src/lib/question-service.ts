/** What the client has to answer or approve while a job runs, with a day to do it by. */
import "server-only";
import { and, asc, desc, eq, isNull, like, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, designFiles, jobQuestions, leads, materials, memberships, poFiles, procurementItems, rooms, sitePhotos, tasks, type Role } from "@/db/schema";
import { DOES } from "./automations";
import { clientOf, make, pick } from "./automation-service";
import { usedMaterials, type RoomData } from "./cabinet";
import type { Mats } from "./materials";
import { dayText, isId, today } from "./procurement";
import { findAside, lockAside, onAnswered, onTakenBack, setAside, settleAside } from "./instead-service";
import { fail, itemWords, record, type Actor, type Tx } from "./procurement-service";
import { statusFor, type QuestionKind, type QuestionStatus } from "./questions";
import { can } from "./roles";
import { addPhotos, jobFor, lockByToken } from "./site-service";
import { notify } from "./studio-service";

const pathOf = (leadId: string) => `/projects/${leadId}/site#questions`;
/** Whoever runs the job, and the designer whose choice it is. */
export const canAsk = (actor: Pick<Actor, "role">) => can(actor.role, "manage_procurement") || actor.role === "designer";
const settle = (tx: Tx, studioId: string, id: string) => tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, studioId), isNull(tasks.doneAt), or(like(tasks.autoKey, `asked:${id}:%`), like(tasks.autoKey, `again:${id}:%`))));

export type QuestionInput = { kind: QuestionKind; title: string; detail: string | null; itemId: string | null; dueOn: string };
/** It is on the client's page at once: whoever writes it has just said yes to that. */
export async function ask(actor: Actor, leadId: string, input: QuestionInput, photos: Buffer[]) {
  if (!canAsk(actor)) fail("Your role can't do that");
  if (input.dueOn < today()) fail("Give the client a day that is still to come");
  if (photos.length > 4) fail("Add up to 4 photos");
  await db.transaction((tx) => askIn(tx, actor, leadId, input, photos));
}
export async function askIn(tx: Tx, actor: Actor, leadId: string, input: QuestionInput, photos: Buffer[]) {
  const lead = await jobFor(tx, actor, leadId);
  if (lead.handedOverAt) fail("The job is handed over");
  if (input.itemId) {
    if (input.kind !== "material") fail("Only a material holds an order back");
    const [item] = isId(input.itemId) ? await tx.select({ id: procurementItems.id }).from(procurementItems).where(and(eq(procurementItems.id, input.itemId), eq(procurementItems.leadId, leadId))) : [];
    if (!item) fail("Choose something from this job's list");
  }
  const [{ last }] = await tx.select({ last: sql<number | null>`max(${jobQuestions.no})` }).from(jobQuestions).where(eq(jobQuestions.leadId, leadId));
  const [q] = await tx.insert(jobQuestions).values({ ...input, studioId: lead.studioId, leadId, no: Number(last ?? 0) + 1, sentAt: new Date(), createdById: actor.userId }).returning();
  await addPhotos(tx, lead, photos, { questionId: q.id });
  await record(tx, actor, { leadId }, `Asked the client: ${q.title}, by ${dayText(q.dueOn)}`);
  // A new choice after a no: that is what the task was for.
  if (input.itemId) for (const old of await tx.select({ id: jobQuestions.id }).from(jobQuestions).where(and(eq(jobQuestions.itemId, input.itemId), eq(jobQuestions.status, "declined")))) await settle(tx, lead.studioId, old.id);
  return q;
}
/** Something else came. The client sees what it is, with the photos from the delivery, and says whether they take it. */
export async function askAboutGoods(actor: Actor, receiptId: string, lineId: string, input: { title: string; detail: string | null; dueOn: string }, photos: Buffer[]) {
  if (!canAsk(actor)) fail("Your role can't do that");
  if (input.dueOn < today()) fail("Give the client a day that is still to come");
  if (photos.length > 4) fail("Add up to 4 photos");
  await db.transaction(async (tx) => {
    const { leadId } = await findAside(tx, actor.studioId, receiptId, lineId);
    await jobFor(tx, actor, leadId);
    const { line } = await lockAside(tx, actor.studioId, receiptId, lineId);
    const taken = photos.length ? photos : (await tx.select({ data: poFiles.data }).from(poFiles).where(and(eq(poFiles.receiptId, receiptId), like(poFiles.contentType, "image/%"))).orderBy(asc(poFiles.createdAt)).limit(4)).map((f) => f.data);
    const q = await askIn(tx, actor, leadId, { kind: "material", itemId: line.itemId, ...input }, taken);
    await setAside(tx, receiptId, lineId, { outcome: "asked", questionId: q.id });
    await settleAside(tx, actor.studioId, receiptId, lineId);
  });
}
export async function takeBack(actor: Actor, id: string) {
  if (!canAsk(actor)) fail("Your role can't do that");
  await db.transaction(async (tx) => {
    const [ref] = isId(id) ? await tx.select({ leadId: jobQuestions.leadId }).from(jobQuestions).where(and(eq(jobQuestions.id, id), eq(jobQuestions.studioId, actor.studioId))) : [];
    if (!ref) fail("Question not found");
    const lead = await jobFor(tx, actor, ref.leadId);
    const [q] = await tx.update(jobQuestions).set({ status: "withdrawn" }).where(and(eq(jobQuestions.id, id), inArray(jobQuestions.status, ["sent", "declined"]))).returning();
    if (!q) fail("The client has answered already");
    await settle(tx, lead.studioId, id);
    await onTakenBack(tx, lead.studioId, id);
    await record(tx, actor, { leadId: lead.id }, `Took back: ${q.title}`);
  });
}

export async function answerQuestion(token: string, id: string, input: { accept: boolean; name: string; answer: string | null; sentAt: number }) {
  await db.transaction(async (tx) => {
    const lead = await lockByToken(tx, token);
    const [q] = isId(id) ? await tx.select().from(jobQuestions).where(and(eq(jobQuestions.id, id), eq(jobQuestions.leadId, lead.id))) : [];
    if (!q || q.status !== "sent" || q.sentAt.getTime() !== input.sentAt) fail("The studio changed this. Please reload the page.");
    const status = statusFor(q.kind, input.accept, input.answer);
    if (!["answered", "approved", "declined"].includes(status)) fail(status);
    await tx.update(jobQuestions).set({ status: status as QuestionStatus, answer: input.answer, decidedAt: new Date(), decidedBy: input.name, approvedAs: null }).where(eq(jobQuestions.id, id));
    // Goods that were delivered in place of the approved ones: the yes or no settles them.
    const goods = await onAnswered(tx, { studioId: lead.studioId, name: input.name }, q, status === "approved");
    if (status === "approved" && q.itemId) {
      const [i] = await tx.select().from(procurementItems).where(eq(procurementItems.id, q.itemId));
      if (i) await tx.update(jobQuestions).set({ approvedAs: goods ?? itemWords(i) }).where(eq(jobQuestions.id, id));
    }
    await settle(tx, lead.studioId, id);
    const said = { answered: "answered", approved: "approved", declined: "said no to" }[status as "answered" | "approved" | "declined"];
    const body = `${input.name} ${said}: ${q.title}${input.answer ? `. ${input.answer}` : ""}`;
    await record(tx, { studioId: lead.studioId, name: input.name }, { leadId: lead.id }, body);
    await tx.insert(activities).values({ studioId: lead.studioId, leadId: lead.id, type: "system", body });
    const team = (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, lead.studioId), inArray(memberships.role, ["project_manager"] as Role[])))).map((m) => m.id);
    await notify(tx, lead.studioId, [q.createdById, lead.ownerId, ...team], null, { title: `${input.name} ${said}: ${q.title}`.slice(0, 200), detail: input.answer?.slice(0, 200) ?? lead.title, href: pathOf(lead.id) });
    if (status === "declined" && !goods) await make(tx, lead.studioId, { key: `again:${q.id}:1`, to: q.createdById ?? (await pick(tx, lead.studioId, DOES.design)), title: `Choose something else: ${q.title}`.slice(0, 200), note: `${lead.title}${input.answer ? `. They wrote: ${input.answer}` : ""}`.slice(0, 500), due: today(), leadId: lead.id });
  });
}

/** On the day it is due, whoever knows the client calls. Runs with the other sweeps. */
export async function sweepQuestions(tx: Tx, studioId: string) {
  const D = today();
  const open = await tx.select({ q: jobQuestions, lead: leads }).from(jobQuestions).innerJoin(leads, eq(leads.id, jobQuestions.leadId)).where(and(eq(jobQuestions.studioId, studioId), eq(jobQuestions.status, "sent"), sql`${jobQuestions.dueOn} <= ${D}`, eq(leads.stage, "won"), isNull(leads.handedOverAt)));
  for (const { q, lead } of open)
    await make(tx, studioId, { key: `asked:${q.id}:${q.dueOn}`, to: lead.ownerId ?? (await pick(tx, studioId, DOES.run)), title: `Ask ${(await clientOf(tx, lead)).name}: ${q.title}`.slice(0, 200), note: `${lead.title}. The answer ${q.dueOn < D ? "was" : "is"} due ${q.dueOn === D ? "today" : `on ${dayText(q.dueOn)}`}. It is on their project page.`, due: D, leadId: lead.id, call: true });
}

// Reading ------------------------------------------------------------------------------------------

export async function questionsOf(leadId: string) {
  const [rows, photos] = await Promise.all([
    db.select({ q: jobQuestions, item: procurementItems.name }).from(jobQuestions).leftJoin(procurementItems, eq(procurementItems.id, jobQuestions.itemId)).where(eq(jobQuestions.leadId, leadId)).orderBy(desc(jobQuestions.no)),
    db.select({ id: sitePhotos.id, questionId: sitePhotos.questionId }).from(sitePhotos).where(and(eq(sitePhotos.leadId, leadId), sql`${sitePhotos.questionId} is not null`)).orderBy(asc(sitePhotos.createdAt)),
  ]);
  return rows.map(({ q, item }) => ({ ...q, item, photos: photos.filter((p) => p.questionId === q.id).map((p) => p.id) }));
}
export type QuestionRow = Awaited<ReturnType<typeof questionsOf>>[number];
/** What the client's page gets: nothing about orders or who asked. */
export async function questionsForClient(leadId: string) {
  return (await questionsOf(leadId)).filter((q) => q.status !== "withdrawn").map((q) => ({ id: q.id, kind: q.kind, title: q.title, detail: q.detail, dueOn: q.dueOn, status: q.status, sentAt: q.sentAt.getTime(), answer: q.answer, decidedBy: q.decidedBy, decidedAt: q.decidedAt, photos: q.photos }));
}
export const itemsToApprove = (leadId: string) => db.select({ id: procurementItems.id, name: procurementItems.name, room: procurementItems.room }).from(procurementItems).where(eq(procurementItems.leadId, leadId)).orderBy(asc(procurementItems.name));

// Plans to pin things on ----------------------------------------------------------------------------

export type PinPlan = { id: string; kind: "room" | "file"; name: string; data?: RoomData; mats?: Mats; src?: string };
/** The job's floor plans, the largest space first, then drawings that are pictures. The client only gets spaces that were shared with them. */
export async function plansOf(actor: { studioId: string }, leadId: string, forClient = false): Promise<PinPlan[]> {
  const [spaces, files] = await Promise.all([
    db.select({ id: rooms.id, name: rooms.name, data: rooms.data }).from(rooms).where(and(eq(rooms.leadId, leadId), eq(rooms.studioId, actor.studioId), forClient ? sql`${rooms.sharedAt} is not null` : undefined)),
    forClient ? [] : db.selectDistinctOn([designFiles.name], { id: designFiles.id, name: designFiles.name }).from(designFiles).where(and(eq(designFiles.leadId, leadId), eq(designFiles.studioId, actor.studioId), eq(designFiles.kind, "drawing"), inArray(designFiles.contentType, ["image/png", "image/jpeg", "image/webp"]))).orderBy(designFiles.name, desc(designFiles.revision)),
  ]);
  const area = (d: RoomData) => d.room.w * d.room.d;
  const best = spaces.sort((a, b) => area(b.data) - area(a.data)).slice(0, 4);
  const used = [...new Set(best.flatMap((s) => [...usedMaterials(s.data)]))].filter(isId);
  const looks = Object.fromEntries((used.length ? await db.select({ id: materials.id, colour: materials.colour, pattern: materials.pattern }).from(materials).where(and(eq(materials.studioId, actor.studioId), inArray(materials.id, used))) : []).map((m) => [m.id, m])) as unknown as Mats;
  return [
    // Only what the drawing needs: no products, prices or the answers it was planned from.
    ...best.map(({ id, name, data }) => ({ id, name, kind: "room" as const, mats: looks, data: { ...data, brief: undefined, parts: undefined, items: data.items.map((i) => ({ ...i, productId: null })), partitions: data.partitions?.map((p) => ({ ...p, productId: null })) } as RoomData })),
    ...files.slice(0, 6).map((f) => ({ id: f.id, name: f.name.replace(/\.\w+$/, ""), kind: "file" as const, src: `/design/files/${f.id}/raw` })),
  ];
}
