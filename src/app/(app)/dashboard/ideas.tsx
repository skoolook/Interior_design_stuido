import Link from "next/link";
import type { IdeaCard } from "@/lib/idea-service";
import { ideaAction } from "@/app/actions/day";
import { ActionForm } from "@/components/action-form";

const SHOWN = 3;
/** Work that is ready and only waits for a yes, with what is behind it. */
export function Ideas({ ideas }: { ideas: IdeaCard[] }) {
  if (!ideas.length) return null;
  return (
    <section aria-labelledby="ideas" className="mb-8 overflow-hidden rounded-[2rem] border border-black/5 bg-white shadow-card">
      <div className="flex items-baseline justify-between gap-4 px-6 pt-6 sm:px-8"><h2 id="ideas" className="text-lg font-semibold tracking-tight">Ready for your yes</h2><span className="text-sm tabular-nums text-neutral-600">{ideas.length}</span></div>
      <ul className="divide-y divide-neutral-200 px-6 sm:px-8">{ideas.slice(0, SHOWN).map((i) => <Row key={i.key} i={i} />)}</ul>
      {ideas.length > SHOWN && (
        <details className="border-t border-neutral-200">
          <summary className="px-6 py-4 text-sm font-medium sm:px-8">{ideas.length - SHOWN} more</summary>
          <ul className="divide-y divide-neutral-200 border-t border-neutral-200 px-6 sm:px-8">{ideas.slice(SHOWN).map((i) => <Row key={i.key} i={i} />)}</ul>
        </details>
      )}
    </section>
  );
}
function Row({ i }: { i: IdeaCard }) {
  return (
    <li className="flex flex-wrap items-center gap-x-8 gap-y-3 py-5">
      <div className="min-w-0 flex-1 basis-72">
        <h3 className="text-balance font-medium">{i.say}</h3>
        <p className="mt-0.5 text-pretty text-sm text-neutral-600">{i.why} <Link href={i.href} className="font-medium text-neutral-900 underline underline-offset-4" aria-label={`Look first: ${i.say}`}>Look first</Link></p>
      </div>
      <ActionForm action={ideaAction} hidden={{ key: i.key }} buttons={[{ label: i.yes, intent: "yes" }, ...(i.must ? [] : [{ label: "No", intent: "no", variant: "ghost" as const }])]} />
    </li>
  );
}
