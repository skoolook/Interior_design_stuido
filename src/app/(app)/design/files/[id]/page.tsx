import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteDesignFile } from "@/app/actions/design";
import { DESIGN_KIND_LABEL, extension, opensIn3d } from "@/lib/approvals";
import { requireStudio } from "@/lib/auth";
import { canFile, getDesignFile } from "@/lib/design-service";
import { fileSize } from "@/lib/files";
import { timeAgo } from "@/lib/leads";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { ModelView } from "@/components/room/model-view";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Design file" };

export default async function FilePage({ params }: PageProps<"/design/files/[id]">) {
  const actor = actorOf(await requireStudio());
  const f = await getDesignFile(actor, (await params).id);
  if (!f) notFound();
  const back = f.leadId ? `/design/${f.leadId}` : `/catalogue/${f.productId}`;
  const raw = `/design/files/${f.id}/raw`;
  const picture = f.contentType.startsWith("image/");
  const shown = picture || f.contentType === "application/pdf";
  const remove = (f.leadId ? canFile(actor) : can(actor.role, "manage_catalogue")) && (!f.approvalId || f.uploadedById === actor.userId || can(actor.role, "approve_spend"));
  return (
    <>
      <Link href={back} className="text-sm text-neutral-600 hover:text-neutral-900">← {f.leadId ? "Approvals and files" : "Product"}</Link>
      <div className="mt-3">
        <PageHeader title={f.name} description={`${DESIGN_KIND_LABEL[f.kind]}, revision ${f.revision}, ${fileSize(f.size)}, added by ${f.by ?? "someone who left"} ${timeAgo(f.createdAt)}`} />
      </div>
      {opensIn3d(f.name) ? (
        <ModelView src={raw} type={extension(f.name)} name={f.name} />
      ) : picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- private, so the image optimiser can't fetch it
        <img src={raw} alt={f.name} className="max-h-[75vh] w-full rounded-3xl bg-white object-contain" />
      ) : (
        <Card className="text-center text-neutral-600">{shown ? "Open it to read it in your browser." : `Download it to open it in your design software (.${extension(f.name)}).`}</Card>
      )}
      <div className="mt-6 flex flex-wrap items-start gap-3">
        <a href={raw} {...(shown ? { target: "_blank", rel: "noreferrer" } : { download: f.name })} className="press rounded-full bg-neutral-900 px-5 py-2 text-sm font-medium text-white hover:bg-neutral-700">{shown ? "Open" : "Download"}</a>
        {remove && <ActionForm action={deleteDesignFile} hidden={{ id: f.id, back }} buttons={[{ label: "Remove", variant: "danger", confirm: `Remove "${f.name}", revision ${f.revision}?` }]} />}
      </div>
    </>
  );
}
