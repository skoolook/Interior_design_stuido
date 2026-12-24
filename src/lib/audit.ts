/** Checks run on every supplier bill, every time it is looked at. No database, so it can be unit-tested. */
import type { InvoiceStatus } from "@/db/schema";
import { checkInvoice, dayText, daysBetween, type MatchCode } from "./procurement";

export type Level = "high" | "medium" | "low";
export type Finding = {
  code: MatchCode | "duplicate" | "same_amount" | "no_trn" | "self_approved" | "before_order" | "licence" | "overdue" | "no_scan";
  level: Level;
  text: string;
};

type Bill = {
  id: string;
  invoiceNo: string;
  invoicedOn: string;
  dueOn: string | null;
  netFils: number;
  vatFils: number;
  status: InvoiceStatus;
  poId: string;
  createdAt: Date;
  createdById: string | null;
  decidedById: string | null;
};

/** "INV-0042", "inv 42" and "INV42" are the same number written three ways. */
export const plainNumber = (no: string) =>
  no
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "")
    .replace(/(^|\D)0+(?=\d)/g, "$1");

const settled = (b: { status: InvoiceStatus }) => b.status === "approved" || b.status === "paid";

export function auditBill(i: {
  bill: Bill;
  po: { netFils: number; subtotalFils: number; advancePct: number; vatPct: number; approvedOn: string | null };
  supplier: { trn: string | null; licenceExpiry: string | null };
  acceptedFils: number;
  hasScan: boolean;
  /** The supplier's other bills, without rejected ones. */
  others: Bill[];
  today: string;
}): Finding[] {
  const { bill, others } = i;
  const out: Finding[] = [];
  // A bill waiting for approval is measured against all that went before; a settled one against those entered earlier.
  const before = others.filter((o) => o.poId === bill.poId && settled(o) && (!settled(bill) || o.createdAt < bill.createdAt));
  for (const m of checkInvoice({
    po: i.po,
    acceptedFils: i.acceptedFils,
    alreadyBilledFils: before.reduce((s, o) => s + o.netFils, 0),
    netFils: bill.netFils,
    vatFils: bill.vatFils,
  }))
    out.push({ ...m, level: "high" });

  const twin = others.find((o) => plainNumber(o.invoiceNo) === plainNumber(bill.invoiceNo));
  if (twin) out.push({ code: "duplicate", level: "high", text: `Looks like invoice ${twin.invoiceNo}, already entered` });
  else {
    const same = others.find((o) => o.netFils === bill.netFils && Math.abs(daysBetween(o.invoicedOn, bill.invoicedOn)) <= 45);
    if (same) out.push({ code: "same_amount", level: "medium", text: `Same amount as ${same.invoiceNo} of ${dayText(same.invoicedOn)}` });
  }
  if (bill.vatFils > 0 && !i.supplier.trn)
    out.push({ code: "no_trn", level: "high", text: "Charges VAT, but the supplier has no VAT number on file" });
  if (settled(bill) && bill.decidedById && bill.decidedById === bill.createdById)
    out.push({ code: "self_approved", level: "medium", text: "Entered and approved by the same person" });
  if (i.po.approvedOn && bill.invoicedOn < i.po.approvedOn)
    out.push({ code: "before_order", level: "medium", text: `Dated before the order was approved on ${dayText(i.po.approvedOn)}` });
  if (i.supplier.licenceExpiry && i.supplier.licenceExpiry < bill.invoicedOn)
    out.push({ code: "licence", level: "medium", text: `Trade licence had expired on ${dayText(i.supplier.licenceExpiry)}` });
  if (bill.status !== "paid" && bill.dueOn && bill.dueOn < i.today)
    out.push({ code: "overdue", level: "medium", text: `Payment was due on ${dayText(bill.dueOn)}` });
  if (!i.hasScan) out.push({ code: "no_scan", level: "low", text: "No invoice file attached to the order" });
  return out;
}
