/** What is left of an invoice after its credit notes. No database, so it can be unit-tested. */
export type Billed = { netFils: number; vatFils: number; creditNetFils: number; creditVatFils: number };
export const leftNet = (p: Billed) => p.netFils - p.creditNetFils;
export const leftOf = (p: Billed) => leftNet(p) + p.vatFils - p.creditVatFils;

/** The VAT that goes with a credit. The last fil of an invoice is credited together with the last of its VAT. */
export function creditVat(p: Billed, netFils: number) {
  const vatLeft = p.vatFils - p.creditVatFils;
  return netFils === leftNet(p) ? vatLeft : Math.min(vatLeft, Math.round((netFils * p.vatFils) / p.netFils));
}

type Invoice = Billed & { id: string; invoicedOn: string | null; paidOn: string | null; hold: number | null };
/** The job got smaller than what is invoiced: which invoice to credit, and how much. Unpaid ones first, so no money has to go back. */
export function creditDue<T extends Invoice>(rows: T[], contractFils: number): { payment: T; netFils: number } | null {
  // A stage that isn't invoiced yet can simply be made smaller.
  if (rows.some((r) => !r.invoicedOn && !r.hold)) return null;
  const over = rows.reduce((s, r) => s + leftNet(r), 0) - contractFils;
  // The contract is kept in whole dirhams.
  if (contractFils <= 0 || over < 100) return null;
  const [p] = rows.filter((r) => r.invoicedOn && leftNet(r) > 0).sort((a, b) => Number(!!a.paidOn) - Number(!!b.paidOn) || b.invoicedOn!.localeCompare(a.invoicedOn!) || a.id.localeCompare(b.id));
  return p ? { payment: p, netFils: Math.min(over, leftNet(p)) } : null;
}
