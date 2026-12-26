import Link from "next/link";
import { saveHandover, setCloseOn } from "@/app/actions/lifecycle";
import { ActionForm } from "@/components/action-form";
import { Card, Field, Input, Textarea, cx } from "@/components/ui";
import { HANDOVER, PHASES, checksFor, leftBehind, phaseOf, type Check, type Facts, type Handover, type HandoverKey } from "@/lib/lifecycle";
import { dayText } from "@/lib/procurement";
import { ENGLISH, type Tongue } from "@/lib/say";

/** The customer's road, where they are on it, and what is left to do here. */
export function Road({ facts, leadId, quoteId, editable, today, sees }: { facts: Facts; leadId: string; quoteId: string | null; editable: boolean; today: string; /** Site staff and designers don't open quotations. */ sees: { quote: boolean; project: boolean } }) {
  const at = phaseOf(facts);
  const checks = checksFor(at, facts);
  const back = leftBehind(facts);
  const next = checks.find((c) => !c.done);
  const href = (to: Check["to"]) => (to === "survey" ? `/survey/${leadId}` : to === "design" ? `/leads/${leadId}/design` : to === "quote" ? (quoteId && sees.quote ? `/quotes/${quoteId}` : null) : to === "project" ? (sees.project ? `/projects/${leadId}` : null) : to === "site" ? (sees.project ? `/projects/${leadId}/site` : null) : null);
  const deciding = ["design", "quoted", "negotiation"].includes(facts.stage);
  return (
    <Card>
      <h2 className="sr-only">Where this customer is</h2>
      <ol className="grid grid-cols-8 gap-1.5" aria-label="Steps">
        {PHASES.map((p, n) => (
          <li key={p} aria-current={n === at ? "step" : undefined} className="min-w-0 text-xs">
            <span className={cx("block h-1.5 rounded-full", n < at ? "bg-neutral-900" : n === at ? "bg-neutral-500" : "bg-neutral-200")} />
            <span className={cx("mt-2 hidden truncate sm:block", n === at ? "font-semibold" : "text-neutral-600")}>{p}</span>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-sm text-neutral-600">{PHASES[at]}, step {at + 1} of {PHASES.length}</p>
      <p className="mt-0.5 text-2xl font-semibold tracking-tight">{next ? next.text : at === 7 ? "Everything is done" : "Ready for the next step"}</p>
      <ul className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        {checks.map((c) => {
          const to = c.done ? null : href(c.to);
          return <li key={c.text} className="flex items-start gap-2.5"><span aria-hidden className={cx("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full text-xs", c.done ? "bg-neutral-900 text-white" : "border border-neutral-500")}>{c.done && "✓"}</span><span className={cx(c.done && "text-neutral-600")}>{to ? <Link href={to} className="font-medium underline underline-offset-4">{c.text}</Link> : c.text}<span className="sr-only">{c.done ? ", done" : ", to do"}</span></span></li>;
        })}
      </ul>
      {back.length > 0 && <p className="mt-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">Still open from before: {back.map((b) => b.text.toLowerCase()).join(", ")}.</p>}
      {editable && deciding && (
        <ActionForm action={setCloseOn} hidden={{ leadId }} className="mt-5 border-t border-neutral-200 pt-5" buttons={[{ label: facts.closeOn ? "Change the day" : "Save the day", variant: "secondary" }]}>
          <Field label="When will they decide?" hint={facts.closeOn && facts.closeOn < today ? `${dayText(facts.closeOn)} has passed. Ask them for a new day.` : "Ask them. It sets your reminder and the forecast."}><Input name="closeOn" type="date" min={today} defaultValue={facts.closeOn && facts.closeOn >= today ? facts.closeOn : ""} className="max-w-52" /></Field>
        </ActionForm>
      )}
    </Card>
  );
}

const KEYS = Object.keys(HANDOVER) as HandoverKey[];
export function HandoverNotes({ said, tongue = ENGLISH }: { said: Handover; tongue?: Tongue }) {
  const { t, day, list } = tongue;
  return (
    <>
      <dl className="space-y-3 text-sm [&_dt]:text-neutral-600">{KEYS.filter((k) => said[k]).map((k) => <div key={k}><dt>{t(HANDOVER[k].label)}</dt><dd className="whitespace-pre-wrap font-medium"><bdi>{said[k]}</bdi></dd></div>)}</dl>
      <p className="mt-4 text-sm text-neutral-600">{list([said.by && t("From {who}", { who: said.by }), said.on && day(said.on)])}</p>
    </>
  );
}
export function HandoverCard({ leadId, said, editable }: { leadId: string; said: Handover | null; editable: boolean }) {
  const form = (
    <ActionForm action={saveHandover} hidden={{ leadId }} className="mt-4" buttons={[{ label: said ? "Save" : "Hand over to the project team" }]}>
      {KEYS.map((k) => <Field key={k} label={HANDOVER[k].label} hint={HANDOVER[k].hint || undefined}><Textarea name={k} rows={2} maxLength={1000} defaultValue={said?.[k] ?? ""} required={k === "promised"} /></Field>)}
    </ActionForm>
  );
  if (!said && !editable) return null;
  return (
    <Card>
      <h2 className="mb-3 text-lg font-semibold tracking-tight">{said ? "What sales told the project team" : "Tell the project team what you know"}</h2>
      {said ? <HandoverNotes said={said} /> : <p className="text-sm text-neutral-600">What was said over coffee isn&apos;t in the quotation. Write it down once, and nobody has to ask the client again.</p>}
      {editable && (said ? <details className="mt-4 text-sm"><summary className="font-medium">Change it</summary>{form}</details> : form)}
    </Card>
  );
}
export const Stars = ({ n }: { n: number }) => <span role="img" aria-label={`${n} of 5 stars`} className="tracking-widest">{"★".repeat(n)}<span className="text-neutral-500">{"☆".repeat(5 - n)}</span></span>;
