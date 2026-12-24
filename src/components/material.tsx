import { cx } from "./ui";

const FINISHES = ["oak", "marble", "terrazzo", "brass", "fluted", "linen", "clay", "sage"];

/** A material finish for a job. The same job always gets the same one, so it can be spotted at a glance. */
export function Material({ id, className }: { id: string; className?: string }) {
  let n = 0;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return <span aria-hidden className={cx("mat block", `mat-${FINISHES[n % FINISHES.length]}`, className)} />;
}
