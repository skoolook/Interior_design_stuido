import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { acceptHandover, answerChange, answerQuestion, clientSnag } from "@/app/actions/site";
import { answerNotice } from "@/app/actions/terms";
import { noticesByJob } from "@/lib/terms-service";
import { dayText, money, plural, today } from "@/lib/procurement";
import { SNAG_SAYS } from "@/lib/site";
import { handoverWaits, jobByToken } from "@/lib/site-service";
import { answerAccount } from "@/app/actions/terms";
import { accountOf } from "@/lib/closing-service";
import { NameField } from "@/components/name-field";
import { PinPlan } from "@/components/pin-plan";
import { plansOf, questionsForClient } from "@/lib/question-service";
import { ActionForm } from "@/components/action-form";
import { PhotosField } from "@/components/photos-field";
import { CopyLink } from "@/components/copy-link";
import { Material } from "@/components/material";
import { Stars } from "@/components/road";
import { Card, Field, Input, Textarea } from "@/components/ui";
import { sendReview } from "@/app/actions/lifecycle";
import { reviewOf } from "@/lib/lifecycle-service";

export const metadata: Metadata = { title: "Your project", robots: { index: false, follow: false }, referrer: "no-referrer" };

/** What the client sees while the job is on site. No costs, no names of workers. Of delays only the notices someone sent. */
export default async function ClientJobPage({ params }: PageProps<"/job/[token]">) {
  const { token } = await params;
  const page = await jobByToken(token);
  if (!page) notFound();
  const [account, notices, questions, plans] = await Promise.all([accountOf(page.lead.id), noticesByJob(page.lead.id), questionsForClient(page.lead.id), plansOf({ studioId: page.studio.id }, page.lead.id, true)]);
  const { lead, client, studio, health, steps, reports, changes, snags } = page;
  const said = lead.handedOverAt ? await reviewOf(lead.id) : null;
  const asking = changes.filter((c) => c.status === "sent");
  const answered = changes.filter((c) => c.status !== "sent");
  const waits = handoverWaits(steps, snags);
  const name = <NameField />;
  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
      <Material id={lead.id} className="mb-8 h-32 rounded-[2rem] shadow-card sm:h-44" />
      <p className="text-sm font-medium text-neutral-600">{studio.name}</p>
      <h1 className="mt-2 text-balance text-4xl font-semibold tracking-tight sm:text-5xl">{lead.handedOverAt ? "It's yours." : lead.title.startsWith(client.name) ? "Your project." : `Hello, ${client.name}.`}</h1>
      <p className="mt-3 text-lg text-neutral-600">{lead.title}{lead.handedOverAt && `, handed over on ${dayText(today(lead.handedOverAt))}`}</p>
      {page.contact && <p className="mt-1 text-neutral-600">{page.contact} at {studio.name} looks after you.</p>}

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

      {!lead.handedOverAt && questions.filter((q) => q.status === "sent").map((q) => (
        <Card key={q.id} className="mt-6">
          <p className="text-sm font-medium text-neutral-600">{q.kind === "material" ? "Please approve" : "A question for you"}, by {dayText(q.dueOn)}</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">{q.title}</h2>
          {q.detail && <p className="mt-2 whitespace-pre-wrap text-neutral-600">{q.detail}</p>}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {q.photos.length > 0 && <ul className="mt-4 grid grid-cols-2 gap-2">{q.photos.map((p, n) => <li key={p}><img src={`/site-photo/${p}?k=${token}`} alt={`${q.title}, photo ${n + 1}`} loading="lazy" className="aspect-square w-full rounded-2xl object-cover" /></li>)}</ul>}
          <ActionForm action={answerQuestion} hidden={{ token, id: q.id, sentAt: String(q.sentAt) }} className="mt-5" buttons={q.kind === "material" ? [{ label: "Approve", intent: "accept", confirm: "Approve this material? We order it as shown." }, { label: "Not this one", intent: "decline" }] : [{ label: "Send my answer", intent: "accept" }]}>
            {q.kind === "material" ? <Field label="Anything to add? (optional)"><Input name="answer" maxLength={1000} /></Field> : <Field label="Your answer"><Textarea name="answer" rows={3} required maxLength={2000} /></Field>}
            {name}
          </ActionForm>
        </Card>
      ))}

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

      {!lead.handedOverAt && notices.filter((n) => n.status === "sent").map((n) => (
        <Card key={n.id} className="mt-6">
          <p className="text-sm font-medium text-neutral-600">Your answer, please</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight">The work needs {plural(n.days, "more day")}</h2>
          <p className="mt-2 text-neutral-600">It was held up by {n.say}, from {dayText(n.startedOn)}{n.endedOn ? ` to ${dayText(n.endedOn)}` : " until now"}.</p>
          <p className="mt-2 whitespace-pre-wrap">{n.what}</p>
          <a href={`/job/${token}/notice/${n.id}`} className="mt-3 inline-block text-sm font-medium underline underline-offset-4">Read the letter</a>
          <ActionForm action={answerNotice} hidden={{ token, id: n.id, sentAt: String(n.sentAt.getTime()) }} className="mt-5" buttons={[{ label: "Agree", intent: "accept", confirm: `Agree to ${plural(n.days, "more day")}?` }, { label: "Let's talk about it", intent: "talk" }]}>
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

      {page.price && (
        <Card className="mt-8">
          <h2 className="text-2xl font-semibold tracking-tight">{account ? "Your final account" : "Your price"}</h2>
          <p className="mt-1 text-sm text-neutral-600">{account ? "The closing figures of your project, with VAT." : "With VAT. It changes only when you approve it."}</p>
          <dl className="mt-4 divide-y divide-neutral-200 text-sm tabular-nums">
            {[["What you signed", page.price.signedFils] as const, ...page.price.changes.map((c) => [c.title, c.fils] as const)].map(([t, fils], n) => <div key={n} className="flex justify-between gap-4 py-2.5"><dt>{t}</dt><dd className="shrink-0">{n > 0 && fils > 0 ? "+" : ""}{money(fils)}</dd></div>)}
            <div className="flex justify-between gap-4 py-2.5 text-base font-semibold"><dt>{account ? "Final price" : "Your price today"}</dt><dd className="shrink-0">{money(page.price.totalFils)}</dd></div>
            <div className="flex justify-between gap-4 py-2.5"><dt>Paid</dt><dd className="shrink-0">{money(page.price.paidFils)}</dd></div>
            <div className="flex justify-between gap-4 py-2.5"><dt>Still to pay{page.price.next && <span className="block text-neutral-600">{money(page.price.next.fils)} {page.price.next.dueOn < today() ? "was" : "is"} due on {dayText(page.price.next.dueOn)}</span>}</dt><dd className="shrink-0">{money(page.price.leftFils)}</dd></div>
          </dl>
          {account?.status === "sent" && account.totalFils === page.price.totalFils && (
            <ActionForm action={answerAccount} hidden={{ token, sentAt: String(account.sentAt.getTime()) }} className="mt-5" buttons={[{ label: "I agree", intent: "accept", confirm: `Agree to a final price of ${money(account.totalFils)}?` }, { label: "Something isn't right", intent: "decline" }]}>
              <Field label="What isn't right? (only if something is)"><Input name="note" maxLength={1000} /></Field>
              {name}
            </ActionForm>
          )}
          {account && account.status !== "sent" && <p className="mt-4 text-sm"><span className="font-medium">{account.status === "agreed" ? "Agreed" : "To be talked about"}</span>, {account.decidedBy} on {dayText(today(account.decidedAt!))}{account.note && `: ${account.note}`}</p>}
        </Card>
      )}

      {page.careUntil && (
        <Card className="mt-8">
          <h2 className="text-2xl font-semibold tracking-tight">{page.careUntil < today() ? "Your defects period has ended" : "We look after it"}</h2>
          <p className="mt-1 text-neutral-600">{page.careUntil < today() ? `It ran until ${dayText(page.careUntil)}. You can still write to us below.` : `Faults in our work are put right until ${dayText(page.careUntil)}. Tell us below, and follow it until it is fixed.`}</p>
        </Card>
      )}

      {lead.handedOverAt && (said ? (
        <Card className="mt-8">
          <p className="text-2xl"><Stars n={said.stars} /></p>
          <p className="mt-2 text-lg font-semibold tracking-tight">Thank you, {said.name}.</p>
          {said.stars >= 4 && said.friendPath ? <><p className="mb-4 mt-1 text-neutral-600">Do you know someone who is planning a space? Send them this link, and the person who looked after you will look after them.</p><CopyLink path={said.friendPath} label="Copy the link for a friend" /></> : <p className="mt-1 text-neutral-600">{said.stars <= 3 ? "We want to put this right. Someone will call you today or on the next working day." : "It means a lot to us."}</p>}
        </Card>
      ) : (
        <Card className="mt-8">
          <h2 className="text-2xl font-semibold tracking-tight">How did we do?</h2>
          <ActionForm action={sendReview} hidden={{ token }} className="mt-4" buttons={[{ label: "Send" }]}>
            <fieldset><legend className="mb-2 text-sm font-medium">Your stars</legend><div className="flex gap-2">{[1, 2, 3, 4, 5].map((n) => <label key={n} className="press grid h-12 w-12 cursor-pointer place-items-center rounded-full border border-neutral-300 bg-white font-semibold has-checked:border-neutral-900 has-checked:bg-neutral-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-neutral-500"><input type="radio" name="stars" value={n} aria-label={`${n} of 5 stars`} className="sr-only" />{n}</label>)}</div></fieldset>
            <Field label="What went well, and what didn't? (optional)"><Textarea name="body" rows={3} maxLength={2000} /></Field>
            {name}
            <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="mayShow" className="mt-0.5 h-5 w-5" /> <span>{studio.name} may show this to others</span></label>
          </ActionForm>
        </Card>
      ))}

      <Card className="mt-10">
        <h2 className="text-2xl font-semibold tracking-tight">Something not right?</h2>
        <p className="mt-1 text-sm text-neutral-600">Tell us here, and follow it until it is fixed.</p>
        {snags.length > 0 && <ul className="mt-4 divide-y divide-neutral-200 text-sm">{snags.map((s) => <li key={s.id} id={`snag-${s.no}`} className="flex justify-between gap-4 py-3"><span>{s.no}. {s.title}<span className="block text-neutral-600">{s.place}</span></span><span className="shrink-0 text-neutral-600">{s.status === "closed" ? "Done" : s.status === "fixed" ? "Fixed, being checked" : SNAG_SAYS.open}</span></li>)}</ul>}
        <div className="-mx-5 mt-2 sm:-mx-6">
          <PinPlan plans={plans} pins={snags.flatMap((s) => (s.pinX == null || !s.roomId ? [] : [{ no: s.no, title: `${s.place}: ${s.title}`, plan: s.roomId, x: s.pinX, y: s.pinY!, done: s.status === "closed", check: s.status === "fixed" }]))} action={clientSnag} hidden={{ token }} buttons={[{ label: "Send" }]} summary="Report something">
            <PhotosField max={3} />
            {name}
          </PinPlan>
        </div>
      </Card>

      {!lead.handedOverAt && steps.length > 0 && !waits && (
        <Card className="mt-6">
          <h2 className="text-2xl font-semibold tracking-tight">Ready to take over?</h2>
          <p className="mt-1 text-sm text-neutral-600">The work is finished and every point on the list is closed. You can still report things afterwards.</p>
          <ActionForm action={acceptHandover} hidden={{ token }} className="mt-4" buttons={[{ label: "Confirm the handover", confirm: "Confirm that you take over the finished space?" }]}>{name}</ActionForm>
        </Card>
      )}

      {questions.some((q) => q.status !== "sent") && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">What you told us</h2>
          <ul className="mt-2 divide-y divide-neutral-300 text-sm">{questions.filter((q) => q.status !== "sent").map((q) => <li key={q.id} className="py-3">{q.title}<span className="block text-neutral-600">{q.kind === "material" ? `${q.status === "approved" ? "Approved" : "Not this one"}, ` : ""}{q.decidedBy} on {dayText(today(q.decidedAt!))}{q.answer && `: ${q.answer}`}</span></li>)}</ul>
        </section>
      )}

      {answered.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">Changes you answered</h2>
          <ul className="mt-2 divide-y divide-neutral-300 text-sm">{answered.map((c) => <li key={c.id} className="flex justify-between gap-4 py-3"><span>{c.title}<span className="block text-neutral-600">{c.status === "approved" ? "Approved" : "Declined"} by {c.decidedBy} on {dayText(today(c.decidedAt!))}</span></span><span className="shrink-0 tabular-nums">{money(c.netFils + c.vatFils)}</span></li>)}</ul>
        </section>
      )}
      {notices.some((n) => n.status !== "sent") && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold tracking-tight">More time for the work</h2>
          <ul className="mt-2 divide-y divide-neutral-300 text-sm">{notices.filter((n) => n.status !== "sent").map((n) => <li key={n.id} className="flex justify-between gap-4 py-3"><span>{n.what}<span className="block text-neutral-600">{n.status === "agreed" ? "Agreed" : "To be talked about"}, {n.decidedBy} on {dayText(today(n.decidedAt!))}</span></span><span className="shrink-0 tabular-nums">{plural(n.days, "day")}</span></li>)}</ul>
        </section>
      )}
    </main>
  );
}
