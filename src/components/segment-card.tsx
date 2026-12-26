import Link from "next/link";
import { setSegment } from "@/app/actions/leads";
import { saveAnswers } from "@/app/actions/customers";
import { questionsFor } from "@/lib/funnel";
import { LEVEL_LABEL, type Level } from "@/lib/levels";
import { SEGMENTS, SEGMENT_KEYS, segmentInfo, type Segment } from "@/lib/segments";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Select } from "@/components/ui";

/** Who this customer is, what matters to them and what to ask. */
export function SegmentCard({ leadId, segment, chosen, level, editable }: { leadId: string; segment: Segment; chosen: boolean; level: Level; editable: boolean }) {
  const s = segmentInfo(segment);
  return (
    <Card className="p-5 text-sm">
      <h2 className="font-semibold">{s.label}</h2>
      <p className="text-neutral-600">{chosen ? "Chosen by your team" : "Our guess from the project and budget"}. Usually buys {LEVEL_LABEL[level].toLowerCase()}.</p>
      <dl className="mt-3 space-y-2 [&_dt]:text-neutral-600"><div><dt>Cares about</dt><dd>{s.cares}</dd></div><div><dt>Ask them</dt><dd>{s.ask}</dd></div></dl>
      <p className="mt-3"><Link href={`/experience?for=${segment}`} className="font-medium underline underline-offset-4">What to show them</Link></p>
      {editable && (
        <details className="mt-3">
          <summary className="font-medium">Change the kind of customer</summary>
          <ActionForm action={setSegment} hidden={{ leadId }} buttons={[{ label: "Save", variant: "secondary" }]} className="mt-3">
            <Field label="Kind of customer"><Select name="segment" defaultValue={chosen ? segment : ""}><option value="">Suggest one</option>{SEGMENT_KEYS.map((k) => <option key={k} value={k}>{SEGMENTS[k].label}</option>)}</Select></Field>
          </ActionForm>
        </details>
      )}
    </Card>
  );
}

/** The few answers that decide whether this job can be won. */
export function Qualify({ leadId, segment, answers, editable }: { leadId: string; segment: Segment; answers: Record<string, string>; editable: boolean }) {
  const list = questionsFor(segment);
  const known = list.filter((q) => q.options.includes(answers[q.key]));
  const form = (
    <ActionForm key={segment + JSON.stringify(answers)} action={saveAnswers} hidden={{ leadId, segment }} buttons={[{ label: "Save answers", variant: "secondary" }]} className="mt-3">
      {list.map((q) => (
        <fieldset key={q.key}>
          <legend className="mb-2 font-medium">{q.ask}</legend>
          <div className="flex flex-wrap gap-1.5">{q.options.map((o) => <label key={o} className="press cursor-pointer rounded-full border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500"><input type="radio" name={`q-${q.key}`} value={o} defaultChecked={answers[q.key] === o} className="sr-only" />{o}</label>)}</div>
        </fieldset>
      ))}
    </ActionForm>
  );
  return (
    <Card className="p-5 text-sm">
      <h2 className="font-semibold">First questions <span className="font-normal text-neutral-600">{known.length} of {list.length} answered</span></h2>
      {known.length > 0 && <dl className="mt-3 space-y-2 [&_dt]:text-neutral-600">{known.map((q) => <div key={q.key}><dt>{q.ask}</dt><dd>{answers[q.key]}</dd></div>)}</dl>}
      {editable && (known.length ? <details className="mt-3"><summary className="font-medium">Change the answers</summary>{form}</details> : form)}
    </Card>
  );
}
