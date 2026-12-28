import { addSubmittal, answerSubmittal, reviseSubmittal, saveSubmittal, startSubmittals } from "@/app/actions/library";
import { DESIGN_KIND_LABEL } from "@/lib/approvals";
import { MAR_LABEL, marCode } from "@/lib/papers";
import type { Tongue } from "@/lib/say";
import type { SubmittalRow } from "@/lib/submittal-service";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { Tag } from "../leads/badges";
import { Section, linkClass } from "../procurement/parts";

const TONE = { draft: "outline", sent: "quiet", approved: "solid", noted: "solid", resubmit: "red", rejected: "red" } as const;

/** Material approval requests of one job: from the schedule to the consultant's stamp. */
export function Materials({ leadId, rows, left, edit, now, speaks }: { leadId: string; rows: SubmittalRow[]; left: number; edit: boolean; now: string; speaks: Tongue }) {
  const { t, day, list } = speaks;
  if (!rows.length && !edit) return null;
  const yes = rows.filter((r) => r.status === "approved" || r.status === "noted").length;
  const fields = (r?: SubmittalRow) => (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Material")}><Input name="name" required maxLength={300} defaultValue={r?.name} /></Field>
        <Field label={t("Goes to")} hint={t("The consultant, the developer or the authority.")}><Input name="sentTo" maxLength={200} defaultValue={r?.sentTo ?? ""} /></Field>
        <Field label={t("Manufacturer or brand")}><Input name="maker" defaultValue={r?.maker ?? ""} /></Field>
        <Field label={t("Where it is used")}><Input name="place" defaultValue={r?.place ?? ""} /></Field>
        <Field label={t("Specification or BOQ item")}><Input name="reference" defaultValue={r?.reference ?? ""} /></Field>
        <Field label={t("How it differs from the specification")} hint={t("Leave it empty if it doesn't.")}><Input name="differs" defaultValue={r?.differs ?? ""} /></Field>
      </div>
      <Field label={t("Description")}><Textarea name="spec" rows={2} defaultValue={r?.spec ?? ""} /></Field>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="sample" defaultChecked={r?.sample} className="h-5 w-5" />{t("A sample goes with it")}</label>
    </>
  );
  return (
    <Section id="materials" title={t("Material approval requests")} aside={rows.length > 0 && <span className="text-sm text-neutral-600">{t("{n} of {m} approved", { n: yes, m: rows.length })}</span>}>
      {edit && left > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-100 p-5">
          <p className="min-w-0 flex-1 basis-72 text-neutral-600">{t("{n} material(s) on the schedule have no request yet. Fitwise fills in each form and asks the suppliers for the papers.", { n: left })}</p>
          <ActionForm action={startSubmittals} hidden={{ leadId }} buttons={[{ label: "Prepare all requests" }]} />
        </div>
      )}
      {!rows.length && !left && <p className="px-5 pt-5 text-neutral-600">{t("When a job has a buying schedule, its materials appear here by themselves. You can also add one by hand.")}</p>}
      <ul className="divide-y divide-neutral-100">
        {rows.map((r) => (
          <li key={r.id} className="p-5 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0"><h3 className="text-base font-medium"><bdi>{r.name}</bdi></h3><p className="text-neutral-600"><bdi dir="ltr">{marCode(r)}</bdi></p></div>
              <Tag tone={TONE[r.status]}>{t(MAR_LABEL[r.status])}</Tag>
            </div>
            <p className="mt-1 text-neutral-600">{list([r.sentOn && r.sentTo && t("sent to {who} on {day}", { who: r.sentTo, day: day(r.sentOn) }), r.answeredOn && t("answered on {day}", { day: day(r.answeredOn) })])}</p>
            {r.answer && <p className="mt-1" dir="auto">{r.answer}</p>}
            {r.papers && r.papers.need.length > 0 && <p className="mt-2">{r.papers.missing.length ? <><span className="font-medium">{t("Papers still missing:")}</span> {r.papers.missing.map((k) => t(DESIGN_KIND_LABEL[k])).join(speaks.lang === "ar" ? "، " : ", ")}{r.papers.asked.length > 0 && <span className="text-neutral-600">. {t("The supplier has been asked.")}</span>}</> : <span className="text-neutral-600">{t("All papers are here.")}</span>}</p>}
            {edit && (
              <div className="mt-3 space-y-3">
                <a href={`/design/submittals/${r.id}`} className={linkClass}>{t("Download the form with its papers (PDF)")}</a>
                {r.status === "draft" && <details><summary className="text-neutral-700">{t("Check it and send it")}</summary><div className="mt-4"><ActionForm action={saveSubmittal} hidden={{ id: r.id }} buttons={[{ label: "I sent it today", intent: "sent" }, { label: "Save", intent: "save" }, ...(r.revision ? [] : [{ label: "Remove", intent: "remove", variant: "ghost" as const, confirm: "Remove this request?" }])]}>{fields(r)}</ActionForm></div></details>}
                {r.status === "sent" && (
                  <details><summary className="text-neutral-700">{t("Enter the answer")}</summary><div className="mt-4"><ActionForm action={answerSubmittal} hidden={{ id: r.id }} buttons={[{ label: "Save the answer" }]}>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <Field label={t("Answer")}><Select name="status" defaultValue="approved">{(["approved", "noted", "resubmit", "rejected"] as const).map((k) => <option key={k} value={k}>{t(MAR_LABEL[k])}</option>)}</Select></Field>
                      <Field label={t("Answered on")}><Input type="date" name="answeredOn" max={now} min={r.sentOn ?? undefined} defaultValue={now} /></Field>
                    </div>
                    <Field label={t("What they said")}><Textarea name="answer" rows={2} /></Field>
                  </ActionForm></div></details>
                )}
                {["noted", "resubmit", "rejected"].includes(r.status) && <ActionForm action={reviseSubmittal} hidden={{ id: r.id }} buttons={[{ label: "Start the next revision", variant: "secondary" }]} />}
              </div>
            )}
          </li>
        ))}
      </ul>
      {edit && <details className="border-t border-neutral-100 p-5 text-sm"><summary className="font-medium">{t("Add a material by hand")}</summary><div className="mt-4"><ActionForm action={addSubmittal} hidden={{ leadId }} buttons={[{ label: "Add it" }]} resetOnOk>{fields()}</ActionForm></div></details>}
    </Section>
  );
}
