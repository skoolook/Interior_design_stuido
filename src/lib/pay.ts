/** Salaries: what someone gets for a month, and what the studio owes them when they leave. No database, so it can be unit-tested. */
import { plural } from "./procurement";

export type PayStatus = "draft" | "approved" | "paid";
export const PAY_SAYS: Record<PayStatus, string> = { draft: "To check", approved: "Approved, to pay", paid: "Paid" };

const DAY = 86_400_000;
const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const isMonth = (m: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const lastDay = (month: string) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
export const monthBefore = (month: string) => new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 2, 1)).toISOString().slice(0, 7);
export const monthName = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

type Stay = { joinedOn: string; leftOn: string | null };
/** Days of this month the person was employed. */
export function daysOf(p: Stay, month: string) {
  const from = Math.max(at(`${month}-01`), at(p.joinedOn)), to = Math.min(at(lastDay(month)), p.leftOn ? at(p.leftOn) : Infinity);
  return Math.max(0, Math.round((to - from) / DAY) + 1);
}

export type PayInput = {
  basicFils: number; allowanceFils: number;
  /** Employed this many days of a month that has so many. */
  days: number; monthDays: number;
  /** Half days, so 3 is a day and a half. */
  unpaidHalves: number;
  overtimeMinutes: number; hoursPerDay: number;
  commissionFils: number; extraFils: number; lessFils: number;
};
export type PayResult = { earnedFils: number; unpaidFils: number; overtimeFils: number; netFils: number };
/** An unpaid day is a thirtieth of the month. Overtime is the basic pay of an hour and a quarter more. */
export function payOf(i: PayInput): PayResult {
  const full = i.basicFils + i.allowanceFils;
  const earnedFils = i.days >= i.monthDays ? full : Math.round((full * i.days) / i.monthDays);
  const unpaidFils = Math.min(earnedFils, Math.round((full * i.unpaidHalves) / 60));
  const overtimeFils = Math.round((i.basicFils * i.overtimeMinutes * 1.25) / (30 * i.hoursPerDay * 60));
  return { earnedFils, unpaidFils, overtimeFils, netFils: earnedFils - unpaidFils + overtimeFils + i.commissionFils + i.extraFils - i.lessFils };
}

/**
 * End of service, as an estimate: 21 days of basic pay for each of the first five years and 30 for each after that,
 * from one full year on and never more than two years of pay.
 */
export function gratuity(p: Stay & { basicFils: number; allowanceFils: number }, on: string) {
  const years = (at(p.leftOn && p.leftOn < on ? p.leftOn : on) - at(p.joinedOn) + DAY) / DAY / 365;
  if (years < 1) return 0;
  const days = Math.min(years, 5) * 21 + Math.max(0, years - 5) * 30;
  return Math.min(Math.round((p.basicFils / 30) * days), 24 * (p.basicFils + p.allowanceFils));
}
export const hoursText = (minutes: number) => String(Math.round((minutes / 60) * 100) / 100);
/** What is worth a second look before the owner says yes, compared with the month before. */
export function payNotes(l: { name: string; netFils: number; days: number; monthDays: number; unpaidHalves: number; overtimeMinutes: number; offDays?: number }, before: { netFils: number } | null): string[] {
  const out: string[] = [];
  if (!before) out.push("First salary here");
  else if (before.netFils > 0 && Math.abs(l.netFils - before.netFils) * 10 >= before.netFils) out.push(`${Math.round((Math.abs(l.netFils - before.netFils) / before.netFils) * 100)}% ${l.netFils > before.netFils ? "more" : "less"} than last month`);
  if (l.days < l.monthDays) out.push(`Paid for ${l.days} of ${l.monthDays} days`);
  if (l.unpaidHalves) out.push(`${plural(l.unpaidHalves / 2, "unpaid day")}`);
  if (l.unpaidHalves !== (l.offDays ?? 0) * 2 && l.offDays) out.push(`${plural(l.offDays, "day")} without pay on the time off list`);
  if (l.overtimeMinutes > 144 * 60 / 3) out.push("Many extra hours");
  return out;
}
