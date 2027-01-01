import "server-only";
import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { approvals, clients, leads, memberships, milestones, quotationLines, quotations, safetyPacks, safetyPapers, studios, users } from "@/db/schema";
import { isId, today } from "./procurement";
import { fail, need, newToken, record, type Actor, type Tx } from "./procurement-service";
import { SAFETY_DOC, WORKS, WORK_KEYS, draftPaper, isWork, paperProblem, peopleProblem, worksFor, type Paper, type SitePeople, type WorkKey } from "./safety";
import { jobFor } from "./site-service";

/** Who runs the site and from which day, to fill the first draft. */
async function startOf(tx: Tx, studioId: string, leadId: string) {
  const [[pm], [step]] = await Promise.all([
    tx.select({ name: users.name }).from(memberships).innerJoin(users, eq(users.id, memberships.userId)).where(and(eq(memberships.studioId, studioId), eq(memberships.role, "project_manager"))).orderBy(asc(users.createdAt)).limit(1),
    tx.select({ on: sql<string | null>`min(${milestones.startOn})` }).from(milestones).where(eq(milestones.leadId, leadId)),
  ]);
  const D = today();
  return { person: pm?.name ?? "", by: step?.on && step.on > D ? step.on : D };
}
/** Drafts for every trade in the accepted quotation. */
export async function startSafety(actor: Actor, leadId: string) {
  need(actor, "manage_procurement");
  return db.transaction(async (tx) => {
    const lead = await jobFor(tx, actor, leadId);
    const [have] = await tx.select({ id: safetyPacks.id }).from(safetyPacks).where(eq(safetyPacks.leadId, lead.id));
    if (have) fail("This job has its safety papers already");
    const trades = await tx.selectDistinct({ t: quotationLines.trade }).from(quotationLines).innerJoin(quotations, eq(quotations.id, quotationLines.quotationId)).where(and(eq(quotations.leadId, lead.id), eq(quotations.status, "accepted")));
    const { person, by } = await startOf(tx, actor.studioId, lead.id);
    const [pack] = await tx.insert(safetyPacks).values({ studioId: actor.studioId, leadId: lead.id, token: newToken(), people: { lead: person || null, leadPhone: null, firstAider: null, assembly: null, hospital: null } }).returning();
    const works = worksFor(trades.map((x) => x.t));
    await tx.insert(safetyPapers).values(works.map((work) => ({ studioId: actor.studioId, packId: pack.id, work, body: draftPaper(work, person, by) })));
    await record(tx, actor, { leadId: lead.id }, `Drafted ${works.length} safety papers`);
    return works.length;
  });
}
async function lockPack(tx: Tx, actor: Actor, packId: string) {
  const mine = and(eq(safetyPacks.id, packId), eq(safetyPacks.studioId, actor.studioId));
  const [ref] = isId(packId) ? await tx.select({ leadId: safetyPacks.leadId }).from(safetyPacks).where(mine) : [];
  if (!ref) fail("Safety papers not found");
  const lead = await jobFor(tx, actor, ref.leadId);
  const [pack] = await tx.select().from(safetyPacks).where(mine).for("update");
  if (!pack) fail("Safety papers not found");
  return { lead, pack };
}
async function lockPaper(tx: Tx, actor: Actor, id: string, rev?: number) {
  const mine = and(eq(safetyPapers.id, id), eq(safetyPapers.studioId, actor.studioId));
  const [ref] = isId(id) ? await tx.select({ packId: safetyPapers.packId }).from(safetyPapers).where(mine) : [];
  if (!ref) fail("Safety paper not found");
  const { lead, pack } = await lockPack(tx, actor, ref.packId);
  const [paper] = await tx.select().from(safetyPapers).where(mine).for("update");
  if (!paper) fail("Safety paper not found");
  if (rev !== undefined && paper.rev !== rev) fail("Someone changed this paper since you opened it. Reload the page and read it again.");
  return { lead, pack, paper };
}
/** The paper the building asks for is ready only while everything is approved. */
async function tickDoc(tx: Tx, packId: string, leadId: string) {
  const rows = await tx.select({ at: safetyPapers.approvedAt }).from(safetyPapers).where(eq(safetyPapers.packId, packId));
  const done = rows.length > 0 && rows.every((r) => r.at);
  for (const a of await tx.select().from(approvals).where(and(eq(approvals.leadId, leadId), inArray(approvals.status, ["todo", "preparing", "changes"]))).for("update"))
    if (a.docs.some((d) => d.name === SAFETY_DOC && d.done !== done)) await tx.update(approvals).set({ docs: a.docs.map((d) => (d.name === SAFETY_DOC ? { ...d, done } : d)), updatedAt: new Date() }).where(eq(approvals.id, a.id));
}

export async function saveSitePeople(actor: Actor, packId: string, people: SitePeople) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { pack } = await lockPack(tx, actor, packId);
    const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(safetyPapers).where(and(eq(safetyPapers.packId, pack.id), isNotNull(safetyPapers.approvedAt)));
    const problem = n ? peopleProblem(people) : null;
    if (problem) fail(`${problem}. Approved papers show it.`);
    await tx.update(safetyPacks).set({ people }).where(eq(safetyPacks.id, pack.id));
  });
}
export async function savePaper(actor: Actor, id: string, rev: number, body: Paper) {
  need(actor, "manage_procurement");
  if (body.hazards.length > 30 || body.steps.length > 60) fail("That is too long for one paper");
  await db.transaction(async (tx) => {
    const { lead, pack, paper } = await lockPaper(tx, actor, id, rev);
    await tx.update(safetyPapers).set({ body, rev: paper.rev + 1, approvedAt: null, approvedBy: null }).where(eq(safetyPapers.id, id));
    if (paper.approvedAt) {
      await record(tx, actor, { leadId: lead.id }, `Changed the safety paper for ${WORKS[paper.work].name.toLowerCase()}. It needs a new approval.`);
      await tickDoc(tx, pack.id, lead.id);
    }
  });
}
export async function approvePaper(actor: Actor, id: string, rev: number, checked: boolean) {
  need(actor, "manage_procurement");
  if (!checked) fail("Confirm that you checked it against the site");
  await db.transaction(async (tx) => {
    const { lead, pack, paper } = await lockPaper(tx, actor, id, rev);
    if (paper.approvedAt) fail("This paper is approved already");
    const problem = paperProblem(paper.body) ?? peopleProblem(pack.people);
    if (problem) fail(problem);
    await tx.update(safetyPapers).set({ approvedAt: new Date(), approvedBy: actor.name }).where(eq(safetyPapers.id, id));
    await record(tx, actor, { leadId: lead.id }, `Approved the safety paper for ${WORKS[paper.work].name.toLowerCase()}`);
    await tickDoc(tx, pack.id, lead.id);
  });
}
export async function addPaper(actor: Actor, packId: string, work: WorkKey) {
  need(actor, "manage_procurement");
  if (!isWork(work)) fail("Choose the work");
  await db.transaction(async (tx) => {
    const { lead, pack } = await lockPack(tx, actor, packId);
    const { person, by } = await startOf(tx, actor.studioId, lead.id);
    const made = await tx.insert(safetyPapers).values({ studioId: actor.studioId, packId: pack.id, work, body: draftPaper(work, pack.people.lead ?? person, by) }).onConflictDoNothing().returning({ id: safetyPapers.id });
    if (!made.length) fail("There is a paper for this work already");
    await tickDoc(tx, pack.id, lead.id);
  });
}
export async function removePaper(actor: Actor, id: string) {
  need(actor, "manage_procurement");
  await db.transaction(async (tx) => {
    const { lead, pack, paper } = await lockPaper(tx, actor, id);
    if (paper.approvedAt || paper.briefings.length) fail("Papers that were approved or explained to the crew are kept");
    await tx.delete(safetyPapers).where(eq(safetyPapers.id, id));
    await tickDoc(tx, pack.id, lead.id);
  });
}
/** Who had the paper explained to them before starting. */
export async function brief(actor: Actor, id: string, rev: number, input: { on: string; names: string[] }) {
  need(actor, "receive_goods");
  if (input.on > today()) fail("The day can't be in the future");
  if (!input.names.length) fail("Write the names, one on each line");
  if (input.names.length > 100 || input.names.some((n) => n.length > 100)) fail("That list is too long");
  await db.transaction(async (tx) => {
    const { lead, paper } = await lockPaper(tx, actor, id, rev);
    if (!paper.approvedAt) fail("Approve the paper first, then explain it to the crew");
    if (input.on < today(paper.approvedAt)) fail("That is before the paper was approved");
    if (paper.briefings.length >= 200) fail("This paper has too many entries");
    const names = [...new Set(input.names)];
    if (paper.briefings.some((b) => b.rev === rev && b.on === input.on && b.names.join() === names.join())) return;
    await tx.update(safetyPapers).set({ briefings: [...paper.briefings, { on: input.on, by: actor.name, names, rev }] }).where(eq(safetyPapers.id, id));
    await record(tx, actor, { leadId: lead.id }, `Explained the safety paper for ${WORKS[paper.work].name.toLowerCase()} to ${names.length} on site`);
  });
}
const inOrder = <T extends { work: WorkKey }>(rows: T[]) => rows.sort((a, b) => WORK_KEYS.indexOf(a.work) - WORK_KEYS.indexOf(b.work));
/** For a job the caller has already been allowed to see. */
export async function safetyOf(studioId: string, leadId: string) {
  const [pack] = await db.select().from(safetyPacks).where(and(eq(safetyPacks.leadId, leadId), eq(safetyPacks.studioId, studioId)));
  return pack ? { pack, papers: inOrder(await db.select().from(safetyPapers).where(eq(safetyPapers.packId, pack.id))) } : null;
}
export const jobsWithSafety = async (studioId: string) => new Set((await db.select({ id: safetyPacks.leadId }).from(safetyPacks).where(eq(safetyPacks.studioId, studioId))).map((r) => r.id));
/** What the building opens: approved papers only, without the names of the crew. */
export async function safetyByToken(token: string) {
  const [row] = await db.select({ pack: safetyPacks, lead: { title: leads.title, building: leads.building, community: leads.community }, client: { name: clients.name }, studio: studios })
    .from(safetyPacks).innerJoin(leads, eq(leads.id, safetyPacks.leadId)).innerJoin(clients, eq(clients.id, leads.clientId)).innerJoin(studios, eq(studios.id, safetyPacks.studioId)).where(eq(safetyPacks.token, token));
  if (!row) return null;
  const papers = await db.select({ work: safetyPapers.work, body: safetyPapers.body, rev: safetyPapers.rev, approvedAt: safetyPapers.approvedAt, approvedBy: safetyPapers.approvedBy }).from(safetyPapers).where(and(eq(safetyPapers.packId, row.pack.id), isNotNull(safetyPapers.approvedAt)));
  return { ...row, papers: inOrder(papers) };
}
