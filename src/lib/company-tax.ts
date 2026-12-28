/** Corporate tax in the UAE, as an estimate through the year. No database, so it can be unit-tested. Rules checked in December 2026. */
export const FREE_FILS = 375_000_00;
export const RATE_PCT = 9;
/** Small business relief: this much revenue at most, in years that end by this day. */
export const RELIEF_FILS = 3_000_000_00;
export const RELIEF_UNTIL = "2029-12-31";

export type TaxYear = { from: string; to: string; dueOn: string };
const dayOf = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
/** The financial year a day falls in. The return and the payment are due nine months after it ends. */
export function taxYear(on: string, startMonth: number): TaxYear {
  const y = Number(on.slice(0, 4)) - (Number(on.slice(5, 7)) < startMonth ? 1 : 0), m = startMonth - 1;
  return { from: dayOf(y, m, 1), to: dayOf(y + 1, m, 0), dueOn: dayOf(y + 1, m + 9, 0) };
}
export type TaxFigures = { incomeFils: number; suppliersFils: number; spentFils: number; salariesFils: number; otherFils: number };
export function estimate(f: TaxFigures, year: TaxYear, relief: boolean) {
  const costsFils = f.suppliersFils + f.spentFils + f.salariesFils + f.otherFils, profitFils = f.incomeFils - costsFils;
  const reliefOpen = f.incomeFils <= RELIEF_FILS && year.to <= RELIEF_UNTIL;
  const fullFils = Math.round((Math.max(0, profitFils - FREE_FILS) * RATE_PCT) / 100);
  return { costsFils, profitFils, reliefOpen, fullFils, taxFils: relief && reliefOpen ? 0 : fullFils };
}
