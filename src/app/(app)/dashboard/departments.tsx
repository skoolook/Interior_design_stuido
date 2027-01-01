import Link from "next/link";
import type { DeptRow } from "@/lib/department-service";
import { readable } from "@/lib/made";
import { plural } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { DeskScene } from "@/components/desk-scene";
import { HealthPill } from "../team/departments/parts";

/** The whole office on one floor: a desk for each department with the pile that waits on it. */
export function Departments({ rows, runs, speaks }: { rows: DeptRow[]; runs: number; speaks: Tongue }) {
  const { t } = speaks;
  const open = rows.reduce((n, r) => n + r.open, 0);
  const late = rows.reduce((n, r) => n + r.late, 0);
  return (
    <section aria-labelledby="departments" className="panel mb-8 rounded-[2.25rem] p-6 sm:p-8" style={{ ["--tone" as string]: "#e6ecf6" }}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h2 id="departments" className="text-2xl font-semibold tracking-tight">{t("Your departments")}</h2>
          <p className="mt-1 text-pretty text-neutral-700">{t("{n} waiting, {m} late", { n: open, m: late })}.{runs > 0 && ` ${readable(speaks, `Fitwise did ${plural(runs, "step")} by itself this week`)}.`}</p>
        </div>
        <Link href="/team/departments" className="press rounded-full bg-white px-5 py-2.5 text-sm font-medium shadow-card">{t("See all work")}</Link>
      </div>
      <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 *:min-w-0 sm:grid-cols-3 xl:grid-cols-6">
        {rows.map((r) => (
          <li key={r.key}>
            <Link href={`/team/departments#${r.key}`} className="press flex h-full flex-col items-center rounded-3xl text-center">
              <DeskScene open={r.open} late={r.late} lit={(r.days.at(-1)?.count ?? 0) > 0} auto={r.auto} className="w-full max-w-44" />
              <span className="mt-3 block text-4xl font-semibold leading-none tracking-tight tabular-nums">{r.open}</span>
              <span className="mb-2 mt-1 block font-medium">{t(r.label)}</span>
              <HealthPill health={r.health} t={t} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
