/** Double-entry journal and VAT totals from supplier bills. No database, so it can be unit-tested. */
import type { InvoiceStatus } from "@/db/schema";

export type LedgerBill = {
  invoiceNo: string;
  supplier: string;
  job: string;
  poNumber: string;
  invoicedOn: string;
  paidOn: string | null;
  paymentRef: string | null;
  netFils: number;
  vatFils: number;
  status: InvoiceStatus;
  /** Spent without an order. */
  spent?: boolean;
};
export type Codes = { codeMaterials: string; codeInputVat: string; codePayables: string; codeBank: string; codeCosts: string };
export type JournalLine = {
  date: string;
  entry: string;
  code: string;
  account: string;
  contact: string;
  reference: string;
  job: string;
  debitFils: number;
  creditFils: number;
};
export type Period = { from: string; to: string };

const inside = (day: string, p: Period) => day >= p.from && day <= p.to;

/** Bills count from their invoice date once approved; payments from the day they were made. */
export function journal(bills: LedgerBill[], codes: Codes, period: Period): JournalLine[] {
  const out: JournalLine[] = [];
  const post = (b: LedgerBill, date: string, entry: string, reference: string, lines: [code: string, account: string, debit: number, credit: number][]) => {
    if (!inside(date, period)) return;
    for (const [code, account, debitFils, creditFils] of lines)
      if (debitFils || creditFils) out.push({ date, entry, code, account, contact: b.supplier, reference, job: b.job, debitFils, creditFils });
  };
  for (const b of bills) {
    if (b.status !== "approved" && b.status !== "paid") continue;
    const gross = b.netFils + b.vatFils;
    post(b, b.invoicedOn, `${b.spent ? "Spent:" : "Bill"} ${b.invoiceNo}`, b.poNumber, [
      b.spent ? [codes.codeCosts, "Job and office costs", b.netFils, 0] : [codes.codeMaterials, "Materials", b.netFils, 0],
      [codes.codeInputVat, "Input VAT", b.vatFils, 0],
      [codes.codePayables, "Accounts payable", 0, gross],
    ]);
    if (b.status === "paid" && b.paidOn)
      post(b, b.paidOn, `${b.spent ? "Paid:" : "Payment"} ${b.invoiceNo}`, b.paymentRef ?? "", [
        [codes.codePayables, "Accounts payable", gross, 0],
        [codes.codeBank, "Bank", 0, gross],
      ]);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export const quarterOf = (day: string) => `${day.slice(0, 4)} Q${Math.ceil(Number(day.slice(5, 7)) / 3)}`;

export type VatQuarter = { quarter: string; outNetFils: number; outVatFils: number; inNetFils: number; inVatFils: number; /** Above 0: to pay. Below: to get back. */ dueFils: number };
/** Both sides of the VAT, newest calendar quarter first. Credit notes come in with a minus. */
export function vatByQuarter(billed: { on: string; netFils: number; vatFils: number }[], bills: LedgerBill[]): VatQuarter[] {
  const all = new Map<string, VatQuarter>();
  const at = (quarter: string) => all.get(quarter) ?? all.set(quarter, { quarter, outNetFils: 0, outVatFils: 0, inNetFils: 0, inVatFils: 0, dueFils: 0 }).get(quarter)!;
  for (const b of billed) { const q = at(quarterOf(b.on)); q.outNetFils += b.netFils; q.outVatFils += b.vatFils; q.dueFils += b.vatFils; }
  for (const v of inputVat(bills)) { const q = at(v.quarter); q.inNetFils += v.netFils; q.inVatFils += v.vatFils; q.dueFils -= v.vatFils; }
  return [...all.values()].sort((a, b) => b.quarter.localeCompare(a.quarter));
}

/** VAT on approved bills, newest calendar quarter first. */
export function inputVat(bills: LedgerBill[]) {
  const totals = new Map<string, { quarter: string; count: number; netFils: number; vatFils: number }>();
  for (const b of bills) {
    if (b.status !== "approved" && b.status !== "paid") continue;
    const quarter = quarterOf(b.invoicedOn);
    const t = totals.get(quarter) ?? { quarter, count: 0, netFils: 0, vatFils: 0 };
    totals.set(quarter, { quarter, count: t.count + 1, netFils: t.netFils + b.netFils, vatFils: t.vatFils + b.vatFils });
  }
  return [...totals.values()].sort((a, b) => b.quarter.localeCompare(a.quarter));
}
