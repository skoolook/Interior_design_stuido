import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { SELLING_ROLES } from "@/lib/leads";
import { listOwnRules } from "@/lib/own-rule-service";
import { RECIPES, sentenceIn } from "@/lib/own-rules";
import { Alert, Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Section } from "../../procurement/parts";
import { Builder } from "./builder";
import { RuleButtons } from "./buttons";

export const metadata: Metadata = { title: "Your own automations" };

export default async function OwnPage({ searchParams }: PageProps<"/automations/own">) {
  const { studio } = await requirePermission("manage_team");
  const { rules, people, recent } = await listOwnRules(studio.id);
  const { edit, from, saved } = await searchParams;
  const mine = rules.find((r) => r.id === edit);
  const recipe = RECIPES.find((r) => r.key === from);
  const sellers = people.filter((p) => SELLING_ROLES.includes(p.role)).map(({ id, name }) => ({ id, name }));
  const { t, ago, around, lang } = await tongue();
  // A ready idea opens in the words of whoever reads it. {client} and {job} stay as they are.
  const idea = recipe ? { ...recipe.rule, name: t(recipe.rule.name), steps: recipe.rule.steps.map((s) => ({ ...s, text: t(s.text) })) } : null;
  const says = (r: Parameters<typeof sentenceIn>[0]) => sentenceIn(r, people, t, lang);
  return (
    <div {...around}>
      <PageHeader title={t("Your own automations")} description={t("Say it once: when this happens, do that. The studio remembers it from then on.")} />
      <Card className="mb-8 scroll-mt-24" id="make">
        <Builder key={mine?.id ?? recipe?.key ?? "new"} id={mine?.id ?? null} start={mine ?? idea} people={people.map(({ id, name }) => ({ id, name }))} sellers={sellers} />
      </Card>

      {saved && <div id="made" className="mb-4 scroll-mt-24"><Alert kind="ok">{t("Saved. It is on from now.")}</Alert></div>}
      {rules.length > 0 && (
        <Section title={t("Running for you")}>
          <ul className="divide-y divide-neutral-100">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-5 sm:flex-nowrap">
                <div className="min-w-0 flex-1 basis-full sm:basis-0">
                  <h3 className="font-medium"><bdi>{r.name}</bdi></h3>
                  <p className="mt-0.5 text-sm text-neutral-600">{says(r)}</p>
                  <p className="mt-1.5 text-xs text-neutral-600">{r.runs ? t(r.runs === 1 ? "Ran once in the last 30 days, {ago}" : "Ran {n} times in the last 30 days, last {ago}", { n: r.runs, ago: r.last ? ago(new Date(r.last)) : "" }) : t("Hasn't run in the last 30 days")}</p>
                </div>
                <RuleButtons id={r.id} name={r.name} on={r.on} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <h2 className="mb-3 text-lg font-semibold tracking-tight">{t("Start from a good idea")}</h2>
      <ul className="mb-8 grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {RECIPES.map((r) => (
          <li key={r.key}>
            <Link href={`/automations/own?from=${r.key}#make`} className="lift flex h-full flex-col rounded-3xl border border-black/5 bg-white p-5 shadow-card">
              <span className="font-semibold tracking-tight">{t(r.rule.name)}</span>
              <span className="mt-1 text-sm text-neutral-700">{t(r.why)}</span>
              <span className="mt-3 text-xs leading-relaxed text-neutral-600">{says(r.rule)}</span>
            </Link>
          </li>
        ))}
      </ul>

      {recent.length > 0 && (
        <Section title={t("What they did last")}>
          <ul className="divide-y divide-neutral-100 text-sm">
            {recent.map((x, n) => <li key={n} className="flex flex-wrap items-baseline gap-x-3 px-5 py-3"><Link href={`/leads/${x.leadId}`} className="font-medium hover:underline"><bdi>{x.title}</bdi></Link><span className="text-neutral-600" dir="auto">{x.name}</span><span className="ms-auto text-xs text-neutral-600">{ago(x.at)}</span></li>)}
          </ul>
        </Section>
      )}
    </div>
  );
}
