import { dayText } from "@/lib/procurement";
import { LEVEL_SAYS, P_SAYS, S_SAYS, levelOf, type Level, type Paper } from "@/lib/safety";

const TONE: Record<Level, string> = { low: "bg-neutral-100 text-neutral-900", medium: "bg-amber-100 text-amber-950", high: "bg-red-100 text-red-900" };
const List = ({ title, items }: { title: string; items: string[] }) => items.length > 0 && <div><h3 className="font-semibold">{title}</h3><ul className="mt-1 list-disc space-y-0.5 pl-5 text-neutral-700">{items.map((x) => <li key={x}>{x}</li>)}</ul></div>;

/** One paper to read or print: how the work is done, then what could go wrong. */
export function SafetyPaper({ body }: { body: Paper }) {
  return (
    <div className="space-y-6 text-sm">
      <p>{body.scope}</p>
      <div><h3 className="font-semibold">How it is done</h3><ol className="mt-1 list-decimal space-y-1 pl-5 text-neutral-700">{body.steps.map((x, n) => <li key={n}>{x}</li>)}</ol></div>
      <div className="grid gap-6 sm:grid-cols-3"><List title="Tools and equipment" items={body.tools} /><List title="What people wear" items={body.ppe} /><List title="Permits to have first" items={body.permits} /></div>
      <div>
        <h3 className="font-semibold">What could go wrong</h3>
        <ul className="mt-2 space-y-3">
          {body.hazards.map((h, n) => (
            <li key={n} className="break-inside-avoid rounded-2xl border border-neutral-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2"><strong>{h.hazard}</strong><span className={`rounded-full px-3 py-1 text-xs font-semibold ${TONE[levelOf(h)]}`}>{LEVEL_SAYS[levelOf(h)]} risk</span></div>
              <p className="mt-1 text-neutral-600">{h.who}. Probability: {P_SAYS[h.p].toLowerCase()} ({h.p}). Severity: {S_SAYS[h.s].toLowerCase()} ({h.s}).</p>
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-neutral-700">{h.now.split("\n").map((x, i) => <li key={i}>{x}</li>)}</ul>
              {h.more && <p className="mt-2"><span className="font-medium">Still to do:</span> {h.more}{h.person && `, ${h.person}`}{h.by && `, by ${dayText(h.by)}`}</p>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
