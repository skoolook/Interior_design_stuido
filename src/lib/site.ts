/** Words and small sums for work on site. No database, so it can be unit-tested. */
import { daysBetween } from "./procurement";

export const CREW = { supervision: "Supervision", civil: "Civil and masonry", gypsum: "Gypsum and ceilings", electrical: "Electrical", plumbing: "Plumbing", hvac: "AC", tiling: "Tiling", joinery: "Joinery", painting: "Painting", flooring: "Flooring", glass: "Glass and aluminium", fire: "Fire safety", cleaning: "Cleaning", helpers: "Helpers" } as const;
export type CrewKey = keyof typeof CREW;
export const CREW_KEYS = Object.keys(CREW) as CrewKey[];
export type Crew = Partial<Record<CrewKey, number>>;
export const headcount = (crew: Crew) => Object.values(crew).reduce((n, v) => n + (v ?? 0), 0);
export const crewText = (crew: Crew, t: (trade: string) => string = (v) => v, comma = ", ") => CREW_KEYS.filter((k) => crew[k]).map((k) => `${t(CREW[k])} ${crew[k]}`).join(comma);

export type SnagStatus = "open" | "fixed" | "closed";
export const SNAG_SAYS: Record<SnagStatus, string> = { open: "To fix", fixed: "Ready to check", closed: "Closed" };
export type ChangeStatus = "draft" | "sent" | "approved" | "declined";
export const CHANGE_SAYS: Record<ChangeStatus, string> = { draft: "Not sent", sent: "With the client", approved: "Approved", declined: "Declined" };

export const MAX_SITE_PHOTOS = 6;
/** A report can be written or corrected for a week. After that it stays as it is, so it can be relied on later. */
export const REPORT_DAYS = 7;
export const canWrite = (day: string, today: string) => day <= today && daysBetween(day, today) <= REPORT_DAYS;

/** Margin of a change, in whole percent, or null when nothing is charged. */
export const changeMargin = (netFils: number, costFils: number) => (netFils > 0 ? Math.floor(((netFils - costFils) / netFils) * 100) : null);

type Stage = { net: number; vat: number; paidOn: string | null; dueOn: string; /** Came in as parts. */ got?: number };
/** What a job costs the client, VAT included: what was signed, what they approved since, and what is left to pay. Null while the payment stages don't match the contract. */
export function priceStory(stages: Stage[], approved: { title: string; netFils: number; vatFils: number }[], contractFils: number) {
  const sum = (of: (s: Stage) => number) => stages.reduce((t, s) => t + of(s), 0);
  // The contract is kept in whole dirhams.
  if (!stages.length || Math.abs(sum((s) => s.net) - contractFils) >= 100 * (1 + approved.length)) return null;
  const totalFils = sum((s) => s.net + s.vat);
  const changes = approved.filter((c) => c.netFils).map((c) => ({ title: c.title, fils: c.netFils + c.vatFils }));
  const paidFils = sum((s) => (s.paidOn ? s.net + s.vat : (s.got ?? 0)));
  const next = stages.filter((s) => !s.paidOn && s.net).sort((a, b) => a.dueOn.localeCompare(b.dueOn))[0];
  return { signedFils: totalFils - changes.reduce((t, c) => t + c.fils, 0), changes, totalFils, paidFils, leftFils: totalFils - paidFils, next: next ? { fils: next.net + next.vat - (next.got ?? 0), dueOn: next.dueOn } : null };
}
