import { cx } from "@/components/ui";

export function ScoreBadge({ score }: { score: number }) {
  const tone =
    score >= 70 ? "bg-teal-700 text-white" : score >= 45 ? "bg-teal-100 text-teal-900" : "bg-stone-100 text-stone-600";
  return (
    <span className={cx("inline-flex min-w-9 justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums", tone)} title="Lead score out of 100">
      {score}
    </span>
  );
}

export function Tag({ children, tone = "stone" }: { children: React.ReactNode; tone?: "stone" | "amber" | "red" | "teal" | "violet" }) {
  const styles = {
    stone: "bg-stone-100 text-stone-700",
    amber: "bg-amber-100 text-amber-900",
    red: "bg-red-100 text-red-800",
    teal: "bg-teal-100 text-teal-900",
    violet: "bg-violet-100 text-violet-900",
  }[tone];
  return <span className={cx("inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-medium", styles)}>{children}</span>;
}
