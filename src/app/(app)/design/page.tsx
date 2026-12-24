import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { approvalBoard } from "@/lib/design-service";
import { PROJECT_TYPE_LABEL } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { Card, PageHeader } from "@/components/ui";
import { Tag } from "../leads/badges";
import { ApprovalBar } from "./parts";

export const metadata: Metadata = { title: "Approvals and files" };

export default async function DesignBoard() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const jobs = await approvalBoard(actorOf(ctx));
  return (
    <>
      <PageHeader title="Approvals and files" description="Fire safety, municipality and landlord approvals for every job, with its 3D models and drawings." />
      {jobs.length === 0 && <Card className="text-center text-neutral-600">No open jobs yet. They appear here as soon as you add a lead.</Card>}
      <ul className="grid gap-4 md:grid-cols-2">
        {jobs.map((j) => (
          <li key={j.id}>
            <Link href={`/design/${j.id}`} className="lift block h-full rounded-3xl border border-black/5 bg-white p-5 shadow-card">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0"><span className="block text-lg font-semibold tracking-tight">{j.title}</span><span className="block text-sm text-neutral-600">{j.client}, {PROJECT_TYPE_LABEL[j.projectType].toLowerCase()}</span></span>
                {j.health.expired ? <Tag tone="red">{j.health.expired} run out</Tag> : j.health.changes ? <Tag tone="red">Changes asked for</Tag> : j.health.total && j.health.done === j.health.total ? <Tag tone="solid">All approved</Tag> : j.stage === "won" && j.health.toStart ? <Tag tone="amber">{j.health.toStart} before work starts</Tag> : null}
              </span>
              <span className="mb-2 mt-5 block"><ApprovalBar health={j.health} /></span>
              <span className="flex justify-between gap-3 text-sm text-neutral-600">
                <span>{j.health.total ? `${j.health.done} of ${j.health.total} approved` : "No approvals listed yet"}{j.next && `. Next: ${j.next.name.toLowerCase()}`}</span>
                <span className="shrink-0">{j.files} file{j.files === 1 ? "" : "s"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
