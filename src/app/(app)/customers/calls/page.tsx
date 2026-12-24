import type { Metadata } from "next";
import Link from "next/link";
import { logCall } from "@/app/actions/customers";
import { ActionForm } from "@/components/action-form";
import { Alert, Card, Field, Input, PageHeader } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { callList } from "@/lib/contact-service";
import { SOURCES, mayCallNow, type Source } from "@/lib/contacts";
import { questionsFor } from "@/lib/funnel";
import { timeAgo } from "@/lib/leads";
import { addDays, today } from "@/lib/procurement";
import { actorOf } from "@/lib/procurement-data";
import { segmentInfo } from "@/lib/segments";
import { waNumber } from "@/lib/uae";
import { Tag } from "../../leads/badges";

export const metadata: Metadata = { title: "My call list" };

export default async function CallsPage() {
  const ctx = await requireStudio();
  const { left, rows, done } = await callList(actorOf(ctx), 25);
  const now = mayCallNow();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="My call list" description={left ? `${left.toLocaleString("en-US")} to call, ${done} done today. The warmest are at the top.` : done ? `All done. You called ${done} today.` : "Nobody to call right now."} />
      {!now && left > 0 && <div className="mb-6"><Alert kind="error">Sales calls in the UAE are only allowed from 9 am to 6 pm. The numbers come back at 9.</Alert></div>}
      {left > 0 && <p className="mb-6 text-sm text-neutral-600">Before you call people who haven&apos;t agreed to it, check them against the Do Not Call Register. &quot;Not interested&quot; takes someone off every list for good.</p>}
      <ol className="space-y-5">
        {rows.map((c) => {
          const kind = c.segment && segmentInfo(c.segment);
          return (
            <li key={c.id}>
              <Card data-contact={c.name}>
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight">{c.name} {c.status === "later" && <Tag tone="amber">You promised to call</Tag>}{c.agreed && c.status !== "later" && <Tag>Agreed to contact</Tag>}</h2>
                    <p className="mt-1 text-sm text-neutral-600">{[c.company, kind && kind.label, c.community, SOURCES[c.source as Source]].filter(Boolean).join(" · ")}</p>
                    {c.lastAt && <p className="mt-1 text-sm text-neutral-600">Tried {c.tries} {c.tries === 1 ? "time" : "times"}, last {timeAgo(c.lastAt)}</p>}
                  </div>
                  {now && c.phone && <div className="flex gap-2 text-sm"><a href={`tel:${c.phone}`} className="press rounded-full bg-neutral-900 px-5 py-2.5 font-medium text-white">Call</a>{c.agreed && waNumber(c.phone) && <a href={`https://wa.me/${waNumber(c.phone)}`} target="_blank" rel="noreferrer" className="press rounded-full border border-neutral-300 px-5 py-2.5 font-medium">WhatsApp</a>}</div>}
                </div>
                {c.note && <p className="mt-3 rounded-2xl bg-neutral-100 p-4 text-sm">{c.note}</p>}
                {kind && c.segment && <details className="mt-3 text-sm"><summary className="font-medium">What to say</summary><p className="mt-2">They care about: {kind.cares.toLowerCase()}.</p><ul className="mt-2 list-disc space-y-1 pl-5"><li>{kind.ask}</li>{questionsFor(c.segment).map((q) => <li key={q.key}>{q.ask}</li>)}</ul></details>}
                <ActionForm action={logCall} hidden={{ id: c.id }} className="mt-5 border-t border-neutral-200 pt-5" buttons={[{ label: "Wants a project", intent: "lead" }, { label: "No answer", intent: "no_answer", variant: "secondary" }, { label: "Call later", intent: "later", variant: "secondary" }, { label: "Not interested", intent: "no", variant: "ghost", confirm: "They won't be on any call list again. Go on?" }]}>
                  <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
                    <Field label="What did they say?"><Input name="note" maxLength={2000} /></Field>
                    <Field label="If later, when"><Input name="nextOn" type="date" min={addDays(today(), 1)} defaultValue={addDays(today(), 30)} /></Field>
                  </div>
                </ActionForm>
              </Card>
            </li>
          );
        })}
      </ol>
      {left > rows.length && <p className="mt-6 text-sm text-neutral-600">The next ones appear as you finish these.</p>}
      {!left && <p className="text-sm"><Link className="font-medium underline underline-offset-4" href="/customers">Open my customers</Link></p>}
    </div>
  );
}
