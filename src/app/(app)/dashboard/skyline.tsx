import Link from "next/link";
import type { LeadStage } from "@/db/schema";
import { OPEN_STAGES, STAGE_LABEL, aed } from "@/lib/leads";
import type { Say } from "@/lib/say";
import type { JobRow } from "@/lib/studio-data";
import { cx } from "@/components/ui";

type Deal = { id: string; clientName: string; stage: LeadStage; budgetMaxAed: number | null };
type Tower = { id: string; href: string; name: string; under: string; label: string; /** Percent of the tallest. */ height: number; lit: number; of: number; site: boolean };
const MOST = 12;
const WALLS = ["#b4553a", "#2f6f73", "#3f5878", "#c08a35", "#6b7f55", "#8a4f63"];
/** A lead keeps its colour wherever it stands. The colour itself means nothing. */
const wall = (id: string) => WALLS[parseInt(id.slice(0, 4), 16) % WALLS.length];
const short = (n: number) => (n >= 1e6 ? `${Math.round(n / 1e5) / 10}m` : `${Math.round(n / 1000)}k`);
const at = (s: LeadStage) => OPEN_STAGES.indexOf(s);

/** Open deals: height is money on one scale from the ground up, each lit floor a step done. */
export function dealTowers(deals: Deal[]) {
  const all = deals.filter((d) => d.budgetMaxAed);
  const shown = [...all].sort((a, b) => b.budgetMaxAed! - a.budgetMaxAed!).slice(0, MOST).sort((a, b) => at(a.stage) - at(b.stage) || a.budgetMaxAed! - b.budgetMaxAed!);
  const top = Math.max(1, ...shown.map((d) => d.budgetMaxAed!));
  return shown.map((d): Tower => {
    const lit = at(d.stage) + 1;
    return { id: d.id, href: `/leads/${d.id}`, name: d.clientName, under: short(d.budgetMaxAed!), label: `${d.clientName}, ${aed(d.budgetMaxAed)}, ${STAGE_LABEL[d.stage]}, step ${lit} of ${OPEN_STAGES.length}`, height: Math.max(12, (d.budgetMaxAed! / top) * 100), lit, of: OPEN_STAGES.length, site: false };
  });
}
/** Jobs on site: the building is as high as the job is far, inside the outline of the finished one. */
export const jobTowers = (jobs: JobRow[]) =>
  jobs.filter((j) => !j.over && j.health).slice(0, MOST).map((j): Tower => ({ id: j.id, href: `/projects/${j.id}`, name: j.title, under: `${j.health!.progress}%`, label: `${j.title}, ${j.health!.progress}% built`, height: Math.max(8, j.health!.progress), lit: 6, of: 6, site: true }));

/** The studio's own city, at the foot of the first page. */
export function Skyline({ towers, total, count, t }: { towers: Tower[]; total?: number; count: number; t: Say }) {
  const site = towers[0]?.site;
  return (
    <div className="mt-auto w-full">
      <div className="overflow-x-auto [scrollbar-width:none]" tabIndex={towers.length ? 0 : undefined} role="region" aria-label={site || total == null ? t("Jobs on site and how far they are") : t("Open deals by value and step")}>
        <div className="w-full min-w-max">
          <div className="relative min-h-28 px-5 pt-9 sm:px-10">
            <svg aria-hidden viewBox="0 0 1200 160" preserveAspectRatio="none" className="skyline-far absolute inset-x-0 bottom-0 h-3/5 w-full"><path d="M0 160V96h52V62h46v40h38V44h16V22h6v22h16v66h58V74h64v34h40V52l28-18 28 18v64h60V86h48V30h40v80h56V70h34v38h48V40h12V8h6v32h12v72h64V80h56v28h36V56h50v50h52V34l22-14 22 14v70h54V72h46v34h52V60h48v40h54V160z" /></svg>
            {towers.length > 0 && (
            <ul className="mx-auto relative flex h-40 w-full max-w-6xl items-end justify-center gap-2 sm:h-52 sm:gap-3">
              {towers.map((d, n) => (
                <li key={d.id} className="group relative flex h-full w-14 max-w-28 grow flex-col justify-end sm:w-[4.6rem]">
                  {d.site && <span aria-hidden className="absolute inset-0 rounded-t-xl border-2 border-b-0 border-dashed border-[var(--ghost)]" />}
                  <Link href={d.href} aria-label={d.label} className="tower relative block rounded-t-xl shadow-[inset_-10px_0_18px_-10px_rgb(0_0_0/0.35),inset_6px_0_10px_-8px_rgb(255_255_255/0.5)] outline-offset-2 transition-[filter] hover:brightness-110" style={{ height: `${d.height}%`, backgroundColor: wall(d.id), animationDelay: `${n * 55}ms` }}>
                    <span aria-hidden className="absolute inset-x-2 bottom-2 top-2.5 flex flex-col gap-[3px] sm:inset-x-2.5">
                      {Array.from({ length: d.of }, (_, k) => <span key={k} className="flex min-h-0 flex-1 gap-[3px]">{[0, 1, 2].map((w) => <span key={w} className={cx("flex-1 rounded-[2px]", d.of - k <= d.lit ? "bg-[#ffdc94]" : "bg-[#ffffff33]")} />)}</span>)}
                    </span>
                  </Link>
                  <span aria-hidden className={cx("pointer-events-none absolute -top-8 z-10 hidden whitespace-nowrap rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white group-focus-within:block group-hover:block", n < 2 ? "left-0" : n > towers.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2")}>{d.label}</span>
                </li>
              ))}
            </ul>
            )}
          </div>
          <div className="border-t-2 border-[var(--brand)] bg-white/80 px-5 pt-2.5 sm:px-10">
            {towers.length > 0 && <ul aria-hidden className="mx-auto flex w-full max-w-6xl justify-center gap-2 sm:gap-3">{towers.map((d) => <li key={d.id} className="w-14 max-w-28 grow text-center sm:w-[4.6rem]"><span dir="auto" className="block truncate text-xs font-medium">{d.name}</span><span className="block text-xs tabular-nums text-neutral-600">{d.under}</span></li>)}</ul>}
          </div>
        </div>
      </div>
      <div className="bg-white/80 px-5 pb-5 pt-3 sm:px-10">
        <p className="mx-auto flex max-w-6xl flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm">
          {site || total == null ? (
            <><span className="text-neutral-700">{count ? t(count === 1 ? "{n} job being built. The outline is the finished job." : "{n} jobs being built. The outline is the finished job.", { n: count }) : t("No job on site right now.")}</span><Link href="/projects" className="font-medium underline underline-offset-4">{t("All projects")}</Link></>
          ) : (
            <><span className="text-neutral-700">{count ? <><b className="font-semibold text-neutral-900">{aed(total)}</b> {t(count === 1 ? "in {n} open deal. Taller is worth more, lit floors are steps done." : "in {n} open deals. Taller is worth more, lit floors are steps done.", { n: count })}</> : t("Every open deal becomes a building here.")}</span><Link href={count ? "/leads" : "/leads/new"} className="font-medium underline underline-offset-4">{count ? t("See as a list") : t("Add a lead")}</Link></>
          )}
        </p>
      </div>
    </div>
  );
}
