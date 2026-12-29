import Link from "next/link";
import type { LeadStage } from "@/db/schema";
import { OPEN_STAGES, STAGE_LABEL, aed } from "@/lib/leads";
import { readMore } from "@/lib/made";
import { moneyShort } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { Material } from "@/components/material";
import { cx } from "@/components/ui";

type Deal = { id: string; clientName: string; stage: LeadStage; budgetMaxAed: number | null };
const MOST = 10;
const at = (s: LeadStage) => OPEN_STAGES.indexOf(s);

/** The open deals as slabs in a stone yard: height is money on one scale from the ground up, the marks under a name are steps done. */
export function Slabs({ deals, speaks }: { deals: Deal[]; speaks: Tongue }) {
  const { t } = speaks;
  const shown = deals.filter((d) => d.budgetMaxAed).sort((a, b) => b.budgetMaxAed! - a.budgetMaxAed!).slice(0, MOST).sort((a, b) => at(b.stage) - at(a.stage) || b.budgetMaxAed! - a.budgetMaxAed!);
  const top = Math.max(1, ...shown.map((d) => d.budgetMaxAed!));
  const total = deals.reduce((s, d) => s + (d.budgetMaxAed ?? 0), 0);
  return (
    <section aria-labelledby="deals" className="panel mb-8 overflow-hidden rounded-[2.25rem]" style={{ ["--tone" as string]: "#f3e7d8" }}>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 p-6 pb-0 sm:p-8 sm:pb-0">
        <div>
          <h2 id="deals" className="font-medium text-neutral-700">{t("Open deals")}</h2>
          <p className="mt-1 text-4xl font-semibold tracking-[-0.04em] tabular-nums sm:text-5xl">{moneyShort(total * 100)}</p>
        </div>
        <Link href={deals.length ? "/leads" : "/leads/new"} className="press rounded-full bg-white px-5 py-2.5 text-sm font-medium shadow-card">{t(deals.length ? "See as a list" : "Add a lead")}</Link>
      </div>
      {shown.length > 0 && (
        <div className="overflow-x-auto [scrollbar-width:none]" tabIndex={0} role="region" aria-label={t("Open deals by value and step")}>
          <div className="min-w-max">
            <ul className="flex items-end gap-3 px-6 pt-12 sm:gap-4 sm:px-8">
              {shown.map((d, n) => {
                
                return (
                  <li key={d.id} className="group relative w-24 max-w-40 grow sm:w-[5.5rem]">
                    <span aria-hidden className={cx("pointer-events-none absolute -top-9 z-10 hidden whitespace-nowrap rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white group-focus-within:block group-hover:block", n < 2 ? "start-0" : n > shown.length - 3 ? "end-0" : "left-1/2 -translate-x-1/2")}>{t(STAGE_LABEL[d.stage])}</span>
                    <Link href={`/leads/${d.id}`} aria-label={`${d.clientName}, ${aed(d.budgetMaxAed)}, ${readMore(speaks, STAGE_LABEL[d.stage])}`} className="flex h-44 items-end rounded-t-lg outline-offset-4 sm:h-56">
                      <span className="tower slab block w-full rounded-t-lg" style={{ height: `${Math.max(10, (d.budgetMaxAed! / top) * 100)}%`, animationDelay: `${n * 60}ms` }}><Material id={d.id} className="h-full rounded-t-lg" /></span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div aria-hidden className="mat mat-fluted h-4 shadow-[0_10px_18px_-8px_rgb(60_30_10/0.5)]" />
            <ul aria-hidden className="flex gap-3 px-6 pb-6 pt-4 sm:gap-4 sm:px-8 sm:pb-8">
              {shown.map((d) => (
                <li key={d.id} className="w-24 max-w-40 grow sm:w-[5.5rem]">
                  <span dir="auto" className="block truncate text-sm font-medium">{d.clientName}</span>
                  <span className="block text-sm tabular-nums text-neutral-700">{moneyShort(d.budgetMaxAed! * 100).replace("AED ", "")}</span>
                  <span className="mt-2 flex gap-1">{OPEN_STAGES.map((s, k) => <span key={s} className={cx("h-1.5 flex-1 rounded-full", k <= at(d.stage) ? "bg-neutral-900" : "bg-neutral-300")} />)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      <p className="px-6 pb-6 text-pretty text-sm text-neutral-700 sm:px-8 sm:pb-8">{t(shown.length ? "Taller is worth more. The marks show how far each one is." : "Every open deal gets its own slab here.")}</p>
    </section>
  );
}
