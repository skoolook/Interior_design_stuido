import Link from "next/link";
import type { LeadStage } from "@/db/schema";
import { OPEN_STAGES, STAGE_LABEL, aed } from "@/lib/leads";
import { cx } from "@/components/ui";

type Deal = { id: string; clientName: string; stage: LeadStage; budgetMaxAed: number | null };
const MOST = 14;
const WALLS = ["#6d4c36", "#3d4f63", "#4c6643", "#8f4a2e", "#4b4b52", "#7c5c40"];
/** A lead keeps its colour wherever it stands. The colour itself means nothing. */
const wall = (id: string) => WALLS[parseInt(id.slice(0, 4), 16) % WALLS.length];
const short = (n: number) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}m` : `${Math.round(n / 1000)}k`);

/** Open deals as a street. Height is money, on one scale from the ground up; each lit floor is a step done. */
export function Street({ deals }: { deals: Deal[] }) {
  const at = (s: LeadStage) => OPEN_STAGES.indexOf(s);
  const all = deals.filter((d) => d.budgetMaxAed);
  const shown = [...all].sort((a, b) => b.budgetMaxAed! - a.budgetMaxAed!).slice(0, MOST).sort((a, b) => at(a.stage) - at(b.stage) || a.budgetMaxAed! - b.budgetMaxAed!);
  if (!shown.length) return null;
  const top = Math.max(...shown.map((d) => d.budgetMaxAed!));
  const total = deals.reduce((s, d) => s + (d.budgetMaxAed ?? 0), 0);
  const left = deals.length - shown.length;
  return (
    <section aria-labelledby="street" className="mb-8 overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 p-6 pb-0 sm:p-8 sm:pb-0">
        <div>
          <h2 id="street" className="text-lg font-semibold tracking-tight">Your street</h2>
          <p className="mt-1 text-4xl font-semibold tracking-[-0.03em] tabular-nums sm:text-5xl">{aed(total)}</p>
          <p className="mt-1 text-neutral-600">in {deals.length} open {deals.length === 1 ? "deal" : "deals"}</p>
        </div>
        <p className="max-w-60 text-sm text-neutral-600">Taller is worth more. Lit floors are the steps it has reached, out of {OPEN_STAGES.length}.</p>
      </div>
      <div className="street mt-6 overflow-x-auto px-5 pt-10 sm:px-8" tabIndex={0} role="region" aria-label="Open deals by value and step">
        <ul className="flex h-64 w-full min-w-max items-end gap-2 sm:h-72 sm:gap-3">
          {shown.map((d, n) => {
            const floors = at(d.stage) + 1;
            return (
              <li key={d.id} className="group relative flex h-full w-16 max-w-32 grow flex-col justify-end sm:w-[4.6rem]">
                <Link href={`/leads/${d.id}`} aria-label={`${d.clientName}, ${aed(d.budgetMaxAed)}, ${STAGE_LABEL[d.stage]}, step ${floors} of ${OPEN_STAGES.length}`} className="tower relative block rounded-t-lg outline-offset-2" style={{ height: `${Math.max(16, (d.budgetMaxAed! / top) * 100)}%`, background: `linear-gradient(100deg, ${wall(d.id)}, color-mix(in srgb, ${wall(d.id)} 78%, #000))`, animationDelay: `${n * 45}ms` }}>
                  <span aria-hidden className="absolute inset-x-2 bottom-2 top-2 flex flex-col gap-[3px]">
                    {OPEN_STAGES.map((s, k) => {
                      const lit = OPEN_STAGES.length - k <= floors;
                      return <span key={s} className="flex min-h-0 flex-1 gap-[3px]">{[0, 1, 2].map((w) => <span key={w} className={cx("flex-1 rounded-[1.5px]", lit ? "bg-[#ffd891]" : "bg-[#ffffff29]")} />)}</span>;
                    })}
                  </span>
                </Link>
                <span aria-hidden className="pointer-events-none absolute -top-9 left-1/2 z-10 hidden -translate-x-1/2 whitespace-nowrap rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white group-focus-within:block group-hover:block">{d.clientName}, {STAGE_LABEL[d.stage]}</span>
              </li>
            );
          })}
        </ul>
        <ul aria-hidden className="flex w-full min-w-max gap-2 border-t-[3px] border-neutral-900 pb-6 pt-2.5 sm:gap-3">
          {shown.map((d) => <li key={d.id} className="w-16 max-w-32 grow sm:w-[4.6rem]"><span className="block truncate text-xs font-medium">{d.clientName}</span><span className="block text-xs tabular-nums text-neutral-600">{short(d.budgetMaxAed!)}</span></li>)}
        </ul>
      </div>
      <p className="flex justify-between gap-4 border-t border-neutral-200 px-6 py-3.5 text-sm sm:px-8"><span className="text-neutral-600">{left > 0 ? `${left} more without a budget or smaller` : "From first call on the left to the last talks on the right"}</span><Link href="/leads?view=list" className="shrink-0 font-medium underline-offset-4 hover:underline">See as a list</Link></p>
    </section>
  );
}
