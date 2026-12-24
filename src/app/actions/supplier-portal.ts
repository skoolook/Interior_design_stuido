"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { poProgressEnum, rfqQuotes } from "@/db/schema";
import { formDay, formText, readQuote } from "@/lib/form-values";
import * as svc from "@/lib/procurement-service";
import { getSession } from "@/lib/session";
import type { FormState } from "./auth";

/**
 * Actions for suppliers, who have no login. The unguessable token in their link
 * is the only credential, and it opens one quote request or one order.
 */
const tokenOf = (fd: FormData) => z.string().min(20).max(100).parse(fd.get("token"));

async function run(ok: string, path: string, fd: FormData, work: (token: string) => Promise<void>): Promise<FormState> {
  try {
    const token = tokenOf(fd);
    await work(token);
    revalidatePath(`${path}/${token}`);
    revalidatePath("/procurement", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof svc.ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}

export async function submitQuote(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. Your quote has been sent.", "/rfq", fd, (token) => svc.submitQuoteByToken(token, readQuote(fd)));
}

export async function declineQuote(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you for letting us know.", "/rfq", fd, (token) => svc.submitQuoteByToken(token, null));
}

/** Records the first time a supplier opens their link. Studio staff don't count. */
export async function markQuoteViewed(token: string) {
  if (typeof token !== "string" || (await getSession()).userId) return;
  await db
    .update(rfqQuotes)
    .set({ viewedAt: new Date() })
    .where(and(eq(rfqQuotes.token, token), isNull(rfqQuotes.viewedAt)));
}

export async function acknowledgeOrder(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The order is confirmed.", "/po", fd, (token) =>
    svc.acknowledgeByToken(token, {
      name: z.string().trim().min(2, "Enter your name").max(200).parse(fd.get("name")),
      promisedOn: formDay("delivery date").refine((v) => !!v, "Choose a delivery date").parse(fd.get("promisedOn"))!,
    }),
  );
}

export async function reportProgress(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The studio can see your update.", "/po", fd, (token) =>
    svc.progressByToken(token, {
      progress: z.enum(poProgressEnum.enumValues).parse(fd.get("progress")),
      promisedOn: formDay("delivery date").parse(fd.get("promisedOn")),
      note: formText.parse(fd.get("note")),
    }),
  );
}
