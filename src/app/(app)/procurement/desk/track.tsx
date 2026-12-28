import { cx } from "@/components/ui";
import type { Tongue } from "@/lib/say";
import { SAFETY_LABEL, STEP_LABEL, type Risk, type Safety, type Step } from "@/lib/supply";
import { Tag } from "../../leads/badges";

/** The road of one order, from the approval to the site, with the step it stands at. */
export function Track({ steps, speaks: { t, day } }: { steps: Step[]; speaks: Pick<Tongue, "t" | "day"> }) {
  const next = steps.find((s) => s.state !== "done");
  const says = { done: "Done", now: "Next", late: "Late", ahead: "Later" } as const;
  return (
    <div>
      <ol className="flex" aria-label={t("Steps of this order")}>
        {steps.map((s, n) => (
          <li key={s.key} className="relative min-w-0 flex-1 text-center text-xs">
            {n > 0 && <span aria-hidden className={cx("absolute end-1/2 top-[0.6875rem] h-0.5 w-full", steps[n - 1].state === "done" ? "bg-neutral-900" : "bg-neutral-200")} />}
            <span aria-hidden className={cx("relative z-10 mx-auto grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold", s.state === "done" ? "bg-neutral-900 text-white" : s.state === "late" ? "bg-red-700 text-[#fff]" : s === next ? "border-2 border-neutral-900 bg-white" : "border border-neutral-400 bg-white")}>{s.state === "done" ? "✓" : s.state === "late" ? "!" : ""}</span>
            <span className={cx("mt-1.5 hidden px-0.5 leading-tight sm:block", s === next ? "font-semibold" : "text-neutral-600")}>{t(STEP_LABEL[s.key])}</span>
            <span className="sr-only">{t(STEP_LABEL[s.key])}: {t(says[s.state])}</span>
          </li>
        ))}
      </ol>
      {next && <p className="mt-3 text-sm">{t("Next: {step}", { step: t(STEP_LABEL[next.key]) })}{next.by && <span className={next.state === "late" ? "font-medium text-red-700" : "text-neutral-600"}>{t(", ")}{t(next.state === "late" ? "was due on {day}" : "by {day}", { day: day(next.by) })}</span>}</p>}
    </div>
  );
}
export const SafetyTag = ({ safety, t }: { safety: Safety; t: Tongue["t"] }) => <Tag tone={safety === "risk" ? "red" : safety === "watch" ? "amber" : "solid"}>{t(SAFETY_LABEL[safety])}</Tag>;
export function Risks({ risks }: { risks: Risk[] }) {
  if (!risks.length) return null;
  return (
    <ul className="mt-4 space-y-3 text-sm">
      {risks.map((r) => (
        <li key={r.key} className="flex gap-3">
          <span aria-hidden className={cx("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", r.high ? "bg-red-700" : "bg-amber-500")} />
          <span><span className="font-medium">{r.say}</span><span className="block text-neutral-600">{r.act}</span></span>
        </li>
      ))}
    </ul>
  );
}
