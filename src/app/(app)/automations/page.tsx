import type { Metadata } from "next";
import { and, eq, gte, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { tasks } from "@/db/schema";
import { ALWAYS, AUTO_KEYS, autoInfo } from "@/lib/automations";
import { requirePermission } from "@/lib/auth";
import { rulesOf } from "@/lib/automation-service";
import { Card, PageHeader } from "@/components/ui";
import { Section, Stat } from "../procurement/parts";
import { AutomationSwitch } from "./switch";

export const metadata: Metadata = { title: "Automations" };

export default async function AutomationsPage() {
  const { studio } = await requirePermission("manage_team");
  const [rules, [made]] = await Promise.all([
    rulesOf(db, studio.id),
    db
      .select({ all: sql<string>`count(*)`, done: sql<string>`count(*) filter (where ${tasks.doneAt} is not null)` })
      .from(tasks)
      .where(and(eq(tasks.studioId, studio.id), isNotNull(tasks.autoKey), gte(tasks.createdAt, sql`now() - interval '30 days'`))),
  ]);
  const groups = [...new Set(AUTO_KEYS.map((k) => autoInfo(k).group))];
  return (
    <>
      <PageHeader title="Automations" description="The reminders, hand-overs and chasing that nobody has to remember. Turn off what doesn't suit you." />
      <div className="mb-6 grid grid-cols-3 gap-3 sm:gap-4">
        <Stat label="Switched on" value={`${AUTO_KEYS.filter((k) => rules[k].on).length} of ${AUTO_KEYS.length}`} />
        <Stat label="Tasks made" value={made.all} hint="Last 30 days" />
        <Stat label="Of those, done" value={made.done} />
      </div>
      {groups.map((g) => (
        <Section key={g} title={g}>
          <ul className="divide-y divide-neutral-100">
            {AUTO_KEYS.filter((k) => autoInfo(k).group === g).map((k) => (
              <li key={k} className="p-5"><AutomationSwitch id={k} info={autoInfo(k)} rule={rules[k]} /></li>
            ))}
          </ul>
        </Section>
      ))}
      <Card>
        <h2 className="text-lg font-semibold tracking-tight">Always on</h2>
        <ul className="mt-3 grid gap-x-8 gap-y-2 text-sm text-neutral-700 sm:grid-cols-2">
          {ALWAYS.map((a) => <li key={a} className="flex gap-2"><span aria-hidden>✓</span>{a}</li>)}
        </ul>
      </Card>
    </>
  );
}
