import { ENGLISH, type Say } from "@/lib/say";
import { cx } from "@/components/ui";

export function ScoreBadge({ score, t = ENGLISH.t }: { score: number; t?: Say }) {
  const tone =
    score >= 70 ? "bg-neutral-900 text-white" : score >= 45 ? "bg-neutral-200 text-neutral-900" : "bg-neutral-100 text-neutral-600";
  return (
    <span className={cx("inline-flex min-w-9 justify-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums", tone)} title={t("Lead score out of 100")}>
      {score}
    </span>
  );
}

export function Tag({ children, tone = "quiet" }: { children: React.ReactNode; tone?: "quiet" | "amber" | "red" | "solid" | "outline" }) {
  const styles = {
    quiet: "bg-neutral-100 text-neutral-700",
    amber: "bg-amber-100 text-amber-900",
    red: "bg-red-100 text-red-800",
    solid: "bg-neutral-900 text-white",
    outline: "bg-white text-neutral-800 ring-1 ring-inset ring-neutral-300",
  }[tone];
  return <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium", styles)}>{children}</span>;
}
