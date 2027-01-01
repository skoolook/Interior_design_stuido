import Link from "next/link";
import { setSegment } from "@/app/actions/leads";
import { saveAnswers } from "@/app/actions/customers";
import { questionsFor } from "@/lib/funnel";
import { LEVEL_LABEL, levelIn, type Level } from "@/lib/levels";
import { SEGMENTS, SEGMENT_KEYS, segmentInfo, type Segment } from "@/lib/segments";
import { ENGLISH, type Tongue } from "@/lib/say";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Select } from "@/components/ui";

/** Who this customer is, what matters to them and what to ask. */
export function SegmentCard({ leadId, segment, chosen, level, editable, tongue = ENGLISH }: { leadId: string; segment: Segment; chosen: boolean; level: Level; editable: boolean; tongue?: Tongue }) {
  const s = segmentInfo(segment), { t, lang } = tongue;
  return (
    <Card className="p-5 text-sm">
      <h2 className="font-semibold">{t(s.label)}</h2>
      <p className="text-neutral-600">{t(chosen ? "Chosen by your team" : "Our guess from the project and budget")}. {t("Usually buys {level}.", { level: lang === "ar" ? levelIn(t, level) : LEVEL_LABEL[level].toLowerCase() })}</p>
      <dl className="mt-3 space-y-2 [&_dt]:text-neutral-600"><div><dt>{t("Cares about")}</dt><dd>{t(s.cares)}</dd></div><div><dt>{t("Ask them")}</dt><dd>{t(s.ask)}</dd></div></dl>
      <p className="mt-3"><Link href={`/experience?for=${segment}`} className="font-medium underline underline-offset-4">{t("What to show them")}</Link></p>
      {editable && (
        <details className="mt-3">
          <summary className="font-medium">{t("Change the kind of customer")}</summary>
          <ActionForm action={setSegment} hidden={{ leadId }} buttons={[{ label: "Save", variant: "secondary" }]} className="mt-3">
            <Field label={t("Kind of customer")}><Select name="segment" defaultValue={chosen ? segment : ""}><option value="">{t("Suggest one")}</option>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{t(SEGMENTS[k].label)}</option>)}</Select></Field>
          </ActionForm>
        </details>
      )}
    </Card>
  );
}

/** The few answers that decide whether this job can be won. */
export function Qualify({ leadId, segment, answers, editable, tongue: { t } = ENGLISH }: { leadId: string; segment: Segment; answers: Record<string, string>; editable: boolean; tongue?: Tongue }) {
  const list = questionsFor(segment);
  const known = list.filter((q) => q.options.includes(answers[q.key]));
  const form = (
    <ActionForm key={segment + JSON.stringify(answers)} action={saveAnswers} hidden={{ leadId, segment }} buttons={[{ label: "Save answers", variant: "secondary" }]} className="mt-3">
      {list.map((q) => (
        <fieldset key={q.key}>
          <legend className="mb-2 font-medium">{t(q.ask)}</legend>
          <div className="flex flex-wrap gap-1.5">{q.options.map((o) => <label key={o} className="press cursor-pointer rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500"><input type="radio" name={`q-${q.key}`} value={o} defaultChecked={answers[q.key] === o} className="sr-only" />{t(o)}</label>)}</div>
        </fieldset>
      ))}
    </ActionForm>
  );
  return (
    <Card className="p-5 text-sm">
      <h2 className="font-semibold">{t("First questions")} <span className="font-normal text-neutral-600">{t("{n} of {m} answered", { n: known.length, m: list.length })}</span></h2>
      {known.length > 0 && <dl className="mt-3 space-y-2 [&_dt]:text-neutral-600">{known.map((q) => <div key={q.key}><dt>{t(q.ask)}</dt><dd>{t(answers[q.key])}</dd></div>)}</dl>}
      {editable && (known.length ? <details className="mt-3"><summary className="font-medium">{t("Change the answers")}</summary>{form}</details> : form)}
    </Card>
  );
}
