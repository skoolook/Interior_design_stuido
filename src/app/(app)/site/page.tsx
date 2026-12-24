import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { dayText } from "@/lib/procurement";
import { siteCounts } from "@/lib/site-service";
import { listJobs } from "@/lib/studio-data";
import { Card, PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Empty, Stat } from "../procurement/parts";

export const metadata: Metadata = { title: "Site today" };

export default async function SiteTodayPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const all = await listJobs(ctx);
  const counts = await siteCounts(all.map((j) => j.id));
  // A job that was handed over comes back when something is reported.
  const jobs = all.map((j) => ({ ...j, n: counts.get(j.id)! })).filter((j) => !j.handedOverAt || j.n.open + j.n.check > 0);
  const sum = (f: (n: (typeof jobs)[number]["n"]) => number) => jobs.reduce((t, j) => t + f(j.n), 0);
  return (
    <>
      <PageHeader title="Site today" description="Who is where, what needs fixing, and what waits for a client." />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="People on site" value={String(sum((n) => n.people))} hint={`${jobs.filter((j) => j.n.today).length} of ${jobs.length} jobs reported today`} />
        <Stat label="Snags to fix" value={String(sum((n) => n.open))} />
        <Stat label="Ready to check" value={String(sum((n) => n.check))} hint="Fixed, not yet closed" />
        <Stat label="Changes waiting" value={String(sum((n) => n.waiting))} hint="With clients" />
      </div>
      {jobs.length === 0 && <Card><Empty>Jobs appear here once they are won.</Empty></Card>}
      <ul className="grid gap-4 md:grid-cols-2">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link href={`/projects/${j.id}/site`} className="lift block h-full rounded-3xl border border-black/5 bg-white p-5 shadow-card">
              <span className="flex items-start justify-between gap-3"><span className="text-lg font-semibold tracking-tight">{j.title}</span>{j.n.today ? <Tag tone="solid">Reported today</Tag> : <Tag tone="amber">No report today</Tag>}</span>
              <span className="mt-1 block text-sm text-neutral-600">{j.health?.now ? `Now: ${j.health.now.name}` : j.client}</span>
              <span className="mt-4 block text-sm">{[j.n.people > 0 && `${j.n.people} on site`, `${j.n.open} to fix`, j.n.check > 0 && `${j.n.check} to check`, j.n.waiting > 0 && `${j.n.waiting} waiting for the client`].filter(Boolean).join(" · ")}</span>
              <span className="mt-1 block text-sm text-neutral-600">{j.n.last ? `Last report ${dayText(j.n.last)}` : "No report yet"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
