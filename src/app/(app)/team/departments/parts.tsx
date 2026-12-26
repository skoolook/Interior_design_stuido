import type { healthOf } from "@/lib/depts";
import { dayTip } from "@/lib/depts";
import { Tag } from "../../leads/badges";

export const HealthPill = ({ health }: { health: ReturnType<typeof healthOf> }) => <Tag tone={health.state === "bad" ? "red" : health.state === "watch" ? "amber" : "quiet"}>{health.label}</Tag>;

/** Steps finished on each of the last days, today at the right. */
export function DaysTrail({ days, className = "h-8" }: { days: { day: string; count: number }[]; className?: string }) {
  const top = Math.max(1, ...days.map((d) => d.count));
  return (
    <span role="img" aria-label={`Done in the last ${days.length} days: ${days.reduce((n, d) => n + d.count, 0)}`} className={`flex items-end gap-0.5 ${className}`}>
      {days.map((d) => <span key={d.day} title={dayTip(d)} className="flex h-full w-2.5 items-end"><span className={`block w-full rounded-t-[4px] ${d.count ? "bg-[var(--cash-in)]" : "bg-neutral-200"}`} style={{ height: d.count ? `${Math.max(12, (d.count / top) * 100)}%` : 3 }} /></span>)}
    </span>
  );
}
