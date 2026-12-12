"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { studios } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import type { FormState } from "./auth";

const schema = z.object({
  name: z.string().trim().min(2, "Enter the studio name"),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Pick a brand colour"),
  minMarginPct: z.coerce.number().int().min(0).max(90),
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
