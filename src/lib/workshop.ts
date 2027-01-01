/** What the studio makes itself: what a piece costs, and whether it is ready in time. No database, so it can be unit-tested. */
export const BUILD_STAGES = ["to_make", "making", "made", "out", "stopped"] as const;
export type BuildStage = (typeof BUILD_STAGES)[number];
export const BUILD_LABEL: Record<BuildStage, string> = { to_make: "To start", making: "Being made", made: "Made and checked", out: "On site", stopped: "Stopped" };
/** Where each stage can go by hand. A piece that isn't right goes back to the bench. */
export const NEXT: Record<BuildStage, BuildStage[]> = { to_make: ["making", "stopped"], making: ["made", "stopped"], made: ["out", "making"], out: ["made"], stopped: [] };
/** Still in the workshop, so there is work left on it. */
export const isOpen = (s: BuildStage) => s === "to_make" || s === "making";

export const hoursFils = (minutes: number, rateFils: number) => Math.round((minutes * rateFils) / 60);

type Cost = { stage: BuildStage; plannedMinutes: number; rateFils: number; plannedMaterialsFils: number; /** Hours written down so far, at the rate of their day. */ labourFils: number; /** Taken from the store for it. */ takenFils: number };
export const planFils = (b: Pick<Cost, "plannedMinutes" | "rateFils" | "plannedMaterialsFils">) => hoursFils(b.plannedMinutes, b.rateFils) + b.plannedMaterialsFils;
export const spentFils = (b: Pick<Cost, "labourFils" | "takenFils">) => b.labourFils + b.takenFils;
/**
 * What a piece adds to the spending of its job. Until it is made, at least the plan. What came from the store is
 * counted with everything else the job took from there, so it is left out here.
 */
export function jobShare(b: Cost) {
  return b.labourFils + (isOpen(b.stage) ? Math.max(0, planFils(b) - spentFils(b)) : 0);
}

export type Pace = "late" | "tight" | "ok";
/** Late: the day has passed. Tight: more hours are left than two people can work until then. */
export function paceOf(b: { stage: BuildStage; dueOn: string; plannedMinutes: number; minutes: number }, today: string): Pace {
  if (!isOpen(b.stage)) return "ok";
  if (b.dueOn < today) return "late";
  const days = Math.round((Date.parse(b.dueOn) - Date.parse(today)) / 86_400_000) + 1;
  return b.plannedMinutes - b.minutes > days * 2 * 8 * 60 ? "tight" : "ok";
}
/** "7.5" for 450 minutes. */
export const inHours = (minutes: number) => Math.round(minutes / 6) / 10;
