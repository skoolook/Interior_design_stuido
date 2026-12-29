"use server";

import { momentOf } from "@/lib/assistant";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { tradeEnum, type Trade } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { readProducts } from "@/lib/catalogue";
import { LEVELS } from "@/lib/levels";
import { libraryMaterials, libraryProducts } from "@/lib/library-full";
import { learnBought } from "@/lib/feed-service";
import { formAmount, formDay, formInt, formQty, formText } from "@/lib/form-values";
import { isDay } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { ProcurementError, type Actor } from "@/lib/procurement-service";
import { can } from "@/lib/roles";
import { findProducts } from "@/lib/studio-data";
import * as talk from "@/lib/negotiation-service";
import { draftQuote } from "@/lib/estimate-service";
import { AUTHORITY_KEYS, FACT_KEYS, KIND_KEYS, ROWS, fact, type FactKey } from "@/lib/boq";
import { addBoq } from "@/lib/boq-service";
import type { Word } from "@/lib/papers";
import * as svc from "@/lib/studio-service";
import { importLibraryMaterials, suggest, type Suggestion } from "@/lib/room-service";
import { SHAPES } from "@/lib/shapes";
import { getSession } from "@/lib/session";
import type { FormState } from "./auth";

/** Actions for quotations, products, stock, tasks and site programmes. The service checks who may do what. */

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const optionalId = z.union([z.literal(""), z.null(), z.undefined(), id]).transform((v) => v || null);
const required = (message: string, max = 300) => z.string({ error: message }).trim().min(1, message).max(max, "That text is too long");

/** A message with a value in it, in the reader's language. */
const said = async (message: string) => readable(await tongue(), message);
async function run<T>(work: (actor: Actor) => Promise<T>): Promise<{ value: T } | { error: string }> {
  const actor = actorOf(await requireStudio());
  try {
    const value = await work(actor);
    revalidatePath("/", "layout");
    return { value };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: await said(e.message) };
    if (e instanceof z.ZodError) return { error: await said(e.issues[0].message) };
    throw e;
  }
}
async function save(ok: string | ((v: unknown) => string), work: (actor: Actor) => Promise<unknown>): Promise<FormState> {
  const r = await run(work);
  return "error" in r ? r : { ok: typeof ok === "string" ? ok : ok(r.value) };
}
/** How many were done, in the reader's language. */
const sayMany = async (sentence: string) => { const { t } = await tongue(); return (n: unknown) => t(sentence, { n: Number(n).toLocaleString("en-US") }); };

// Quotations ----------------------------------------------------------------

export async function requestQuote(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) =>
    svc.requestQuote(actor, id.parse(fd.get("leadId")), { brief: formText.parse(fd.get("brief")), neededOn: formDay("date").parse(fd.get("neededOn")) }),
  );
  if ("error" in r) return r;
  redirect(`/quotes/${r.value}`);
}

const fils = z.number().int().min(0).max(1e11);
const text = z.string().trim().max(2_000).transform((v) => v || null);
const quoteSchema = z.object({
  discountPct: z.number({ error: "Enter the discount as a whole percentage" }).int("Enter the discount as a whole percentage").min(0).max(100),
  offFils: fils.default(0),
  riskPct: z.number({ error: "Enter the risk as a whole percentage" }).int("Enter the risk as a whole percentage").min(0, "Risk can't be below 0").max(50, "Risk can be up to 50%").default(0),
  lang: z.enum(["en", "ar"]).default("en"),
  weeks: z.number({ error: "Enter the weeks as a whole number" }).int("Enter the weeks as a whole number").min(1).max(208, "That is more than 4 years").nullable().default(null),
  intro: text.default(null),
  exclusions: text.default(null),
  validUntil: z.string().refine((v) => !v || isDay(v), "Enter a valid date").transform((v) => v || null),
  paymentTerms: text,
  notes: text,
  lines: z
    .array(
      z.object({
        productId: id.nullable(),
        boqKey: z.string().max(40).nullish().transform((v) => v ?? null),
        room: text,
        name: required("Every line needs a name"),
        spec: text,
        trade: z.enum(tradeEnum.enumValues),
        labour: z.boolean(),
        optional: z.boolean(),
        unit: required("Every line needs a unit", 30),
        quantity: z.number({ error: "Every line needs a quantity" }).positive("Every line needs a quantity above 0").max(1e9).transform((n) => Math.round(n * 1000) / 1000),
        costFils: fils,
        priceFils: fils,
      }),
    )
    .max(5_000, "A quotation can have up to 5,000 lines"),
});

/** A first draft from the brief and the studio's own prices. */
export async function makeDraft(_: FormState, fd: FormData): Promise<FormState> {
  const actor = actorOf(await requireStudio());
  try {
    await draftQuote(actor, id.parse(fd.get("id")));
  } catch (e) {
    if (e instanceof ProcurementError) return { error: await said(e.message) };
    throw e;
  }
  revalidatePath("/", "layout");
  return { ok: "Done" };
}

const rowKeys = new Set(ROWS.map((r) => r.key));
const byRow = <T extends z.ZodType>(value: T) => z.record(z.string(), value).refine((r) => Object.keys(r).every((k) => rowKeys.has(k)), "Something went wrong. Reload the page and try again.");
const boqSchema = z.object({
  kind: z.enum(KIND_KEYS), authority: z.enum(AUTHORITY_KEYS), strip: z.boolean(), furniture: z.boolean(), ask: z.boolean(),
  given: z.partialRecord(z.enum(FACT_KEYS), z.number().min(0)).superRefine((g, c) => { for (const [k, v] of Object.entries(g)) if (v! > fact(k as FactKey).max) c.addIssue({ code: "custom", message: `${fact(k as FactKey).label} can be up to ${fact(k as FactKey).max.toLocaleString("en-US")}` }); }),
  counted: byRow(z.number().min(0).max(1e6, "That quantity is too large").transform((n) => Math.round(n * 1000) / 1000)),
  left: z.array(z.string()).max(200), picks: byRow(z.string().max(200)), typed: byRow(z.object({ costFils: fils, priceFils: fils.refine((n) => n > 0, "Type a price above 0") })),
});
/** The pre-filled list of works, onto the quotation. */
export async function fillFromBoq(_: FormState, fd: FormData): Promise<FormState> {
  const quoteId = String(fd.get("id"));
  const r = await run((actor) => addBoq(actor, id.parse(quoteId), String(fd.get("seen")), boqSchema.parse(JSON.parse(String(fd.get("data"))))));
  if ("error" in r) return r;
  redirect(`/quotes/${quoteId}`);
}

export async function saveQuote(_: FormState, fd: FormData): Promise<FormState> {
  const quoteId = String(fd.get("id"));
  const submit = fd.get("intent") === "submit";
  const r = await run(async (actor) => {
    const input = quoteSchema.parse(JSON.parse(String(fd.get("data"))));
    await svc.saveQuote(actor, id.parse(quoteId), String(fd.get("seen")), input);
    return submit ? svc.submitQuote(actor, quoteId) : null;
  });
  if ("error" in r) return r;
  return { ok: r.value === "ready" ? "Done. Sales has been told it's ready." : r.value === "review" ? "Sent for approval: the margin is below your minimum." : r.value === "owner" ? "Sent to the owner for approval" : "Saved" };
}

export async function reviewQuote(_: FormState, fd: FormData): Promise<FormState> {
  const approve = fd.get("intent") === "approve";
  return save(approve ? "Approved" : "Sent back", (actor) => svc.reviewQuote(actor, id.parse(fd.get("id")), approve, formText.parse(fd.get("reason"))));
}
export async function sendQuote(_: FormState, fd: FormData): Promise<FormState> {
  return save("The client's link is open. Your follow-ups are planned.", (actor) => svc.sendQuote(actor, id.parse(fd.get("id"))));
}
export async function reviseQuote(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) => svc.reviseQuote(actor, id.parse(fd.get("id"))));
  if ("error" in r) return r;
  redirect(`/quotes/${r.value}`);
}

/** The team's side of the conversation: an answer, a price, or yes and no to one that waits. */
export async function answerClient(_: FormState, fd: FormData): Promise<FormState> {
  const intent = String(fd.get("intent"));
  const said: Record<string, string> = { agreed: "Agreed. The client sees the new price.", manager: "Below your minimum, so a manager has been asked. The client doesn't see it yet.", refused: "Answered with no" };
  return save((v) => said[String(v)] ?? "Sent", async (actor) => {
    const body = formText.parse(fd.get("body"))?.slice(0, 2_000) ?? null;
    if (intent === "yes" || intent === "no") return talk.settleOffer(actor, id.parse(fd.get("offerId")), intent === "yes", body);
    const price = formAmount("The price").parse(fd.get("price"));
    if (price) return talk.offerPrice(actor, id.parse(fd.get("id")), price, body);
    if (!body) throw new ProcurementError("Write an answer or a price");
    return talk.teamWrites(actor, id.parse(fd.get("id")), body);
  });
}

// The client's side. The token in the link is the only credential.
const tokenOf = z.string().min(20).max(100);

export async function answerQuote(_: FormState, fd: FormData): Promise<FormState> {
  const accept = fd.get("intent") !== "decline";
  try {
    const token = tokenOf.parse(fd.get("token"));
    await svc.answerQuote(token, { accept, name: required("Enter your name", 200).parse(fd.get("name")), reason: formText.parse(fd.get("reason")), extras: fd.getAll("extra").map((v) => id.parse(v)).slice(0, 200), ...(fd.get("seen") && { seenFils: Number(fd.get("seen")) }) });
    revalidatePath(`/quote/${token}`);
    return { ok: accept ? "Thank you. The studio will be in touch about next steps." : "Thank you for letting us know." };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
/** A question, a comment or a price from the client. */
export async function writeOnQuote(_: FormState, fd: FormData): Promise<FormState> {
  try {
    const token = tokenOf.parse(fd.get("token"));
    await talk.clientWrites(token, { name: required("Enter your name", 200).parse(fd.get("name")), body: formText.parse(fd.get("body"))?.slice(0, 2_000) ?? null, about: formText.parse(fd.get("about")), offerFils: formAmount("The price").parse(fd.get("offer")) || null });
    revalidatePath(`/quote/${token}`);
    return { ok: "sent" };
  } catch (e) {
    if (e instanceof ProcurementError) return { error: e.message };
    if (e instanceof z.ZodError) return { error: e.issues[0].message };
    throw e;
  }
}
/** The first time the client opens their link. Signed-in studio staff don't count. */
export async function markQuoteOpened(token: string) {
  if (!tokenOf.safeParse(token).success || (await getSession()).userId) return;
  await svc.quoteViewed(token);
}

// Tasks and programme --------------------------------------------------------

export async function addTask(_: FormState, fd: FormData): Promise<FormState> {
  return save("Task assigned", (actor) =>
    svc.createTask(actor, {
      title: required("Say what needs doing").parse(fd.get("title")),
      note: formText.parse(fd.get("note")),
      assigneeId: id.parse(fd.get("assigneeId")),
      leadId: optionalId.parse(fd.get("leadId")),
      dueOn: formDay("date").parse(fd.get("dueOn")),
      kind: fd.get("kind") === "follow_up" ? "follow_up" : "task",
      remindAt: fd.get("dueOn") && /^([01]\d|2[0-3]):[0-5]\d$/.test(String(fd.get("at"))) ? momentOf(formDay("date").parse(fd.get("dueOn"))!, String(fd.get("at"))) : null,
    }),
  );
}
export async function setTaskDone(fd: FormData) {
  await run((actor) => svc.setTaskDone(actor, id.parse(fd.get("id")), fd.get("done") === "1"));
}
export async function readNotifications() {
  await svc.markRead(actorOf(await requireStudio()));
}
export async function startPlan(_: FormState, fd: FormData): Promise<FormState> {
  return save("Programme created", (actor) => svc.startPlan(actor, id.parse(fd.get("leadId"))));
}
export async function saveStep(_: FormState, fd: FormData): Promise<FormState> {
  if (fd.get("intent") === "delete") return save("Step removed", (actor) => svc.deleteStep(actor, id.parse(fd.get("id"))));
  const day = (name: string) => formDay(name).refine((v) => !!v, `Choose the ${name}`);
  return save("Saved", (actor) =>
    svc.saveStep(actor, id.parse(fd.get("leadId")), optionalId.parse(fd.get("id")), {
      name: required("Name the step", 200).parse(fd.get("name")),
      startOn: day("start date").parse(fd.get("startOn"))!,
      dueOn: day("end date").parse(fd.get("dueOn"))!,
    }),
  );
}
export async function reportStep(_: FormState, fd: FormData): Promise<FormState> {
  return save("Updated", (actor) =>
    svc.reportStep(actor, id.parse(fd.get("id")), { progress: formInt("Progress", 0, 100).parse(fd.get("progress")) ?? 0, blocker: formText.parse(fd.get("blocker")) }),
  );
}

// Products and stock ---------------------------------------------------------

export async function saveProduct(_: FormState, fd: FormData): Promise<FormState> {
  const productId = optionalId.parse(fd.get("id"));
  const r = await run((actor) =>
    svc.saveProduct(actor, productId, {
      code: required("Enter a code", 100).parse(fd.get("code")),
      name: required("Enter a name").parse(fd.get("name")),
      brand: formText.parse(fd.get("brand")),
      spec: formText.parse(fd.get("spec")),
      trade: z.enum(tradeEnum.enumValues).parse(fd.get("trade")),
      labour: fd.get("labour") === "on",
      unit: required("Enter a unit", 30).parse(fd.get("unit")),
      costFils: formAmount("Cost").parse(fd.get("costFils")) ?? 0,
      priceFils: formAmount("Price").parse(fd.get("priceFils")) ?? 0,
      widthMm: formInt("Width", 1, 100_000).parse(fd.get("widthMm")),
      depthMm: formInt("Depth", 1, 100_000).parse(fd.get("depthMm")),
      heightMm: formInt("Height", 1, 100_000).parse(fd.get("heightMm")),
      imageUrl: formText.refine((v) => !v || /^(https:\/\/|\/photo\/)\S+$/.test(v), "The picture link must start with https://").parse(fd.get("imageUrl")),
      supplierId: optionalId.parse(fd.get("supplierId")),
      category: formText.parse(fd.get("category"))?.slice(0, 100) ?? null,
      description: formText.parse(fd.get("description")),
      shape: z.enum(Object.keys(SHAPES) as [string, ...string[]]).nullable().catch(null).parse(fd.get("shape")),
      showcase: fd.get("showcase") === "on",
      reorderAt: fd.get("reorderAt") ? formQty("Reorder level").parse(fd.get("reorderAt")) : null,
      packSize: fd.get("packSize") ? formQty("Pack size").parse(fd.get("packSize")) || null : null,
      minQty: fd.get("minQty") ? formQty("Smallest order").parse(fd.get("minQty")) || null : null,
      active: fd.get("intent") !== "retire",
    }),
  );
  if ("error" in r) return r;
  if (!productId) redirect(`/catalogue/${r.value}`);
  return { ok: "Saved" };
}

/** One batch of a file. The browser splits large files and calls this for each part. */
/** What was bought from suppliers and isn't in the catalogue yet. */
export async function addBought(_: FormState, fd: FormData): Promise<FormState> {
  return save(await sayMany("{n} products added, with the price you paid last"), (a) => learnBought(a, formInt("Your addition", 0, 500).parse(fd.get("markup")) ?? 40));
}
export async function importProducts(text: string): Promise<{ added: number; /** The row in this part of the file, and what is wrong with it. */ errors: { row: number; why: string }[] } | { error: string }> {
  const r = await run(async (actor) => {
    const { items, errors } = readProducts(z.string().max(5_000_000).parse(text));
    return { added: await svc.importProducts(actor, items), errors: errors.slice(0, 20) };
  });
  if ("error" in r) return r;
  const speaks = await tongue();
  return { added: r.value.added, errors: r.value.errors.map((e) => {
    const [, row, why] = /^Row (\d+): ([^]*)$/.exec(e)!;
    return { row: Number(row), why: why.split(/, (?=(?:name is missing|there is no cost|(?:cost|price|width|depth|height|reorder level) ").*)/).map((w) => readable(speaks, w)).join(speaks.lang === "ar" ? "، " : ", ") };
  }) };
}
export async function addStarter(): Promise<FormState> {
  return save(await sayMany("Added {n} products and services, and the finishes for 3D rooms. Replace the sample rates with your own."), async (actor) => {
    await importLibraryMaterials(actor, libraryMaterials());
    return svc.importLibrary(actor, libraryProducts(35));
  });
}
export async function setStandard(_: FormState, fd: FormData): Promise<FormState> {
  return save("Saved", (actor) => svc.setStandard(actor, id.parse(fd.get("id")), z.enum(LEVELS).nullable().parse(fd.get("standard") || null)));
}
export async function moveStock(_: FormState, fd: FormData): Promise<FormState> {
  return save("Stock updated", (actor) =>
    svc.moveStock(actor, id.parse(fd.get("id")), {
      kind: z.enum(["in", "out", "count"]).parse(fd.get("kind")),
      quantity: formQty("Quantity").parse(fd.get("quantity")),
      leadId: optionalId.parse(fd.get("leadId")),
      note: formText.parse(fd.get("note")),
    }),
  );
}

export type ProductHit = { id: string; name: string; code: string; spec: string | null; trade: Trade; labour: boolean; unit: string; costFils: number; priceFils: number; onHand: number | null; imageUrl: string | null; shape: string | null; widthMm: number | null; depthMm: number | null; heightMm: number | null; word: Word | null; days: number | null };
export async function pickProducts(query: string): Promise<ProductHit[]> {
  const ctx = await requireStudio();
  if (!can(ctx.role, "price_quotes") || typeof query !== "string") return [];
  const { rows } = await findProducts(ctx.studio.id, { q: query.slice(0, 100), limit: 40 });
  // What a supplier no longer has comes last, so it isn't promised by accident.
  const kept = [...rows.filter((r) => r.word !== "gone"), ...rows.filter((r) => r.word === "gone")].slice(0, 12);
  return kept.map(({ id, name, code, spec, trade, labour, unit, costFils, priceFils, onHand, imageUrl, shape, widthMm, depthMm, heightMm, word, supplierDays }) => ({ id, name, code, spec, trade, labour, unit, costFils, priceFils, onHand, imageUrl, shape, widthMm, depthMm, heightMm, word, days: supplierDays }));
}

/** What goes with the lines on screen, for the person pricing them. */
export async function goesInQuote(lines: { room: string; productId: string; quantity: number }[], level?: string): Promise<Suggestion[]> {
  const ctx = await requireStudio();
  const asked = z.array(z.object({ room: z.string().max(200), productId: z.string().uuid(), quantity: z.number().min(0).max(1e6) })).max(300).safeParse(lines);
  if (!can(ctx.role, "price_quotes") || !asked.success) return [];
  return suggest(ctx.studio.id, asked.data, true, 8, z.enum(LEVELS).optional().catch(undefined).parse(level));
}
export async function askForProduct(_: FormState, fd: FormData): Promise<FormState> {
  return save("Asked. The estimator has been told.", (actor) =>
    svc.askForProduct(actor, id.parse(fd.get("id")), { productId: id.parse(fd.get("productId")), quantity: formQty("Quantity").parse(fd.get("quantity")), room: formText.parse(fd.get("room")) }),
  );
}
