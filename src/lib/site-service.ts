/** Work on site: the daily report, the snag list, and changes the client pays for. */
import "server-only";
import { and, asc, count, desc, eq, gt, isNotNull, ne, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clientPayments, clients, designFiles, jobTerms, leads, rooms, memberships, milestones, notifications, procurementProjects, siteChanges, sitePhotos, siteReports, snags, studioSettings, studios, users, type Role } from "@/db/schema";
import * as auto from "./automation-service";
import { sniffType, MAX_FILE_BYTES } from "./files";
import { jobHealth } from "./execution";
import { addDays, isId, money, today } from "./procurement";
import { fail, need, record, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { askOwner, forOwner, speaksForOwner, voices } from "./authority";
import { MAX_SITE_PHOTOS, canWrite, changeMargin, type Crew, type CrewKey, priceStory } from "./site";
import { first, type Sent } from "./once";
import { isPin } from "./questions";
import { roomFor } from "./storage";
import { dateHolds } from "./hold";
import { delayFromReport } from "./terms-service";
import { monthsLater, type CauseKey } from "./terms";
import { leadFor, notify, ownLead } from "./studio-service";

type Lead = typeof leads.$inferSelect;
const MAX_JOB_PHOTOS = 400;

const seesJob = (actor: Actor, lead: Lead) => actor.role !== "partner" && (can(actor.role, "view_procurement") || can(actor.role, "view_all_leads") || ownLead(actor, lead));
/** The job, locked, if it is won and this person works on it. */
export async function jobFor(tx: Tx, actor: Actor, leadId: string) {
  if (!isId(leadId)) fail("Job not found");
  const lead = await leadFor(tx, actor, leadId);
  if (!seesJob(actor, lead)) fail("Job not found");
  if (lead.stage !== "won") fail("This job isn't won yet");
  return lead;
}
const withRole = async (tx: Tx, studioId: string, roles: Role[]) => (await tx.select({ id: memberships.userId }).from(memberships).where(and(eq(memberships.studioId, studioId), inArray(memberships.role, roles)))).map((m) => m.id);
const sitePath = (leadId: string) => `/projects/${leadId}/site`;

export async function addPhotos(tx: Tx, lead: Lead, files: Buffer[], to: { reportId: string } | { questionId: string } | { snagId: string; after?: boolean }) {
  if (!files.length) return;
  if (files.length > MAX_SITE_PHOTOS) fail(`Add up to ${MAX_SITE_PHOTOS} photos at a time`);
  const [{ n }] = await tx.select({ n: count() }).from(sitePhotos).where(eq(sitePhotos.leadId, lead.id));
  if (n + files.length > MAX_JOB_PHOTOS) fail(`A job can hold ${MAX_JOB_PHOTOS} photos`);
  await roomFor(tx, lead.studioId, files.reduce((s, f) => s + f.length, 0));
  for (const data of files) {
    if (data.length > MAX_FILE_BYTES) fail("Photos can be up to 5 MB");
    const contentType = sniffType(data);
    if (!contentType?.startsWith("image/")) fail("Photos must be JPG, PNG or WebP");
    await tx.insert(sitePhotos).values({ ...to, studioId: lead.studioId, leadId: lead.id, contentType, data });
  }
}

// The daily report ------------------------------------------------------------------------

export type ReportInput = { day: string; crew: Crew; done: string; heldUp: string | null; shared: boolean; photos: Buffer[]; /** What the hold-up was down to. It goes on the record of delays. */ cause?: CauseKey | null };
export async function saveReport(actor: Actor, leadId: string, input: ReportInput, sent?: Sent | null) {
  need(actor, "receive_goods");
  if (!canWrite(input.day, today())) fail("Reports can be written for today and the seven days before");
  await db.transaction(async (tx) => {
    const lead = await jobFor(tx, actor, leadId);
    if (!(await first(tx, actor, sent))) return;
    const { photos, day, cause, ...rest } = input;
    const [before] = await tx.select().from(siteReports).where(and(eq(siteReports.leadId, leadId), eq(siteReports.day, day)));
    // Written without a signal, and someone was faster: theirs stays.
    if (sent && before && before.updatedAt > sent.at) fail("This day's report was changed after you wrote yours. Open it and add what is missing.");
    const set = { ...rest, authorId: actor.userId, updatedAt: new Date() };
    const [report] = before ? await tx.update(siteReports).set(set).where(eq(siteReports.id, before.id)).returning() : await tx.insert(siteReports).values({ ...set, day, studioId: actor.studioId, leadId }).returning();
    await addPhotos(tx, lead, photos, { reportId: report.id });
    if (input.heldUp && cause) await delayFromReport(tx, actor, lead, { cause, what: input.heldUp.slice(0, 500), day });
    await auto.onReport(tx, lead.studioId, leadId);
    if (!before) await record(tx, actor, { leadId }, `Wrote the site report for ${day}`);
    if (input.heldUp && input.heldUp !== before?.heldUp) await notify(tx, lead.studioId, await withRole(tx, lead.studioId, ["owner", "project_manager"]), actor.userId, { title: "Held up on site", detail: `${lead.title}: ${input.heldUp}`, href: sitePath(leadId) });
  });
}

/** A wrong photo can go while its report or its snag can still change. */
export async function removePhoto(actor: Actor, id: string) {
  need(actor, "receive_goods");
  await db.transaction(async (tx) => {
    const [ref] = isId(id) ? await tx.select({ leadId: sitePhotos.leadId }).from(sitePhotos).where(and(eq(sitePhotos.id, id), eq(sitePhotos.studioId, actor.studioId))) : [];
    if (!ref) fail("Photo not found");
    await jobFor(tx, actor, ref.leadId);
    const [p] = await tx.select({ day: siteReports.day, status: snags.status }).from(sitePhotos).leftJoin(siteReports, eq(siteReports.id, sitePhotos.reportId)).leftJoin(snags, eq(snags.id, sitePhotos.snagId)).where(eq(sitePhotos.id, id));
    if (!p) fail("Photo not found");
    if (p.day ? !canWrite(p.day, today()) : p.status === "closed") fail("This record is closed, so its photos stay");
    await tx.delete(sitePhotos).where(eq(sitePhotos.id, id));
    await record(tx, actor, { leadId: ref.leadId }, "Removed a site photo");
  });
}

// Snags ---------------------------------------------------------------------------------------

export type SnagInput = { place: string; title: string; trade: CrewKey | null; assigneeId: string | null; dueOn: string | null; pin?: Pin | null };
/** A point on one of the job's plans. */
export type Pin = { kind: "room" | "file"; id: string; x: number; y: number };
async function pinned(tx: Tx, lead: Lead, p: Pin | null | undefined, byClient: boolean) {
  if (!p) return {};
  if (!isId(p.id) || !isPin(p.x) || !isPin(p.y)) fail("Tap the plan again");
  const [plan] = p.kind === "room"
    ? await tx.select({ id: rooms.id }).from(rooms).where(and(eq(rooms.id, p.id), eq(rooms.leadId, lead.id), byClient ? isNotNull(rooms.sharedAt) : undefined))
    : byClient ? [] : await tx.select({ id: designFiles.id }).from(designFiles).where(and(eq(designFiles.id, p.id), eq(designFiles.leadId, lead.id)));
  if (!plan) fail("That plan isn't part of this job any more. Reload the page.");
  return { ...(p.kind === "room" ? { roomId: p.id } : { fileId: p.id }), pinX: p.x, pinY: p.y };
}
async function insertSnag(tx: Tx, lead: Lead, { pin, ...v }: Partial<SnagInput> & { place: string; title: string; byClient?: string; createdById?: string }, photos: Buffer[]) {
  const [{ last }] = await tx.select({ last: sql<number | null>`max(${snags.no})` }).from(snags).where(eq(snags.leadId, lead.id));
  const [row] = await tx.insert(snags).values({ ...v, ...(await pinned(tx, lead, pin, !!v.byClient)), studioId: lead.studioId, leadId: lead.id, no: Number(last ?? 0) + 1 }).returning();
  await addPhotos(tx, lead, photos, { snagId: row.id });
  return row;
}
async function checkAssignee(tx: Tx, actor: Actor, id: string | null) {
  if (!id) return;
  const [m] = await tx.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.studioId, actor.studioId), eq(memberships.userId, id)));
  if (!m || m.role === "partner") fail("Choose someone from the team");
}
/** Anyone on the job can add one. */
export async function addSnag(actor: Actor, leadId: string, input: SnagInput, photos: Buffer[], sent?: Sent | null) {
  await db.transaction(async (tx) => {
    const lead = await jobFor(tx, actor, leadId);
    if (!(await first(tx, actor, sent))) return;
    await checkAssignee(tx, actor, input.assigneeId);
    const row = await insertSnag(tx, lead, { ...input, createdById: actor.userId }, photos);
    await record(tx, actor, { leadId }, `Added snag ${row.no}: ${row.title}`);
    await notify(tx, lead.studioId, [input.assigneeId], actor.userId, { title: `To fix: ${row.title}`, detail: `${lead.title}, ${row.place}`, href: sitePath(leadId) });
  });
}
async function lockSnag(tx: Tx, actor: Actor, id: string) {
  const [ref] = isId(id) ? await tx.select({ leadId: snags.leadId }).from(snags).where(and(eq(snags.id, id), eq(snags.studioId, actor.studioId))) : [];
  if (!ref) fail("Snag not found");
  const lead = await jobFor(tx, actor, ref.leadId);
  const [snag] = await tx.select().from(snags).where(eq(snags.id, id));
  if (!snag) fail("Snag not found");
  return { lead, snag };
}
export async function planSnag(actor: Actor, id: string, input: Omit<SnagInput, "place" | "title">) {
  need(actor, "receive_goods");
  await db.transaction(async (tx) => {
    const { lead, snag } = await lockSnag(tx, actor, id);
    if (snag.status === "closed") fail("This snag is closed");
    await checkAssignee(tx, actor, input.assigneeId);
    await tx.update(snags).set(input).where(eq(snags.id, id));
    if (input.assigneeId !== snag.assigneeId) await notify(tx, lead.studioId, [input.assigneeId], actor.userId, { title: `To fix: ${snag.title}`, detail: `${lead.title}, ${snag.place}`, href: sitePath(lead.id) });
  });
}
/** Site says it is fixed. Someone who runs the job looks at it, and closes it or sends it back. */
export async function moveSnag(actor: Actor, id: string, to: "fixed" | "closed" | "open", input: { note: string | null; photos: Buffer[] }, sent?: Sent | null) {
  need(actor, to === "fixed" ? "receive_goods" : "manage_procurement");
  await db.transaction(async (tx) => {
    const { lead, snag } = await lockSnag(tx, actor, id);
    if (!(await first(tx, actor, sent))) return;
    const from = { fixed: "open", closed: "fixed", open: "fixed" }[to];
    if (snag.status !== from) fail("Someone already changed this snag. Reload the page.");
    if (to === "open" && !input.note) fail("Say what still has to be done");
    await tx.update(snags).set({ status: to, note: to === "closed" ? null : input.note, fixedAt: to === "open" ? null : (snag.fixedAt ?? new Date()), closedAt: to === "closed" ? new Date() : null }).where(eq(snags.id, id));
    await addPhotos(tx, lead, input.photos, { snagId: id, after: true });
    await record(tx, actor, { leadId: lead.id }, `Snag ${snag.no} ${{ fixed: "is fixed", closed: "is checked and closed", open: `needs more work: ${input.note}` }[to]}`);
    if (to === "fixed") await auto.onSnagFixed(tx, lead.studioId, id);
    if (to === "fixed") await notify(tx, lead.studioId, await withRole(tx, lead.studioId, ["project_manager"]), actor.userId, { title: `Ready to check: ${snag.title}`, detail: lead.title, href: sitePath(lead.id) });
    if (to === "open") await notify(tx, lead.studioId, [snag.assigneeId], actor.userId, { title: `Not finished yet: ${snag.title}`, detail: input.note!, href: sitePath(lead.id) });
    if (to === "closed") {
      const [left] = await tx.select({ id: snags.id }).from(snags).where(and(eq(snags.leadId, lead.id), ne(snags.status, "closed"))).limit(1);
      if (!left) await notify(tx, lead.studioId, [lead.ownerId, ...(await withRole(tx, lead.studioId, ["project_manager"]))], actor.userId, { title: "Every snag is closed", detail: lead.title, href: sitePath(lead.id) });
    }
  });
}

// Changes -------------------------------------------------------------------------------------

export type ChangeInput = { title: string; reason: string | null; netFils: number; costFils: number; extraDays: number };
const lockChange = async (tx: Tx, actor: Actor, id: string) => {
  const [ref] = isId(id) ? await tx.select({ leadId: siteChanges.leadId }).from(siteChanges).where(and(eq(siteChanges.id, id), eq(siteChanges.studioId, actor.studioId))) : [];
  if (!ref) fail("Change not found");
  const lead = await jobFor(tx, actor, ref.leadId);
  const [change] = await tx.select().from(siteChanges).where(eq(siteChanges.id, id));
  if (!change) fail("Change not found");
  return { lead, change };
};
export async function saveChange(actor: Actor, leadId: string, id: string | null, input: ChangeInput) {
  need(actor, "manage_procurement");
  // Contract values are kept in whole dirhams.
  if (input.netFils % 100 || input.costFils % 100) fail("Use whole dirhams, without fils");
  if (input.netFils < 0 ? input.costFils > 0 : input.costFils < 0) fail("A change either adds work or takes it off, not both");
  await db.transaction(async (tx) => {
    if (id) {
      const { change } = await lockChange(tx, actor, id);
      if (change.status !== "draft") fail("Take it back from the client before changing it");
      await tx.update(siteChanges).set(input).where(eq(siteChanges.id, id));
      return;
    }
    await jobFor(tx, actor, leadId);
    const [{ last }] = await tx.select({ last: sql<number | null>`max(${siteChanges.no})` }).from(siteChanges).where(eq(siteChanges.leadId, leadId));
    const no = Number(last ?? 0) + 1;
    await tx.insert(siteChanges).values({ ...input, no, studioId: actor.studioId, leadId, createdById: actor.userId });
    await record(tx, actor, { leadId }, `Wrote change ${no}: ${input.title}`);
  });
}
export async function removeChange(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { lead, change } = await lockChange(tx, actor, id);
    if (change.status !== "draft" || change.sentAt) fail("The client has seen this change, so it stays on record");
    await tx.delete(siteChanges).where(eq(siteChanges.id, id));
    await record(tx, actor, { leadId: lead.id }, `Removed change ${change.no}: ${change.title}`);
  });
}
/** "asked" means that it is so large that the owner has to send it, and that they know. */
export async function sendChange(actor: Actor, id: string): Promise<"sent" | "asked"> {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const { lead, change } = await lockChange(tx, actor, id);
    if (change.status !== "draft") fail("This change is already with the client");
    const [studio] = await tx.select().from(studios).where(eq(studios.id, lead.studioId));
    if (change.netFils < 0) {
      if (!can(actor.role, "approve_spend")) fail("Only a manager can send a change that lowers the price");
      if (-change.netFils > (lead.wonValueAed ?? 0) * 100) fail("That is more than the whole contract");
    }
    const margin = change.netFils < 0 ? 100 : changeMargin(change.netFils, change.costFils);
    if ((margin === null ? change.costFils > 0 : margin < studio.minMarginPct) && !can(actor.role, "approve_spend")) fail(`This earns less than your ${studio.minMarginPct}% minimum margin. Ask a manager to send it.`);
    const [levels] = await tx.select().from(studioSettings).where(eq(studioSettings.studioId, lead.studioId));
    if (levels?.ownerQuoteAed != null && !speaksForOwner(levels, { id: actor.userId, role: actor.role })) {
      // A large change in pieces is still a large change. One that was large by itself had the owner's yes.
      const others = await tx.select({ fils: siteChanges.netFils }).from(siteChanges).where(and(eq(siteChanges.leadId, lead.id), ne(siteChanges.id, id), inArray(siteChanges.status, ["sent", "approved"]), gt(siteChanges.sentAt, new Date(Date.now() - 7 * 86_400_000))));
      const size = Math.abs(change.netFils), pieces = others.map((o) => Math.abs(o.fils)).filter((n) => !forOwner(levels.ownerQuoteAed, n)).reduce((s, n) => s + n, size);
      if (forOwner(levels.ownerQuoteAed, pieces)) {
        const note = { title: `A change waits for your yes: ${change.title}`, detail: `${lead.title}. ${money(size)} before VAT`, href: sitePath(lead.id) };
        const told = await tx.select({ id: notifications.userId }).from(notifications).where(and(eq(notifications.studioId, lead.studioId), eq(notifications.title, note.title), eq(notifications.detail, note.detail), eq(notifications.href, note.href)));
        await askOwner(tx, lead.studioId, (await voices(tx, lead.studioId, levels)).filter((v) => !told.some((x) => x.id === v)), actor.userId, note);
        return "asked";
      }
    }
    await tx.update(siteChanges).set({ status: "sent", sentAt: new Date(), vatFils: studio.trn ? Math.round(change.netFils * 0.05) : 0 }).where(eq(siteChanges.id, id));
    await record(tx, actor, { leadId: lead.id }, `Sent change ${change.no} to the client: ${change.title}`);
    await notify(tx, lead.studioId, [lead.ownerId], actor.userId, { title: `A change is waiting for the client: ${change.title}`, detail: lead.title, href: sitePath(lead.id) });
    return "sent";
  });
}
export async function withdrawChange(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { lead, change } = await lockChange(tx, actor, id);
    if (change.status !== "sent") fail("This change isn't with the client");
    await tx.update(siteChanges).set({ status: "draft" }).where(eq(siteChanges.id, id));
    await auto.onChangeSettled(tx, lead.studioId, id);
    await record(tx, actor, { leadId: lead.id }, `Took change ${change.no} back from the client`);
  });
}

// The client's page ----------------------------------------------------------------------------

/** The price as the client agreed it. While the stages don't add up to the contract, nothing is claimed. */
export async function priceOf(tx: Tx | typeof db, lead: Pick<Lead, "id" | "wonValueAed">) {
  const stages = await tx.select({ net: sql<number>`${clientPayments.netFils} - ${clientPayments.creditNetFils}`.mapWith(Number), vat: sql<number>`${clientPayments.vatFils} - ${clientPayments.creditVatFils}`.mapWith(Number), paidOn: clientPayments.paidOn, dueOn: clientPayments.dueOn, got: clientPayments.receivedFils }).from(clientPayments).where(eq(clientPayments.leadId, lead.id)).orderBy(asc(clientPayments.dueOn));
  const approved = await tx.select({ title: siteChanges.title, netFils: siteChanges.netFils, vatFils: siteChanges.vatFils }).from(siteChanges).where(and(eq(siteChanges.leadId, lead.id), eq(siteChanges.status, "approved"))).orderBy(asc(siteChanges.no));
  return priceStory(stages, approved, (lead.wonValueAed ?? 0) * 100);
}
export const priceNow = (lead: Pick<Lead, "id" | "wonValueAed">) => priceOf(db, lead);
export async function jobByToken(token: string) {
  if (!isId(token)) return null;
  const [row] = await db.select({ lead: leads, client: clients, studio: studios }).from(leads).innerJoin(clients, eq(clients.id, leads.clientId)).innerJoin(studios, eq(studios.id, leads.studioId)).where(and(eq(leads.jobToken, token), eq(leads.stage, "won")));
  if (!row) return null;
  const id = row.lead.id;
  const [steps, reports, changes, list, photos] = await Promise.all([
    db.select().from(milestones).where(eq(milestones.leadId, id)).orderBy(asc(milestones.startOn), asc(milestones.dueOn)),
    db.select({ id: siteReports.id, day: siteReports.day, done: siteReports.done }).from(siteReports).where(and(eq(siteReports.leadId, id), eq(siteReports.shared, true))).orderBy(desc(siteReports.day)).limit(8),
    // The studio's cost never leaves the studio.
    db.select({ id: siteChanges.id, no: siteChanges.no, title: siteChanges.title, reason: siteChanges.reason, netFils: siteChanges.netFils, vatFils: siteChanges.vatFils, extraDays: siteChanges.extraDays, status: siteChanges.status, sentAt: siteChanges.sentAt, decidedAt: siteChanges.decidedAt, decidedBy: siteChanges.decidedBy }).from(siteChanges).where(and(eq(siteChanges.leadId, id), ne(siteChanges.status, "draft"))).orderBy(desc(siteChanges.no)),
    db.select({ id: snags.id, no: snags.no, place: snags.place, title: snags.title, status: snags.status, byClient: snags.byClient, roomId: snags.roomId, pinX: snags.pinX, pinY: snags.pinY }).from(snags).where(eq(snags.leadId, id)).orderBy(asc(snags.no)),
    db.select({ id: sitePhotos.id, reportId: sitePhotos.reportId }).from(sitePhotos).innerJoin(siteReports, eq(siteReports.id, sitePhotos.reportId)).where(and(eq(sitePhotos.leadId, id), eq(siteReports.shared, true))).orderBy(asc(sitePhotos.createdAt)),
  ]);
  // Only what the contract says: without terms entered, nothing is promised.
  const [terms] = row.lead.handedOverAt ? await db.select({ months: jobTerms.defectsMonths }).from(jobTerms).where(eq(jobTerms.leadId, id)) : [];
  const careUntil = terms?.months ? monthsLater(today(row.lead.handedOverAt!), terms.months) : null;
  const [price, [owner]] = await Promise.all([
    priceOf(db, row.lead),
    row.lead.ownerId ? db.select({ name: users.name }).from(users).innerJoin(memberships, and(eq(memberships.userId, users.id), eq(memberships.studioId, row.studio.id))).where(eq(users.id, row.lead.ownerId)) : [],
  ]);
  return { ...row, price, contact: owner?.name ?? null, careUntil, health: jobHealth(steps, today()), steps, reports: reports.map((r) => ({ ...r, photos: photos.filter((p) => p.reportId === r.id).map((p) => p.id) })), changes, snags: list };
}
export async function lockByToken(tx: Tx, token: string) {
  const [lead] = isId(token) ? await tx.select().from(leads).where(and(eq(leads.jobToken, token), eq(leads.stage, "won"))).for("no key update") : [];
  if (!lead) fail("This link is no longer in use. Please contact the studio.");
  return lead;
}

/** An approved change is part of the contract: value, payment stage, budget and dates all move together. */
export async function answerChange(token: string, id: string, answer: { accept: boolean; name: string; note: string | null; /** What was on the client's screen. */ sentAt: number }) {
  await db.transaction(async (tx) => {
    const lead = await lockByToken(tx, token);
    const [c] = isId(id) ? await tx.select().from(siteChanges).where(and(eq(siteChanges.id, id), eq(siteChanges.leadId, lead.id))) : [];
    if (!c || c.status === "draft" || (c.status === "sent" && c.sentAt?.getTime() !== answer.sentAt)) fail("The studio changed this. Please reload the page.");
    if (c.status !== "sent") fail("This change was already answered");
    await tx.update(siteChanges).set({ status: answer.accept ? "approved" : "declined", decidedAt: new Date(), decidedBy: answer.name, note: answer.note }).where(eq(siteChanges.id, id));
    await auto.onChangeSettled(tx, lead.studioId, id);
    const by = { studioId: lead.studioId, name: answer.name };
    await record(tx, by, { leadId: lead.id }, `${answer.accept ? "Approved" : "Declined"} change ${c.no}: ${c.title}${answer.note ? `. ${answer.note}` : ""}`);
    await tx.insert(activities).values({ studioId: lead.studioId, leadId: lead.id, type: "system", body: `${answer.name} ${answer.accept ? "approved" : "declined"} change ${c.no}, ${c.title}${c.netFils < 0 ? `, ${money(-c.netFils)} less` : ` for ${money(c.netFils)}`} before VAT` });
    if (answer.accept) {
      if (c.netFils < 0 && -c.netFils > (lead.wonValueAed ?? 0) * 100) fail("The contract has changed since. Please ask the studio for a new version of this change.");
      if (c.netFils) await tx.update(leads).set({ wonValueAed: (lead.wonValueAed ?? 0) + c.netFils / 100, updatedAt: new Date() }).where(eq(leads.id, lead.id));
      await tx.insert(procurementProjects).values({ leadId: lead.id, studioId: lead.studioId, budgetFils: Math.max(0, c.costFils) }).onConflictDoUpdate({ target: procurementProjects.leadId, set: { budgetFils: sql`greatest(0, ${procurementProjects.budgetFils} + ${c.costFils})`, ...(c.extraDays && { handoverDate: sql`${procurementProjects.handoverDate} + ${c.extraDays}::int` }) } });
      if (c.extraDays) {
        await tx.update(jobTerms).set({ finishOn: sql`${jobTerms.finishOn} + ${c.extraDays}::int`, updatedAt: new Date() }).where(and(eq(jobTerms.leadId, lead.id), isNotNull(jobTerms.finishOn)));
        const [end] = await tx.select().from(milestones).where(eq(milestones.leadId, lead.id)).orderBy(desc(milestones.dueOn), desc(milestones.startOn)).limit(1);
        if (end && end.progress < 100) await tx.update(milestones).set({ dueOn: addDays(end.dueOn, c.extraDays), updatedAt: new Date() }).where(eq(milestones.id, end.id));
      }
      if (c.netFils < 0) await auto.onReduced(tx, lead, -c.netFils, `change ${c.no}: ${c.title}`);
      else await auto.onWon(tx, lead, { netFils: c.netFils, vatPct: c.vatFils ? 5 : 0, terms: null, extra: `change ${c.no}: ${c.title}` });
    }
    await notify(tx, lead.studioId, [lead.ownerId, c.createdById, ...(await withRole(tx, lead.studioId, ["owner", "sales_manager", "project_manager", "accountant"]))], null, { title: `Change ${answer.accept ? "approved" : "declined"}: ${c.title}`, detail: answer.note ?? lead.title, href: sitePath(lead.id) });
  });
}
export async function clientSnag(token: string, input: { name: string; place: string; title: string; pin?: Pin | null }, photos: Buffer[]) {
  await db.transaction(async (tx) => {
    const lead = await lockByToken(tx, token);
    const [{ n }] = await tx.select({ n: count() }).from(snags).where(and(eq(snags.leadId, lead.id), isNotNull(snags.byClient), ne(snags.status, "closed")));
    if (n >= 50) fail("There are many open points already. Please call the studio.");
    if (photos.length > 3) fail("Add up to 3 photos");
    const row = await insertSnag(tx, lead, { place: input.place, title: input.title, byClient: input.name, pin: input.pin }, photos);
    await record(tx, { studioId: lead.studioId, name: input.name }, { leadId: lead.id }, `Reported snag ${row.no}: ${row.title}`);
    await notify(tx, lead.studioId, [lead.ownerId, ...(await withRole(tx, lead.studioId, ["project_manager", "owner"]))], null, { title: `The client reported: ${row.title}`, detail: `${lead.title}, ${row.place}`, href: sitePath(lead.id) });
  });
}
/** The client takes over the finished space. */
export async function acceptHandover(token: string, name: string) {
  await db.transaction(async (tx) => {
    const lead = await lockByToken(tx, token);
    if (lead.handedOverAt) fail("The handover is already confirmed");
    const why = handoverWaits(await tx.select({ progress: milestones.progress }).from(milestones).where(eq(milestones.leadId, lead.id)), await tx.select({ status: snags.status }).from(snags).where(eq(snags.leadId, lead.id)));
    if (why) fail(why);
    const handedOverAt = new Date();
    await tx.update(leads).set({ handedOverAt, handedOverBy: name, updatedAt: handedOverAt }).where(eq(leads.id, lead.id));
    await dateHolds(tx, { ...lead, handedOverAt });
    await record(tx, { studioId: lead.studioId, name }, { leadId: lead.id }, "Confirmed the handover");
    await tx.insert(activities).values({ studioId: lead.studioId, leadId: lead.id, type: "system", body: `${name} confirmed the handover` });
    await notify(tx, lead.studioId, [lead.ownerId, ...(await withRole(tx, lead.studioId, ["owner", "project_manager", "accountant"]))], null, { title: "The client confirmed the handover", detail: lead.title, href: `/projects/${lead.id}` });
  });
}
/** What still stands between the job and its handover, in words, or null. */
export function handoverWaits(steps: { progress: number }[], list: { status: string }[]) {
  if (!steps.length || steps.some((s) => s.progress < 100)) return "The work isn't finished yet";
  const open = list.filter((s) => s.status !== "closed").length;
  return open ? `${open} ${open === 1 ? "point is" : "points are"} still open` : null;
}

// Reading ----------------------------------------------------------------------------------------

export async function siteOf(leadId: string) {
  const [reports, list, changes, photos] = await Promise.all([
    db.select({ r: siteReports, author: users.name }).from(siteReports).leftJoin(users, eq(users.id, siteReports.authorId)).where(eq(siteReports.leadId, leadId)).orderBy(desc(siteReports.day)).limit(60),
    db.select({ s: snags, assignee: users.name }).from(snags).leftJoin(users, eq(users.id, snags.assigneeId)).where(eq(snags.leadId, leadId)).orderBy(asc(snags.no)),
    db.select().from(siteChanges).where(eq(siteChanges.leadId, leadId)).orderBy(desc(siteChanges.no)),
    db.select({ id: sitePhotos.id, reportId: sitePhotos.reportId, snagId: sitePhotos.snagId, after: sitePhotos.after }).from(sitePhotos).where(eq(sitePhotos.leadId, leadId)).orderBy(asc(sitePhotos.createdAt)),
  ]);
  return {
    reports: reports.map(({ r, author }) => ({ ...r, author, photos: photos.filter((p) => p.reportId === r.id) })),
    snags: list.map(({ s, assignee }) => ({ ...s, assignee, photos: photos.filter((p) => p.snagId === s.id) })),
    changes,
  };
}
export type Site = Awaited<ReturnType<typeof siteOf>>;

/** One line per job for the site overview. */
export async function siteCounts(leadIds: string[]) {
  if (!leadIds.length) return new Map<string, { last: string | null; today: boolean; people: number; open: number; check: number; waiting: number }>();
  const D = today();
  const [reports, list, changes] = await Promise.all([
    db.selectDistinctOn([siteReports.leadId], { id: siteReports.leadId, day: siteReports.day, crew: siteReports.crew }).from(siteReports).where(inArray(siteReports.leadId, leadIds)).orderBy(siteReports.leadId, desc(siteReports.day)),
    db.select({ id: snags.leadId, status: snags.status, n: count() }).from(snags).where(and(inArray(snags.leadId, leadIds), ne(snags.status, "closed"))).groupBy(snags.leadId, snags.status),
    db.select({ id: siteChanges.leadId, n: count() }).from(siteChanges).where(and(inArray(siteChanges.leadId, leadIds), eq(siteChanges.status, "sent"))).groupBy(siteChanges.leadId),
  ]);
  return new Map(
    leadIds.map((id) => {
      const r = reports.find((x) => x.id === id);
      const now = r?.day === D;
      const n = (s: string) => list.find((x) => x.id === id && x.status === s)?.n ?? 0;
      return [id, { last: r?.day ?? null, today: now, people: now ? Object.values(r!.crew).reduce((a: number, b) => a + (b ?? 0), 0) : 0, open: n("open"), check: n("fixed"), waiting: changes.find((x) => x.id === id)?.n ?? 0 }];
    }),
  );
}

/** A site photo for the team, or for the client whose page shows it. */
export async function sitePhoto(id: string, who: { token: string } | { userId: string }) {
  if (!isId(id)) return null;
  const [p] = await db.select({ contentType: sitePhotos.contentType, data: sitePhotos.data, lead: leads, shared: siteReports.shared, asked: sql<boolean>`${sitePhotos.questionId} is not null and exists (select 1 from job_questions q where q.id = ${sitePhotos.questionId} and q.status <> 'withdrawn')` }).from(sitePhotos).innerJoin(leads, eq(leads.id, sitePhotos.leadId)).leftJoin(siteReports, eq(siteReports.id, sitePhotos.reportId)).where(eq(sitePhotos.id, id));
  if (!p) return null;
  if ("token" in who) return p.lead.jobToken === who.token && p.lead.stage === "won" && (p.shared || p.asked) ? p : null;
  const [m] = await db.select({ role: memberships.role }).from(memberships).where(and(eq(memberships.userId, who.userId), eq(memberships.studioId, p.lead.studioId)));
  return m && seesJob({ studioId: p.lead.studioId, userId: who.userId, name: "", role: m.role }, p.lead) ? p : null;
}
