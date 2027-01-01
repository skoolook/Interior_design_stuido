/** Site programme: the default plan and how a job is doing against it. No database, so it can be unit-tested. */
import { addDays, daysBetween } from "./procurement";

/** Usual steps of a fit-out and the share of the programme each takes. */
const STEPS: [name: string, share: number][] = [
  ["Drawings and approvals", 15],
  ["Site preparation", 8],
  ["First fix: partitions and MEP", 20],
  ["Ceilings, tiling and flooring", 20],
  ["Joinery and painting", 20],
  ["Furniture, lighting and styling", 10],
  ["Snagging and handover", 7],
];

export function defaultPlan(startOn: string, weeks: number) {
  const days = Math.max(STEPS.length, Math.round(weeks * 7));
  let passed = 0;
  return STEPS.map(([name, share]) => {
    const from = Math.round((passed / 100) * days);
    passed += share;
    return { name, startOn: addDays(startOn, from), dueOn: addDays(startOn, Math.max(from, Math.round((passed / 100) * days) - 1)) };
  });
}

export type Step = { name: string; startOn: string; dueOn: string; progress: number; blocker: string | null };

export function jobHealth(steps: Step[], today: string) {
  if (steps.length === 0) return null;
  const length = (s: Step) => daysBetween(s.startOn, s.dueOn) + 1;
  const total = steps.reduce((n, s) => n + length(s), 0);
  const done = steps.reduce((n, s) => n + (length(s) * s.progress) / 100, 0);
  // A step due today still has today to finish.
  const planned = steps.reduce((n, s) => n + (today <= s.startOn ? 0 : Math.min(length(s), daysBetween(s.startOn, today))), 0);
  const late = steps.filter((s) => s.progress < 100 && s.dueOn < today);
  const daysLate = late.reduce((n, s) => Math.max(n, daysBetween(s.dueOn, today)), 0);
  const progress = Math.floor((done / total) * 100);
  const plannedPct = Math.round((planned / total) * 100);
  const blocked = steps.filter((s) => s.blocker && s.progress < 100);
  const state = progress === 100 ? "done" : daysLate > 0 ? "late" : blocked.length || plannedPct - progress > 10 ? "risk" : "ok";
  return {
    progress,
    planned: plannedPct,
    daysLate,
    blocked,
    state: state as "done" | "late" | "risk" | "ok",
    now: steps.find((s) => s.progress < 100) ?? null,
    startOn: steps.reduce((d, s) => (s.startOn < d ? s.startOn : d), steps[0].startOn),
    endOn: steps.reduce((d, s) => (s.dueOn > d ? s.dueOn : d), steps[0].dueOn),
  };
}
export type Health = NonNullable<ReturnType<typeof jobHealth>>;
