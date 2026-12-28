import Link from "next/link";
import { askPerson, coachSwitch, giveMoves } from "@/app/actions/work";
import { AREAS, adviceOf, type Pace } from "@/lib/coach";
import type { Company, CompanyMove, Person } from "@/lib/coach-service";
import { onTimePct } from "@/lib/depts";
import { readable } from "@/lib/made";
import { moneyShort, plural } from "@/lib/procurement";
import type { Tongue } from "@/lib/say";
import { ROLE_LABELS } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { Card, cx } from "@/components/ui";
import { Tag } from "../leads/badges";
import { linkClass } from "../procurement/parts";
import { DaysTrail, HealthPill } from "../team/departments/parts";

const box = "mb-6 overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card";
const Given = ({ m, t }: { m: CompanyMove; t: Tongue["t"] }) => (m.given === "open" ? <Tag>{t("On {name}'s list", { name: m.who?.split(" ")[0] ?? "a" })}</Tag> : m.given === "late" ? <Tag tone="red">{t("Given, and late")}</Tag> : null);

/** What to do first, with whose job it is. One tap puts it on their list. */
export function Moves({ c, speaks }: { c: Company; speaks: Tongue }) {
  const { t } = speaks;
  const left = c.moves.filter((m) => m.given !== "open" && m.given !== "late").length;
  const on = c.settings.giveOut;
  return (
    <section id="moves" aria-labelledby="moves-h" className={cx(box, "scroll-mt-6")}>
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-6 sm:p-8">
        <div className="min-w-0 flex-1 basis-72">
          <h2 id="moves-h" className="text-2xl font-semibold tracking-tight">{t(c.moves.length ? "Do these first" : "Nothing needs putting right")}</h2>
          <p className="mt-1 text-neutral-600">{t(c.moves.length ? "The most money first. Fitwise follows up until each is done." : "No call, invoice, price or job is waiting too long.")}{c.given.open + c.given.done > 0 && ` ${readable(speaks, `Given out this week: ${c.given.done} done, ${c.given.open} open${c.given.late ? `, ${c.given.late} late` : ""}.`)}`}</p>
        </div>
        {left > 0 && <ActionForm action={giveMoves} buttons={[{ label: left === 1 ? t("Give it out") : t("Give out all {n}", { n: left }) }]} />}
      </div>
      {c.moves.length > 0 && (
        <ol className="divide-y divide-neutral-100 border-t border-neutral-100">
          {c.moves.map((m) => (
            <li key={m.key} className="flex flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4 sm:px-8">
              <div className="min-w-0 flex-1 basis-64">
                <Link href={m.href} dir="auto" className="font-medium underline-offset-4 hover:underline">{readable(speaks, m.task)}</Link>
                <p className="text-sm text-neutral-600">{t(AREAS[m.area])}. {readable(speaks, m.why)}.</p>
              </div>
              {m.worthFils ? <p className="text-lg font-semibold tabular-nums tracking-tight">{moneyShort(m.worthFils)}</p> : null}
              <div className="flex min-w-32 items-center justify-end">
                {m.given === "open" || m.given === "late" ? <Given m={m} t={t} /> : <ActionForm action={giveMoves} hidden={{ key: m.key }} buttons={[{ label: m.who ? t("Give to {name}", { name: m.who.split(" ")[0] }) : t("Give to me"), variant: "secondary" }]} />}
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3 border-t border-neutral-200 bg-neutral-50 px-6 py-5 sm:px-8">
        <p className="min-w-0 flex-1 basis-72 text-sm"><span className="block font-medium">{t(on ? "Fitwise gives these out every morning" : "Let Fitwise give these out every morning")}</span><span className="text-neutral-600">{t("Tasks for your team only. Money, and anything a client sees, still waits for a yes.")}</span></p>
        <ActionForm key={String(on)} action={coachSwitch} hidden={{ what: "give" }} buttons={[on ? { label: "Turn off", intent: "off", variant: "secondary" } : { label: "Turn on", intent: "on", variant: "secondary" }]} />
      </div>
    </section>
  );
}

/** Everyone's work, whoever needs help first. */
export function People({ people, speaks }: { people: Person[]; speaks: Tongue }) {
  const { t } = speaks;
  if (!people.length) return null;
  const off = people.filter((p) => p.verdict.state !== "good");
  const fine = people.filter((p) => p.verdict.state === "good");
  const row = (p: Person) => {
    const pct = onTimePct(p.work), { work: w, verdict: v } = p;
    return (
      <li key={p.id} className="grid gap-x-8 gap-y-4 px-6 py-5 sm:px-8 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><bdi className="font-semibold">{p.name}</bdi><span className="text-sm text-neutral-600">{t(ROLE_LABELS[p.role])}</span><HealthPill health={v} t={t} /></p>
          <p className="mt-1 text-sm">{readable(speaks, v.why)}.</p>
          {v.help && <p className="text-sm text-neutral-600">{readable(speaks, v.help)}</p>}
          {v.ask && <div className="mt-3">{p.asked ? <Tag>{t("Asked, on their list")}</Tag> : <ActionForm action={askPerson} hidden={{ userId: p.id }} buttons={[{ label: t("Ask {name} today", { name: p.name.split(" ")[0] }), variant: "secondary" }]}><p className="text-sm text-neutral-600">{t("Task: {what}", { what: readable(speaks, v.ask) })}</p></ActionForm>}</div>}
        </div>
        <dl className="flex flex-wrap items-start gap-x-7 gap-y-3 text-sm [&_dd]:text-xl [&_dd]:font-semibold [&_dd]:tracking-tight [&_dd]:tabular-nums [&_dt]:text-neutral-600">
          <div><dt>{t("Waiting")}</dt><dd>{w.open}</dd></div>
          <div><dt>{t("Late")}</dt><dd className={cx(w.late > 0 && "text-red-700")}>{w.late}</dd></div>
          <div><dt>{t("On time")}</dt><dd>{pct == null ? "—" : `${pct}%`}</dd></div>
          <div><dt>{t("Done, 14 days")}</dt><dd className="mt-1"><DaysTrail days={p.days} speaks={speaks} /><span className="mt-1 block text-xs font-normal tracking-normal text-neutral-600">{t("{n} this week, {m} before", { n: w.now, m: w.before })}</span></dd></div>
        </dl>
      </li>
    );
  };
  return (
    <section id="people" aria-labelledby="people-h" className={cx(box, "scroll-mt-6")}>
      <div className="flex flex-wrap items-baseline justify-between gap-4 p-6 sm:px-8"><h2 id="people-h" className="text-2xl font-semibold tracking-tight">{off.length ? readable(speaks, `${off.length} of ${plural(people.length, "person", "people")} ${off.length === 1 ? "needs" : "need"} a look`) : t("Everyone is on track")}</h2><Link href="/team/week" className={`${linkClass} text-sm`}>{t("Weekly reports")}</Link></div>
      {off.length > 0 && <ul className="divide-y divide-neutral-100 border-t border-neutral-100">{off.map(row)}</ul>}
      {fine.length > 0 && (
        <details className="border-t border-neutral-100" open={!off.length}>
          <summary className="px-6 py-4 font-medium sm:px-8">{t("{n} on track", { n: fine.length })}</summary>
          <ul className="divide-y divide-neutral-100 border-t border-neutral-100">{fine.map(row)}</ul>
        </details>
      )}
      <p className="border-t border-neutral-100 px-6 py-4 text-sm text-neutral-600 sm:px-8">{t("Counted from what was done in Fitwise. Work outside it doesn't show, so ask before you judge.")}</p>
    </section>
  );
}

function Month({ p, speaks }: { p: Pace; speaks: Tongue }) {
  const { t } = speaks;
  if (!p.targetFils) return <p className="mt-4 text-neutral-600">{t("{money} won this month.", { money: moneyShort(p.wonFils) })} <Link href="/team/targets" className={linkClass}>{t("Set targets")}</Link> {t("to see if it is enough.")}</p>;
  const pct = (v: number) => Math.min(100, (v / p.targetFils) * 100);
  const likely = Math.max(0, Math.min(100 - pct(p.wonFils), pct(p.likelyFils)));
  return (
    <div className="mt-5">
      <p className="text-4xl font-semibold tracking-[-0.03em] tabular-nums sm:text-5xl">{moneyShort(p.wonFils)}</p>
      <p className="mt-1 text-neutral-600">{readable(speaks, `won of ${moneyShort(p.targetFils)} this month, ${plural(p.daysLeft, "day")} left`)}</p>
      <div className="relative mt-5 flex h-4 gap-[2px] overflow-hidden rounded-[4px] bg-neutral-200" role="img" aria-label={t("{n}% won, and about {m}% more likely from open quotations", { n: Math.round(pct(p.wonFils)), m: Math.round(likely) })}>
        <span className="grow-x block h-full bg-[var(--cash-in)]" style={{ width: `${pct(p.wonFils)}%` }} title={`${t("Won")}: ${moneyShort(p.wonFils)}`} />
        {likely > 0.5 && <span className="block h-full bg-[var(--cash-in-soft)]" style={{ width: `${likely}%` }} title={t("Likely from open quotations, about {money}", { money: moneyShort(p.likelyFils) })} />}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-neutral-700">
        <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px] bg-[var(--cash-in)]" />{t("Won")}</li>
        {p.likelyFils > 0 && <li className="flex items-center gap-2"><span aria-hidden className="h-3 w-3 rounded-[3px] bg-[var(--cash-in-soft)]" />{t("Likely from open quotations, about {money}", { money: moneyShort(p.likelyFils) })}</li>}
        {p.gapFils > 0 && <li>{t("{money} to go", { money: moneyShort(p.gapFils) })}</li>}
      </ul>
    </div>
  );
}

/** The month, what would bring more, and where the studio wins. */
export function Grow({ c, speaks }: { c: Company; speaks: Tongue }) {
  const { t } = speaks;
  const m = c.market, tips = adviceOf(m, c.pace);
  return (
    <section id="grow" aria-label={t("How to earn more")} className="mb-6 grid scroll-mt-6 items-stretch gap-6 *:min-w-0 lg:grid-cols-2">
      <Card className="p-6 sm:p-8">
        <h2 className="text-lg font-semibold tracking-tight">{t("This month")}</h2>
        <Month p={c.pace} speaks={speaks} />
        {tips.length > 0 && <><h3 className="mt-8 font-semibold">{t("What would bring more")}</h3><ol className="mt-3 space-y-4">{tips.map((x) => <li key={x.say}><p className="font-medium">{readable(speaks, x.say)}</p><p className="text-sm text-neutral-600">{readable(speaks, x.why)}.</p></li>)}</ol></>}
      </Card>
      <Card className="p-6 sm:p-8">
        <h2 className="text-lg font-semibold tracking-tight">{t("Where you win")}</h2>
        <p className="mt-1 text-sm text-neutral-600">{m.rate == null ? t("Too few answers yet to say.") : t("Your share of the leads that were decided in a year: {n}%.", { n: m.rate })} {t("The size of the whole market isn't something Fitwise can see.")}</p>
        {m.groups.length > 0 && (
          <ul className="mt-5 space-y-4">
            {m.groups.slice(0, 6).map((g) => (
              <li key={g.group}>
                <p className="flex items-baseline justify-between gap-4 text-sm"><span className="min-w-0 truncate font-medium">{t(g.group)}</span><span className="shrink-0 tabular-nums text-neutral-700">{speaks.list([t("{n} of {m}", { n: g.won, m: g.closed }), g.valueAed > 0 && moneyShort(g.valueAed * 100)])}</span></p>
                <span aria-hidden className="mt-1.5 block h-2 rounded-[4px] bg-neutral-200"><span className="grow-x block h-full rounded-[4px] bg-[var(--cash-in)]" style={{ width: `${g.rate}%` }} /></span>
              </li>
            ))}
          </ul>
        )}
        {m.reasons.length > 0 && <><h3 className="mt-8 font-semibold">{t("Why leads say no")}</h3><ul className="mt-2 space-y-1.5 text-sm">{m.reasons.slice(0, 4).map((r) => <li key={r.name} className="flex justify-between gap-4"><span>{t(r.name)}</span><span className="tabular-nums text-neutral-600">{t("{n} of {m}", { n: r.n, m: m.lost })}</span></li>)}</ul></>}
        <p className="mt-6 text-sm"><Link href="/customers" className={linkClass}>{t("Find more customers")}</Link></p>
      </Card>
    </section>
  );
}

/** The company in three sentences, for the first page. */
export function CompanyCard({ c, speaks }: { c: Company; speaks: Tongue }) {
  const { t } = speaks;
  const left = c.moves.filter((m) => !m.given).length;
  const off = c.people.filter((p) => p.verdict.state !== "good");
  return (
    <section aria-labelledby="company" className={cx(box, "mb-8 p-6 sm:p-8")}>
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-5">
        <div className="min-w-0 flex-1 basis-80">
          <h2 id="company" className="text-sm font-medium text-neutral-600">{t("Your company today")}</h2>
          <p className="mt-1 text-balance text-2xl font-semibold leading-tight tracking-[-0.02em]">{readable(speaks, c.lines[0])}</p>
          <p className="mt-2 text-pretty text-neutral-600">{c.lines.slice(1).map((l) => readable(speaks, l)).join(" ")}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {left > 0 && <ActionForm action={giveMoves} buttons={[{ label: t(left === 1 ? "Give out {n} task" : "Give out {n} tasks", { n: left }) }]} />}
          <Link href="/overview" className="press rounded-full border border-neutral-300 bg-white px-5 py-2 text-sm font-medium hover:bg-neutral-50">{t("See everything")}</Link>
        </div>
      </div>
      {off.length > 0 && <ul className="mt-5 flex flex-wrap gap-2 border-t border-neutral-100 pt-5 text-sm">{off.slice(0, 6).map((p) => <li key={p.id}><Link href="/overview#people" className="press flex items-center gap-2 rounded-full bg-neutral-100 py-1.5 ps-4 pe-1.5 hover:bg-neutral-200"><bdi className="font-medium">{p.name.split(" ")[0]}</bdi><HealthPill health={p.verdict} t={t} /></Link></li>)}</ul>}
    </section>
  );
}
