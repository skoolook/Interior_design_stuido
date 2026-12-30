import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStudio } from "@/lib/auth";
import { approvalBoard } from "@/lib/design-service";
import { PROJECT_TYPE_LABEL } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { longer } from "@/components/long";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../leads/badges";
import { ApprovalBar } from "./parts";

export const metadata: Metadata = { title: "Approvals and files" };

export default async function DesignBoard({ searchParams }: PageProps<"/design">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const jobs = await approvalBoard(actorOf(ctx));
  const { t, around, lang } = await tongue();
  const shown = longer(await searchParams, t)("jobs", jobs, { step: 60, box: "my-6", text: (j) => [j.title, j.client].join(" ") });
  return (
    <div {...around}>
      <PageHeader title={t("Approvals and files")} description={t("Fire safety, municipality and landlord approvals for every job, with its 3D models and drawings.")} />
      {jobs.length === 0 && <Card className="text-center text-neutral-600">{t("No open jobs yet. They appear here as soon as you add a lead.")}</Card>}
      {shown.find}
      <ul className="grid gap-4 md:grid-cols-2">
        {shown.rows.map((j) => (
          <li key={j.id}>
            <Link href={`/design/${j.id}`} className="lift block h-full rounded-3xl border border-black/5 bg-white p-5 shadow-card">
              <span className="flex items-start justify-between gap-3">
                <span className="min-w-0"><span className="block text-lg font-semibold tracking-tight"><bdi>{j.title}</bdi></span><span className="block text-sm text-neutral-600"><bdi>{j.client}</bdi> · {t(PROJECT_TYPE_LABEL[j.projectType])}</span></span>
                {j.health.expired ? <Tag tone="red">{t("{n} run out", { n: j.health.expired })}</Tag> : j.health.changes ? <Tag tone="red">{t("Changes asked for")}</Tag> : j.health.total && j.health.done === j.health.total ? <Tag tone="solid">{t("All approved")}</Tag> : j.stage === "won" && j.health.toStart ? <Tag tone="amber">{t("{n} before work starts", { n: j.health.toStart })}</Tag> : null}
              </span>
              <span className="mb-2 mt-5 block"><ApprovalBar health={j.health} /></span>
              <span className="flex justify-between gap-3 text-sm text-neutral-600">
                <span>{j.health.total ? t("{n} of {m} approved", { n: j.health.done, m: j.health.total }) : t("No approvals listed yet")}{j.next && <>. {t("Next: {a}", { a: lang === "ar" ? t(j.next.name) : j.next.name.toLowerCase() })}</>}</span>
                <span className="shrink-0">{t(j.files === 1 ? "One file" : "{n} files", { n: j.files })}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {shown.more}
    </div>
  );
}
