"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { studioSettings, studios } from "@/db/schema";
import { hashKey } from "@/lib/accounts-data";
import { requirePermission } from "@/lib/auth";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { formText } from "@/lib/form-values";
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
  if (isDemo(ctx.user.email)) return { error: DEMO_LIMIT };
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.update(studios).set(parsed.data).where(eq(studios.id, ctx.studio.id));
  revalidatePath("/", "layout");
  return { ok: "Settings saved" };
}

const accountsSchema = z.object({
  autoApproveBillsAed: z.coerce.number().int().min(0).max(10_000_000),
  codeMaterials: code,
  codeInputVat: code,
  codePayables: code,
  codeBank: code,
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
