import type { Metadata } from "next";
import { saveGate, saveMoveRules, savePaper, saveTruck } from "@/app/actions/moves";
import { requirePermission } from "@/lib/auth";
import { FILE_ACCEPT, fileSize } from "@/lib/files";
import { GATES, GATE_KINDS } from "@/lib/gate";
import { TRUCKS } from "@/lib/logistics";
import { tongue } from "@/lib/tongue";
import { mailReady } from "@/lib/mail";
import { movesPage } from "@/lib/move-service";
import { papersPage } from "@/lib/pass-service";
import { today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { can } from "@/lib/roles";
import { ActionForm } from "@/components/action-form";
import { TruckScene } from "@/components/truck-scene";
import { Field, Input, PageHeader, Select } from "@/components/ui";
import { Tag } from "../../leads/badges";
import { Empty, Section } from "../../procurement/parts";
import { KindSelect, WhoFields } from "../fields";
import { longer } from "@/components/long";

export const metadata: Metadata = { title: "Trucks and papers" };
const PAPER = { company: "Company paper", person: "Driver's ID", vehicle: "Vehicle card", form: "Gate's own form" };

export default async function SetupPage({ searchParams }: PageProps<"/logistics/setup">) {
  const ctx = await requirePermission("manage_procurement");
  const actor = actorOf(ctx);
  const [m, { papers, gates }] = await Promise.all([movesPage(actor), papersPage(actor)]);
  const D = today();
  const { t, day, around, lang } = await tongue(), and = lang === "ar" ? "، " : ", ";
  const cut = longer(await searchParams, t), fleet = cut("trucks", m.fleet, { text: (v) => `${v.plate} ${v.driverName ?? ""}` }), sheets = cut("papers", papers, { text: (p) => p.name }), doors = cut("gates", gates, { id: (g) => g.id, text: (g) => `${g.title} ${g.g?.host ?? ""}` });
  const job = new Map(gates.map((g) => [g.id, g.title]));
  return (
    <div {...around}>
      <PageHeader title={t("Trucks and papers")} description={t("Enter these once. Trips and gate passes fill themselves from here.")} />
      <Section title={t("Where things start")}>
        <div className="p-5">
          <ActionForm action={saveMoveRules} buttons={[{ label: "Save" }]}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("Trucks start from")} hint={t("With the area, such as Al Quoz. Goods in your store leave from here too.")}><Input name="yard" defaultValue={m.rules.yard ?? ""} maxLength={200} /></Field>
              <Field label={t("Your workshop or factory")} hint={t("Boards and their finishes go here first. Leave it empty if you have none.")}><Input name="factory" defaultValue={m.rules.factory ?? ""} maxLength={200} /></Field>
            </div>
            {can(ctx.role, "manage_team") ? (
              <Field label={t("Complete gate passes")} hint={mailReady() ? t("They go to the gate with the driver's papers. Replies come to the studio owner's email.") : t("Works once a mail account is connected to the app. Until then you get a ready email to send.")}>
                <Select name="autoPass" defaultValue={m.rules.autoPass ? "yes" : "no"}><option value="no">{t("Ask me before each email")}</option><option value="yes">{t("Email them by itself")}</option></Select>
              </Field>
            ) : <input type="hidden" name="autoPass" value={m.rules.autoPass ? "yes" : "no"} />}
          </ActionForm>
        </div>
      </Section>
      <Section title={t("Your trucks")}>
        {m.fleet.length ? (
          <>{fleet.find}<ul className="divide-y divide-neutral-100">
            {fleet.rows.map((v) => (
              <li key={v.id} className="p-5">
                <div className="flex items-center gap-5"><TruckScene kind={v.kind} full={0} className="w-28 shrink-0" /><div className="text-sm"><p className="font-medium">{t(TRUCKS[v.kind].label)}{and}<bdi>{v.plate}</bdi></p><p className="text-neutral-600">{[v.driverName, v.driverPhone].some(Boolean) ? <bdi>{[v.driverName, v.driverPhone].filter(Boolean).join(", ")}</bdi> : t("No driver yet")}</p></div></div>
                <details className="mt-3 text-sm"><summary>{t("Change")}</summary><ActionForm action={saveTruck} hidden={{ id: v.id }} buttons={[{ label: "Save", intent: "save" }, { label: "Remove truck", intent: "delete", variant: "danger", confirm: t("Remove {what}? Its trips are planned again.", { what: v.plate }) }]} className="mt-4"><Field label={t("Size")}><KindSelect value={v.kind} t={t} /></Field><WhoFields w={v} t={t} /></ActionForm></details>
              </li>
            ))}
          </ul>{fleet.more}</>
        ) : <Empty>{t("No trucks. Every trip is then planned for a hired one.")}</Empty>}
        <details className="border-t border-neutral-200 p-5"><summary className="text-sm font-semibold">{t("Add a truck")}</summary><ActionForm action={saveTruck} buttons={[{ label: "Add truck", intent: "save" }]} className="mt-4" resetOnOk><Field label={t("Size")}><KindSelect t={t} /></Field><WhoFields t={t} /></ActionForm></details>
      </Section>
      <Section title={t("Papers that go with a pass")}>
        {papers.length > 0 && (
          <>{sheets.find}<ul className="divide-y divide-neutral-100 text-sm">
            {sheets.rows.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <span className="min-w-0"><a className="link" href={`/logistics/papers/${p.id}`} target="_blank" rel="noreferrer"><bdi>{p.name}</bdi></a><span className="block text-neutral-600">{t(PAPER[p.kind])}{p.leadId && ` ${t("for {what}", { what: job.get(p.leadId) ?? t("a finished job") })}`}{and}<bdi>{fileSize(p.size)}</bdi>{p.kind === "form" && `${and}${p.boxes ? t("{n} boxes to fill", { n: p.boxes }) : t("no boxes to fill")}`}</span></span>
                <span className="flex items-center gap-3">{p.expiresOn && <Tag tone={p.expiresOn < D ? "red" : "quiet"}>{t(p.expiresOn < D ? "Ran out {day}" : "Until {day}", { day: day(p.expiresOn) })}</Tag>}<ActionForm action={savePaper} hidden={{ id: p.id }} buttons={[{ label: "Remove", intent: "delete", variant: "ghost", confirm: t("Remove {what}?", { what: p.name }) }]} /></span>
              </li>
            ))}
          </ul>{sheets.more}</>
        )}
        <div className="border-t border-neutral-200 p-5">
          <ActionForm action={savePaper} buttons={[{ label: "Add paper", intent: "save" }]} resetOnOk>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("What is it?")}><Select name="kind"><option value="company">{t("Company paper, such as the trade licence or insurance")}</option><option value="person">{t("A driver's ID")}</option><option value="vehicle">{t("A vehicle's registration card")}</option><option value="form">{t("The gate's own blank form")}</option></Select></Field>
              <Field label={t("Name")} hint={t("For an ID: the driver's name. For a vehicle card: the plate. They are matched on it.")}><Input name="name" maxLength={120} /></Field>
              <Field label={t("Runs out on")}><Input name="expiresOn" type="date" /></Field>
              <Field label={t("Job")} hint={t("Only for a gate's form.")}><Select name="leadId"><option value="">{t("All jobs")}</option>{gates.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}</Select></Field>
              <Field label={t("File")} hint={t("PDF, JPG or PNG, up to 5 MB.")}><input type="file" name="file" required accept={FILE_ACCEPT.replace(",image/webp", "")} className="block w-full text-sm" /></Field>
            </div>
            <p className="text-sm text-neutral-600">{t("Ask people before you keep their ID here. Only those who run orders can open it.")}</p>
          </ActionForm>
        </div>
      </Section>
      <Section title={t("The gate of each job")}>
        {gates.length ? (
          <>{doors.find}<ul className="divide-y divide-neutral-100">
            {doors.rows.map(({ id, title, g }) => (
              <li key={id} id={`gate-${id}`} className="scroll-mt-6 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium"><bdi>{title}</bdi></p><Tag tone={g?.on ? "outline" : "quiet"}>{g?.on ? t(GATES[g.kind].label) : t("No pass needed")}</Tag></div>
                <details className="mt-2 text-sm"><summary>{g?.on ? [g.host, g.hostEmail].some(Boolean) ? <bdi>{[g.host, g.hostEmail].filter(Boolean).join(", ")}</bdi> : t("Add who gives the pass") : t("It does need one")}</summary>
                  <ActionForm action={saveGate} hidden={{ leadId: id }} buttons={[{ label: "Save" }]} className="mt-4">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={t("Kind of gate")}><Select name="kind" defaultValue={g?.on ? g.kind : "none"}><option value="none">{t("No pass needed")}</option>{GATE_KINDS.map((k) => <option key={k} value={k}>{t(GATES[k].label)}</option>)}</Select></Field>
                      <Field label={t("Who gives the pass")} hint={t("The client's company in a free zone, or the building management.")}><Input name="host" defaultValue={g?.host ?? ""} maxLength={200} /></Field>
                      <Field label={t("Their email")}><Input name="hostEmail" type="email" defaultValue={g?.hostEmail ?? ""} /></Field>
                      <Field label={t("Unit, plot or villa")}><Input name="unit" defaultValue={g?.unit ?? ""} maxLength={120} /></Field>
                      <Field label={t("Hours and rules for the driver")}><Input name="hours" defaultValue={g?.hours ?? ""} maxLength={300} placeholder={t("Gate 2, 9 pm to 6 am, lift booked")} /></Field>
                    </div>
                  </ActionForm>
                </details>
              </li>
            ))}
          </ul>{doors.more}</>
        ) : <Empty>{t("Won jobs appear here.")}</Empty>}
      </Section>
    </div>
  );
}
