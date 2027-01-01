import "server-only";
import { and, asc, desc, eq, ne, notInArray, or, sql, isNull } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { approvals, clients, designFiles, paperAsks, leads, products, quotationLines, quotations, users } from "@/db/schema";
import { ownLeads } from "./lead-data";
import {
  APPROVAL_LABEL, DESIGN_KIND_LABEL, MAX_DESIGN_BYTES, NEEDS_FIRE_CERT, approvalHealth, isDesignFile, usualApprovals, type ApprovalStatus, type DesignKind, type Doc, type Place, type Stage,
} from "./approvals";
import { sniffType } from "./files";
import { SALES_DESK } from "./leads";
import { isId, today } from "./procurement";
import { fail, need, type Actor, type Tx } from "./procurement-service";
import { can } from "./roles";
import { roomFor } from "./storage";
import { log, notify, ownLead } from "./studio-service";

/** Approvals and design files of a job. Each function checks the caller's role and studio. */

const MAX_FILES = 200;
/** Files sit in the database, so one studio can't fill it for the others. */

const mine = (actor: Actor) => (can(actor.role, "view_all_quotes") ? undefined : or(ownLeads(actor), actor.role === "surveyor" ? eq(leads.stage, "won") : undefined));
/** Site staff read the files of running jobs. Everyone else who sees the job can change them. */
export const canFile = (actor: Pick<Actor, "role">) => SALES_DESK.includes(actor.role) || can(actor.role, "price_quotes") || actor.role === "designer" || actor.role === "project_manager";

/** Inside a transaction, hand over `tx`: asking for a second connection there can leave everybody waiting for each other. */
export async function designJob(actor: Actor, leadId: string, tx: Tx | typeof db = db) {
  if (!isId(leadId) || actor.role === "partner") return null;
  const [row] = await tx
    .select({ id: leads.id, title: leads.title, projectType: leads.projectType, stage: leads.stage, community: leads.community, building: leads.building, client: clients.name })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId), mine(actor)));
  return row ?? null;
}
async function lockJob(tx: Tx, actor: Actor, leadId: string) {
  if (!canFile(actor)) fail("Your role can't do that");
  const [lead] = await tx.select().from(leads).where(and(eq(leads.id, leadId), eq(leads.studioId, actor.studioId))).for("no key update");
  if (!lead || (!can(actor.role, "view_all_quotes") && !ownLead(actor, lead))) fail("Job not found");
  return lead;
}
const rowsOf = (leadId: string) =>
  db.select({ approval: approvals, assignee: users.name }).from(approvals).leftJoin(users, eq(users.id, approvals.assigneeId)).where(eq(approvals.leadId, leadId)).orderBy(asc(approvals.position), asc(approvals.name));

export async function listApprovals(actor: Actor, leadId: string) {
  if (!(await designJob(actor, leadId))) return [];
  return (await rowsOf(leadId)).map((r) => ({ ...r.approval, assignee: r.assignee }));
}
export type ApprovalRow = Awaited<ReturnType<typeof listApprovals>>[number];

/** Every open job with where its approvals stand, the most urgent first. */
export async function approvalBoard(actor: Actor) {
  if (actor.role === "partner") return [];
  const jobs = await db
    .select({ id: leads.id, title: leads.title, stage: leads.stage, projectType: leads.projectType, client: clients.name })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .where(and(eq(leads.studioId, actor.studioId), ne(leads.stage, "lost"), mine(actor)))
    .orderBy(desc(leads.updatedAt))
    .limit(5_000);
  const ids = jobs.map((j) => j.id);
  if (!ids.length) return [];
  const [rows, files] = await Promise.all([
    db.select({ leadId: approvals.leadId, name: approvals.name, status: approvals.status, stage: approvals.stage, expiresOn: approvals.expiresOn }).from(approvals).where(inArray(approvals.leadId, ids)).orderBy(asc(approvals.position)),
    db.select({ leadId: designFiles.leadId, n: sql<number>`count(*)::int` }).from(designFiles).where(inArray(designFiles.leadId, ids)).groupBy(designFiles.leadId),
  ]);
  const of = Map.groupBy(rows, (r) => r.leadId);
  const count = new Map(files.map((f) => [f.leadId, f.n]));
  const now = today();
  return jobs
    .map((j) => {
      const list = of.get(j.id) ?? [];
      return { ...j, files: count.get(j.id) ?? 0, health: approvalHealth(list, now), next: list.find((r) => r.status === "changes") ?? list.find((r) => r.status === "todo" || r.status === "preparing") ?? list.find((r) => r.status === "submitted") ?? null };
    })
    .sort((a, b) => b.health.expired + b.health.changes - (a.health.expired + a.health.changes) || Number(b.stage === "won") - Number(a.stage === "won") || Number(b.health.total > 0) - Number(a.health.total > 0));
}

/** Adds the usual list. Anything already there by the same name is left alone. */
export async function startApprovals(actor: Actor, leadId: string, place: Place) {
  return db.transaction(async (tx) => {
    const lead = await lockJob(tx, actor, leadId);
    const have = await tx.select({ name: approvals.name, position: approvals.position }).from(approvals).where(eq(approvals.leadId, leadId));
    const from = Math.max(-1, ...have.map((h) => h.position)) + 1;
    const add = usualApprovals(place, lead.projectType).filter((s) => !have.some((h) => h.name === s.name));
    if (!add.length) return 0;
    await tx.insert(approvals).values(add.map((s, n) => ({ ...s, studioId: actor.studioId, leadId, position: from + n })));
    await log(tx, actor.studioId, leadId, actor.userId, `Started the approvals list (${add.length})`);
    return add.length;
  });
}

export type ApprovalInput = { name: string; authority: string; stage: Stage; status: ApprovalStatus; docs: Doc[]; reference: string | null; submittedOn: string | null; approvedOn: string | null; expiresOn: string | null; note: string | null; assigneeId: string | null };
async function lockApproval(tx: Tx, actor: Actor, id: string) {
  const where = and(eq(approvals.id, id), eq(approvals.studioId, actor.studioId));
  const [ref] = await tx.select({ leadId: approvals.leadId }).from(approvals).where(where);
  if (!ref) fail("Approval not found");
  const lead = await lockJob(tx, actor, ref.leadId);
  const [row] = await tx.select().from(approvals).where(where).for("update");
  if (!row) fail("Approval not found");
  return { lead, row };
}
export async function saveApproval(actor: Actor, id: string | null, leadId: string | null, input: ApprovalInput) {
  const now = today();
  const { submittedOn, approvedOn, expiresOn } = input;
  if ((submittedOn && submittedOn > now) || (approvedOn && approvedOn > now)) fail("Submitted and approved dates can't be in the future");
  if (submittedOn && approvedOn && approvedOn < submittedOn) fail("It can't be approved before it was submitted");
  if (expiresOn && approvedOn && expiresOn < approvedOn) fail("It can't expire before it was approved");
  await db.transaction(async (tx) => {
    const found = id ? await lockApproval(tx, actor, id) : null;
    const lead = found?.lead ?? (await lockJob(tx, actor, leadId!));
    if (input.assigneeId) {
      const [member] = await tx.execute<{ ok: number }>(sql`select 1 as ok from memberships where user_id = ${input.assigneeId} and studio_id = ${actor.studioId} and role <> 'partner'`);
      if (!member) fail("Choose someone in your team");
    }
    // The dates people forget: moving a card fills them in.
    const values = { ...input, submittedOn: submittedOn ?? (input.status === "submitted" ? now : null), approvedOn: approvedOn ?? (input.status === "approved" ? now : null), updatedAt: new Date() };
    if (!found) {
      const [{ last }] = await tx.select({ last: sql<number | null>`max(${approvals.position})` }).from(approvals).where(eq(approvals.leadId, lead.id));
      await tx.insert(approvals).values({ ...values, studioId: actor.studioId, leadId: lead.id, position: (last ?? -1) + 1 });
      return;
    }
    await tx.update(approvals).set(values).where(eq(approvals.id, found.row.id));
    const href = `/design/${lead.id}`;
    if (found.row.status !== input.status) {
      const text = `${input.name}: ${APPROVAL_LABEL[input.status].toLowerCase()}`;
      await log(tx, actor.studioId, lead.id, actor.userId, text);
      if (["approved", "changes"].includes(input.status)) await notify(tx, actor.studioId, [lead.ownerId, input.assigneeId], actor.userId, { title: text, detail: lead.title, href });
    }
    if (input.assigneeId && input.assigneeId !== found.row.assigneeId) await notify(tx, actor.studioId, [input.assigneeId], actor.userId, { title: `Approval for you: ${input.name}`, detail: lead.title, href });
  });
}
export async function deleteApproval(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const { row, lead } = await lockApproval(tx, actor, id);
    if (row.status === "approved") fail("An approved permit is kept. Mark it as not needed instead.");
    await tx.delete(approvals).where(eq(approvals.id, id));
    await log(tx, actor.studioId, lead.id, actor.userId, `Removed "${row.name}" from the approvals`);
  });
}

// Files -----------------------------------------------------------------------------

export async function addDesignFile(actor: Actor, target: { leadId: string; approvalId?: string | null } | { productId: string }, input: { kind: DesignKind; name: string; data: Buffer; expiresOn?: string | null }) {
  const { kind, name, data } = input;
  if (data.length === 0) fail("Choose a file");
  if (data.length > MAX_DESIGN_BYTES) fail("Files can be up to 25 MB");
  // Trust the content: only PDFs and pictures are ever shown in the browser, the rest is downloaded.
  const shown = sniffType(data);
  if (!shown && !isDesignFile(name, data)) fail("Upload a 3D model (GLB, OBJ, STL, SKP, STEP, IFC, FBX, 3DS, RVT), a drawing (DWG, DXF, PDF), a picture, or a ZIP, Word or Excel file");
  return db.transaction(async (tx) => {
    let approvalId: string | null = null;
    if ("leadId" in target) {
      await lockJob(tx, actor, target.leadId);
      if (target.approvalId) {
        const [a] = await tx.select({ id: approvals.id }).from(approvals).where(and(eq(approvals.id, target.approvalId), eq(approvals.leadId, target.leadId)));
        if (!a) fail("Approval not found");
        approvalId = a.id;
      }
    } else {
      need(actor, "manage_catalogue");
      const [p] = await tx.select({ id: products.id }).from(products).where(and(eq(products.id, target.productId), eq(products.studioId, actor.studioId))).for("update");
      if (!p) fail("Product not found");
    }
    const owner = "leadId" in target ? eq(designFiles.leadId, target.leadId) : eq(designFiles.productId, target.productId);
    const [{ n, last }] = await tx.select({ n: sql<number>`count(*)::int`, last: sql<number>`coalesce(max(${designFiles.revision}) filter (where lower(${designFiles.name}) = lower(${name})), 0)::int` }).from(designFiles).where(owner);
    if (n >= MAX_FILES) fail(`This already holds ${MAX_FILES} files. Remove one first.`);
    await roomFor(tx, actor.studioId, data.length);
    const [row] = await tx
      .insert(designFiles)
      .values({ ...("leadId" in target ? { leadId: target.leadId } : { productId: target.productId }), studioId: actor.studioId, approvalId, kind, name, revision: last + 1, contentType: shown ?? "application/octet-stream", size: data.length, data, uploadedById: actor.userId, expiresOn: input.expiresOn ?? null })
      .returning({ id: designFiles.id });
    // Nobody needs to send what is here already.
    if ("productId" in target) await tx.delete(paperAsks).where(and(eq(paperAsks.productId, target.productId), eq(paperAsks.kind, kind)));
    if ("leadId" in target) await log(tx, actor.studioId, target.leadId, actor.userId, `Added ${kind === "model" ? "3D model" : DESIGN_KIND_LABEL[kind].toLowerCase()} "${name}"${last ? `, revision ${last + 1}` : ""}`);
    return row.id;
  });
}

const FILE = { id: designFiles.id, leadId: designFiles.leadId, productId: designFiles.productId, approvalId: designFiles.approvalId, kind: designFiles.kind, name: designFiles.name, revision: designFiles.revision, contentType: designFiles.contentType, size: designFiles.size, expiresOn: designFiles.expiresOn, supplierId: designFiles.supplierId, createdAt: designFiles.createdAt, uploadedById: designFiles.uploadedById, by: users.name };
const filesWhere = (where: ReturnType<typeof eq>) => db.select(FILE).from(designFiles).leftJoin(users, eq(users.id, designFiles.uploadedById)).where(where).orderBy(desc(designFiles.createdAt)).limit(MAX_FILES);
export async function jobFiles(actor: Actor, leadId: string) {
  return (await designJob(actor, leadId)) ? filesWhere(eq(designFiles.leadId, leadId)) : [];
}
export type DesignFile = Awaited<ReturnType<typeof filesWhere>>[number];
/** What a supplier sent has their name on it, so only people who may know the suppliers see it. */
export const productFiles = (studioId: string, productId: string, all = true) => filesWhere(and(eq(designFiles.productId, productId), eq(designFiles.studioId, studioId), all ? undefined : isNull(designFiles.supplierId))!);

/** One file, if this person may see the job or product it belongs to. */
export async function getDesignFile(actor: Actor, id: string) {
  if (!isId(id) || actor.role === "partner") return null;
  const [row] = await db.select(FILE).from(designFiles).leftJoin(users, eq(users.id, designFiles.uploadedById)).where(and(eq(designFiles.id, id), eq(designFiles.studioId, actor.studioId)));
  if (!row || (row.leadId ? !(await designJob(actor, row.leadId)) : !can(actor.role, row.supplierId ? "view_procurement" : "view_catalogue"))) return null;
  return row;
}
export const fileData = async (id: string) => (await db.select({ data: designFiles.data }).from(designFiles).where(eq(designFiles.id, id)))[0]?.data ?? null;

export async function deleteDesignFile(actor: Actor, id: string) {
  await db.transaction(async (tx) => {
    const where = and(eq(designFiles.id, id), eq(designFiles.studioId, actor.studioId));
    const [ref] = await tx.select({ leadId: designFiles.leadId, name: designFiles.name, by: designFiles.uploadedById, approvalId: designFiles.approvalId }).from(designFiles).where(where);
    if (!ref) fail("File not found");
    if (ref.leadId) await lockJob(tx, actor, ref.leadId);
    else need(actor, "manage_catalogue");
    // Evidence for an approval: only who added it, or a manager.
    if (ref.approvalId && ref.by !== actor.userId) need(actor, "approve_spend");
    await tx.delete(designFiles).where(where);
    if (ref.leadId) await log(tx, actor.studioId, ref.leadId, actor.userId, `Removed the file "${ref.name}"`);
  });
}

/** Products on the job's newest quotation that are usually asked for a fire certificate, and whether one is on file. */
export async function certificatesNeeded(studioId: string, leadId: string) {
  const [q] = await db.select({ id: quotations.id }).from(quotations).where(and(eq(quotations.leadId, leadId), eq(quotations.studioId, studioId), notInArray(quotations.status, ["superseded", "declined"]))).orderBy(desc(quotations.version), desc(quotations.createdAt)).limit(1);
  if (!q) return [];
  return db
    .selectDistinct({
      id: products.id, name: products.name, category: products.category,
      fileId: sql<string | null>`(select f.id from design_files f where f.product_id = ${products.id} and f.kind = 'fire_certificate' order by f.created_at desc limit 1)`,
    })
    .from(quotationLines)
    .innerJoin(products, eq(products.id, quotationLines.productId))
    .where(and(eq(quotationLines.quotationId, q.id), inArray(products.category, NEEDS_FIRE_CERT)))
    .orderBy(asc(products.category), asc(products.name));
}
