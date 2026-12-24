/** Words and small sums for work on site. No database, so it can be unit-tested. */
import { daysBetween } from "./procurement";

export const CREW = { supervision: "Supervision", civil: "Civil and masonry", gypsum: "Gypsum and ceilings", electrical: "Electrical", plumbing: "Plumbing", hvac: "AC", tiling: "Tiling", joinery: "Joinery", painting: "Painting", flooring: "Flooring", glass: "Glass and aluminium", fire: "Fire safety", cleaning: "Cleaning", helpers: "Helpers" } as const;
export type CrewKey = keyof typeof CREW;
export const CREW_KEYS = Object.keys(CREW) as CrewKey[];
export type Crew = Partial<Record<CrewKey, number>>;
export const headcount = (crew: Crew) => Object.values(crew).reduce((n, v) => n + (v ?? 0), 0);
export const crewText = (crew: Crew) => CREW_KEYS.filter((k) => crew[k]).map((k) => `${CREW[k]} ${crew[k]}`).join(", ");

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
