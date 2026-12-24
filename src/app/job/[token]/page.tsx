import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { acceptHandover, answerChange, clientSnag } from "@/app/actions/site";
import { dayText, money, today } from "@/lib/procurement";
import { SNAG_SAYS } from "@/lib/site";
import { handoverWaits, jobByToken } from "@/lib/site-service";
import { ActionForm } from "@/components/action-form";
import { PhotosField } from "@/components/photos-field";
import { Card, Field, Input } from "@/components/ui";

export const metadata: Metadata = { title: "Your project", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** What the client sees while the job is on site. No costs, no names of workers, no reasons for delays. */
export default async function ClientJobPage({ params }: PageProps<"/job/[token]">) {
  const { token } = await params;
  const page = await jobByToken(token);
  if (!page) notFound();
  const { lead, client, studio, health, steps, reports, changes, snags } = page;
  const asking = changes.filter((c) => c.status === "sent");
  const answered = changes.filter((c) => c.status !== "sent");
  const waits = handoverWaits(steps, snags);
  const name = <Field label="Your full name"><Input name="name" required autoComplete="name" maxLength={200} /></Field>;
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <p className="text-sm font-medium text-neutral-600">{studio.name}</p>
      <h1 className="mt-2 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">{lead.handedOverAt ? "It's yours." : lead.title.startsWith(client.name) ? "Your project." : `Hello, ${client.name}.`}</h1>
      <p className="mt-3 text-lg text-neutral-600">{lead.title}{lead.handedOverAt && `, handed over on ${dayText(today(lead.handedOverAt))}`}</p>

      {health && !lead.handedOverAt && (
        <Card className="mt-8">
          <p><span className="text-6xl font-semibold tracking-tight tabular-nums">{health.progress}%</span> <span className="text-neutral-600">done</span></p>
          <span role="img" aria-label={`${health.progress}% done`} className="mt-4 block h-2 rounded-full bg-neutral-200"><span className="grow-x block h-2 rounded-full bg-neutral-900" style={{ width: `${health.progress}%` }} /></span>
          <p className="mt-4 text-sm text-neutral-600">{health.now ? `Now: ${health.now.name}. ` : "The work is finished. "}{health.now && `Planned to finish on ${dayText(health.endOn)}.`}</p>
          <details className="mt-4 text-sm">
            <summary className="font-medium">All steps</summary>
            <ol className="mt-3 divide-y divide-neutral-200">{steps.map((s) => <li key={s.id} className="flex justify-between gap-4 py-2"><span>{s.name}</span><span className="shrink-0 tabular-nums text-neutral-600">{s.progress === 100 ? "Done" : s.progress ? `${s.progress}%` : `from ${dayText(s.startOn)}`}</span></li>)}</ol>
          </details>
        </Card>
      )}

      {asking.map((c) => (
        <Card key={c.id} className="mt-6">
          <p className="text-sm font-medium text-neutral-600">Your answer, please</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">{c.title}</h2>
          {c.reason && <p className="mt-2 whitespace-pre-wrap text-neutral-600">{c.reason}</p>}
          <p className="mt-4 text-xl font-semibold tabular-nums">{c.netFils < 0 ? `${money(-c.netFils - c.vatFils)} less to pay` : c.netFils ? money(c.netFils + c.vatFils) : "No extra cost"}{c.vatFils !== 0 && <span className="block text-sm font-normal text-neutral-600">with {money(Math.abs(c.vatFils))} VAT</span>}</p>
          <p className="mt-1 text-sm text-neutral-600">{c.extraDays ? `The work takes ${c.extraDays} more ${c.extraDays === 1 ? "day" : "days"}.` : "The finish date stays the same."}</p>
          <ActionForm action={answerChange} hidden={{ token, id: c.id, sentAt: String(c.sentAt!.getTime()) }} className="mt-5" buttons={[{ label: "Approve", intent: "accept", confirm: c.netFils > 0 ? `Approve this for ${money(c.netFils + c.vatFils)}?` : "Approve this change?" }, { label: "No, thank you", intent: "decline" }]}>
            {name}
            <Field label="Anything to add? (optional)"><Input name="note" maxLength={1000} /></Field>
          </ActionForm>
        </Card>
      ))}

      {reports.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-2xl font-semibold tracking-tight">From the site</h2>
          <ul className="space-y-4">
            {reports.map((r) => (
              <li key={r.id}>
                <Card>
                  <p className="text-sm text-neutral-600">{dayText(r.day)}</p>
                  <p className="mt-1 whitespace-pre-wrap">{r.done}</p>
                  {r.photos.length > 0 && (
                    <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {r.photos.map((p, n) => <li key={p}><img src={`/site-photo/${p}?k=${token}`} alt={`${dayText(r.day)}, photo ${n + 1}`} loading="lazy" className="aspect-square w-full rounded-2xl object-cover" /></li>)}
                    </ul>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Card className="mt-10">
        <h2 className="text-2xl font-semibold tracking-tight">Something not right?</h2>
        <p className="mt-1 text-sm text-neutral-600">Tell us here, and follow it until it is fixed.</p>
        {snags.length > 0 && <ul className="mt-4 divide-y divide-neutral-200 text-sm">{snags.map((s) => <li key={s.id} className="flex justify-between gap-4 py-3"><span>{s.title}<span className="block text-neutral-600">{s.place}</span></span><span className="shrink-0 text-neutral-600">{s.status === "closed" ? "Done" : s.status === "fixed" ? "Fixed, being checked" : SNAG_SAYS.open}</span></li>)}</ul>}
        <details className="mt-4">
          <summary className="font-medium">Report something</summary>
          <ActionForm action={clientSnag} hidden={{ token }} className="mt-4" buttons={[{ label: "Send" }]} resetOnOk>
            <Field label="Where is it?"><Input name="place" required maxLength={120} placeholder="Kitchen" /></Field>
            <Field label="What did you notice?"><Input name="title" required maxLength={300} /></Field>
            <PhotosField max={3} />
            {name}
          </ActionForm>
        </details>
      </Card>

      {!lead.handedOverAt && steps.length > 0 && !waits && (
        <Card className="mt-6">
          <h2 className="text-2xl font-semibold tracking-tight">Ready to take over?</h2>
          <p className="mt-1 text-sm text-neutral-600">The work is finished and every point on the list is closed. You can still report things afterwards.</p>
          <ActionForm action={acceptHandover} hidden={{ token }} className="mt-4" buttons={[{ label: "Confirm the handover", confirm: "Confirm that you take over the finished space?" }]}>{name}</ActionForm>
        </Card>
      )}

      {answered.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">Changes you answered</h2>
          <ul className="mt-2 divide-y divide-neutral-300 text-sm">{answered.map((c) => <li key={c.id} className="flex justify-between gap-4 py-3"><span>{c.title}<span className="block text-neutral-600">{c.status === "approved" ? "Approved" : "Declined"} by {c.decidedBy} on {dayText(today(c.decidedAt!))}</span></span><span className="shrink-0 tabular-nums">{money(c.netFils + c.vatFils)}</span></li>)}</ul>
        </section>
      )}
    </main>
  );
}
