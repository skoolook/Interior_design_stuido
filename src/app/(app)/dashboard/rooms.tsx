import Link from "next/link";
import { ENGLISH, type Tongue } from "@/lib/say";
import type { JobRow } from "@/lib/studio-data";
import { RoomProgress } from "@/components/room-progress";
import { HealthTag, ProgressBar } from "../projects/parts";

/** The jobs on site as rooms that are being finished. */
export function Rooms({ jobs, margin, speaks = ENGLISH }: { speaks?: Tongue; jobs: JobRow[]; /** Percent for a job, where the viewer may see it. */ margin?: (id: string) => { pct: number | null; low: boolean } | null }) {
  const live = jobs.filter((j) => !j.over && j.health);
  if (!live.length) return null;
  const { t } = speaks;
  return (
    <section aria-labelledby="rooms" className="mb-8">
      <div className="mb-3 flex items-baseline justify-between gap-4"><h2 id="rooms" className="text-lg font-semibold tracking-tight">{t("Being built")}</h2><Link href="/projects" className="text-sm font-medium underline-offset-4 hover:underline">{t("All projects")}</Link></div>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {live.slice(0, 6).map((j) => (
          <li key={j.id}>
            <Link href={`/projects/${j.id}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
              <RoomProgress id={j.id} progress={j.health!.progress} className="h-36" />
              <span className="block p-5">
                <span className="flex items-start justify-between gap-3"><span dir="auto" className="min-w-0 truncate rtl:line-clamp-2 rtl:whitespace-normal rtl:text-right font-semibold tracking-tight">{j.title}</span><span className="shrink-0 whitespace-nowrap"><HealthTag health={j.health} t={t} /></span></span>
                <span className="mb-2 mt-3 flex items-baseline justify-between gap-3"><span className="text-3xl font-semibold tracking-tight tabular-nums">{j.health!.progress}%</span><span dir="auto" className="min-w-0 truncate text-sm text-neutral-600">{j.health!.blocked[0]?.blocker ?? (j.health!.now && t(j.health!.now.name))}</span></span>
                <ProgressBar health={j.health!} t={t} />
                {margin && <Margin m={margin(j.id)} t={t} />}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const Margin = ({ m, t }: { t: Tongue["t"]; m: { pct: number | null; low: boolean } | null }) => <span className="mt-3 flex justify-between text-sm"><span className="text-neutral-600">{t("Margin")}</span><span className={m?.low ? "font-semibold text-red-700" : "font-semibold"}>{m?.pct == null ? t("Not known yet") : m.low ? t("{pct}, below your minimum", { pct: `${m.pct}%` }) : `${m.pct}%`}</span></span>;
