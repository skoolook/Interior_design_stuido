import Link from "next/link";
import { weekName, type CashWeek } from "@/lib/cash";
import { moneyShort } from "@/lib/procurement";
import type { Say, Tongue } from "@/lib/say";
import { cx } from "@/components/ui";

const tile = "relative flex min-w-0 flex-col overflow-hidden rounded-[2.25rem] p-6 text-[#fff] shadow-card sm:p-8";
const tip = "pointer-events-none absolute -top-1 z-10 hidden whitespace-nowrap rounded-full bg-[#1d1d1f] px-3 py-1.5 text-xs font-medium text-[#fff] group-hover:block group-focus:block";

export type Win = { day: number; aed: number };
/** The month as a climb: what was won so far, against the way to the target. */
export function Climb({ wins, targetAed, day, days, own, note, wide, call = 0, t }: { t: Say; wins: Win[]; targetAed: number; day: number; days: number; own: boolean; note?: string; wide: boolean; /** People still to call for the goal. */ call?: number }) {
  const upTo = Array.from({ length: day }, (_, n) => wins.filter((w) => w.day <= n + 1).reduce((s, w) => s + w.aed, 0));
  const won = upTo.at(-1) ?? 0;
  const top = Math.max(won, targetAed, 1) * 1.06;
  const x = (d: number) => (d / days) * 100, y = (v: number) => 100 - (v / top) * 100;
  // It stands still until the day something was won.
  const line = `M0 ${y(0)}` + upTo.map((v, n) => `H${x(n)}V${y(v)}H${x(n + 1)}`).join("");
  const should = (targetAed * day) / days;
  const pct = targetAed ? Math.round((won / targetAed) * 100) : null;
  return (
    <section aria-labelledby="climb" className={cx(tile, "tile-climb", wide ? "lg:col-span-6" : "lg:col-span-4")}>
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div>
          <h2 id="climb" className="font-medium">{t(own ? "You won this month" : "Won this month")}</h2>
          <p className="mt-1 whitespace-nowrap text-[2.6rem] font-semibold leading-tight tracking-[-0.04em] tabular-nums sm:text-6xl">{moneyShort(won * 100)}</p>
        </div>
        {pct != null && <p className="rounded-full bg-[#ffffff26] px-4 py-2 text-sm font-medium tabular-nums">{t("{n}% of the target", { n: pct })}</p>}
      </div>
      <div dir="ltr" className="relative mt-8 h-44 sm:h-52">
        <svg aria-hidden viewBox="0 0 100 100" preserveAspectRatio="none" className="reveal absolute inset-0 h-full w-full overflow-visible">
          {targetAed > 0 && <path d={`M0 ${y(0)}L100 ${y(targetAed)}`} stroke="#fff" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" vectorEffect="non-scaling-stroke" fill="none" />}
          <path d={`${line}V100H0Z`} fill="#fff" fillOpacity="0.2" />
          <path d={line} stroke="#fff" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" fill="none" />
        </svg>
        <span aria-hidden className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-[#fff] bg-[var(--climb)]" style={{ left: `${x(day)}%`, top: `${y(won)}%` }} />
        <ul className="absolute inset-0 flex" aria-label={t("Won by day")}>
          {upTo.map((v, n) => <li key={n} tabIndex={wins.some((w) => w.day === n + 1) ? 0 : undefined} aria-label={t("Day {n}: {money}", { n: n + 1, money: moneyShort(v * 100) })} className="group relative h-full outline-offset-2 hover:bg-[#ffffff1f]" style={{ width: `${100 / days}%` }}><span aria-hidden className={cx(tip, n < days / 3 ? "left-0" : "right-0")}>{t("Day {n}: {money}", { n: n + 1, money: moneyShort(v * 100) })}</span></li>)}
        </ul>
      </div>
      <p dir="ltr" className="mt-2 flex justify-between text-xs tabular-nums"><span>1</span><span>{Math.round(days / 2)}</span><span>{days}</span></p>
      <p className="mt-4 text-pretty">
        {targetAed ? <>{won >= targetAed ? t("The target is reached.") : won >= should ? t("Ahead of the way to the target.") : t("{money} behind the way to the target.", { money: moneyShort((should - won) * 100) })} {t("The dotted line leads to {money}.", { money: moneyShort(targetAed * 100) })}</> : t("Set a target, and a line shows if it is enough.")} {note}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
      {call > 0 && <Link href="/customers/calls" className="press rounded-full bg-[#fff] px-5 py-2.5 text-sm font-medium text-[#1d1d1f]">{t(call === 1 ? "Call {n} person" : "Call {n} people", { n: call })}</Link>}
      <Link href={own ? "/team/results" : targetAed ? "/overview#grow" : "/team/targets"} className="w-fit text-sm font-medium underline underline-offset-4">{own ? t("My results") : t(targetAed ? "How to earn more" : "Set targets")}</Link>
      </div>
    </section>
  );
}

/** What clients still owe, by the week it is due. */
export function Coming({ rows, total, wide, speaks }: { rows: CashWeek[]; total: number; wide: boolean; speaks: Tongue }) {
  const { t } = speaks;
  const top = Math.max(1, ...rows.map((r) => r.in));
  const late = rows[0]?.in ?? 0;
  return (
    <section aria-labelledby="coming" className={cx(tile, "tile-coming", wide ? "lg:col-span-6" : "lg:col-span-2")}>
      <h2 id="coming" className="font-medium">{t("Clients still owe you")}</h2>
      <p className="mt-1 text-4xl font-semibold tracking-[-0.03em] tabular-nums">{moneyShort(total)}</p>
      <ul dir="ltr" className="mt-auto flex h-44 items-end gap-1.5 pt-8">
        {rows.map((r, n) => (
          <li key={r.key} tabIndex={r.in ? 0 : undefined} aria-label={`${weekName(speaks, r)}: ${moneyShort(r.in)}`} className="group relative flex h-full flex-1 items-end rounded outline-offset-2">
            <span className={cx("tower block w-full rounded-t-[5px]", !r.in ? "bg-[#ffffff33]" : n ? "bg-[#fff]" : "bg-[#ffc56b]")} style={{ height: `${Math.max(2, (r.in / top) * 100)}%`, animationDelay: `${n * 50}ms` }} />
            <span aria-hidden className={cx(tip, "-top-3", n < 5 ? "left-0" : "right-0")}><span dir="auto">{weekName(speaks, r)}: {moneyShort(r.in)}</span></span>
          </li>
        ))}
      </ul>
      <p aria-hidden dir="ltr" className="mt-2 flex justify-between text-xs"><span>{t("Late")}</span><span dir="auto">{rows.length > 0 && weekName(speaks, rows.at(-1)!)}</span></p>
      <p className="mt-4">{late ? <><span aria-hidden className="me-2 inline-block h-3 w-3 rounded-[3px] bg-[#ffc56b]" />{t("{money} is late.", { money: moneyShort(late) })}</> : t("Nothing is late.")}</p>
      <Link href="/accounts" className="mt-3 w-fit text-sm font-medium underline underline-offset-4">{t("Open accounts")}</Link>
    </section>
  );
}

/** Today as a ring around the assistant: a piece for everything, finished or not. */
export function DayRing({ done, open, late, t }: { done: number; open: number; late: number; t: Say }) {
  const all = done + open, fit = Math.min(1, 40 / Math.max(1, all)), n = (v: number) => (v ? Math.max(1, Math.round(v * fit)) : 0);
  const parts = [...Array<"done">(n(done)).fill("done"), ...Array<"late">(n(late)).fill("late"), ...Array<"open">(n(open - late)).fill("open")];
  const R = 46, step = 360 / Math.max(1, parts.length), gap = parts.length > 1 ? Math.min(5, step * 0.3) : 0.1;
  // Rounded, so that the server and the browser write the same number.
  const p = (a: number) => { const r = ((a - 90) * Math.PI) / 180; return `${(50 + R * Math.cos(r)).toFixed(2)} ${(50 + R * Math.sin(r)).toFixed(2)}`; };
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={all ? t("Today: done {done}, late {late}, to do {todo}", { done, late, todo: open - late }) : t("Nothing waits today")} className="day-ring pointer-events-none absolute inset-0 h-full w-full">
      {parts.length ? parts.map((k, i) => { const a = i * step + gap / 2, b = (i + 1) * step - gap / 2; return <path key={i} data-is={k} d={`M${p(a)}A${R} ${R} 0 ${b - a > 180 ? 1 : 0} 1 ${p(b)}`} style={{ animationDelay: `${i * 35}ms` }} />; }) : <circle data-is="done" cx="50" cy="50" r={R} />}
    </svg>
  );
}
