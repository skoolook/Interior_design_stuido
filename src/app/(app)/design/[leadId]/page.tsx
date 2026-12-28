import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { saveApproval, startApprovals } from "@/app/actions/design";
import { APPROVAL_LABEL, APPROVAL_STATUS, DESIGN_KINDS, PLACES, STAGES, STAGE_TITLE, approvalHealth } from "@/lib/approvals";
import { requireStudio } from "@/lib/auth";
import { canFile, certificatesNeeded, designJob, jobFiles, listApprovals, type ApprovalRow } from "@/lib/design-service";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { listRooms } from "@/lib/room-service";
import { can } from "@/lib/roles";
import { team } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { Material } from "@/components/material";
import { Card, Field, Input, Select, Textarea } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { Tag } from "../../leads/badges";
import { Empty, Section, linkClass } from "../../procurement/parts";
import { ApprovalBar, ApprovalTag, FileList } from "../parts";
import { Materials } from "../materials";
import { listSubmittals, mayRequest } from "@/lib/submittal-service";
import { DesignUpload } from "../upload";

export const metadata: Metadata = { title: "Approvals and files" };

export default async function DesignPage({ params }: PageProps<"/design/[leadId]">) {
  const ctx = await requireStudio();
  const actor = actorOf(ctx);
  const job = await designJob(actor, (await params).leadId);
  if (!job) notFound();
  const quotes = can(ctx.role, "view_catalogue");
  const [rows, files, people, rooms, certs, mars] = await Promise.all([listApprovals(actor, job.id), jobFiles(actor, job.id), team(ctx.studio.id), quotes ? listRooms(actor, job.id) : [], quotes ? certificatesNeeded(ctx.studio.id, job.id) : [], listSubmittals(actor, job.id)]);
  const edit = canFile(actor);
  const now = today();
  const health = approvalHealth(rows, now);
  const missing = certs.filter((c) => !c.fileId).length;

  const speaks = await tongue(), { t, around, day, ago, list: inLine, back } = speaks;
  const start = (label: string) => (
    <ActionForm action={startApprovals} hidden={{ leadId: job.id }} buttons={[{ label }]}>
      <Field label={t("Where is the job?")}><Select name="place" defaultValue="dubai">{Object.entries(PLACES).map(([k, p]) => <option key={k} value={k}>{t(p.label)}</option>)}</Select></Field>
    </ActionForm>
  );
  const fields = (a?: ApprovalRow) => (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Approval")}><Input name="name" required defaultValue={a?.name} /></Field>
        <Field label={t("Who approves it")}><Input name="authority" required defaultValue={a?.authority} /></Field>
        <Field label={t("Status")}><Select name="status" defaultValue={a?.status}>{APPROVAL_STATUS.map((s) => <option key={s} value={s}>{t(APPROVAL_LABEL[s])}</option>)}</Select></Field>
        <Field label={t("Needed")}><Select name="stage" defaultValue={a?.stage}>{STAGES.map((s) => <option key={s} value={s}>{t(STAGE_TITLE[s])}</option>)}</Select></Field>
        <Field label={t("Reference number")}><Input name="reference" defaultValue={a?.reference ?? ""} /></Field>
        <Field label={t("Who looks after it")}><Select name="assigneeId" defaultValue={a?.assigneeId ?? ""}><option value="">{t("Nobody yet")}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label={t("Submitted")}><Input type="date" name="submittedOn" max={now} defaultValue={a?.submittedOn ?? ""} /></Field>
        <Field label={t("Approved")}><Input type="date" name="approvedOn" max={now} defaultValue={a?.approvedOn ?? ""} /></Field>
        <Field label={t("Runs out")}><Input type="date" name="expiresOn" defaultValue={a?.expiresOn ?? ""} /></Field>
      </div>
      {!!a?.docs.length && (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t("Papers to gather")}</legend>
          <ul className="space-y-1.5">
            {a.docs.map((d, n) => (
              <li key={n} className="flex items-center gap-3">
                <input type="checkbox" name="docDone" value={n} defaultChecked={d.done} aria-label={t("Have: {a}", { a: t(d.name) })} className="h-5 w-5 shrink-0 accent-neutral-900" />
                <input name="doc" defaultValue={d.name} dir="auto" aria-label={t("Paper {n}", { n: n + 1 })} className="min-w-0 flex-1 rounded-lg bg-transparent px-2 py-1 text-sm hover:bg-neutral-100 focus:bg-white" />
              </li>
            ))}
          </ul>
        </fieldset>
      )}
      <Field label={t(a?.docs.length ? "Add more papers" : "Papers to gather")} hint={t("One on each line.")}><Textarea name="moreDocs" rows={2} /></Field>
      <Field label={t("Note")}><Textarea name="note" rows={2} defaultValue={a?.note ?? ""} /></Field>
    </div>
  );

  return (
    <div {...around}>
      <Link href="/design" className="text-sm text-neutral-600 hover:text-neutral-900">{back} {t("Approvals and files")}</Link>
      <Material id={job.id} className="mt-3 h-20 rounded-3xl sm:h-28" />
      <div className="mb-6 mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl"><bdi>{job.title}</bdi></h1>
          <p className="mt-2 text-neutral-600">{inLine([job.client, job.building, job.community])}</p>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          {ctx.role !== "surveyor" && <Link className={linkClass} href={`/leads/${job.id}`}>{t("Lead")}</Link>}
          {job.stage === "won" && <Link className={linkClass} href={`/projects/${job.id}`}>{t("Site programme")}</Link>}
        </div>
      </div>

      {rows.length === 0 ? (
        <Card className="mb-6">
          <h2 className="text-xl font-semibold tracking-tight">{t("Start the approvals list")}</h2>
          <p className="mb-5 mt-2 max-w-prose text-neutral-600">{t("Fire and life safety, municipality, landlord and utilities, with the papers each one usually asks for.")}</p>
          {edit ? <div className="max-w-sm">{start("Make the list")}</div> : <p>{t("Your project manager hasn't started it yet.")}</p>}
        </Card>
      ) : (
        <Card className="mb-6">
          <p className="mb-3"><span className="text-5xl font-semibold tracking-tight tabular-nums">{health.done}</span> <span className="text-neutral-600">{t("of {n} approved", { n: health.total })}</span></p>
          <ApprovalBar health={health} />
          <p className="mt-4 text-sm">{health.expired ? t("{n} ran out and must be renewed.", { n: health.expired }) : health.toStart ? t("{n} still open before work can start.", { n: health.toStart }) : health.toHandover ? t("Clear to start. {n} left before handover.", { n: health.toHandover }) : t("Everything is approved.")}</p>
        </Card>
      )}

      {rows.length > 0 && STAGES.map((stage) => {
        const list = rows.filter((r) => r.stage === stage);
        return list.length > 0 && (
          <Section key={stage} title={t(STAGE_TITLE[stage])}>
            <ul className="divide-y divide-neutral-100">
              {list.map((a) => {
                const ready = a.docs.filter((d) => d.done).length;
                const attached = files.filter((f) => f.approvalId === a.id);
                const expired = a.status === "approved" && !!a.expiresOn && a.expiresOn < now;
                const inside = (
                  <>
                    {a.note && <p className="mb-4 whitespace-pre-wrap text-neutral-700" dir="auto">{a.note}</p>}
                    {edit ? <ActionForm action={saveApproval} hidden={{ id: a.id }} buttons={[{ label: "Save", intent: "save" }, ...(a.status === "approved" ? [] : [{ label: "Remove", intent: "delete", variant: "danger" as const, confirm: t("Remove {a}?", { a: t(a.name) }) }])]}>{fields(a)}</ActionForm> : <ul className="list-inside list-disc text-neutral-700">{a.docs.map((d) => <li key={d.name}>{t(d.name)}{d.done && ` (${t("have it")})`}</li>)}</ul>}
                  </>
                );
                return (
                  <li key={a.id} className="p-5 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0"><h3 className="text-base font-medium"><bdi>{t(a.name)}</bdi></h3><p className="text-neutral-600"><bdi>{t(a.authority)}</bdi></p></div>
                      <ApprovalTag t={t} status={a.status} expired={expired} />
                    </div>
                    <p className="mt-1 text-neutral-600">
                      {inLine([a.docs.length > 0 && a.status !== "approved" && t("{n} of {m} papers ready", { n: ready, m: a.docs.length }), a.reference && t("Ref. {a}", { a: a.reference }), a.status === "submitted" && a.submittedOn && t("with them since {day}", { day: day(a.submittedOn) }), a.status === "approved" && a.approvedOn && t("approved {day}", { day: day(a.approvedOn) }), a.expiresOn && t(expired ? "ran out {day}" : "runs out {day}", { day: day(a.expiresOn) }), a.assignee])}
                    </p>
                    {attached.length > 0 && <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">{attached.map((f) => <Link key={f.id} href={`/design/files/${f.id}`} className={linkClass}><bdi>{f.name}</bdi>{f.revision > 1 && ` · ${t("Rev {n}", { n: f.revision })}`}</Link>)}</p>}
                    <details className="mt-2"><summary className="text-neutral-700">{t(edit ? "Update" : "Papers")}</summary><div className="mt-4">{inside}</div></details>
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
      {rows.length > 0 && edit && (
        <Card className="mb-6 space-y-4 p-5 text-sm">
          <details><summary className="font-medium">{t("Add another approval")}</summary><div className="mt-4"><ActionForm action={saveApproval} hidden={{ leadId: job.id }} buttons={[{ label: "Add approval" }]} resetOnOk>{fields()}</ActionForm></div></details>
          <details><summary className="font-medium">{t("Add anything missing from the usual list")}</summary><div className="mt-4 max-w-sm">{start("Add what is missing")}</div></details>
        </Card>
      )}

      {certs.length > 0 && (
        <Section title={t("Fire certificates to collect")} aside={<span className="text-sm text-neutral-600">{missing ? t("{n} missing", { n: missing }) : t("All on file")}</span>}>
          <p className="px-5 pt-4 text-sm text-neutral-600">{t("Products on the quotation that inspectors usually ask about. Keep each certificate with the product, and every job uses it.")}</p>
          <ul className="divide-y divide-neutral-100 px-5 py-2 text-sm">
            {certs.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-4 py-3">
                <span className="min-w-0"><Link href={`/catalogue/${c.id}`} className="font-medium hover:underline"><bdi>{c.name}</bdi></Link><span className="block text-xs text-neutral-600">{t(c.category ?? "")}</span></span>
                {c.fileId ? <Link href={`/design/files/${c.fileId}`} className={linkClass}>{t("On file")}</Link> : <Tag tone="amber">{t("Missing")}</Tag>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Materials leadId={job.id} rows={mars.rows} left={mars.left} edit={mayRequest(actor)} now={now} speaks={speaks} />

      <Section title={t("3D models and drawings")} id="files">
        {rooms.length > 0 && (
          <ul className="divide-y divide-neutral-100 border-b border-neutral-100 text-sm">
            {rooms.map((r) => (
              <li key={r.id}>
                <Link href={`/experience/rooms/${r.id}`} className="press flex items-center gap-4 px-5 py-3 hover:bg-neutral-50">
                  <span aria-hidden className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-neutral-900 text-[11px] font-semibold text-white">{t("Live")}</span>
                  <span className="min-w-0"><span className="block truncate font-medium"><bdi>{r.name}</bdi></span><span className="block text-xs text-neutral-600">{t("3D room with plan, elevations and fire safety plan, updated {ago}", { ago: ago(r.updatedAt) })}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {files.length > 0 ? <FileList files={files} speaks={speaks} /> : rooms.length === 0 && <Empty>{t("Nothing here yet.")}</Empty>}
        {edit && <div className="border-t border-neutral-200 p-5"><DesignUpload target={{ leadId: job.id }} kinds={[...DESIGN_KINDS]} approvals={rows.map((r) => ({ id: r.id, name: r.name }))} /></div>}
      </Section>
      <p className="text-sm text-neutral-600">{t("The list is a guide. The authority and the building decide what they need, and a licensed fire company must draw and submit the fire systems.")}</p>
    </div>
  );
}
