import type { Metadata } from "next";
import { saveGate, saveMoveRules, savePaper, saveTruck } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { FILE_ACCEPT, fileSize } from "@/lib/files";
import { GATES, GATE_KINDS } from "@/lib/gate";
import { TRUCKS } from "@/lib/logistics";
import { mailReady } from "@/lib/mail";
import { movesPage } from "@/lib/move-service";
import { papersPage } from "@/lib/pass-service";
import { dayText, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { TruckScene } from "@/components/truck-scene";
import { Field, Input, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section } from "../../procurement/parts";
import { KindSelect, WhoFields } from "../fields";

export const metadata: Metadata = { title: "Trucks and papers" };
const PAPER = { company: "Company paper", person: "Driver's ID", vehicle: "Vehicle card", form: "Gate's own form" };

export default async function SetupPage() {
  const ctx = await requirePermission("manage_procurement");
  const actor = actorOf(ctx);
  const [m, { papers, gates }] = await Promise.all([movesPage(actor), papersPage(actor)]);
  const D = today();
  const job = new Map(gates.map((g) => [g.id, g.title]));
  return (
    <>
      <PageHeader title="Trucks and papers" description="Enter these once. Trips and gate passes fill themselves from here." />
      <Section title="Where things start">
        <div className="p-5">
          <ActionForm action={saveMoveRules} buttons={[{ label: "Save" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Trucks start from" hint="With the area, such as Al Quoz."><Input name="yard" defaultValue={m.rules.yard ?? ""} maxLength={200} /></Field>
              <Field label="Your workshop or factory" hint="Boards and their finishes go here first. Leave it empty if you have none."><Input name="factory" defaultValue={m.rules.factory ?? ""} maxLength={200} /></Field>
            </div>
            {can(ctx.role, "manage_team") ? (
              <Field label="Complete gate passes" hint={mailReady() ? "They go to the gate with the driver's papers. Replies come to the studio owner's email." : "Works once a mail account is connected to the app. Until then you get a ready email to send."}>
                <Select name="autoPass" defaultValue={m.rules.autoPass ? "yes" : "no"}><option value="no">Ask me before each email</option><option value="yes">Email them by itself</option></Select>
              </Field>
            ) : <input type="hidden" name="autoPass" value={m.rules.autoPass ? "yes" : "no"} />}
          </ActionForm>
        </div>
      </Section>
      <Section title="Your trucks">
        {m.fleet.length ? (
          <ul className="divide-y divide-neutral-100">
            {m.fleet.map((t) => (
              <li key={t.id} className="p-5">
                <div className="flex items-center gap-5"><TruckScene kind={t.kind} full={0} className="w-28 shrink-0" /><div className="text-sm"><p className="font-medium">{TRUCKS[t.kind].label}, {t.plate}</p><p className="text-neutral-600">{[t.driverName, t.driverPhone].filter(Boolean).join(", ") || "No driver yet"}</p></div></div>
                <details className="mt-3 text-sm"><summary>Change</summary><ActionForm action={saveTruck} hidden={{ id: t.id }} buttons={[{ label: "Save", intent: "save" }, { label: "Remove truck", intent: "delete", variant: "danger", confirm: `Remove ${t.plate}? Its trips are planned again.` }]} className="mt-4"><Field label="Size"><KindSelect value={t.kind} /></Field><WhoFields w={t} /></ActionForm></details>
              </li>
            ))}
          </ul>
        ) : <Empty>No trucks. Every trip is then planned for a hired one.</Empty>}
        <details className="border-t border-neutral-200 p-5"><summary className="text-sm font-semibold">Add a truck</summary><ActionForm action={saveTruck} buttons={[{ label: "Add truck", intent: "save" }]} className="mt-4" resetOnOk><Field label="Size"><KindSelect /></Field><WhoFields /></ActionForm></details>
      </Section>
      <Section title="Papers that go with a pass">
        {papers.length > 0 && (
          <ul className="divide-y divide-neutral-100 text-sm">
            {papers.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span className="min-w-0"><a className="link" href={`/logistics/papers/${p.id}`} target="_blank" rel="noreferrer">{p.name}</a><span className="block text-neutral-600">{PAPER[p.kind]}{p.leadId && ` for ${job.get(p.leadId) ?? "a finished job"}`}, {fileSize(p.size)}{p.kind === "form" && `, ${p.boxes || "no"} boxes to fill`}</span></span>
                <span className="flex items-center gap-3">{p.expiresOn && <Tag tone={p.expiresOn < D ? "red" : "quiet"}>{p.expiresOn < D ? "Ran out" : "Until"} {dayText(p.expiresOn)}</Tag>}<ActionForm action={savePaper} hidden={{ id: p.id }} buttons={[{ label: "Remove", intent: "delete", variant: "ghost", confirm: `Remove ${p.name}?` }]} /></span>
              </li>
            ))}
          </ul>
        )}
        <div className="border-t border-neutral-200 p-5">
          <ActionForm action={savePaper} buttons={[{ label: "Add paper", intent: "save" }]} resetOnOk>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="What is it?"><Select name="kind"><option value="company">Company paper, such as the trade licence or insurance</option><option value="person">A driver&apos;s ID</option><option value="vehicle">A vehicle&apos;s registration card</option><option value="form">The gate&apos;s own blank form</option></Select></Field>
              <Field label="Name" hint="For an ID: the driver's name. For a vehicle card: the plate. They are matched on it."><Input name="name" maxLength={120} /></Field>
              <Field label="Runs out on"><Input name="expiresOn" type="date" /></Field>
              <Field label="Job" hint="Only for a gate's form."><Select name="leadId"><option value="">All jobs</option>{gates.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select></Field>
              <Field label="File" hint="PDF, JPG or PNG, up to 5 MB."><input type="file" name="file" required accept={FILE_ACCEPT.replace(",image/webp", "")} className="block w-full text-sm" /></Field>
            </div>
            <p className="text-sm text-neutral-600">Ask people before you keep their ID here. Only those who run orders can open it.</p>
          </ActionForm>
        </div>
      </Section>
      <Section title="The gate of each job">
        {gates.length ? (
          <ul className="divide-y divide-neutral-100">
            {gates.map(({ id, title, g }) => (
              <li key={id} id={`gate-${id}`} className="scroll-mt-6 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{title}</p><Tag tone={g?.on ? "outline" : "quiet"}>{g?.on ? GATES[g.kind].label : "No pass needed"}</Tag></div>
                <details className="mt-2 text-sm"><summary>{g?.on ? [g.host, g.hostEmail].filter(Boolean).join(", ") || "Add who gives the pass" : "It does need one"}</summary>
                  <ActionForm action={saveGate} hidden={{ leadId: id }} buttons={[{ label: "Save" }]} className="mt-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label="Kind of gate"><Select name="kind" defaultValue={g?.on ? g.kind : "none"}><option value="none">No pass needed</option>{GATE_KINDS.map((k) => <option key={k} value={k}>{GATES[k].label}</option>)}</Select></Field>
                      <Field label="Who gives the pass" hint="The client's company in a free zone, or the building management."><Input name="host" defaultValue={g?.host ?? ""} maxLength={200} /></Field>
                      <Field label="Their email"><Input name="hostEmail" type="email" defaultValue={g?.hostEmail ?? ""} /></Field>
                      <Field label="Unit, plot or villa"><Input name="unit" defaultValue={g?.unit ?? ""} maxLength={120} /></Field>
                      <Field label="Hours and rules for the driver"><Input name="hours" defaultValue={g?.hours ?? ""} maxLength={300} placeholder="Gate 2, 9 pm to 6 am, lift booked" /></Field>
                    </div>
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>
        ) : <Empty>Won jobs appear here.</Empty>}
      </Section>
    </>
  );
}
