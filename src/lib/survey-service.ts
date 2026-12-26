/** The site survey: rooms, readings and photos, kept as they are taken, and let through only when complete. */
import "server-only";
import { gt, and, asc, count, eq, isNull, max } from "drizzle-orm";
import { db } from "@/db";
import { first, type Sent } from "./once";
import { designSets, leads, memberships, surveyPhotos, surveyRooms, surveys, users, type Role } from "@/db/schema";
import * as auto from "./automation-service";
import { DOES } from "./automations";
import { MAX_FILE_BYTES, sniffType } from "./files";
import { STAGE_LABEL, canEditLead, leadVisibility } from "./leads";
import { isId } from "./procurement";
import { fail, type Actor, type Tx } from "./procurement-service";
import { roomFor } from "./storage";
import { leadFor, log, notify, ownLead } from "./studio-service";
import { ROOM_PHOTOS, SURVEY_KINDS, areaOf, asksFor, reading, siteAsk, surveyGaps, toSqft, type SiteAsk, type Sizes, type SurveyKind } from "./survey";

type Lead = typeof leads.$inferSelect;
const MAX_ROOMS = 40;
export const seesLead = (actor: Actor, lead: Pick<Lead, "ownerId" | "createdById">) => { const v = leadVisibility(actor.role); return v === "all" || (v === "own" && ownLead(actor, lead)); };
export const canSurvey = (role: Role, userId: string, lead: Pick<Lead, "ownerId" | "createdById">, covers?: readonly string[]) => DOES.measure.includes(role) || canEditLead(role, userId, lead, covers);

/** Locks the lead, then hands over its survey, which must still be open. */
async function openSurvey(tx: Tx, actor: Actor, leadId: string) {
  if (!isId(leadId)) fail("Lead not found");
  const lead = await leadFor(tx, actor, leadId);
  if (!seesLead(actor, lead)) fail("Lead not found");
  if (!canSurvey(actor.role, actor.userId, lead, actor.covers)) fail("Your role can't do that");
  if (lead.stage === "lost") fail("This lead is marked as lost. Reopen it first.");
  const [have] = await tx.select().from(surveys).where(eq(surveys.leadId, leadId));
  if (have?.doneAt) fail("This survey is finished. Open it again to change it.");
  const survey = have ?? (await tx.insert(surveys).values({ studioId: actor.studioId, leadId, surveyorId: actor.userId }).returning())[0];
  if (!have) await log(tx, actor.studioId, leadId, actor.userId, "Started the site survey");
  return { lead, survey };
}

/** Saves the answers that are given. The others stay, so two people can each do a part. */
export async function saveAnswers(actor: Actor, leadId: string, answers: Record<string, string>, note?: string | null) {
  await db.transaction(async (tx) => {
    const { lead, survey } = await openSurvey(tx, actor, leadId);
    const good = Object.fromEntries(Object.entries(answers).filter(([k, v]) => asksFor(lead.projectType).includes(k as SiteAsk) && Object.hasOwn(siteAsk(k as SiteAsk).options ?? {}, v)));
    await tx.update(surveys).set({ answers: { ...survey.answers, ...good }, ...(note !== undefined && { note }) }).where(eq(surveys.id, survey.id));
  });
}

export type RoomInput = Sizes & { name: string; kind: string; doors: number | null; windows: number | null; note: string | null };
export async function saveSurveyRoom(actor: Actor, leadId: string, id: string | null, input: RoomInput, sent?: Sent | null) {
  if (!SURVEY_KINDS.includes(input.kind as SurveyKind)) fail("Choose the kind of room");
  return db.transaction(async (tx) => {
    const { survey } = await openSurvey(tx, actor, leadId);
    if (!(await first(tx, actor, sent))) return id;
    const all = await tx.select({ id: surveyRooms.id, name: surveyRooms.name, updatedAt: surveyRooms.updatedAt }).from(surveyRooms).where(eq(surveyRooms.surveyId, survey.id));
    if (all.some((r) => r.id !== id && r.name.toLowerCase() === input.name.toLowerCase())) fail(`There is already a room called "${input.name}"`);
    if (id) {
      // Written without a signal, and someone was faster: theirs stays.
      if (sent && all.some((r) => r.id === id && r.updatedAt > sent.at)) fail("This room was changed after you wrote its sizes. Look at them there first.");
      const [row] = isId(id) ? await tx.update(surveyRooms).set({ ...input, updatedAt: new Date() }).where(and(eq(surveyRooms.id, id), eq(surveyRooms.surveyId, survey.id))).returning({ id: surveyRooms.id }) : [];
      if (!row) fail("Someone removed this room. Reload the page.");
      return id;
    }
    if (all.length >= MAX_ROOMS) fail(`A survey can hold ${MAX_ROOMS} rooms`);
    const [{ last }] = await tx.select({ last: max(surveyRooms.position) }).from(surveyRooms).where(eq(surveyRooms.surveyId, survey.id));
    return (await tx.insert(surveyRooms).values({ ...input, surveyId: survey.id, position: (last ?? -1) + 1 }).returning({ id: surveyRooms.id }))[0].id;
  });
}
export async function removeSurveyRoom(actor: Actor, leadId: string, id: string) {
  await db.transaction(async (tx) => {
    const { survey } = await openSurvey(tx, actor, leadId);
    if (isId(id)) await tx.delete(surveyRooms).where(and(eq(surveyRooms.id, id), eq(surveyRooms.surveyId, survey.id)));
  });
}

/** One picture for each thing to show. A new one takes the place of the old one. */
export async function savePhoto(actor: Actor, leadId: string, roomId: string | null, slot: string, data: Buffer, sent?: Sent | null) {
  if (data.length > MAX_FILE_BYTES) fail("Photos can be up to 5 MB");
  const contentType = sniffType(data);
  if (!contentType?.startsWith("image/")) fail("Photos must be JPG, PNG or WebP");
  return db.transaction(async (tx) => {
    const { lead, survey } = await openSurvey(tx, actor, leadId);
    if (roomId) {
      const [r] = isId(roomId) ? await tx.select({ id: surveyRooms.id }).from(surveyRooms).where(and(eq(surveyRooms.id, roomId), eq(surveyRooms.surveyId, survey.id))) : [];
      if (!r) fail("Someone removed this room. Reload the page.");
      if (!Object.hasOwn(ROOM_PHOTOS, slot)) fail("Something went wrong. Reload the page and try again.");
    } else if (!asksFor(lead.projectType).some((k) => k === slot && siteAsk(k).photo)) fail("Something went wrong. Reload the page and try again.");
    const here = and(eq(surveyPhotos.surveyId, survey.id), eq(surveyPhotos.slot, slot), roomId ? eq(surveyPhotos.roomId, roomId) : isNull(surveyPhotos.roomId));
    // It waited for a signal, and there is a newer picture by now.
    const [newer] = sent ? await tx.select({ id: surveyPhotos.id }).from(surveyPhotos).where(and(here, gt(surveyPhotos.createdAt, sent.at))) : [];
    if (newer) return newer.id;
    await roomFor(tx, actor.studioId, data.length);
    await tx.delete(surveyPhotos).where(here);
    return (await tx.insert(surveyPhotos).values({ studioId: actor.studioId, surveyId: survey.id, roomId, slot, contentType, data }).returning({ id: surveyPhotos.id }))[0].id;
  });
}

const partsOf = async (tx: Tx | typeof db, surveyId: string) => {
  const rooms = await tx.select().from(surveyRooms).where(eq(surveyRooms.surveyId, surveyId)).orderBy(asc(surveyRooms.position), asc(surveyRooms.id));
  const photos = await tx.select({ id: surveyPhotos.id, roomId: surveyPhotos.roomId, slot: surveyPhotos.slot }).from(surveyPhotos).where(eq(surveyPhotos.surveyId, surveyId));
  return { rooms, photos };
};
/** The gate: checked here again, whatever the phone showed. */
export async function finishSurvey(actor: Actor, leadId: string) {
  await db.transaction(async (tx) => {
    const { lead, survey } = await openSurvey(tx, actor, leadId);
    const { rooms, photos } = await partsOf(tx, survey.id);
    const gaps = surveyGaps(lead.projectType, survey.answers, rooms, photos);
    if (gaps.length) {
      const g = gaps[0];
      const where = rooms.find((r) => r.id === g.room)?.name;
      fail(`Not complete yet. ${where ? `${where}: ` : ""}${g.what}${gaps.length > 1 ? `, and ${gaps.length - 1} more` : ""}`);
    }
    const sqft = toSqft(rooms.reduce((s, r) => s + (areaOf(r) ?? 0), 0));
    await tx.update(surveys).set({ doneAt: new Date(), doneById: actor.userId }).where(eq(surveys.id, survey.id));
    const early = ["new", "qualified", "survey"].includes(lead.stage);
    await tx.update(leads).set({ updatedAt: new Date(), firstContactAt: lead.firstContactAt ?? new Date(), areaSqft: lead.areaSqft ?? sqft, ...(early && { stage: "design" as const, stageAt: new Date() }) }).where(eq(leads.id, leadId));
    const off = lead.areaSqft ? Math.round((sqft / lead.areaSqft - 1) * 100) : 0;
    await log(tx, actor.studioId, leadId, actor.userId, `Finished the site survey: ${rooms.length} ${rooms.length === 1 ? "room" : "rooms"}, ${sqft.toLocaleString("en-US")} sq ft measured${Math.abs(off) >= 15 ? `, ${Math.abs(off)}% ${off < 0 ? "less" : "more"} than the client said` : ""}`);
    if (early) await auto.onStage(tx, lead, "design");
    else await auto.onSurveyDone(tx, actor.studioId, leadId);
    await notify(tx, actor.studioId, [lead.ownerId], actor.userId, { title: `The survey is done: ${lead.title}`, detail: early ? `Moved to ${STAGE_LABEL.design}` : undefined, href: `/survey/${leadId}` });
  });
}
export async function reopenSurvey(actor: Actor, leadId: string) {
  await db.transaction(async (tx) => {
    const lead = isId(leadId) ? await leadFor(tx, actor, leadId) : fail("Lead not found");
    if (!seesLead(actor, lead) || !canSurvey(actor.role, actor.userId, lead, actor.covers)) fail("Your role can't do that");
    const [row] = await tx.update(surveys).set({ doneAt: null, doneById: null }).where(eq(surveys.leadId, leadId)).returning({ id: surveys.id });
    if (row) await log(tx, actor.studioId, leadId, actor.userId, "Opened the site survey again");
  });
}

// Reading -----------------------------------------------------------------------------------------

export async function surveyOf(leadId: string, tx: Tx | typeof db = db) {
  const [row] = await tx.select({ s: surveys, by: users.name }).from(surveys).leftJoin(users, eq(users.id, surveys.surveyorId)).where(eq(surveys.leadId, leadId));
  return row ? { ...row.s, by: row.by, ...(await partsOf(tx, row.s.id)) } : null;
}
export type Survey = NonNullable<Awaited<ReturnType<typeof surveyOf>>>;
/** Rooms whose sizes can be relied on. */
export const measured = (s: Survey) => s.rooms.filter((r) => reading(r.w, r.w2) === "ok" && reading(r.d, r.d2) === "ok" && reading(r.h, r.h2) === "ok");

export async function surveyPhoto(id: string, userId: string) {
  if (!isId(id)) return null;
  const [p] = await db.select({ contentType: surveyPhotos.contentType, data: surveyPhotos.data, lead: leads }).from(surveyPhotos).innerJoin(surveys, eq(surveys.id, surveyPhotos.surveyId)).innerJoin(leads, eq(leads.id, surveys.leadId)).where(eq(surveyPhotos.id, id));
  if (!p) return null;
  const [m] = await db.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.studioId, p.lead.studioId)));
  return m && m.role !== "partner" && seesLead({ studioId: p.lead.studioId, userId, name: "", role: m.role }, p.lead) ? p : null;
}
/** For the lead page: how far the survey and the designs are. */
export async function progressOf(leadId: string) {
  const [[s], [d], [n]] = await Promise.all([
    db.select({ doneAt: surveys.doneAt }).from(surveys).where(eq(surveys.leadId, leadId)),
    db.select({ options: designSets.options, sharedAt: designSets.sharedAt, viewedAt: designSets.viewedAt, chosen: designSets.chosen, chosenBy: designSets.chosenBy, token: designSets.token }).from(designSets).where(eq(designSets.leadId, leadId)),
    db.select({ n: count() }).from(surveyRooms).innerJoin(surveys, eq(surveys.id, surveyRooms.surveyId)).where(eq(surveys.leadId, leadId)),
  ]);
  return { survey: s ? { done: !!s.doneAt, rooms: n.n } : null, design: d ? { count: d.options.length, shared: !!d.sharedAt, viewed: !!d.viewedAt, chosen: d.options.find((o) => o.key === d.chosen)?.name ?? null, by: d.chosenBy, token: d.token } : null };
}
