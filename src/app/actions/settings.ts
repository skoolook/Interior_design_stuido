"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { studioSettings, studios } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { formText } from "@/lib/form-values";
import type { FormState } from "./auth";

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
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  await db.update(studios).set(parsed.data).where(eq(studios.id, ctx.studio.id));
  revalidatePath("/", "layout");
  return { ok: "Settings saved" };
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
