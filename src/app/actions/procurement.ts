"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { fileKindEnum, poProgressEnum, supplierStatusEnum, tradeEnum } from "@/db/schema";
import { requirePermission, requireStudio } from "@/lib/auth";
import { sentOf } from "@/lib/once";
import { DEMO_LIMIT, isDemo } from "@/lib/demo-account";
import { MAX_FILE_BYTES, cleanFileName } from "@/lib/files";
import { formAmount, formDay, formInt, formQty, formText, numberedFields, readQuote } from "@/lib/form-values";
import { addDays, parseSchedule, today, type ImportedItem } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import * as bargain from "@/lib/bargain-service";
import { readMore } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { moves } from "@/lib/move-service";
import { followUp, putAway } from "@/lib/supply-service";
import * as svc from "@/lib/procurement-service";
import * as checks from "@/lib/order-check-service";
import { PARAMS } from "@/lib/buy-check";
import { checkIn, sendBack } from "@/lib/instead-service";
import { askAboutGoods } from "@/lib/question-service";
import { CRITERION_KEYS, USUAL, type Weights } from "@/lib/vendor-rating";
import { setPrefer, setWeights } from "@/lib/vendor-rating-service";
import * as link from "@/lib/supplier-link";
import type { FormState } from "./auth";

const id = z.string().uuid("Something went wrong. Reload the page and try again.");
const photosOf = (fd: FormData) => Promise.all(fd.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 4).map(async (f) => Buffer.from(await f.arrayBuffer())));
const required = (message: string) => z.string({ error: message }).trim().min(1, message);

/**
 * Runs a write for the signed-in user and turns problems they can fix into a
 * message. The service functions check the exact permission each write needs.
 */
async function run<T>(work: (actor: svc.Actor) => Promise<T>): Promise<{ value: T } | { error: string }> {
  const actor = actorOf(await requirePermission("view_procurement"));
  try {
    const value = await work(actor);
    // Orders, dates and receipts decide which truck goes where and what the gate has to know.
    await moves(actor.studioId).catch((e) => console.error("Planning deliveries failed:", e instanceof Error ? e.message : e));
    await followUp(actor.studioId).catch((e) => console.error("Following up on orders failed:", e instanceof Error ? e.message : e));
    revalidatePath("/procurement", "layout");
    revalidatePath("/accounts", "layout");
    return { value };
  } catch (e) {
    if (e instanceof svc.ProcurementError) return { error: readMore(await tongue(), e.message) };
    if (e instanceof z.ZodError) return { error: readMore(await tongue(), e.issues[0].message) };
    throw e;
  }
}

async function save(ok: string, work: (actor: svc.Actor) => Promise<unknown>): Promise<FormState> {
  const r = await run(work);
  const speaks = await tongue();
  return "error" in r ? { error: readMore(speaks, r.error) } : { ok: readMore(speaks, ok) };
}

// Suppliers -----------------------------------------------------------------

const supplierSchema = z.object({
  name: required("Enter the supplier's name").pipe(z.string().max(200)),
  status: z.enum(supplierStatusEnum.enumValues),
  contactName: formText,
  email: z
    .union([z.literal(""), z.string().trim().toLowerCase().email("Enter a valid email or leave it blank")])
    .transform((v) => v || null),
  phone: formText,
  address: formText,
  country: formText.transform((v) => v ?? "UAE"),
  trn: formText.refine((v) => !v || /^\d{15}$/.test(v), "A UAE TRN has 15 digits"),
  licenceNo: formText,
  licenceExpiry: formDay("licence expiry"),
  collect: z.preprocess((v) => v === "yes", z.boolean()),
  leadTimeDays: formInt("Lead time", 0, 730),
  paymentTerms: formText,
  advancePct: formInt("Advance", 0, 100).transform((v) => v ?? 0),
  notes: formText,
  lang: z.preprocess((v) => (v === "ar" ? "ar" : "en"), z.enum(["en", "ar"])),
  whatsapp: z.preprocess((v) => v === "on", z.boolean()),
});

export async function saveSupplier(_: FormState, fd: FormData): Promise<FormState> {
  const existing = String(fd.get("id") ?? "") || null;
  const r = await run((actor) =>
    svc.saveSupplier(actor, existing ? id.parse(existing) : null, {
      ...supplierSchema.parse(Object.fromEntries(fd)),
      trades: z.array(z.enum(tradeEnum.enumValues)).parse(fd.getAll("trades")),
    }),
  );
  if ("error" in r) return r;
  if (!existing) redirect(`/procurement/suppliers/${r.value}`);
  return { ok: readMore(await tongue(), "Supplier saved") };
}

export async function openPages(): Promise<FormState> {
  return save("Every supplier has a page now. Send each one their link.", (actor) => link.openAllPages(actor));
}
export async function choosePreferred(_: FormState, fd: FormData): Promise<FormState> {
  const how = z.enum(["yes", "no", "auto"]).parse(fd.get("intent"));
  return save(how === "yes" ? "They are asked first now" : how === "no" ? "They won't be asked or advised any more" : "The record decides again", (actor) => setPrefer(actor, id.parse(fd.get("id")), how === "auto" ? null : how === "yes", String(fd.get("why") ?? "").trim().slice(0, 300) || null));
}
export async function saveVendorWeights(_: FormState, fd: FormData): Promise<FormState> {
  return save("Saved. All scores are worked out again.", (actor) => setWeights(actor, fd.get("intent") === "usual" ? USUAL : (Object.fromEntries(CRITERION_KEYS.map((k) => [k, z.coerce.number({ error: "Use whole numbers from 0 to 100" }).parse(fd.get(k))])) as Weights)));
}

/** The page a supplier keeps up to date, and what they add there. */
export async function supplierLinkAction(_: FormState, fd: FormData): Promise<FormState> {
  const supplierId = id.parse(fd.get("id"));
  const intent = String(fd.get("intent"));
  if (intent === "open" || intent === "close") return save(intent === "open" ? "The page is open" : "The page is closed", (actor) => link.setSupplierLink(actor, supplierId, intent === "open"));
  const r = await run(async (actor) => {
    if (intent === "supplies") {
      const n = await link.supplies(actor, supplierId, { category: String(fd.get("category") ?? "").slice(0, 100) || null, vendor: String(fd.get("vendor") ?? "").slice(0, 100) || null });
      return n ? `${n.toLocaleString("en-US")} products added to this supplier` : "Choose a category or a brand";
    }
    const ids = z.array(id).max(5_000).parse(fd.getAll("item"));
    const n = await link.review(actor, supplierId, ids, intent === "accept", formInt("The addition", 0, 500).parse(fd.get("markup")) ?? 0);
    return intent === "accept" ? `${n} added to the catalogue` : `${n} turned down`;
  });
  return "error" in r ? r : { ok: readMore(await tongue(), r.value) };
}

// Project and schedule ------------------------------------------------------

const projectSchema = z.object({
  budgetFils: formAmount("Budget").transform((v) => v ?? 0),
  // Left out of the form for people who can't see margins, so their save doesn't clear it.
  otherCostsFils: formAmount("Other costs").transform((v) => v ?? 0).optional(),
  siteAddress: formText,
  siteContact: formText,
  siteContactPhone: formText,
  deliveryNotes: formText,
  handoverDate: formDay("handover date"),
});

export async function saveProject(_: FormState, fd: FormData): Promise<FormState> {
  return save("Project saved", (actor) =>
    svc.saveProject(actor, id.parse(fd.get("leadId")), projectSchema.parse(Object.fromEntries(fd))),
  );
}

const itemSchema = z.object({
  name: required("Enter the item"),
  quantity: formQty("Quantity").refine((v) => v > 0, "Quantity must be above 0"),
  unit: required("Enter the unit").pipe(z.string().max(20)),
  trade: z.enum(tradeEnum.enumValues),
  room: formText,
  spec: formText,
  budgetRateFils: formAmount("Budget rate"),
  requiredOn: formDay("date needed on site"),
  leadTimeDays: formInt("Lead time", 0, 730),
  wastagePct: formInt("Wastage", 0, 100).transform((v) => v ?? 0),
});
const fromLibrary = itemSchema.extend({ productId: z.union([z.literal(""), z.undefined(), id]).transform((v) => v || null) });

export async function addItem(_: FormState, fd: FormData): Promise<FormState> {
  return save("Added to the schedule", (actor) =>
    svc.addItems(actor, id.parse(fd.get("leadId")), [fromLibrary.parse(Object.fromEntries(fd))]),
  );
}

export async function importItems(_: FormState, fd: FormData): Promise<FormState> {
  const { items, errors } = parseSchedule(String(fd.get("rows") ?? ""));
  if (errors.length) {
    const more = errors.length > 5 ? ` And ${errors.length - 5} more.` : "";
    return { error: `Nothing was imported. ${errors.slice(0, 5).join(". ")}.${more}` };
  }
  return save(`Imported ${items.length} items`, (actor) =>
    svc.addItems(actor, id.parse(fd.get("leadId")), items.map((i: ImportedItem) => ({ ...i, wastagePct: 0 }))),
  );
}

export async function updateItem(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) => svc.updateItem(actor, id.parse(fd.get("id")), itemSchema.parse(Object.fromEntries(fd)), String(fd.get("why") ?? "").trim().slice(0, 500) || null));
  if ("error" in r) return r;
  redirect(`/procurement/projects/${r.value}`);
}

/** What was missing on an item, its packs, its sample, and who looked at the list. */
export async function fillDetails(_: FormState, fd: FormData): Promise<FormState> {
  const answers = Object.fromEntries(Object.entries(numberedFields(fd, "param")).filter(([k]) => Object.hasOwn(PARAMS, k)).map(([k, v]) => [k, v.trim().slice(0, 200)]));
  return save("Written down", (actor) => checks.fillDetails(actor, id.parse(fd.get("id")), answers, fd.getAll("skip").map(String)));
}
export async function fitPacks(_: FormState, fd: FormData): Promise<FormState> {
  return save("The quantity fits the packs now", (actor) => checks.fitPacks(actor, id.parse(fd.get("id"))));
}
export async function askSample(_: FormState, fd: FormData): Promise<FormState> {
  return save("The sample is on the list. Order it like anything else; it may cost nothing.", (actor) => checks.askSample(actor, id.parse(fd.get("id"))));
}
export async function finishSample(_: FormState, fd: FormData): Promise<FormState> {
  return save("Written down. All of it can be ordered now.", (actor) => checks.finishSample(actor, id.parse(fd.get("id")), { note: String(fd.get("note") ?? ""), spec: String(fd.get("spec") ?? "").slice(0, 1000) || null }));
}
export async function signSchedule(_: FormState, fd: FormData): Promise<FormState> {
  return save("Thank you. It is written down that you looked.", (actor) => checks.signSchedule(actor, id.parse(fd.get("leadId")), String(fd.get("side"))));
}
export async function answerQuery(_: FormState, fd: FormData): Promise<FormState> {
  return save("The supplier can read your answer on the order", (actor) => checks.answerQuery(actor, id.parse(fd.get("id")), String(fd.get("answer") ?? "")));
}
export async function savePapers(_: FormState, fd: FormData): Promise<FormState> {
  const chosen: Record<string, ("approval" | "test")[]> = {};
  for (const v of fd.getAll("paper").map(String)) { const [k, p] = v.split(":"); if (p === "approval" || p === "test") (chosen[k] ??= []).push(p); }
  return save("Saved and signed", (actor) => checks.savePapers(actor, chosen));
}

export async function deleteItem(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) => svc.deleteItem(actor, id.parse(fd.get("id"))));
  if ("error" in r) return r;
  redirect(`/procurement/projects/${r.value}`);
}

// Quote requests ------------------------------------------------------------

export async function createRfq(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) =>
    svc.createRfq(actor, id.parse(fd.get("leadId")), {
      title: required("Give the request a title").parse(fd.get("title")),
      dueOn: formDay("quote deadline").refine((v): v is string => !!v, "Choose a quote deadline").parse(fd.get("dueOn"))!,
      notes: formText.parse(fd.get("notes")),
      itemIds: z.array(id).parse(fd.getAll("itemId")),
      supplierIds: z.array(id).parse(fd.getAll("supplierId")),
    }),
  );
  if ("error" in r) return r;
  redirect(`/procurement/rfqs/${r.value}`);
}

export async function inviteToRfq(_: FormState, fd: FormData): Promise<FormState> {
  return save("Supplier added", (actor) => svc.inviteToRfq(actor, id.parse(fd.get("id")), id.parse(fd.get("supplierId"))));
}

export async function cancelRfq(_: FormState, fd: FormData): Promise<FormState> {
  return save("Request cancelled", (actor) => svc.cancelRfq(actor, id.parse(fd.get("id"))));
}

export async function enterQuote(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run(async (actor) => {
    const rfqId = await svc.enterQuote(actor, id.parse(fd.get("id")), readQuote(fd));
    // It came on WhatsApp: that message is dealt with.
    if (fd.get("reply")) await putAway(actor, id.parse(fd.get("reply")));
    return rfqId;
  });
  if ("error" in r) return r;
  redirect(`/procurement/rfqs/${r.value}`);
}

export async function askSuppliers(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) => {
    const wanted = fd.getAll("line").map((v) => {
      const [quoteId, itemId] = String(v).split(":");
      return { quoteId: id.parse(quoteId), itemId: id.parse(itemId), targetFils: formAmount("The price").parse(fd.get(`want:${v}`)) ?? 0 };
    });
    const terms = fd.getAll("terms").map((v) => { const [quoteId, days] = String(v).split(":"); return { quoteId: id.parse(quoteId), days: Number(days) }; });
    return bargain.askSuppliers(actor, id.parse(fd.get("id")), wanted, terms);
  });
  return "error" in r ? r : { ok: readMore(await tongue(), "Asked. They see it on their link: send it to them below.") };
}

export async function awardRfq(_: FormState, fd: FormData): Promise<FormState> {
  const rfqId = String(fd.get("id"));
  const picks = Object.fromEntries(
    Object.entries(numberedFields(fd, "pick")).filter((e): e is [string, string] => !!e[1]),
  );
  const r = await run((actor) => svc.awardRfq(actor, id.parse(rfqId), picks, formText.parse(fd.get("reason"))));
  if ("error" in r) return r;
  redirect(r.value.length === 1 ? `/procurement/orders/${r.value[0]}` : `/procurement/rfqs/${rfqId}`);
}

// Orders --------------------------------------------------------------------

export async function createDirectPo(_: FormState, fd: FormData): Promise<FormState> {
  const r = await run((actor) =>
    svc.createDirectPo(
      actor,
      id.parse(fd.get("leadId")),
      z.string().uuid("Choose a supplier").parse(fd.get("supplierId")),
      z.array(id).parse(fd.getAll("itemId")),
    ),
  );
  if ("error" in r) return r;
  redirect(`/procurement/orders/${r.value}`);
}

const poSchema = z.object({
  discountFils: formAmount("Discount").transform((v) => v ?? 0),
  deliveryFils: formAmount("Delivery").transform((v) => v ?? 0),
  advancePct: formInt("Advance", 0, 100).transform((v) => v ?? 0),
  expectedOn: formDay("delivery date"),
  paymentTerms: formText,
  deliveryAddress: formText,
  notes: formText,
  singleReason: formText.optional(),
});

/** Saves the draft and, from the second button, submits it too. */
export async function saveDraftPo(_: FormState, fd: FormData): Promise<FormState> {
  const submit = fd.get("intent") === "submit";
  const r = await run(async (actor) => {
    const poId = id.parse(fd.get("id"));
    const rates = numberedFields(fd, "rate");
    const lines: svc.PoDraftInput["lines"] = {};
    for (const [lineId, q] of Object.entries(numberedFields(fd, "qty"))) {
      const quantity = formQty("Quantity").parse(q || "0");
      // A quantity of 0 takes the line off the order.
      if (quantity > 0) lines[lineId] = { quantity, rateFils: formAmount("Rate").parse(rates[lineId]) ?? 0 };
    }
    await svc.updateDraftPo(actor, poId, { lines, ...poSchema.parse(Object.fromEntries(fd)) });
    return submit ? svc.submitPo(actor, poId) : null;
  });
  if ("error" in r) return r;
  return { ok: r.value === null ? "Draft saved" : r.value ? "Approved. It's ready to send." : "Sent for approval" };
}

export async function decidePo(_: FormState, fd: FormData): Promise<FormState> {
  const approve = fd.get("intent") === "approve";
  const r = await run((actor) => svc.decidePo(actor, id.parse(fd.get("id")), approve, formText.parse(fd.get("note"))));
  if ("error" in r) return r;
  return { ok: r.value === "checked" ? "Checked. The owner has been asked." : r.value === "approved" ? "Approved" : "Sent back" };
}

export async function markPoSent(_: FormState, fd: FormData): Promise<FormState> {
  return save("Marked as sent", (actor) => svc.markPoSent(actor, id.parse(fd.get("id"))));
}

export async function endPo(_: FormState, fd: FormData): Promise<FormState> {
  const cancel = fd.get("intent") === "cancel";
  return save(cancel ? "Order cancelled" : "Order closed", (actor) => {
    const reason = required("Give a reason").parse(fd.get("reason"));
    return (cancel ? svc.cancelPo : svc.closePo)(actor, id.parse(fd.get("id")), reason);
  });
}

export async function updateProgress(_: FormState, fd: FormData): Promise<FormState> {
  return save("Updated", (actor) =>
    svc.updateProgress(actor, id.parse(fd.get("id")), {
      progress: z.enum(poProgressEnum.enumValues).parse(fd.get("progress")),
      promisedOn: formDay("promised date").parse(fd.get("promisedOn")),
      note: formText.parse(fd.get("note")),
    }),
  );
}

export async function recordReceipt(_: FormState, fd: FormData): Promise<FormState> {
  return save("Delivery recorded", async (actor) => {
    const rejected = numberedFields(fd, "rejected");
    const reasons = numberedFields(fd, "reason");
    const lines: svc.ReceiptInput["lines"] = {};
    for (const [lineId, q] of Object.entries(numberedFields(fd, "accepted")))
      lines[lineId] = {
        accepted: formQty("Accepted").parse(q || "0"),
        rejected: formQty("Rejected").parse(rejected[lineId] || "0"),
        rejectReason: formText.parse(reasons[lineId]),
      };
    for (const [lineId, code] of Object.entries(numberedFields(fd, "code"))) if (lines[lineId]) lines[lineId].code = code.trim().slice(0, 100) || null;
    const same = numberedFields(fd, "same");
    for (const [lineId, what] of Object.entries(numberedFields(fd, "instead")))
      if (same[lineId] === "no" && lines[lineId]) lines[lineId].instead = required("Say what came instead").pipe(z.string().max(200)).parse(what);
    return checkIn(actor, id.parse(fd.get("id")), {
      receivedOn: formDay("delivery date").refine((v): v is string => !!v, "Enter the delivery date").parse(fd.get("receivedOn"))!,
      deliveryNoteNo: formText.parse(fd.get("deliveryNoteNo")),
      note: formText.parse(fd.get("note")),
      lines,
      photos: await photosOf(fd),
      inStore: fd.get("place") === "store",
    }, Object.keys(same).filter((k) => same[k]), sentOf(fd));
  });
}

/** Goods that aren't what the client approved: back to the supplier, or the client is asked. */
export async function decideAside(_: FormState, fd: FormData): Promise<FormState> {
  const [receiptId, lineId] = [id, id].map((s, n) => s.parse(fd.get(n ? "lineId" : "receiptId")));
  if (fd.get("intent") === "back") return save("It goes back. The right one is still due.", (actor) => sendBack(actor, receiptId, lineId));
  return save("The client has it on their page now", async (actor) =>
    askAboutGoods(actor, receiptId, lineId, { title: required("Say what the client gets").pipe(z.string().max(300)).parse(fd.get("title")), detail: formText.parse(fd.get("detail")), dueOn: formDay("day").parse(fd.get("dueOn")) ?? addDays(today(), 2) }, await photosOf(fd)));
}

// Files ---------------------------------------------------------------------

export async function addFile(_: FormState, fd: FormData): Promise<FormState> {
  return save("File added", async (actor) => {
    if (isDemo((await requireStudio()).user.email)) throw new svc.ProcurementError(DEMO_LIMIT);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new svc.ProcurementError("Choose a file");
    if (file.size > MAX_FILE_BYTES) throw new svc.ProcurementError("Files can be up to 5 MB");
    await svc.addFile(actor, id.parse(fd.get("id")), {
      kind: z.enum(fileKindEnum.enumValues).parse(fd.get("kind")),
      name: cleanFileName(file.name),
      data: Buffer.from(await file.arrayBuffer()),
    });
  });
}

export async function deleteFile(_: FormState, fd: FormData): Promise<FormState> {
  return save("File removed", (actor) => svc.deleteFile(actor, id.parse(fd.get("id"))));
}

// Invoices ------------------------------------------------------------------

const invoiceSchema = z.object({
  invoiceNo: required("Enter the invoice number"),
  invoicedOn: formDay("invoice date").refine((v): v is string => !!v, "Enter the invoice date"),
  dueOn: formDay("due date"),
  netFils: formAmount("Amount").refine((v): v is number => !!v, "Enter the amount before VAT"),
  vatFils: formAmount("VAT").transform((v) => v ?? 0),
});

export async function addInvoice(_: FormState, fd: FormData): Promise<FormState> {
  return save("Invoice added", (actor) => {
    const d = invoiceSchema.parse(Object.fromEntries(fd));
    return svc.addInvoice(actor, id.parse(fd.get("id")), { ...d, invoicedOn: d.invoicedOn!, netFils: d.netFils! });
  });
}

export async function decideInvoice(_: FormState, fd: FormData): Promise<FormState> {
  const approve = fd.get("intent") === "approve";
  return save(approve ? "Invoice approved" : "Invoice rejected", (actor) =>
    svc.decideInvoice(actor, id.parse(fd.get("id")), approve, formText.parse(fd.get("reason"))),
  );
}

export async function clearFindings(_: FormState, fd: FormData): Promise<FormState> {
  return save("Reviewed", (actor) =>
    svc.clearFindings(actor, id.parse(fd.get("id")), required("Say what you checked").parse(fd.get("note"))),
  );
}

export async function payInvoice(_: FormState, fd: FormData): Promise<FormState> {
  return save("Marked as paid", (actor) =>
    svc.payInvoice(actor, id.parse(fd.get("id")), {
      paidOn: formDay("payment date").refine((v): v is string => !!v, "Enter the payment date").parse(fd.get("paidOn"))!,
      paymentRef: required("Enter the payment reference").parse(fd.get("paymentRef")),
    }),
  );
}
