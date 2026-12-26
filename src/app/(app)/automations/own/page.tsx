import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { SELLING_ROLES, timeAgo } from "@/lib/leads";
import { listOwnRules } from "@/lib/own-rule-service";
import { RECIPES, sentence } from "@/lib/own-rules";
import { plural } from "@/lib/procurement";
import { Alert, Card, PageHeader } from "@/components/ui";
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
  return (
    <>
      <PageHeader title="Your own automations" description="Say it once: when this happens, do that. The studio remembers it from then on." />
      <Card className="mb-8 scroll-mt-24" id="make">
        <Builder key={mine?.id ?? recipe?.key ?? "new"} id={mine?.id ?? null} start={mine ?? recipe?.rule ?? null} people={people.map(({ id, name }) => ({ id, name }))} sellers={sellers} />
      </Card>

      {saved && <div id="made" className="mb-4 scroll-mt-24"><Alert kind="ok">Saved. It is on from now.</Alert></div>}
      {rules.length > 0 && (
        <Section title="Running for you">
          <ul className="divide-y divide-neutral-100">
            {rules.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-5 sm:flex-nowrap">
                <div className="min-w-0 flex-1 basis-full sm:basis-0">
                  <h3 className="font-medium">{r.name}</h3>
                  <p className="mt-0.5 text-sm text-neutral-600">{r.text}</p>
                  <p className="mt-1.5 text-xs text-neutral-600">{r.runs ? `Ran ${plural(r.runs, "time")} in the last 30 days${r.last ? `, last ${timeAgo(new Date(r.last))}` : ""}` : "Hasn't run in the last 30 days"}</p>
                </div>
                <RuleButtons id={r.id} name={r.name} on={r.on} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <h2 className="mb-3 text-lg font-semibold tracking-tight">Start from a good idea</h2>
      <ul className="mb-8 grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-4">
        {RECIPES.map((r) => (
          <li key={r.key}>
            <Link href={`/automations/own?from=${r.key}#make`} className="lift flex h-full flex-col rounded-3xl border border-black/5 bg-white p-5 shadow-card">
              <span className="font-semibold tracking-tight">{r.rule.name}</span>
              <span className="mt-1 text-sm text-neutral-700">{r.why}</span>
              <span className="mt-3 text-xs leading-relaxed text-neutral-600">{sentence(r.rule, [])}</span>
            </Link>
          </li>
        ))}
      </ul>

      {recent.length > 0 && (
        <Section title="What they did last">
          <ul className="divide-y divide-neutral-100 text-sm">
            {recent.map((x, n) => <li key={n} className="flex flex-wrap items-baseline gap-x-3 px-5 py-3"><Link href={`/leads/${x.leadId}`} className="font-medium hover:underline">{x.title}</Link><span className="text-neutral-600">{x.name}</span><span className="ml-auto text-xs text-neutral-600">{timeAgo(x.at)}</span></li>)}
          </ul>
        </Section>
      )}
    </>
  );
}
