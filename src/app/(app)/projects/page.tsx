import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { today } from "@/lib/procurement";
import { listJobs } from "@/lib/studio-data";
import { tongue } from "@/lib/tongue";
import { Material } from "@/components/material";
import { RoomProgress } from "@/components/room-progress";
import { Card, PageHeader } from "@/components/ui";
import { Empty, Stat } from "../procurement/parts";
import { HealthTag, ProgressBar } from "./parts";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Projects" };

const RANK = { late: 0, risk: 1, ok: 2, done: 4 };

export default async function ProjectsPage({ searchParams }: PageProps<"/projects">) {
  const [ctx, { t, day, around }] = await Promise.all([requireStudio(), tongue()]);
  if (ctx.role === "partner") redirect("/referrals");
  const jobs = (await listJobs(ctx)).sort((a, b) => Number(a.over) - Number(b.over) || (a.health ? RANK[a.health.state] : 3) - (b.health ? RANK[b.health.state] : 3));
  const shown = longer(await searchParams, t)("jobs", jobs, { step: 40, box: "my-6", text: (j) => [j.title, j.client, j.community, j.owner].join(" ") });
  const count = (s: keyof typeof RANK) => jobs.filter((j) => !j.over && j.health?.state === s).length;
  return (
    <div {...around}>
      <PageHeader title={t("Projects")} description={t("Every job on site: how far it is, and what is holding it up.")} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("On site")} value={String(jobs.filter((j) => !j.over).length)} hint={t("{n} finished", { n: jobs.filter((j) => j.over).length })} />
        <Stat label={t("On track")} value={String(count("ok"))} />
        <Stat label={t("At risk")} value={String(count("risk"))} hint={t("Held up or behind plan")} />
        <Stat label={t("Late")} value={String(count("late"))} alert={count("late") > 0} />
      </div>
      {jobs.length === 0 && <Card><Empty>{t("Jobs appear here as soon as a client accepts a quotation.")}</Empty></Card>}
      {shown.find}
      <ul className="grid gap-4 md:grid-cols-2">
        {shown.rows.map((j) => (
          <li key={j.id}>
            <Link href={`/projects/${j.id}`} className="lift block h-full overflow-hidden rounded-3xl border border-black/5 bg-white shadow-card">
              {j.health || j.over ? <RoomProgress id={j.id} progress={j.over ? 100 : j.health!.progress} className="h-40" /> : <Material id={j.id} className="h-40" />}
              <span className="block p-5">
                <span className="flex items-start justify-between gap-3">
                  <span className="text-lg font-semibold tracking-tight"><bdi>{j.title}</bdi></span>
                  <HealthTag health={j.health} t={t} />
                </span>
                {j.health ? (
                  <>
                    <span className="mb-2 mt-5 flex items-baseline justify-between text-sm">
                      <span className="text-3xl font-semibold tracking-tight tabular-nums">{j.health.progress}%</span>
                      <span className="text-neutral-600">{t("Ends {day}", { day: day(j.health.endOn) })}</span>
                    </span>
                    <ProgressBar health={j.health} t={t} />
                    <span className="mt-3 block text-sm text-neutral-600">
                      {j.health.blocked[0] ? t("Held up: {why}", { why: j.health.blocked[0].blocker! }) : j.health.now ? t("Now: {what}", { what: t(j.health.now.name) }) : t("Handed over")}
                    </span>
                  </>
                ) : (
                  <span className="mt-3 block text-sm text-neutral-600">{j.handedOverAt ? t("Handed over on {day}", { day: day(today(j.handedOverAt)) }) : t("No site programme yet. Open the job to make one.")}</span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.more}
    </div>
  );
}
