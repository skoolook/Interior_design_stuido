"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  activities,
  activityTypeEnum,
  clients,
  leadChannelEnum,
  leadStageEnum,
  leads,
  memberships,
  partnerProfiles,
  projectTypeEnum,
  scopeEnum,
  studioSettings,
} from "@/db/schema";
import { requirePermission, requireStudio } from "@/lib/auth";
import * as auto from "@/lib/automation-service";
import { hasOpenOrders } from "@/lib/procurement-service";
import { getLeadForUser, pickAssignee } from "@/lib/lead-data";
import { CONTACT_ACTIVITIES, SALES_DESK, SELLING_ROLES, STAGE_LABEL, canAssign, canEditLead, scoreLead } from "@/lib/leads";
import { SEGMENT_KEYS } from "@/lib/segments";
import type { FormState } from "./auth";

const optionalText = z
  .string()
  .trim()
  .transform((v) => v || null)
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const optionalInt = z
  .union([z.literal(""), z.coerce.number().int().min(0)])
  .nullable()
  .optional()
  .transform((v) => (v === "" || v == null ? null : v));

const leadSchema = z
  .object({
    clientName: z.string().trim().min(2, "Enter the client's name"),
    phone: optionalText,
    email: z
      .union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email or leave it blank")])
      .optional()
      .transform((v) => v || null),
    company: optionalText,
    title: optionalText,
    projectType: z.enum(projectTypeEnum.enumValues),
    segment: z.enum(SEGMENT_KEYS).nullable().catch(null),
    scope: z.enum(scopeEnum.enumValues),
    channel: z.enum(leadChannelEnum.enumValues),
    partnerUserId: optionalText,
    community: optionalText,
    building: optionalText,
    areaSqft: optionalInt,
    budgetMinAed: optionalInt,
    budgetMaxAed: optionalInt,
    timelineWeeks: optionalInt,
    notes: optionalText,
    assignTo: optionalText,
  })
  .refine((d) => d.phone || d.email, { message: "Add a phone number or an email", path: ["phone"] })
  .refine((d) => d.budgetMinAed == null || d.budgetMaxAed == null || d.budgetMinAed <= d.budgetMaxAed, {
    message: "Budget from can't be more than budget to",
    path: ["budgetMinAed"],
  });

function defaultTitle(d: { clientName: string; projectType: string; community: string | null }) {
  const type = d.projectType.replace("_and_", " & ").replace("_", " ");
  return `${d.clientName} – ${type}${d.community ? `, ${d.community}` : ""}`;
}

export async function createLead(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  const isPartner = ctx.role === "partner";
  if (!isPartner && !SALES_DESK.includes(ctx.role)) return { error: "Your role can't add leads" };

  const parsed = leadSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const d = parsed.data;

  // Partners always refer their own leads; staff may tag a partner.
  let partnerUserId: string | null = isPartner ? ctx.user.id : d.partnerUserId;
  if (partnerUserId && !isPartner) {
    const [m] = await db
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(eq(memberships.studioId, ctx.studio.id), eq(memberships.userId, partnerUserId), eq(memberships.role, "partner")),
      );
    if (!m) partnerUserId = null;
  }
  const source = partnerUserId ? "partner" : "self";
  const channel = isPartner ? "referral" : d.channel;

  const { score } = scoreLead({
    budgetMaxAed: d.budgetMaxAed,
    areaSqft: d.areaSqft,
    projectType: d.projectType,
    scope: d.scope,
    source,
    channel,
    timelineWeeks: d.timelineWeeks,
    hasPhone: !!d.phone,
    hasEmail: !!d.email,
  });

  const leadId = await db.transaction(async (tx) => {
    let ownerId: string | null = null;
    if (!isPartner && d.assignTo === "me" && SELLING_ROLES.includes(ctx.role)) ownerId = ctx.user.id;
    else if (!isPartner && d.assignTo && d.assignTo !== "auto" && canAssign(ctx.role)) {
      const [m] = await tx
        .select({ userId: memberships.userId })
        .from(memberships)
        .where(and(eq(memberships.studioId, ctx.studio.id), eq(memberships.userId, d.assignTo), inArray(memberships.role, SELLING_ROLES)));
      ownerId = m?.userId ?? null;
    }
    if (!ownerId) ownerId = await pickAssignee(tx, ctx.studio.id);

    const [client] = await tx
      .insert(clients)
      .values({ studioId: ctx.studio.id, name: d.clientName, phone: d.phone, email: d.email, company: d.company })
      .returning({ id: clients.id });

    const now = new Date();
    const [lead] = await tx
      .insert(leads)
      .values({
        studioId: ctx.studio.id,
        clientId: client.id,
        title: d.title ?? defaultTitle(d),
        source,
        channel,
        partnerUserId,
        projectType: d.projectType,
        segment: d.segment ?? null,
        scope: d.scope,
        community: d.community,
        building: d.building,
        areaSqft: d.areaSqft,
        budgetMinAed: d.budgetMinAed,
        budgetMaxAed: d.budgetMaxAed,
        timelineWeeks: d.timelineWeeks,
        notes: d.notes,
        score,
        ownerId,
        assignedAt: ownerId ? now : null,
        createdById: ctx.user.id,
      })
      .returning({ id: leads.id });

    await tx.insert(activities).values({
      studioId: ctx.studio.id,
      leadId: lead.id,
      userId: ctx.user.id,
      type: "system",
      body: isPartner ? "Lead referred by partner" : `Lead created (${source === "partner" ? "partner referral" : "self-generated"})`,
      partnerVisible: true,
    });
    return lead.id;
  });

  revalidatePath("/leads");
  redirect(isPartner ? "/referrals?sent=1" : `/leads/${leadId}`);
}

const activitySchema = z.object({
  leadId: z.string().uuid(),
  type: z.enum(activityTypeEnum.enumValues).refine((t) => !["stage_change", "assignment", "system"].includes(t)),
  body: z.string().trim().min(1, "Write something first").max(5000),
});

export async function addActivity(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  const parsed = activitySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const lead = await getLeadForUser(ctx, parsed.data.leadId);
  if (!lead || !canEditLead(ctx.role, ctx.user.id, lead)) return { error: "You can't update this lead" };

  const isContact = (CONTACT_ACTIVITIES as readonly string[]).includes(parsed.data.type);
  await db.transaction(async (tx) => {
    await tx.insert(activities).values({
      studioId: ctx.studio.id,
      leadId: lead.id,
      userId: ctx.user.id,
      type: parsed.data.type,
      body: parsed.data.body,
    });
    await tx
      .update(leads)
      .set({ updatedAt: new Date(), ...(isContact && !lead.firstContactAt ? { firstContactAt: new Date() } : {}) })
      .where(eq(leads.id, lead.id));
    if (isContact) await auto.onContact(tx, lead, ctx.user.id);
  });
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

const stageSchema = z.object({
  leadId: z.string().uuid(),
  stage: z.enum(leadStageEnum.enumValues),
  wonValueAed: z.union([z.literal(""), z.coerce.number().int().positive()]).optional(),
  lostReason: z.string().trim().optional(),
  lostCompetitor: z.string().trim().optional(),
  lostCompetitorPriceAed: z.union([z.literal(""), z.coerce.number().int().positive()]).optional(),
});

export async function changeStage(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  const parsed = stageSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the values and try again" };
  const d = parsed.data;
  const lead = await getLeadForUser(ctx, d.leadId);
  if (!lead || !canEditLead(ctx.role, ctx.user.id, lead)) return { error: "You can't update this lead" };
  if (lead.stage === d.stage) return { ok: "No change" };

  const wonValue = d.wonValueAed === "" || d.wonValueAed == null ? null : d.wonValueAed;
  if (d.stage === "won" && !wonValue) return { error: "Enter the contract value to mark the lead as won" };
  if (d.stage === "lost" && !d.lostReason) return { error: "Choose why the lead was lost" };
  if (d.stage === "lost" && d.lostReason === "Chose a competitor" && !d.lostCompetitor)
    return { error: "Name the competitor the client chose" };

  if (lead.stage === "won" && (await hasOpenOrders(lead.id)))
    return { error: "This job has open purchase orders. Cancel or close them in Procurement first." };

  const closing = d.stage === "won" || d.stage === "lost";
  await db.transaction(async (tx) => {
    await tx
      .update(leads)
      .set({
        stage: d.stage,
        stageAt: new Date(),
        updatedAt: new Date(),
        closedAt: closing ? new Date() : null,
        wonValueAed: d.stage === "won" ? wonValue : lead.wonValueAed,
        lostReason: d.stage === "lost" ? d.lostReason : null,
        lostCompetitor: d.stage === "lost" ? d.lostCompetitor || null : null,
        lostCompetitorPriceAed:
          d.stage === "lost" && d.lostCompetitorPriceAed !== "" ? (d.lostCompetitorPriceAed ?? null) : null,
        // Moving past "new" means the client has been reached.
        ...(d.stage !== "new" && !lead.firstContactAt ? { firstContactAt: new Date() } : {}),
      })
      .where(eq(leads.id, lead.id));
    let body = `${STAGE_LABEL[lead.stage]} → ${STAGE_LABEL[d.stage]}`;
    if (d.stage === "won") body += ` · contract AED ${wonValue!.toLocaleString("en-US")}`;
    if (d.stage === "lost") {
      body += ` · ${d.lostReason}`;
      if (d.lostCompetitor) body += ` (${d.lostCompetitor}`;
      if (d.lostCompetitor && d.lostCompetitorPriceAed)
        body += `, AED ${Number(d.lostCompetitorPriceAed).toLocaleString("en-US")}`;
      if (d.lostCompetitor) body += ")";
    }
    await tx.insert(activities).values({
      studioId: ctx.studio.id,
      leadId: lead.id,
      userId: ctx.user.id,
      type: "stage_change",
      body,
    });
    await auto.onStage(tx, { ...lead, lostReason: d.lostReason ?? null }, d.stage);
    if (d.stage === "won") await auto.onWon(tx, lead, { netFils: wonValue! * 100, vatPct: ctx.studio.trn ? 5 : 0, terms: ctx.studio.paymentTerms, extra: null });
    // Partners see progress, not internal reasons or prices.
    if (lead.partnerUserId) {
      await tx.insert(activities).values({
        studioId: ctx.studio.id,
        leadId: lead.id,
        userId: ctx.user.id,
        type: "system",
        body: `Status updated: ${STAGE_LABEL[d.stage]}`,
        partnerVisible: true,
      });
    }
  });
  revalidatePath("/", "layout");
  return { ok: `Moved to ${STAGE_LABEL[d.stage]}` };
}

export async function assignLead(formData: FormData) {
  const ctx = await requireStudio();
  if (!canAssign(ctx.role)) return;
  const lead = await getLeadForUser(ctx, String(formData.get("leadId")));
  const ownerId = String(formData.get("ownerId"));
  if (!lead || lead.ownerId === ownerId) return;
  const [m] = await db
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.studioId, ctx.studio.id), eq(memberships.userId, ownerId)));
  if (!m || !SELLING_ROLES.includes(m.role)) return;
  await db.transaction(async (tx) => {
    await tx.update(leads).set({ ownerId, assignedAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, lead.id));
    await tx.insert(activities).values({
      studioId: ctx.studio.id,
      leadId: lead.id,
      userId: ctx.user.id,
      type: "assignment",
      body: "Lead reassigned",
    });
  });
  revalidatePath(`/leads/${lead.id}`);
  revalidatePath("/leads");
  revalidatePath("/dashboard");
}

const partnerSchema = z.object({
  userId: z.string().uuid(),
  company: optionalText,
  commissionType: z.enum(["percent", "fixed"]),
  commissionValue: z.coerce.number().int().min(0).max(10_000_000),
});

export async function savePartnerProfile(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_team");
  const parsed = partnerSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Check the commission values" };
  const d = parsed.data;
  if (d.commissionType === "percent" && d.commissionValue > 50) return { error: "Commission over 50% looks wrong" };
  const [m] = await db
    .select({ id: memberships.id })
    .from(memberships)
    .where(and(eq(memberships.studioId, ctx.studio.id), eq(memberships.userId, d.userId), eq(memberships.role, "partner")));
  if (!m) return { error: "That person isn't a partner in this studio" };
  await db
    .insert(partnerProfiles)
    .values({ studioId: ctx.studio.id, ...d })
    .onConflictDoUpdate({
      target: [partnerProfiles.studioId, partnerProfiles.userId],
      set: { company: d.company, commissionType: d.commissionType, commissionValue: d.commissionValue },
    });
  revalidatePath("/partners");
  return { ok: "Saved" };
}

export async function saveSpeedToLead(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_settings");
  const minutes = z.coerce.number().int().min(1).max(1440).safeParse(formData.get("speedToLeadMinutes"));
  if (!minutes.success) return { error: "Enter minutes between 1 and 1440" };
  await db
    .insert(studioSettings)
    .values({ studioId: ctx.studio.id, speedToLeadMinutes: minutes.data })
    .onConflictDoUpdate({ target: studioSettings.studioId, set: { speedToLeadMinutes: minutes.data } });
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

export async function setSegment(_: FormState, fd: FormData): Promise<FormState> {
  const ctx = await requireStudio();
  const id = z.string().uuid().safeParse(fd.get("leadId"));
  const lead = id.success && ctx.role !== "partner" ? await getLeadForUser(ctx, id.data) : null;
  if (!lead || !canEditLead(ctx.role, ctx.user.id, lead)) return { error: "You can't change this lead" };
  const segment = z.enum(SEGMENT_KEYS).nullable().safeParse(fd.get("segment") || null);
  if (!segment.success) return { error: "Choose a kind of customer" };
  await db.update(leads).set({ segment: segment.data, updatedAt: new Date() }).where(eq(leads.id, lead.id));
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}
