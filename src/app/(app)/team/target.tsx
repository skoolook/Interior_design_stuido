import { aed } from "@/lib/leads";
import { ENGLISH, type Say } from "@/lib/say";

/** What was won this month against the target, with a mark for where the month is. */
export function TargetBar({ wonAed, targetAed, t = ENGLISH.t }: { t?: Say; wonAed: number; targetAed: number | null }) {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(new Date()).split("-").map(Number);
  const part = d / new Date(Date.UTC(y, m, 0)).getUTCDate();
  const pct = targetAed ? Math.round((wonAed / targetAed) * 100) : 0;
  return (
    <div>
      <p className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="text-3xl font-semibold tracking-tight tabular-nums">{aed(wonAed)}</span>
        <span className="text-sm text-neutral-600">{targetAed ? t("{n}% of {money}", { n: pct, money: aed(targetAed) }) : t("won this month")}</span>
      </p>
      {targetAed && (
        <span role="img" aria-label={t("{n}% of the target, {m}% of the month gone", { n: pct, m: Math.round(part * 100) })} className="relative mt-3 block h-2.5 rounded-full bg-neutral-200">
          <span className="grow-x block h-2.5 rounded-full bg-neutral-900" style={{ width: `${Math.min(100, pct)}%` }} />
          <span className="absolute -top-1 h-[1.125rem] w-0.5 rounded bg-neutral-500" style={{ insetInlineStart: `${Math.min(99.5, part * 100)}%` }} />
        </span>
      )}
    </div>
  );
}
