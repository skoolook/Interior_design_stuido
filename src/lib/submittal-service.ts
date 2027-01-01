import "server-only";
import { and, asc, desc, eq, gte, isNull, like, lt, ne, or, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { designFiles, leads, procurementItems, products, studios, submittals, tasks } from "@/db/schema";
import { DESIGN_KIND_LABEL } from "./approvals";
import { make, pick } from "./automation-service";
import { DOES } from "./automations";
import { canFile, designJob } from "./design-service";
import { joinPdf } from "./gate-papers";
import { askPapers, papersOf } from "./library-service";
import { MAR_SAID as SAID, PAPERS, marCode as codeOf, papersFor, saidOf, type Paper } from "./papers";
import { addDays, dayText, isId, today } from "./procurement";
import { fail, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { formPdf } from "./submittal-form";
import { log } from "./studio-service";

/**
 * Material approval requests: each material goes to the consultant, the developer or the authority with its papers
 * before it is bought. Fitwise fills the form from the library, gathers the papers and chases the answer.
 */

export const mayRequest = (actor: Pick<Actor, "role">) => canFile(actor) || can(actor.role, "manage_procurement");

const lockLead = async (tx: Tx, actor: Actor, leadId: string) => {
  if (!mayRequest(actor)) fail("Your role can't do that");
  if (!(await designJob(actor, leadId, tx))) fail("Job not found");
  const [lead] = await tx.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId))).for("no key update");
  return lead ?? fail("Job not found");
};

export async function listSubmittals(actor: Actor, leadId: string) {
  if (!(await designJob(actor, leadId))) return { rows: [], left: 0 };
  const [rows, items] = await Promise.all([
    db.select().from(submittals).where(and(eq(submittals.leadId, leadId), eq(submittals.studioId, actor.studioId))).orderBy(asc(submittals.number)),
    openItems(db, actor.studioId, leadId),
  ]);
  const papers = await papersOf(actor.studioId, rows.flatMap((r) => r.productId ?? []));
  return { rows: rows.map((r) => ({ ...r, papers: r.productId ? (papers.get(r.productId) ?? null) : null })), left: items.length };
}
export type SubmittalRow = Awaited<ReturnType<typeof listSubmittals>>["rows"][number];
/** What is bought for the job and has no request yet. Work and demolition need none. */
const openItems = (tx: Tx | typeof db, studioId: string, leadId: string) =>
  tx.select({ i: procurementItems, p: products }).from(procurementItems).leftJoin(products, eq(products.id, procurementItems.productId))
    .where(and(eq(procurementItems.leadId, leadId), eq(procurementItems.studioId, studioId), ne(procurementItems.trade, "demolition"), or(isNull(products.id), eq(products.labour, false)), sql`not exists (select 1 from ${submittals} s where s.item_id = ${sql.raw('"procurement_items"."id"')})`)).orderBy(asc(procurementItems.trade), asc(procurementItems.name)).limit(300);

/** One request for every material of the job, filled in from the library. The suppliers are asked for missing papers at once. */
export async function startAll(actor: Actor, leadId: string) {
  const made = await db.transaction(async (tx) => {
    const lead = await lockLead(tx, actor, leadId);
    const items = await openItems(tx, actor.studioId, leadId);
    if (!items.length) fail("Every material on the schedule has a request already");
    const [{ last, to }] = await tx.select({ last: sql<number>`coalesce(max(${submittals.number}), 0)::int`, to: sql<string | null>`max(${submittals.sentTo})` }).from(submittals).where(eq(submittals.leadId, leadId));
    await tx.insert(submittals).values(items.map(({ i, p }, n) => ({ studioId: actor.studioId, leadId, itemId: i.id, productId: p?.id ?? null, number: last + n + 1, name: i.name, spec: i.spec ?? p?.spec ?? null, maker: p?.brand ?? null, place: i.room, sentTo: to, createdById: actor.userId })));
    await log(tx, actor.studioId, lead.id, actor.userId, `Prepared ${items.length} material approval ${items.length === 1 ? "request" : "requests"}`);
    return items;
  });
  const linked = made.flatMap(({ p }) => (p?.supplierId ? [p.id] : []));
  const asks = linked.length && (can(actor.role, "manage_catalogue") || actor.role === "designer") ? await askPapers(actor, linked).catch(() => null) : null;
  return { made: made.length, papers: asks?.papers ?? 0 };
}

export type Fields = { name: string; spec: string | null; maker: string | null; place: string | null; sentTo: string | null; reference: string | null; differs: string | null; sample: boolean };
export async function addOne(actor: Actor, leadId: string, f: Fields) {
  await db.transaction(async (tx) => {
    const lead = await lockLead(tx, actor, leadId);
    const [{ last }] = await tx.select({ last: sql<number>`coalesce(max(${submittals.number}), 0)::int` }).from(submittals).where(eq(submittals.leadId, leadId));
    if (last >= 2_000) fail("This job has too many requests");
    await tx.insert(submittals).values({ ...f, studioId: actor.studioId, leadId, number: last + 1, createdById: actor.userId });
    await log(tx, actor.studioId, lead.id, actor.userId, `Prepared ${codeOf({ number: last + 1, revision: 0 })}: ${f.name}`);
  });
}
async function lockOne(tx: Tx, actor: Actor, id: string) {
  const [ref] = isId(id) ? await tx.select({ leadId: submittals.leadId }).from(submittals).where(and(eq(submittals.id, id), eq(submittals.studioId, actor.studioId))) : [];
  if (!ref) fail("Request not found");
  const lead = await lockLead(tx, actor, ref.leadId);
  const [row] = await tx.select().from(submittals).where(eq(submittals.id, id));
  return { row: row ?? fail("Request not found"), lead };
}
const put = (tx: Tx, id: string, set: Partial<typeof submittals.$inferInsert>) => tx.update(submittals).set({ ...set, updatedAt: new Date() }).where(eq(submittals.id, id));

export async function saveOne(actor: Actor, id: string, f: Fields) {
  await db.transaction(async (tx) => {
    const { row } = await lockOne(tx, actor, id);
    if (row.status !== "draft") fail("This one has been sent. Start a revision to change it.");
    await put(tx, id, f);
  });
}
export async function sendOne(actor: Actor, id: string, sentTo: string, on: string) {
  if (on > today()) fail("The day can't be in the future");
  await db.transaction(async (tx) => {
    const { row, lead } = await lockOne(tx, actor, id);
    if (row.status !== "draft") fail("This one has been sent already");
    const [item] = row.itemId ? await tx.select().from(procurementItems).where(eq(procurementItems.id, row.itemId)) : [];
    await put(tx, id, { status: "sent", itemSaid: item ? saidOf(item) : null, sentTo, sentOn: on, answeredOn: null, answer: null });
    await log(tx, actor.studioId, lead.id, actor.userId, `Sent ${codeOf(row)} to ${sentTo}: ${row.name}`);
  });
}
export async function answerOne(actor: Actor, id: string, status: keyof typeof SAID, on: string, answer: string | null) {
  if (on > today()) fail("The day can't be in the future");
  if (status !== "approved" && !answer) fail("Write down what they said");
  await db.transaction(async (tx) => {
    const { row, lead } = await lockOne(tx, actor, id);
    if (row.status !== "sent") fail("This one isn't with them");
    if (on < row.sentOn!) fail("The answer can't be before it was sent");
    await put(tx, id, { status, answeredOn: on, answer });
    await tx.update(tasks).set({ doneAt: new Date() }).where(and(eq(tasks.studioId, actor.studioId), isNull(tasks.doneAt), like(tasks.autoKey, `mar:${id}:%`)));
    await log(tx, actor.studioId, lead.id, actor.userId, `${codeOf(row)} ${SAID[status]}: ${row.name}`);
  });
}
/** The next revision, with the same number. */
export async function reviseOne(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const { row, lead } = await lockOne(tx, actor, id);
    if (row.status === "draft") fail("This one hasn't been sent yet");
    await put(tx, id, { status: "draft", revision: row.revision + 1, sentOn: null, answeredOn: null, differs: row.differs });
    await log(tx, actor.studioId, lead.id, actor.userId, `Started ${codeOf({ ...row, revision: row.revision + 1 })}: ${row.name}`);
  });
}
export async function dropOne(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const { row, lead } = await lockOne(tx, actor, id);
    if (row.status !== "draft" || row.revision) fail("What was sent is kept. Start a revision instead.");
    await tx.delete(submittals).where(eq(submittals.id, id));
    await log(tx, actor.studioId, lead.id, actor.userId, `Removed ${codeOf(row)}: ${row.name}`);
  });
}

/** The form and every paper behind it in one file, ready to send. */
export async function pack(actor: Actor, id: string) {
  if (!mayRequest(actor)) fail("Your role can't do that");
  const [row] = isId(id) ? await db.select({ s: submittals, studio: studios }).from(submittals).innerJoin(studios, eq(studios.id, submittals.studioId)).where(and(eq(submittals.id, id), eq(submittals.studioId, actor.studioId))) : [];
  const job = row && (await designJob(actor, row.s.leadId));
  if (!row || !job) fail("Request not found");
  const { s, studio } = row, D = today();
  const [p] = s.productId ? await db.select().from(products).where(eq(products.id, s.productId)) : [];
  const need: Paper[] = p ? papersFor(p) : papersFor({ name: s.name, category: null, trade: "other", spec: s.spec });
  const files = s.productId ? await db.select().from(designFiles).where(and(eq(designFiles.productId, s.productId), eq(designFiles.studioId, actor.studioId), inArray(designFiles.kind, PAPERS), or(isNull(designFiles.expiresOn), gte(designFiles.expiresOn, D)))).orderBy(desc(designFiles.createdAt)) : [];
  // The newest of each name.
  const seen = new Set<string>(), use = files.filter((f) => { const k = `${f.kind}:${f.name.toLowerCase()}`; return !seen.has(k) && !!seen.add(k); }).sort((a, b) => PAPERS.indexOf(a.kind as Paper) - PAPERS.indexOf(b.kind as Paper)).slice(0, 20);
  const joinable = use.filter((f) => ["application/pdf", "image/jpeg", "image/png"].includes(f.contentType));
  const kinds = [...new Set([...need, ...joinable.map((f) => f.kind as Paper)])];
  const form = await formPdf({
    code: codeOf(s), company: studio.name, color: studio.brandColor, address: studio.address, project: job.title, where: [job.building, job.community].filter((x) => x && !job.title.includes(x)).join(", ") || null, date: dayText(s.sentOn ?? D), sentTo: s.sentTo,
    name: s.name, spec: s.spec, maker: s.maker, product: p?.code ?? null, place: s.place, reference: s.reference, differs: s.differs, sample: s.sample, by: actor.name,
    papers: PAPERS.filter((k) => kinds.includes(k)).map((k) => ({ label: DESIGN_KIND_LABEL[k], here: joinable.some((f) => f.kind === k) })),
  });
  const { data, left } = await joinPdf([{ name: "Form", type: "application/pdf", data: form }, ...joinable.map((f) => ({ name: f.name, type: f.contentType, data: f.data }))]);
  return { name: `${codeOf(s)}.pdf`, data, left };
}

/** Asks about requests that have waited too long, and has the ones that came back sent again. */
export async function sweepSubmittals(tx: Tx, studioId: string, days: number) {
  const D = today();
  const rows = await tx.select({ s: submittals, title: leads.title }).from(submittals).innerJoin(leads, eq(leads.id, submittals.leadId)).where(and(eq(submittals.studioId, studioId), ne(leads.stage, "lost"), or(and(eq(submittals.status, "sent"), lt(submittals.sentOn, addDays(D, 1 - days))), eq(submittals.status, "resubmit"))));
  if (!rows.length) return;
  const to = await pick(tx, studioId, DOES.run);
  for (const { s, title } of rows)
    await make(tx, studioId, { key: `mar:${s.id}:${s.revision}:${s.status}`, to, title: (s.status === "sent" ? `Ask ${s.sentTo ?? "the consultant"} about ${codeOf(s)}: ${s.name}` : `Send ${codeOf(s)} again: ${s.name}`).slice(0, 200), note: `${title}. ${s.status === "sent" ? `Sent on ${dayText(s.sentOn)}. It can't be bought before the answer.` : (s.answer ?? "")}`.slice(0, 500), due: D, leadId: s.leadId });
}
