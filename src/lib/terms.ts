/** The contract while a job runs: when it must be finished, what held it up, and the money the client keeps back. No database, so it can be unit-tested. */
import { addDays, daysBetween } from "./procurement";

/** `ours` are the studio's own: kept on record, never claimed from the client. `say` is how the client reads it. */
export const CAUSES = {
  decision: { label: "Waiting for the client's decision", say: "a decision we were waiting for", ours: false },
  payment: { label: "Waiting for the client's payment", say: "a payment we were waiting for", ours: false },
  access: { label: "No access to the site", say: "no access to the site", ours: false },
  authority: { label: "Building or authority approval", say: "an approval from the building or an authority", ours: false },
  drawings: { label: "Drawings or details missing", say: "drawings or details we were waiting for", ours: false },
  others: { label: "Other contractors in the way", say: "work by other contractors", ours: false },
  force: { label: "Something nobody could foresee", say: "something nobody could foresee", ours: false },
  supplier: { label: "Our supplier is late", say: "", ours: true },
  crew: { label: "Not enough of our people", say: "", ours: true },
  rework: { label: "Work we had to do again", say: "", ours: true },
} as const;
export type CauseKey = keyof typeof CAUSES;
export const CAUSE_KEYS = Object.keys(CAUSES) as CauseKey[];
export const isCause = (v: unknown): v is CauseKey => typeof v === "string" && Object.hasOwn(CAUSES, v);

export type DelayStatus = "noted" | "sent" | "agreed" | "discuss" | "dropped";
export const DELAY_SAYS: Record<DelayStatus, string> = { noted: "No notice yet", sent: "With the client", agreed: "Agreed", discuss: "The client wants to talk", dropped: "Not claimed" };

export type Terms = { finishOn: string | null; noticeDays: number; penaltyFils: number; penaltyCapPct: number; retentionBps: number; defectsMonths: number };
/** Until someone enters what the contract says. 28 days is what many contracts here use, not a rule. */
export const USUAL: Terms = { finishOn: null, noticeDays: 28, penaltyFils: 0, penaltyCapPct: 10, retentionBps: 0, defectsMonths: 12 };

type Span = { startedOn: string; endedOn: string | null };
export const lasted = (d: Span, today: string) => Math.max(1, daysBetween(d.startedOn, d.endedOn ?? today) + (d.endedOn ? 1 : 0));
/** The last day to tell the client. */
export const noticeBy = (d: Pick<Span, "startedOn">, noticeDays: number) => addDays(d.startedOn, noticeDays);

/** Days lost, where two things on the same day count once. */
export function daysLost(list: Span[], today: string) {
  let n = 0;
  let upTo = "";
  for (const d of [...list].sort((a, b) => a.startedOn.localeCompare(b.startedOn))) {
    const end = d.endedOn ?? addDays(d.startedOn, lasted(d, today) - 1);
    const from = upTo && d.startedOn <= upTo ? addDays(upTo, 1) : d.startedOn;
    if (from <= end) n += daysBetween(from, end) + 1;
    if (end > upTo) upTo = end;
  }
  return n;
}

/** Where the job is heading against its contract, and what that can cost. */
export function exposure(t: Terms, endOn: string | null, daysLate: number, contractFils: number) {
  if (!t.finishOn || !endOn) return null;
  const heading = addDays(endOn, daysLate);
  const late = Math.max(0, daysBetween(t.finishOn, heading));
  return { heading, late, penaltyFils: Math.min(late * t.penaltyFils, Math.round((contractFils * t.penaltyCapPct) / 100)) };
}

/** The same day some months later, or the last day of a shorter month. */
export function monthsLater(day: string, months: number) {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** What stays with the client out of one stage. */
export const heldOf = (grossFils: number, bps: number) => Math.round((grossFils * bps) / 10_000);
/** Half at the handover, half when the defects period ends. */
export const halves = (totalFils: number): [number, number] => [Math.floor(totalFils / 2), totalFils - Math.floor(totalFils / 2)];
