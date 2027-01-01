"use server";

import { mayStandIn } from "@/lib/authority";
import { today } from "@/lib/procurement";
import { PALETTES } from "@/lib/brand";
import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { photos, studioSettings, studios, users } from "@/db/schema";
import { hashKey } from "@/lib/accounts-data";
import { requirePermission, switchStudio } from "@/lib/auth";
import { deleteStudio } from "@/lib/backup-service";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { sniffType } from "@/lib/files";
import { formText } from "@/lib/form-values";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError } from "@/lib/procurement-service";
import type { FormState } from "./auth";

const code = z.string().trim().min(1).max(20);

const schema = z.object({
  name: z.string().trim().min(2, "Enter the studio name"),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a brand colour"),
  minMarginPct: z.coerce.number().int().min(0).max(90),
  trn: formText.refine((v) => !v || /^\d{15}$/.test(v), "A UAE TRN has 15 digits"),
  address: formText,
  paymentTerms: z.string().trim().min(3, "Enter payment terms"),
});

export async function updateStudio(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_settings");
  if (isDemo(ctx.user.email)) {
    // Visitors may try the ready colours, nothing else is theirs to change.
    const hex = String(formData.get("brandColor"));
    if (hex === ctx.studio.brandColor || !PALETTES.some((p) => p.hex === hex)) return { error: DEMO_LIMIT };
    await db.update(studios).set({ brandColor: hex }).where(eq(studios.id, ctx.studio.id));
    revalidatePath("/", "layout");
    return { ok: "New colour on. In the demo the other settings stay as they are." };
  }
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const file = formData.get("logo");
  let logoUrl: string | null | undefined = formData.get("noLogo") === "1" ? null : undefined;
  if (file instanceof File && file.size) {
    if (file.size > 1024 * 1024) return { error: "The logo can be up to 1 MB" };
    const data = Buffer.from(await file.arrayBuffer());
    const contentType = sniffType(data);
    if (!contentType?.startsWith("image/")) return { error: "Upload the logo as a PNG, JPG or WebP picture" };
    const [row] = await db.insert(photos).values({ studioId: ctx.studio.id, contentType, data }).returning({ id: photos.id });
    logoUrl = `/photo/${row.id}`;
  }
  await db.update(studios).set({ ...parsed.data, ...(logoUrl === undefined ? {} : { logoUrl }) }).where(eq(studios.id, ctx.studio.id));
  const old = ctx.studio.logoUrl?.match(/^\/photo\/([0-9a-f-]{36})$/)?.[1];
  if (old && logoUrl !== undefined) await db.delete(photos).where(and(eq(photos.id, old), eq(photos.studioId, ctx.studio.id), isNull(photos.productId), isNull(photos.materialId)));
  revalidatePath("/", "layout");
  return { ok: "Settings saved" };
}

const accountsSchema = z.object({
  autoApproveBillsAed: z.coerce.number().int().min(0).max(10_000_000),
  codeMaterials: code,
  codeInputVat: code,
  codePayables: code,
  codeBank: code,
  codeCosts: code,
});

export async function saveAccountsSettings(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_settings");
  if (isDemo(ctx.user.email)) return { error: DEMO_LIMIT };
  const parsed = accountsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter an amount of 0 or more, and a code for every account" };
  await db
    .insert(studioSettings)
    .values({ studioId: ctx.studio.id, ...parsed.data })
    .onConflictDoUpdate({ target: studioSettings.studioId, set: parsed.data });
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

/** Makes a new key for accounting software, which replaces the old one, or turns access off. */
export async function setAccountsKey(_: FormState, formData: FormData): Promise<FormState & { key?: string }> {
  const ctx = await requirePermission("manage_settings");
  if (isDemo(ctx.user.email)) return { error: DEMO_LIMIT };
  const off = formData.get("intent") === "off";
  const key = off ? null : `fw_${randomBytes(24).toString("base64url")}`;
  const accountsKeyHash = key && hashKey(key);
  await db
    .insert(studioSettings)
    .values({ studioId: ctx.studio.id, accountsKeyHash })
    .onConflictDoUpdate({ target: studioSettings.studioId, set: { accountsKeyHash } });
  revalidatePath("/settings");
  return key ? { ok: "Copy this key now. It won't be shown again.", key } : { ok: "Access is off. The old key no longer works." };
}

const procurementSchema = z.object({
  poApprovalLimitAed: z.coerce.number().int().min(0).max(100_000_000),
  minQuotes: z.coerce.number().int().min(1).max(10),
});

export async function saveProcurementSettings(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_settings");
  const parsed = procurementSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter an amount of 0 or more, and between 1 and 10 quotes" };
  await db
    .insert(studioSettings)
    .values({ studioId: ctx.studio.id, ...parsed.data })
    .onConflictDoUpdate({ target: studioSettings.studioId, set: parsed.data });
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

const limit = z.preprocess((v) => (v === "" || v == null ? null : v), z.coerce.number().int().min(0).max(1_000_000_000).nullable());
const levelsSchema = z.object({ ownerOrderAed: limit, ownerQuoteAed: limit, standInId: z.preprocess((v) => v || null, z.uuid().nullable()), standInUntil: z.preprocess((v) => v || null, z.iso.date().nullable()) });

/** Above which amounts the owner has to say yes, and who does while the owner is away. */
export async function saveLevels(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_settings");
  const parsed = levelsSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter whole amounts of 0 or more, or leave them empty" };
  const set = parsed.data;
  if (!set.standInId !== !set.standInUntil) return { error: set.standInId ? "Choose the last day" : "Choose who stands in" };
  if (set.standInUntil && set.standInUntil < today()) return { error: "The last day has passed" };
  if (set.standInId && !(await mayStandIn(db, ctx.studio.id, set.standInId))) return { error: "Only a manager who approves orders can stand in" };
  await db.insert(studioSettings).values({ studioId: ctx.studio.id, ...set }).onConflictDoUpdate({ target: studioSettings.studioId, set });
  revalidatePath("/", "layout");
  return { ok: "Saved" };
}

/** Two-step sign-in for everyone who approves, sees money or manages people. */
export async function saveTwoStepRule(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_settings");
  if (isDemo(ctx.user.email)) return { error: DEMO_LIMIT };
  const needTwoStep = formData.get("intent") === "on";
  const [me] = await db.select({ on: users.twoStepAt }).from(users).where(eq(users.id, ctx.user.id));
  if (needTwoStep && !me.on) return { error: "Switch it on for yourself first, under My account" };
  await db.insert(studioSettings).values({ studioId: ctx.studio.id, needTwoStep }).onConflictDoUpdate({ target: studioSettings.studioId, set: { needTwoStep } });
  revalidatePath("/", "layout");
  return { ok: needTwoStep ? "On. They are asked the next time they open a page." : "Off. Everyone decides for themselves." };
}

export async function removeStudio(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await requirePermission("manage_settings");
  if (isDemo(ctx.user.email)) return { error: DEMO_LIMIT };
  let next: string;
  try {
    ({ next } = await deleteStudio(actorOf(ctx), String(formData.get("name") ?? "")));
  } catch (err) {
    if (err instanceof ProcurementError) return { error: err.message };
    throw err;
  }
  await switchStudio(ctx.user.id, next);
  redirect("/dashboard");
}
