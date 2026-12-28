import type { Health } from "@/lib/execution";
import { daysBetween } from "@/lib/procurement";
import { ENGLISH, type Say, type Tongue } from "@/lib/say";
import type { JobRow } from "@/lib/studio-data";
import { cx } from "@/components/ui";
import { Tag } from "../leads/badges";

export function HealthTag({ health, t = ENGLISH.t }: { health: Health | null; t?: Say }) {
  if (!health) return <Tag>{t("No programme")}</Tag>;
  if (health.state === "done") return <Tag tone="solid">{t("Finished")}</Tag>;
  if (health.state === "late") return <Tag tone="red">{t(health.daysLate === 1 ? "{n} day late" : "{n} days late", { n: health.daysLate })}</Tag>;
  if (health.state === "risk") return <Tag tone="amber">{health.blocked.length ? t("Held up") : t("Behind plan")}</Tag>;
  return <Tag tone="outline">{t("On track")}</Tag>;
}

/** Progress, with a mark where the job should be by today. */
export function ProgressBar({ health, t = ENGLISH.t }: { health: Health; t?: Say }) {
  return (
    <span role="img" aria-label={t("{n}% done, {m}% planned", { n: health.progress, m: health.planned })} className="relative block h-2 rounded-full bg-neutral-200">
      <span className={cx("grow-x block h-2 rounded-full", health.state === "late" ? "bg-red-700" : "bg-neutral-900")} style={{ width: `${health.progress}%` }} />
      {health.state !== "done" && <span className="absolute -top-1 h-4 w-0.5 rounded bg-neutral-500" style={{ insetInlineStart: `${Math.min(99.5, health.planned)}%` }} />}
    </span>
  );
}

/** The programme as bars on a calendar. */
export function Timeline({ steps, health, today, say: { t, day } = ENGLISH }: { say?: Tongue; steps: JobRow["steps"]; health: Health; today: string }) {
  const span = daysBetween(health.startOn, health.endOn) + 1;
  const at = (on: string) => (daysBetween(health.startOn, on) / span) * 100;
  const marker = today >= health.startOn && today <= health.endOn;
  return (
    <div className="overflow-x-auto p-5" tabIndex={0} role="region" aria-label={t("Timeline")}>
      <div className="min-w-[34rem]">
        <div className="mb-3 flex justify-between ps-52 text-xs text-neutral-600"><span>{day(health.startOn)}</span><span>{day(health.endOn)}</span></div>
        <div className="relative">
          {marker && (
            <div aria-hidden className="pointer-events-none absolute inset-y-0 start-52 end-0">
              <span className="absolute inset-y-0 w-px bg-red-700" style={{ insetInlineStart: `${at(today)}%` }} />
            </div>
          )}
          <ul className="space-y-3">
            {steps.map((s) => {
              const late = s.progress < 100 && s.dueOn < today;
              return (
                <li key={s.id} className="grid grid-cols-[12rem_1fr] items-center gap-4 text-sm">
                  <span className="truncate" title={t(s.name)}><bdi>{t(s.name)}</bdi></span>
                  <span className="relative block h-7">
                    <span
                      className={cx("absolute inset-y-0 overflow-hidden rounded-lg", late ? "bg-red-100" : "bg-neutral-200")}
                      style={{ insetInlineStart: `${at(s.startOn)}%`, width: `${((daysBetween(s.startOn, s.dueOn) + 1) / span) * 100}%` }}
                      title={`${t("{day} to {to}", { day: day(s.startOn), to: day(s.dueOn) })}, ${s.progress}%`}
                    >
                      <span className={cx("grow-x block h-full", late ? "bg-red-700" : "bg-neutral-900")} style={{ width: `${s.progress}%` }} />
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
