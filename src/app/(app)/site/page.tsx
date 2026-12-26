import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { siteCounts } from "@/lib/site-service";
import { listJobs } from "@/lib/studio-data";
import { tongue } from "@/lib/tongue";
import { LanguageButton } from "@/components/say";
import { Card, PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Stat } from "../procurement/parts";

export const metadata: Metadata = { title: "Site today" };

export default async function SiteTodayPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { lang, t, day, list, around } = await tongue();
  const all = await listJobs(ctx);
  const counts = await siteCounts(all.map((j) => j.id));
  // A job that was handed over comes back when something is reported.
  const jobs = all.map((j) => ({ ...j, n: counts.get(j.id)! })).filter((j) => !j.handedOverAt || j.n.open + j.n.check > 0);
  const sum = (f: (n: (typeof jobs)[number]["n"]) => number) => jobs.reduce((t, j) => t + f(j.n), 0);
  return (
    <div {...around}>
      <PageHeader title={t("Site today")} description={t("Who is where, what needs fixing, and what waits for a client.")} actions={<LanguageButton arabic={lang === "ar"} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 text-sm font-medium" />} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("People on site")} value={String(sum((n) => n.people))} hint={t("{n} of {all} jobs reported today", { n: jobs.filter((j) => j.n.today).length, all: jobs.length })} />
        <Stat label={t("Snags to fix")} value={String(sum((n) => n.open))} />
        <Stat label={t("Ready to check")} value={String(sum((n) => n.check))} hint={t("Fixed, not yet closed")} />
        <Stat label={t("Changes waiting")} value={String(sum((n) => n.waiting))} hint={t("With clients")} />
      </div>
      {jobs.length === 0 && <Card><Empty>{t("Jobs appear here once they are won.")}</Empty></Card>}
      <ul className="grid gap-4 md:grid-cols-2">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link href={`/projects/${j.id}/site`} className="lift block h-full rounded-3xl border border-black/5 bg-white p-5 shadow-card">
              <span className="flex items-start justify-between gap-3"><span className="text-lg font-semibold tracking-tight"><bdi>{j.title}</bdi></span>{j.n.today ? <Tag tone="solid">{t("Reported today")}</Tag> : <Tag tone="amber">{t("No report today")}</Tag>}</span>
              <span className="mt-1 block text-sm text-neutral-600">{j.health?.now ? t("Now: {step}", { step: t(j.health.now.name) }) : <bdi>{j.client}</bdi>}</span>
              <span className="mt-4 block text-sm">{list([j.n.people > 0 && t("{n} on site", { n: j.n.people }), t("{n} to fix", { n: j.n.open }), j.n.check > 0 && t("{n} to check", { n: j.n.check }), j.n.waiting > 0 && t("{n} waiting for the client", { n: j.n.waiting })])}</span>
              <span className="mt-1 block text-sm text-neutral-600">{j.n.last ? t("Last report {day}", { day: day(j.n.last) }) : t("No report yet")}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
