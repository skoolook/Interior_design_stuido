"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { leadChannelEnum, leadStageEnum, projectTypeEnum, tradeEnum } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { MOST_ROWS, type BringKind } from "@/lib/bring";
import * as svc from "@/lib/bring-service";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { isDay, plural } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError } from "@/lib/procurement-service";

const words = (max: number) => z.string().trim().min(1).max(max), maybe = (max: number) => words(max).nullable();
const day = z.string().refine(isDay).nullable(), fils = z.number().int().min(0).max(1e11), list = <T extends z.ZodType>(x: T) => z.array(x).max(MOST_ROWS);
const SHAPES = {
  enquiries: list(z.object({ name: words(200), company: maybe(200), phone: maybe(40), email: maybe(200), title: maybe(160), type: z.enum(projectTypeEnum.enumValues), place: maybe(200), areaSqft: z.number().int().min(0).max(2e9).nullable(), budgetAed: z.number().int().min(0).max(2e9).nullable(), stage: z.enum(leadStageEnum.enumValues).exclude(["won"]), owner: maybe(200), channel: z.enum(leadChannelEnum.enumValues), note: maybe(1000), on: day })),
  jobs: list(z.object({ name: words(200), phone: maybe(40), email: maybe(200), title: words(200), type: z.enum(projectTypeEnum.enumValues), place: maybe(200), valueFils: fils.min(100), receivedFils: fils, start: day, finish: day, progress: z.number().int().min(0).max(100).nullable(), done: z.boolean(), owner: maybe(200) })),
  suppliers: list(z.object({ name: words(200), trades: z.array(z.enum(tradeEnum.enumValues)).max(20), contactName: maybe(200), phone: maybe(40), email: maybe(200), address: maybe(300), trn: z.string().regex(/^\d{15}$/).nullable(), paymentTerms: maybe(200), leadTimeDays: z.number().int().min(0).max(365).nullable() })),
};
const WORD = { enquiries: ["enquiry", "enquiries"], jobs: ["job", "jobs"], suppliers: ["supplier", "suppliers"] } as const;

const ADDED = { enquiries: "Enquiries added: {n}.", jobs: "Jobs added: {n}.", suppliers: "Suppliers added: {n}." } as const;

export async function bringIn(kind: BringKind, items: unknown, withVat: boolean): Promise<{ ok?: string; error?: string }> {
  const actor = actorOf(await requireStudio()), speaks = await tongue(), { t, lang } = speaks;
  try {
    const k = z.enum(["enquiries", "jobs", "suppliers"]).parse(kind);
    const r = k === "jobs" ? await svc.bringJobs(actor, SHAPES.jobs.parse(items), withVat === true) : k === "suppliers" ? await svc.bringSuppliers(actor, SHAPES.suppliers.parse(items)) : await svc.bringEnquiries(actor, SHAPES.enquiries.parse(items));
    revalidatePath("/", "layout");
    if (lang === "ar") return { ok: [t(ADDED[k], { n: r.added }), r.known && t("Here already: {n}.", { n: r.known }), r.skipped.length && t("Left out: {n}, for example {a}: {why}.", { n: r.skipped.length, a: r.skipped[0].who, why: t(r.skipped[0].why) })].filter(Boolean).join(" ") };
    return { ok: [`${plural(r.added, WORD[k][0], WORD[k][1])} added.`, r.known ? `${r.known} ${r.known === 1 ? "was" : "were"} here already.` : "", r.skipped.length ? `${r.skipped.length} left out, for example ${r.skipped[0].who}: ${r.skipped[0].why}.` : ""].filter(Boolean).join(" ") };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: readable(speaks, e.message) };
    if (e instanceof z.ZodError) return { error: "Something in this list can't be read. Check the amounts and dates, and choose the file again." };
    throw e;
  }
}
