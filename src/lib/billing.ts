/** Who an invoice is made out to, and the dates of UAE e-invoicing. No database, so it can be unit-tested. */
export const EMIRATES = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah", "Outside the UAE"] as const;
export type Emirate = (typeof EMIRATES)[number];
export type BillTo = { kind: "company" | "person"; name: string; address: string; emirate: Emirate | null; /** Null with `noTrn`: they said they aren't registered for VAT. */ trn: string | null; noTrn: boolean };

export const isTrn = (v: string) => /^\d{15}$/.test(v);
/** The tax identification number is the first ten digits of the TRN. E-invoicing finds a company by it. */
export const tinOf = (trn: string) => trn.slice(0, 10);

/** What is missing before an invoice can be made out properly, or null. */
export function billProblem(b: BillTo | null): string | null {
  if (!b?.name.trim()) return "the name to put on the invoice";
  if (!b.address.trim()) return "the address";
  if (!b.emirate) return "the emirate";
  if (b.kind === "company" && !b.trn && !b.noTrn) return "the VAT number, or a tick that they have none";
  return null;
}

/** As the Federal Tax Authority and the Ministry of Finance gave them, checked in December 2026. */
export const E_INVOICING = [
  { who: "Yearly revenue of AED 50 million or more", provider: "2026-10-30", start: "2027-01-01" },
  { who: "Yearly revenue below AED 50 million", provider: "2027-03-31", start: "2027-07-01" },
] as const;
