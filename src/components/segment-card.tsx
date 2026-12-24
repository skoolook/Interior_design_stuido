import Link from "next/link";
import { setSegment } from "@/app/actions/leads";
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
