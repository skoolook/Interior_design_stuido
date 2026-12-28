import Link from "next/link";
import type { DeptRow } from "@/lib/department-service";
import { readMore, readable } from "@/lib/made";
import { plural } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { DeskScene } from "@/components/desk-scene";
import { DaysTrail, HealthPill } from "../team/departments/parts";

/** Every department at a glance: the pile on its desk, how it is going, and what is on top. */
export function Departments({ rows, runs, speaks }: { rows: DeptRow[]; runs: number; speaks: Tongue }) {
  const { t } = speaks;
  const open = rows.reduce((n, r) => n + r.open, 0);
  const late = rows.reduce((n, r) => n + r.late, 0);
  return (
    <section aria-labelledby="departments" className="mb-8">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="departments" className="text-lg font-semibold tracking-tight">{t("Your departments")}</h2>
        <p className="text-sm text-neutral-600">{t("{n} waiting, {m} late", { n: open, m: late })}{runs > 0 && `. ${readable(speaks, `Fitwise did ${plural(runs, "step")} by itself this week`)}`}. <Link href="/team/departments" className="font-medium text-neutral-900 underline underline-offset-4">{t("See all work")}</Link></p>
      </div>
      <ul className="grid gap-4 *:min-w-0 sm:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => (
          <li key={r.key}>
            <Link href={`/team/departments#${r.key}`} className="lift flex h-full flex-col rounded-3xl border border-black/5 bg-white p-5 shadow-card">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0">
                  <span className="block font-semibold tracking-tight">{t(r.label)}</span>
                  <span className="mt-2 block text-4xl font-semibold tracking-tight tabular-nums">{r.open}</span>
                  <span className="block text-sm text-neutral-600">{t(r.open === 1 ? "thing waiting" : "things waiting")}</span>
                </span>
                <DeskScene open={r.open} late={r.late} lit={(r.days.at(-1)?.count ?? 0) > 0} auto={r.auto} className="-mt-1 w-32 shrink-0" />
              </span>
              <span className="mt-3 flex flex-wrap items-center gap-2 text-sm"><HealthPill health={r.health} t={t} /><span className="text-neutral-600">{readable(speaks, r.health.why)}</span></span>
              <span className="mb-4 mt-4 block space-y-1.5 border-t border-neutral-100 pt-3 text-sm">
                {r.list.slice(0, 2).map((p) => <span key={p.key} className="flex justify-between gap-3"><span dir="auto" className="min-w-0 truncate">{readMore(speaks, p.title)}</span><bdi className="shrink-0 text-neutral-600">{/^(Whoever is free|A manager)$/.test(p.who) ? t(p.who) : p.who.split(" ")[0]}</bdi></span>)}
                {!r.list.length && <span className="block text-neutral-600">{t("All clear")}</span>}
              </span>
              <span className="mt-auto flex items-end justify-between gap-4"><DaysTrail days={r.days} speaks={speaks} /><span className="shrink-0 text-xs text-neutral-600">{t("{n} done in 7 days", { n: r.now })}</span></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
