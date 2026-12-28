import { weekName, type cashWeeks } from "@/lib/cash";
import { readable } from "@/lib/made";
import { moneyShort, plural } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { Card, cx } from "@/components/ui";

/** Money as a tide: what clients pay stands above the line, what suppliers get hangs below, on one scale. */
export function Tide({ cash, speaks }: { cash: ReturnType<typeof cashWeeks>; speaks: Tongue }) {
  const { t } = speaks;
  const top = Math.max(1, ...cash.rows.map((r) => r.in));
  const low = Math.max(1, ...cash.rows.map((r) => r.out));
  const all = top + low;
  const left = cash.in - cash.out;
  if (!cash.in && !cash.out) return null;
  // A tiny amount still shows, and the smaller side keeps some room.
  const share = Math.min(0.85, Math.max(0.15, top / all));
  const scale = Math.min(share / top, (1 - share) / low);
  const part = (v: number, side: number) => `${v ? Math.max(2, ((v * scale) / side) * 100) : 0}%`;
  return (
    <Card className="mb-6 overflow-hidden p-6 sm:p-8">
      <section aria-labelledby="tide">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div>
            <h2 id="tide" className="text-lg font-semibold tracking-tight">{t("Money in the next eight weeks")}</h2>
            <p className="mt-1 text-4xl font-semibold tracking-[-0.03em] tabular-nums sm:text-5xl">{moneyShort(Math.abs(left))}</p>
            <p className="mt-1 text-neutral-600">{t(left >= 0 ? "more comes in than goes out, if everyone pays on time" : "more goes out than comes in, if everyone pays on time")}</p>
          </div>
          <ul className="flex gap-6 text-sm">
            <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px] bg-[var(--cash-in)]" />{t("From clients {money}", { money: moneyShort(cash.in) })}</li>
            <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px] bg-[var(--cash-out)]" />{t("To suppliers {money}", { money: moneyShort(cash.out) })}</li>
          </ul>
        </div>
        <ul dir="ltr" className="mt-12 grid h-64 grid-cols-9">
          {cash.rows.map((r, n) => (
            <li key={r.key} tabIndex={0} aria-label={`${weekName(speaks, r)}: ${t("{a} in, {b} out", { a: moneyShort(r.in), b: moneyShort(r.out) })}`} className="group relative flex h-full flex-col items-stretch px-[2px] sm:px-1.5 rounded-xl outline-offset-2 transition-colors hover:bg-neutral-100">
              <span className="flex items-end justify-center" style={{ height: `${share * 100}%` }}><span className="tower block w-full max-w-9 rounded-t-[4px] bg-[var(--cash-in)]" style={{ height: part(r.in, share), animationDelay: `${n * 50}ms` }} /></span>
              <span aria-hidden className="-mx-[2px] h-[2px] shrink-0 bg-neutral-400 sm:-mx-1.5" />
              <span className="flex flex-1 items-start justify-center"><span className="tide-out block w-full max-w-9 rounded-b-[4px] bg-[var(--cash-out)]" style={{ height: part(r.out, 1 - share), animationDelay: `${n * 50}ms` }} /></span>
              <span aria-hidden className={cx("pointer-events-none absolute -top-9 z-10 hidden whitespace-nowrap rounded-full bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white group-hover:block group-focus:block", n < 3 ? "left-0" : n > 5 ? "right-0" : "left-1/2 -translate-x-1/2")}><span dir="auto">{t("{a} in, {b} out", { a: moneyShort(r.in), b: moneyShort(r.out) })}</span></span>
            </li>
          ))}
        </ul>
        <ul aria-hidden dir="ltr" className="mt-2 grid grid-cols-9 text-center text-[11px] leading-tight text-neutral-600 sm:text-xs">{cash.rows.map((r) => <li key={r.key} dir="auto">{weekName(speaks, r)}</li>)}</ul>
        <p className="mt-5 text-sm text-neutral-600">{t("Client payments and supplier bills only, VAT included. Salaries and rent are not in it.")}{cash.beyond > 0 && ` ${readable(speaks, `${plural(cash.beyond, "more is", "more are")} due later or without a date.`)}`}</p>
      </section>
    </Card>
  );
}
