import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { requireStudio } from "@/lib/auth";
import { targetsOf } from "@/lib/contact-service";
import { STAGE_LABEL, aed } from "@/lib/leads";
import { forecastOf } from "@/lib/lifecycle-service";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { sellers } from "@/lib/team-data";
import { Section } from "../../procurement/parts";

export const metadata: Metadata = { title: "Sales forecast" };

export default async function ForecastPage() {
  const ctx = await requireStudio();
  const { t, day, list, around, month } = await tongue();
  const all = can(ctx.role, "view_all_leads");
  const [f, people] = await Promise.all([forecastOf(actorOf(ctx)), sellers(ctx.studio.id, all ? undefined : ctx.user.id)]);
  const goals = await Promise.all(f.months.map((m) => targetsOf(ctx.studio.id, m.month, people.map((p) => p.id))));
  const usual = (n: number, id: string, own: number | null) => goals[n].get(id)?.total?.wonAed ?? own ?? 0;
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? t("Nobody yet");
  const line = (d: (typeof f.months)[number]["deals"][number]) => (
    <li key={d.id}><Link href={`/leads/${d.id}`} className="flex items-start justify-between gap-4 px-5 py-3.5 text-sm hover:bg-neutral-50"><span className="min-w-0"><span className="block truncate font-medium" dir="auto">{d.title}</span><span className="text-neutral-600">{list([t(STAGE_LABEL[d.stage]), t("{n}% chance", { n: d.chance }), d.known ? t(d.late ? "was to decide {day}" : "decides {day}", { day: day(d.closeOn!) }) : t("no day agreed"), all ? name(d.ownerId) : null])}</span></span><span className="shrink-0 font-medium tabular-nums">{d.valueAed ? aed(d.valueAed) : t("No value yet")}</span></Link></li>
  );
  return (
    <div {...around}>
      <PageHeader title={t("Forecast")} description={t("What is likely to be signed, and when. It counts the quotation when there is one, and the budget when there isn't.")} />
      <ul className="mb-6 grid gap-5 lg:grid-cols-3">
        {f.months.map((m, n) => {
          const won = n === 0 ? people.reduce((s, p) => s + p.wonAed, 0) : 0;
          const target = people.reduce((s, p) => s + usual(n, p.id, goals[n].get(p.id)?.total ? null : p.usualAed), 0);
          const most = Math.max(target, won + m.best, 1);
          const gap = target - won - m.likely;
          return (
            <li key={m.month}>
              <Card className="h-full">
                <h2 className="text-sm text-neutral-600">{month(m.month)}</h2>
                <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{aed(won + m.likely)}</p>
                <span role="img" aria-label={t("Won {a}, likely {b}, target {c}", { a: aed(won), b: aed(m.likely), c: aed(target) })} className="relative mt-4 flex h-3 rounded-full bg-neutral-200"><span className="h-3 rounded-s-full bg-neutral-900" style={{ width: `${(won / most) * 100}%` }} /><span className="h-3 bg-neutral-500" style={{ width: `${(m.likely / most) * 100}%` }} />{target > 0 && <span className="absolute -top-1 h-5 w-0.5 bg-neutral-900" style={{ insetInlineStart: `${Math.min(99.5, (target / most) * 100)}%` }} />}</span>
                <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-neutral-600">{n === 0 && <div><dt>{t("Won already")}</dt><dd>{aed(won)}</dd></div>}<div><dt>{t("Nearly sure")}</dt><dd>{aed(m.sure)}</dd></div><div><dt>{t("If all goes well")}</dt><dd>{aed(won + m.best)}</dd></div><div><dt>{t("Target")}</dt><dd>{target ? aed(target) : "—"}</dd></div></dl>
                {target > 0 && <p className="mt-4 text-sm">{gap > 0 ? t("About {money} is missing.", { money: aed(gap) }) : t("The target is covered, if things go as expected.")}</p>}
              </Card>
            </li>
          );
        })}
      </ul>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {f.late.length > 0 && <Section title={t("The day has passed")}><p className="px-5 pt-4 text-sm text-neutral-600">{t("They said they would decide by now. Call, and agree on a new day.")}</p><ul className="mt-2 divide-y divide-neutral-100">{f.late.map(line)}</ul></Section>}
        {f.unknown.length > 0 && <Section title={t("They have a price, but no day")}><p className="px-5 pt-4 text-sm text-neutral-600">{t("Ask when they decide. Without a day, this is hope.")}</p><ul className="mt-2 divide-y divide-neutral-100">{f.unknown.map(line)}</ul></Section>}
        {f.months.filter((m) => m.deals.length).map((m) => <Section key={m.month} title={t("Likely in {month}", { month: month(m.month) })}><ul className="divide-y divide-neutral-100">{[...m.deals].sort((a, b) => b.valueAed * b.chance - a.valueAed * a.chance).map(line)}</ul></Section>)}
        {f.later.deals.length > 0 && <Section title={t("Later, {money} likely", { money: aed(f.later.likely) })}><ul className="divide-y divide-neutral-100">{f.later.deals.map(line)}</ul></Section>}
      </div>
      {!f.months.some((m) => m.deals.length) && !f.later.deals.length && <p className="text-sm text-neutral-600">{t("There are no open leads to count.")}</p>}
      {f.noValue.length > 0 && <p className="mt-6 text-sm text-neutral-600">{f.noValue.length === 1 ? t("One open lead has no budget and no quotation, so it isn't in these amounts.") : t("{n} open leads have no budget and no quotation, so they aren't in these amounts.", { n: f.noValue.length })}</p>}
      {can(ctx.role, "manage_team") && people.length > 1 && <p className="mt-6 text-sm"><Link className="font-medium underline underline-offset-4" href="/team/results">{t("See each person")}</Link></p>}
    </div>
  );
}
