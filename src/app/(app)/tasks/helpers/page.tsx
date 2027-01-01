import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { habitsOf, myHelpers } from "@/lib/habit-service";
import { readable } from "@/lib/made";
import { habitText } from "@/lib/habits";
import { actorOf } from "@/lib/procurement-data";
import { ActionForm } from "@/components/action-form";
import { helperAction } from "@/app/actions/day";
import { PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Empty, Section } from "../../procurement/parts";
import { HabitCard } from "../../dashboard/habit-card";

export const metadata: Metadata = { title: "Done for you" };

export default async function HelpersPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const actor = actorOf(ctx);
  const [habits, helpers] = await Promise.all([habitsOf(actor), myHelpers(actor, await tongue())]);
  const speaks = await tongue(), { t, around } = speaks;
  return (
    <div {...around}>
      <PageHeader title={t("Done for you")} description={t("What you do again and again, taken over. Only for you, and only after you said yes.")} />
      {habits.map((h) => { const x = habitText(h); return <HabitCard key={h.key} id={h.key} seen={readable(speaks, x.seen)} offer={readable(speaks, x.offer)} />; })}
      <Section title={t("Running for you")}>
        {helpers.length === 0 ? <Empty>{t("Nothing yet. Write “Check the samples every Monday” in the box on your first page, or carry on working: habits show up here by themselves.")} <Link href="/dashboard" className="underline">{t("My day")}</Link></Empty> : (
          <ul className="divide-y divide-neutral-100">
            {helpers.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 p-5">
                <div className="min-w-0 flex-1 basis-64">
                  <p className="flex flex-wrap items-center gap-2 font-medium"><bdi>{h.name}</bdi> {!h.on && <Tag tone={h.stopped ? "amber" : "quiet"}>{t(h.stopped ? "Stopped itself" : "Off")}</Tag>}</p>
                  <p className="mt-0.5 text-sm text-neutral-600">{h.text}</p>
                  {h.stopped && <p className="mt-0.5 text-sm text-neutral-600">{t("You didn't need it twice in a row.")}</p>}
                </div>
                <ActionForm action={helperAction} hidden={{ id: h.id, kind: h.kind }} buttons={[{ label: h.on ? "Switch off" : "Switch on", intent: h.on ? "off" : "on", variant: "secondary" }, { label: "Delete", intent: "delete", variant: "ghost", confirm: t("Delete {a}?", { a: h.name }) }]} />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
