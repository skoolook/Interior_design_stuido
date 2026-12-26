import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { safetyAction } from "@/app/actions/safety";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { SafetyPaper } from "@/components/safety-paper";
import { Alert, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { dayText, plural, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { P_SAYS, S_SAYS, WORKS, WORK_KEYS, paperProblem, peopleProblem, type Hazard } from "@/lib/safety";
import { safetyOf } from "@/lib/safety-service";
import { listJobs } from "@/lib/studio-data";
import { Tag } from "../../../leads/badges";
import { Section } from "../../../procurement/parts";

export const metadata: Metadata = { title: "Safety papers" };
const NEW: Hazard = { hazard: "", who: "", now: "", p: 1, s: 1, more: "", person: "", by: null };

export default async function SafetyPage({ params }: PageProps<"/projects/[id]/safety">) {
  const ctx = await requireStudio();
  const [job] = await listJobs(ctx, (await params).id);
  if (!job) notFound();
  const found = await safetyOf(ctx.studio.id, job.id);
  const edit = can(ctx.role, "manage_procurement"), site = can(ctx.role, "receive_goods"), now = today();
  const ready = found?.papers.filter((p) => p.approvedAt).length ?? 0;
  const people = found?.pack.people;
  const missing = people && peopleProblem(people);
  const spare = WORK_KEYS.filter((k) => !found?.papers.some((p) => p.work === k));
  return (
    <>
      <Link href={`/projects/${job.id}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {job.title}</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Safety papers</h1>
          <p className="mt-2 max-w-prose text-neutral-600">How each kind of work is done safely, and what could go wrong. Buildings usually ask for them before they let you in.</p>
        </div>
        {found && ready > 0 && <div className="flex flex-wrap gap-2"><CopyLink path={`/safety/${found.pack.token}`} label="Copy the building's link" /><a href={`/safety/${found.pack.token}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 text-sm font-medium">Open and print</a></div>}
      </div>
      {!found ? (
        <Card className="text-center">
          <h2 className="text-xl font-semibold tracking-tight">No safety papers yet</h2>
          <p className="mx-auto mt-2 max-w-md text-neutral-600">Fitwise drafts one for every trade in the quotation. You check each against the real site and approve it.</p>
          {edit && !job.handedOverAt && <div className="mt-5 inline-block"><ActionForm action={safetyAction} hidden={{ id: job.id }} buttons={[{ label: "Draft the papers", intent: "start" }]} /></div>}
        </Card>
      ) : (
        <>
          {ready === found.papers.length ? <div className="mb-6"><Alert kind="ok">All {ready} papers are approved.</Alert></div> : <p className="mb-6 rounded-2xl bg-amber-50 px-5 py-4 text-sm text-amber-950"><strong>{ready} of {found.papers.length} papers approved.</strong> Drafts are a starting point: someone who knows the site and the building&apos;s rules has to check them.</p>}
          <Section title="On this site" aside={missing && <Tag tone="amber">Not complete</Tag>}>
            <div className="p-5">
              {edit ? (
                <ActionForm key={JSON.stringify(people)} action={safetyAction} hidden={{ id: found.pack.id }} buttons={[{ label: "Save", intent: "people" }]}>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label="Who runs the site"><Input name="lead" maxLength={200} defaultValue={people!.lead ?? ""} /></Field>
                    <Field label="Their phone"><Input name="leadPhone" type="tel" maxLength={40} defaultValue={people!.leadPhone ?? ""} /></Field>
                    <Field label="Who gives first aid"><Input name="firstAider" maxLength={200} defaultValue={people!.firstAider ?? ""} /></Field>
                    <Field label="Where everyone meets in an emergency"><Input name="assembly" maxLength={300} defaultValue={people!.assembly ?? ""} /></Field>
                    <Field label="Nearest hospital with an emergency room"><Input name="hospital" maxLength={300} defaultValue={people!.hospital ?? ""} /></Field>
                  </div>
                </ActionForm>
              ) : <p className="text-sm text-neutral-700">{missing ?? [`${people!.lead}, ${people!.leadPhone}`, `First aid: ${people!.firstAider}`, `Meet at: ${people!.assembly}`, `Hospital: ${people!.hospital}`].join(" · ")}</p>}
            </div>
          </Section>
          {found.papers.map((p) => {
            const problem = paperProblem(p.body) ?? missing, told = p.briefings.filter((b) => b.rev === p.rev).reduce((n, b) => n + b.names.length, 0), old = p.briefings.some((b) => b.rev !== p.rev);
            return (
              <Section key={p.id} id={p.work} title={WORKS[p.work].name} aside={p.approvedAt ? <Tag tone="solid">Approved</Tag> : <Tag tone="amber">Draft</Tag>}>
                <div className="space-y-4 p-5">
                  <p className="text-sm text-neutral-600">{p.approvedAt ? `Approved by ${p.approvedBy} on ${dayText(today(p.approvedAt))}. ${told ? `Explained to ${plural(told, "person", "people")}.` : old ? "It changed, so explain it to the crew again." : "Not explained to the crew yet."}` : `${plural(p.body.hazards.length, "risk")} to check.`}</p>
                  <details><summary className="font-medium">Read it</summary><div className="mt-4"><SafetyPaper body={p.body} /></div></details>
                  {edit && (
                    <details>
                      <summary className="font-medium">Change it</summary>
                      <ActionForm key={p.rev} action={safetyAction} hidden={{ id: p.id, rev: String(p.rev) }} className="mt-4" buttons={[{ label: "Save", intent: "save", confirm: p.approvedAt ? "Save? This paper then needs a new approval, and the crew has to hear it again." : undefined }]}>
                        <Field label="What the work is"><Textarea name="scope" rows={2} defaultValue={p.body.scope} /></Field>
                        <Field label="Steps, one on each line"><Textarea name="steps" rows={7} defaultValue={p.body.steps.join("\n")} /></Field>
                        <div className="grid gap-4 sm:grid-cols-3">
                          <Field label="Tools and equipment"><Textarea name="tools" rows={5} defaultValue={p.body.tools.join("\n")} /></Field>
                          <Field label="What people wear"><Textarea name="ppe" rows={5} defaultValue={p.body.ppe.join("\n")} /></Field>
                          <Field label="Permits to have first"><Textarea name="permits" rows={5} defaultValue={p.body.permits.join("\n")} /></Field>
                        </div>
                        {[...p.body.hazards, NEW, NEW].map((h, n) => (
                          <fieldset key={n} className="space-y-4 rounded-2xl border border-neutral-200 p-4">
                            <legend className="px-2 text-sm font-semibold">{h.hazard ? `Risk ${n + 1}` : "Another risk"}</legend>
                            <div className="grid gap-4 sm:grid-cols-2">
                              <Field label="What could go wrong"><Input name={`h:${n}.hazard`} maxLength={300} defaultValue={h.hazard} /></Field>
                              <Field label="Who could be harmed"><Input name={`h:${n}.who`} maxLength={300} defaultValue={h.who} /></Field>
                            </div>
                            <Field label="What protects them now, one on each line"><Textarea name={`h:${n}.now`} rows={3} defaultValue={h.now} /></Field>
                            <div className="grid gap-4 sm:grid-cols-2">
                              <Field label="With that in place, how likely is it?"><Select name={`h:${n}.p`} defaultValue={h.p}>{([1, 2, 3] as const).map((k) => <option key={k} value={k}>{k}, {P_SAYS[k]}</option>)}</Select></Field>
                              <Field label="How bad would it be?"><Select name={`h:${n}.s`} defaultValue={h.s}>{([1, 2, 3] as const).map((k) => <option key={k} value={k}>{k}, {S_SAYS[k]}</option>)}</Select></Field>
                            </div>
                            <div className="grid gap-4 sm:grid-cols-3">
                              <Field label="Still to do"><Input name={`h:${n}.more`} maxLength={1000} defaultValue={h.more} /></Field>
                              <Field label="Who does it"><Input name={`h:${n}.person`} maxLength={200} defaultValue={h.person} /></Field>
                              <Field label="By"><Input name={`h:${n}.by`} type="date" defaultValue={h.by ?? ""} /></Field>
                            </div>
                            {h.hazard && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name={`h:${n}.out`} className="h-4 w-4 accent-neutral-900" /> Take this risk out, it doesn&apos;t apply here</label>}
                          </fieldset>
                        ))}
                      </ActionForm>
                    </details>
                  )}
                  {edit && !p.approvedAt && (problem ? <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950">Before you can approve it: {problem}{/[.!?]$/.test(problem) ? "" : "."}</p> : (
                    <ActionForm action={safetyAction} hidden={{ id: p.id, rev: String(p.rev) }} buttons={[{ label: "Approve", intent: "approve" }]}>
                      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="checked" className="mt-0.5 h-4 w-4 accent-neutral-900" /> I read this paper and checked it against the site and the building&apos;s rules</label>
                    </ActionForm>
                  ))}
                  {edit && !p.approvedAt && !p.briefings.length && <ActionForm action={safetyAction} hidden={{ id: p.id }} buttons={[{ label: "This work isn't part of the job", intent: "remove", variant: "ghost", confirm: `Remove the paper for ${WORKS[p.work].name.toLowerCase()}?` }]} />}
                  {site && p.approvedAt && (
                    <details>
                      <summary className="font-medium">Explained to the crew</summary>
                      <ActionForm action={safetyAction} hidden={{ id: p.id, rev: String(p.rev) }} className="mt-4" resetOnOk buttons={[{ label: "Save the names", intent: "brief" }]}>
                        <Field label="On"><Input name="on" type="date" required max={now} defaultValue={now} /></Field>
                        <Field label="Who was there, one name on each line"><Textarea name="names" rows={4} required /></Field>
                      </ActionForm>
                    </details>
                  )}
                  {p.briefings.length > 0 && <ul className="space-y-1 text-sm text-neutral-600">{p.briefings.map((b, n) => <li key={n}>{dayText(b.on)}, by {b.by}{b.rev !== p.rev && " (an earlier version)"}: {b.names.join(", ")}</li>)}</ul>}
                </div>
              </Section>
            );
          })}
          {edit && spare.length > 0 && (
            <Section title="Another kind of work">
              <ActionForm action={safetyAction} hidden={{ id: found.pack.id }} className="p-5" buttons={[{ label: "Draft it", intent: "add", variant: "secondary" }]}>
                <Field label="Work"><Select name="work">{spare.map((k) => <option key={k} value={k}>{WORKS[k].name}</option>)}</Select></Field>
              </ActionForm>
            </Section>
          )}
        </>
      )}
    </>
  );
}
