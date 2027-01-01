"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { poProgressEnum, purchaseOrders, rfqQuotes } from "@/db/schema";
import { comesByToken, followUp } from "@/lib/supply-service";
import { answerAsks, answerTerms } from "@/lib/bargain-service";
import { queryByToken } from "@/lib/order-check-service";
import { sendBill as passBillOn } from "@/lib/bill-service";
import { MAX_FILE_BYTES, cleanFileName } from "@/lib/files";
import { codeFrom, readProducts } from "@/lib/catalogue";
import { formAmount, formDay, formInt, formQty, formText, readQuote } from "@/lib/form-values";
import { AVAILABILITY, MATERIAL_KINDS, PATTERNS, readMaterials } from "@/lib/materials";
import { moves } from "@/lib/move-service";
import * as svc from "@/lib/procurement-service";
import { byToken, confirmStock, propose, type Answer } from "@/lib/supplier-link";
import { putForward, sendPaper, stillRight } from "@/lib/library-service";
import { PAPERS, type Paper } from "@/lib/papers";
import { getSession } from "@/lib/session";
import { readMore } from "@/lib/made";
import { ARABIC } from "@/lib/arabic";
import { ENGLISH, tongueOf } from "@/lib/say";
import type { FormState } from "./auth";

/**
 * Actions for suppliers, who have no login. The unguessable token in their link
 * is the only credential, and it opens one quote request or one order.
 */
const tokenOf = (fd: FormData) => z.string().min(20).max(100).parse(fd.get("token"));

/** The page says which language it is in, because the link decides that and not only the phone. */
const saidIn = (fd: FormData) => (text: string) => readMore(fd.get("l") === "ar" ? tongueOf("ar", ARABIC) : ENGLISH, text);
async function run(ok: string, path: string, fd: FormData, work: (token: string) => Promise<void>): Promise<FormState> {
  const said = saidIn(fd);
  try {
    const token = tokenOf(fd);
    await work(token);
    revalidatePath(`${path}/${token}`);
    revalidatePath("/procurement", "layout");
    return { ok };
  } catch (e) {
    if (e instanceof svc.ProcurementError) return { error: said(e.message) };
    if (e instanceof z.ZodError) return { error: said(e.issues[0].message) };
    throw e;
  }
}

export async function submitQuote(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. Your quote has been sent.", "/rfq", fd, (token) => svc.submitQuoteByToken(token, readQuote(fd)));
}

export async function answerBetterPrice(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The studio has your answer.", "/rfq", fd, async (token) => {
    if (fd.get("intent") === "all") return answerAsks(token, { all: true });
    const rates: Record<string, number> = {};
    for (const [k, v] of fd) if (k.startsWith("rate:") && String(v).trim()) rates[z.string().uuid().parse(k.slice(5))] = formAmount("Your price").parse(v) ?? 0;
    return answerAsks(token, { rates });
  });
}

export async function sayItComes(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. We expect it on that day.", "/po", fd, comesByToken);
}

export async function answerPayTerms(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The studio has your answer.", "/rfq", fd, (token) => answerTerms(token, fd.get("intent") === "yes"));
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

/** A new date moves the truck and the gate pass with it, and changes what is still to be asked. */
async function replan(token: string) {
  const [po] = await db.select({ studioId: purchaseOrders.studioId }).from(purchaseOrders).where(eq(purchaseOrders.token, token));
  if (!po) return;
  await moves(po.studioId).catch((e) => console.error("Planning deliveries failed:", e instanceof Error ? e.message : e));
  await followUp(po.studioId).catch((e) => console.error("Following up on orders failed:", e instanceof Error ? e.message : e));
}

export async function reportWrong(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The studio looks at it and answers here.", "/po", fd, (token) => queryByToken(token, {
    name: z.string().trim().min(2, "Enter your name").max(200).parse(fd.get("name")),
    text: z.string().trim().min(5, "Write what isn't right").max(1000, "Keep it under 1,000 letters").parse(fd.get("text")),
  }));
}
export async function acknowledgeOrder(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The order is confirmed.", "/po", fd, async (token) => {
    if (fd.get("checked") !== "on") throw new svc.ProcurementError("Check each line first, then tick that it is right");
    await svc.acknowledgeByToken(token, {
      name: z.string().trim().min(2, "Enter your name").max(200).parse(fd.get("name")),
      promisedOn: formDay("delivery date").refine((v) => !!v, "Choose a delivery date").parse(fd.get("promisedOn"))!,
    });
    await replan(token);
  });
}

export async function sendBill(_: FormState, fd: FormData): Promise<FormState> {
  let done = "";
  const r = await run("", "/po", fd, async (token) => {
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) throw new svc.ProcurementError("Attach the bill as a PDF or a photo");
    if (file.size > MAX_FILE_BYTES) throw new svc.ProcurementError("Files can be up to 5 MB");
    done = await passBillOn(token, {
      invoiceNo: word("the bill's number", 60).parse(fd.get("invoiceNo")),
      invoicedOn: formDay("date of the bill").refine((v) => !!v, "Enter the date of the bill").parse(fd.get("invoicedOn"))!,
      netFils: formAmount("Amount").refine((v) => !!v, "Enter the amount before VAT").parse(fd.get("netFils"))!,
      vatFils: formAmount("VAT").parse(fd.get("vatFils")) ?? 0,
    }, { name: cleanFileName(file.name), data: Buffer.from(await file.arrayBuffer()) });
  });
  return r && "ok" in r ? { ok: saidIn(fd)(done) } : r;
}

export async function reportProgress(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The studio can see your update.", "/po", fd, async (token) => {
    await svc.progressByToken(token, {
      progress: z.enum(poProgressEnum.enumValues).parse(fd.get("progress")),
      promisedOn: formDay("delivery date").parse(fd.get("promisedOn")),
      note: formText.parse(fd.get("note")),
    });
    await replan(token);
  });
}

// Their products and stock -------------------------------------------------------

const readAnswer = (fd: FormData): Answer => ({
  status: z.enum(AVAILABILITY, { error: "Choose whether you have it" }).parse(fd.get("status")),
  quantity: fd.get("quantity") ? (formQty("The quantity").parse(fd.get("quantity")) ?? null) : null,
  days: formInt("Days to order", 0, 365).parse(fd.get("days")),
});
export async function confirmMyStock(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The studio sees it now.", "/supplier", fd, async (token) => {
    const itemId = z.string().uuid().parse(fd.get("item"));
    await confirmStock(token, fd.get("type") === "finish" ? { materialId: itemId } : { productId: itemId }, { ...readAnswer(fd), priceFils: fd.get("price") ? formAmount("Price").parse(fd.get("price")) : null, holds: fd.get("holds") === "on" });
  });
}
export async function allStillRight(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. Your whole list is confirmed for today.", "/supplier", fd, async (token) => void (await stillRight(token)));
}
export async function offerMyProduct(_: FormState, fd: FormData): Promise<FormState> {
  const stop = fd.get("intent") === "stop";
  return run(stop ? "The offer has ended." : "Your offer is running. The studio's buyers have been told.", "/supplier", fd, async (token) => {
    const itemId = z.string().uuid().parse(fd.get("item"));
    await putForward(token, itemId, stop ? null : { fils: formAmount("Offer price").refine((v) => !!v, "Enter your offer price").parse(fd.get("offer"))!, until: formDay("last day").refine((v) => !!v, "Choose the last day of the offer").parse(fd.get("until"))! });
  });
}
export async function sendMyPaper(_: FormState, fd: FormData): Promise<FormState> {
  return run("Thank you. The paper is with the product now.", "/supplier", fd, async (token) => {
    const file = fd.get("file");
    if (!(file instanceof File) || !file.size) throw new svc.ProcurementError("Choose a file");
    if (file.size > 10 * 1024 * 1024) throw new svc.ProcurementError("Files can be up to 10 MB");
    await sendPaper(token, z.string().uuid().parse(fd.get("item")), z.enum(PAPERS as [Paper, ...Paper[]], { error: "Choose what it is" }).parse(fd.get("kind")), { name: cleanFileName(file.name), data: Buffer.from(await file.arrayBuffer()) }, formDay("last day").parse(fd.get("expiresOn")));
  });
}
const word = (label: string, max: number) => z.string({ error: `Enter ${label}` }).trim().min(1, `Enter ${label}`).max(max, "That text is too long");
export async function addMyProduct(_: FormState, fd: FormData): Promise<FormState> {
  return run("Sent. The studio will look at it and add it to their catalogue.", "/supplier", fd, async (token) => {
    const name = word("a name", 300).parse(fd.get("name"));
    const unit = word("a unit", 30).parse(fd.get("unit") || "pcs");
    const code = String(fd.get("code") ?? "").trim().slice(0, 60) || codeFrom(name, unit);
    const costFils = formAmount("Price").parse(fd.get("price")) ?? 0;
    if (!costFils) throw new svc.ProcurementError("Enter your price");
    const file = fd.get("photo");
    if (file instanceof File && file.size > 2_000_000) throw new svc.ProcurementError("Photos can be up to 2 MB");
    const photo = file instanceof File && file.size ? Buffer.from(await file.arrayBuffer()) : null;
    const stock = readAnswer(fd);
    if (fd.get("type") === "finish") {
      const sheet = (k: string) => formInt("Sheet size", 100, 10_000).parse(fd.get(k));
      await propose(token, { finishes: [{ vendor: "", code, name: name.slice(0, 200), kind: z.enum(MATERIAL_KINDS).parse(fd.get("kind")), pattern: z.enum(PATTERNS).parse(fd.get("pattern")), colour: z.string().regex(/^#[0-9a-f]{6}$/i, "Choose a colour").parse(fd.get("colour")), photo: null, sheetL: sheet("sheetL"), sheetW: sheet("sheetW"), costFils, upliftPct: 0, status: stock.status, leadDays: stock.days, stock }] }, photo);
    } else {
      const size = (k: string) => formInt("Size", 1, 100_000).parse(fd.get(k));
      const text = (k: string, max: number) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
      await propose(token, { products: [{ name, unit, code, brand: text("brand", 100), spec: text("spec", 500), description: text("description", 1_000), category: text("category", 100), trade: "furniture", labour: false, costFils, priceFils: costFils, widthMm: size("width"), depthMm: size("depth"), heightMm: size("height"), imageUrl: null, reorderAt: null, shape: null, showcase: false, stock }] }, photo);
    }
  });
}
/** A whole price list as a CSV file. */
export async function sendMyList(_: FormState, fd: FormData): Promise<FormState> {
  const file = fd.get("file");
  if (!(file instanceof File) || !file.size) return { error: saidIn(fd)("Choose a file") };
  if (file.size > 2_000_000) return { error: saidIn(fd)("Files can be up to 2 MB. Send the list in parts.") };
  let done = "";
  const r = await run("", "/supplier", fd, async (token) => {
    const text = await file.text();
    const row = (await byToken(token)) ?? svc.fail("This page is closed. Ask the studio for a new link.");
    const finishes = fd.get("type") === "finish" ? readMaterials(text, row.supplier.name) : null;
    const products = finishes ? null : readProducts(text);
    const errors = (finishes ?? products)!.errors;
    if (!(finishes ?? products)!.items.length) svc.fail(errors.slice(0, 3).join(". ") || "The file is empty");
    // Only their price is known, whichever column it was in.
    const res = await propose(token, { finishes: finishes?.items, products: products?.items.map((x) => ({ ...x, costFils: x.costFils || x.priceFils })) });
    done = [`New for the studio: ${res.added.toLocaleString("en-US")}`, res.updated && `Prices updated: ${res.updated.toLocaleString("en-US")}`, res.known && `On their list already: ${res.known.toLocaleString("en-US")}`, "held" in res && `Kept at the price you promised: ${res.held}`, errors.length && `Rows skipped: ${errors.length.toLocaleString("en-US")}`, ...errors.slice(0, 3)].filter(Boolean).join(". ");
  });
  return r && "ok" in r ? { ok: saidIn(fd)(done) } : r;
}
