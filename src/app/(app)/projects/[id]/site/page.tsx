import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addSnag, askClient, changeAction, removePhoto, saveReport, snagAction, takeBackQuestion } from "@/app/actions/site";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { HandoverNotes } from "@/components/road";
import { requireStudio } from "@/lib/auth";
import { addDays, dayText, money, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { CHANGE_SAYS, CREW, CREW_KEYS, SNAG_SAYS, canWrite, changeMargin, crewText, headcount } from "@/lib/site";
import { CAUSES, CAUSE_KEYS } from "@/lib/terms";
import { siteOf, type Site } from "@/lib/site-service";
import { listJobs, team } from "@/lib/studio-data";
import { PinPlan } from "@/components/pin-plan";
import { actorOf } from "@/lib/procurement-data";
import { canAsk, itemsToApprove, plansOf, questionsOf } from "@/lib/question-service";
import { KIND_SAYS, QUESTION_SAYS } from "@/lib/questions";
import { ActionForm } from "@/components/action-form";
import { CopyLink } from "@/components/copy-link";
import { PhotosField } from "@/components/photos-field";
import { Field, Input, Select, Textarea } from "@/components/ui";
import { Tag } from "../../../leads/badges";
import { Empty, Section, Stat } from "../../../procurement/parts";

export const metadata: Metadata = { title: "Site work" };

function Photos({ rows, removable }: { rows: Site["reports"][number]["photos"]; removable: boolean }) {
  if (!rows.length) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {rows.map((p, n) => (
        <li key={p.id} className="w-28">
          <a href={`/site-photo/${p.id}`} target="_blank" className="press block overflow-hidden rounded-2xl bg-neutral-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/site-photo/${p.id}`} alt={p.after ? `After the fix, photo ${n + 1}` : `Site photo ${n + 1}`} loading="lazy" className="h-28 w-28 object-cover" />
          </a>
          {p.after && <span className="mt-1 block text-xs text-neutral-600">After</span>}
          {removable && <ActionForm action={removePhoto} hidden={{ id: p.id }} className="mt-1" buttons={[{ label: "Remove", variant: "ghost", confirm: "Remove this photo?" }]} />}
        </li>
      ))}
    </ul>
  );
}

export default async function SitePage({ params, searchParams }: PageProps<"/projects/[id]/site">) {
  const ctx = await requireStudio();
  const [job] = await listJobs(ctx, (await params).id);
  if (!job) notFound();
  const now = today();
  const asked = (await searchParams).day;
  const day = typeof asked === "string" && canWrite(asked, now) ? asked : now;
  const actor = actorOf(ctx);
  const mayAsk = canAsk(actor);
  const [plans, questions, items, { reports, snags, changes }, people, [sold]] = await Promise.all([plansOf(actor, job.id), questionsOf(job.id), mayAsk ? itemsToApprove(job.id) : [], siteOf(job.id), team(ctx.studio.id), db.select({ said: leads.handover }).from(leads).where(eq(leads.id, job.id))]);
  const write = can(ctx.role, "receive_goods");
  const run = can(ctx.role, "manage_procurement");
  // Site staff don't see money.
  const prices = can(ctx.role, "view_costs") || !can(ctx.role, "view_procurement");
  const staff = people.filter((p) => p.role !== "partner");
  const written = reports.find((r) => r.day === day);
  const crew = written?.crew ?? reports[0]?.crew ?? {};
  const open = snags.filter((s) => s.status !== "closed");
  const waiting = changes.filter((c) => c.status === "sent");
  const extra = changes.filter((c) => c.status === "approved").reduce((n, c) => n + c.netFils, 0);
  const who = (s?: Site["snags"][number]) => (
    <div className="grid gap-4 sm:grid-cols-3">
      <Field label="Trade"><Select name="trade" defaultValue={s?.trade ?? ""}><option value="">Not sure</option>{CREW_KEYS.map((k) => <option key={k} value={k}>{CREW[k]}</option>)}</Select></Field>
      <Field label="Who sees to it"><Select name="assigneeId" defaultValue={s?.assigneeId ?? ""}><option value="">Nobody yet</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      <Field label="Fixed by"><Input name="dueOn" type="date" defaultValue={s?.dueOn ?? addDays(now, 3)} /></Field>
    </div>
  );
  const changeFields = (c?: Site["changes"][number]) => (
    <>
      <Field label="What changes"><Input name="title" required maxLength={300} defaultValue={c?.title} placeholder="For example: two more sockets in the kitchen" /></Field>
      <Field label="Why" hint="The client reads this."><Textarea name="reason" rows={2} maxLength={2000} defaultValue={c?.reason ?? ""} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="The price"><Select name="way" defaultValue={c && c.netFils < 0 ? "less" : "more"}><option value="more">Goes up</option><option value="less">Comes down</option></Select></Field>
        <Field label="By how much before VAT, AED" hint="0 when it is free"><Input name="price" inputMode="numeric" required defaultValue={c ? Math.abs(c.netFils) / 100 : ""} /></Field>
        <Field label="What it costs you, AED" hint="What you spend, or save. The client never sees it."><Input name="cost" inputMode="numeric" defaultValue={c ? Math.abs(c.costFils) / 100 : ""} /></Field>
        <Field label="Extra days"><Input name="extraDays" type="number" min={0} max={365} defaultValue={c?.extraDays ?? 0} /></Field>
      </div>
    </>
  );

  return (
    <>
      <Link href={`/projects/${job.id}`} className="text-sm text-neutral-600 hover:text-neutral-900">← {job.title}</Link>
      <div className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Site work</h1>
          <p className="mt-2 text-neutral-600">{job.client}{job.handedOverAt && `, handed over on ${dayText(today(job.handedOverAt))} to ${job.handedOverBy}`}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyLink path={`/job/${job.jobToken}`} label="Copy the client's page" />
          <a href={`/job/${job.jobToken}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 text-sm font-medium">See it as the client</a>
        </div>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="On site today" value={reports[0]?.day === now ? String(headcount(reports[0].crew)) : "No report"} hint={reports[0] ? `Last report ${dayText(reports[0].day)}` : "Write the first one below"} />
        <Stat label="Snags to fix" value={String(snags.filter((s) => s.status === "open").length)} hint={`${snags.filter((s) => s.status === "fixed").length} ready to check`} alert={snags.some((s) => s.status === "open" && s.dueOn && s.dueOn < now)} />
        <Stat label="Changes waiting" value={String(waiting.length)} hint="With the client" />
        {prices ? <Stat label="Approved changes" value={money(extra)} hint="Before VAT" /> : <Stat label="Approved changes" value={String(changes.filter((c) => c.status === "approved").length)} />}
      </div>

      {sold?.said && !job.handedOverAt && <div className="mb-6"><Section title="What sales promised the client"><div className="p-5"><HandoverNotes said={sold.said} /></div></Section></div>}

      {write && (
        <Section id="report" title={`Report for ${day === now ? "today" : dayText(day)}`} aside={
          <form className="flex items-center gap-2 text-sm">
            <label className="flex items-center gap-2">Day <Input name="day" type="date" min={addDays(now, -7)} max={now} defaultValue={day} className="w-auto px-3 py-1.5" /></label>
            <button className="press rounded-full border border-neutral-300 bg-white px-4 py-1.5 font-medium">Open</button>
          </form>
        }>
          {/* A new key when the day or its report changes, so the fields show what is saved. */}
          <ActionForm key={`${day}:${written?.updatedAt.getTime()}`} action={saveReport} hidden={{ leadId: job.id, day }} keepAs={{ kind: "report", label: `The site report for ${dayText(day)}`, same: `${job.id}:${day}` }} className="p-5" buttons={[{ label: written ? "Save changes" : "Save the report" }]}>
            <Field label="What was done"><Textarea name="done" rows={3} required maxLength={4000} defaultValue={written?.done} placeholder="For example: gypsum ceiling closed in the living room, first coat of paint in two bedrooms" /></Field>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-neutral-800">People on site</legend>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
                {CREW_KEYS.map((k) => <label key={k} className="flex items-center justify-between gap-2 text-sm">{CREW[k]}<Input name={`crew:${k}`} type="number" inputMode="numeric" min={0} max={500} defaultValue={crew[k] ?? ""} className="w-16 px-2 py-1.5 text-right" /></label>)}
              </div>
              {!written && reports[0] && <p className="mt-2 text-xs text-neutral-600">Filled in from {dayText(reports[0].day)}. Change what is different.</p>}
            </fieldset>
            <Field label="What held you up?" hint="Only your team sees this. The owner and project manager are told right away."><Input name="heldUp" maxLength={2000} defaultValue={written?.heldUp ?? ""} /></Field>
            <Field label="What was that down to?" hint="Choose one and it goes on the record of delays, with today as proof."><Select name="cause" defaultValue=""><option value="">Nothing to record</option>{CAUSE_KEYS.map((k) => <option key={k} value={k}>{CAUSES[k].label}</option>)}</Select></Field>
            <PhotosField />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="shared" defaultChecked={written?.shared ?? true} className="h-4 w-4 accent-neutral-900" /> Show the client what was done and the photos</label>
          </ActionForm>
          {written && written.photos.length > 0 && <div className="px-5 pb-5"><Photos rows={written.photos} removable /></div>}
        </Section>
      )}

      <Section id="snags" title="Snag list" aside={<span className="text-sm text-neutral-600">{open.length} open, {snags.length - open.length} closed</span>}>
        <PinPlan plans={plans} pins={snags.flatMap((s) => (s.pinX == null || !(s.roomId ?? s.fileId) ? [] : [{ no: s.no, title: `${s.place}: ${s.title}`, plan: (s.roomId ?? s.fileId)!, x: s.pinX, y: s.pinY!, done: s.status === "closed", check: s.status === "fixed", late: s.status === "open" && !!s.dueOn && s.dueOn < now }]))} action={addSnag} hidden={{ leadId: job.id }} buttons={[{ label: "Add to the list" }]} summary="Add a snag" keepAs={{ kind: "snag", label: "Your snag" }}>
          {who()}
          <PhotosField />
        </PinPlan>
        {snags.length === 0 && <Empty>Nothing to put right. Walk the site with your phone and add what you see.</Empty>}
        <ul className="divide-y divide-neutral-100">
          {[...open, ...snags.filter((s) => s.status === "closed")].map((s) => {
            const late = s.status === "open" && !!s.dueOn && s.dueOn < now;
            return (
              <li key={s.id} id={`snag-${s.no}`} className="scroll-mt-24 p-5 text-sm target:bg-amber-50">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium"><span className="tabular-nums text-neutral-600">{s.no}.</span> {s.title}</p>
                  {late ? <Tag tone="red">Late</Tag> : <Tag tone={s.status === "closed" ? "solid" : s.status === "fixed" ? "amber" : "outline"}>{SNAG_SAYS[s.status]}</Tag>}
                </div>
                <p className="mt-0.5 text-neutral-600">{[s.place, s.trade && CREW[s.trade], s.assignee, s.status === "open" && s.dueOn && `by ${dayText(s.dueOn)}`, s.byClient && `reported by ${s.byClient}`].filter(Boolean).join(" · ")}</p>
                {s.note && s.status === "open" && <p className="mt-1 text-red-700">Sent back: {s.note}</p>}
                <Photos rows={s.photos} removable={write && s.status !== "closed"} />
                {s.status === "open" && write && (
                  <details className="mt-3">
                    <summary className="font-medium">Update</summary>
                    <div className="mt-3 space-y-6">
                      <ActionForm action={snagAction} hidden={{ id: s.id }} keepAs={{ kind: "fixed", label: `The photo that snag ${s.no} is fixed`, same: s.id }} buttons={[{ label: "It is fixed", intent: "fixed" }]}><PhotosField label="Photo of the result" /></ActionForm>
                      <ActionForm action={snagAction} hidden={{ id: s.id }} buttons={[{ label: "Save", intent: "plan", variant: "secondary" }]}>{who(s)}</ActionForm>
                    </div>
                  </details>
                )}
                {s.status === "fixed" && run && (
                  <ActionForm action={snagAction} hidden={{ id: s.id }} className="mt-3" buttons={[{ label: "Checked, close it", intent: "closed" }, { label: "Send back", intent: "open" }]}>
                    <Field label="Not right yet? Say what is left"><Input name="note" maxLength={500} /></Field>
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section id="questions" title="Questions for the client" aside={<span className="text-sm text-neutral-600">{questions.filter((q) => q.status === "sent").length} waiting</span>}>
        {questions.length === 0 && <Empty>Nothing asked. Choices with a day to answer by keep the job moving, and a late answer is noted as a delay by itself.</Empty>}
        <ul className="divide-y divide-neutral-100">
          {questions.map((q) => {
            const late = q.status === "sent" && q.dueOn < now;
            return (
              <li key={q.id} className="p-5 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium">{q.no}. {q.title} <Tag tone={late ? "red" : q.status === "sent" ? "amber" : q.status === "declined" ? "red" : q.status === "withdrawn" ? undefined : "solid"}>{late ? "Answer is late" : QUESTION_SAYS[q.status]}</Tag></p>
                <p className="mt-0.5 text-neutral-600">{[KIND_SAYS[q.kind], `by ${dayText(q.dueOn)}`, q.item && (q.status === "approved" ? `${q.item} can be ordered` : `holds back the order of ${q.item}`)].filter(Boolean).join(" · ")}</p>
                {q.detail && <p className="mt-1 whitespace-pre-wrap">{q.detail}</p>}
                {q.decidedAt && <p className="mt-1"><span className="font-medium">{q.decidedBy}</span>, {dayText(today(q.decidedAt))}{q.answer && `: ${q.answer}`}</p>}
                <Photos rows={q.photos.map((id) => ({ id, reportId: null, snagId: null, after: false }))} removable={false} />
                {mayAsk && (q.status === "sent" || q.status === "declined") && <ActionForm action={takeBackQuestion} hidden={{ id: q.id }} className="mt-3" buttons={[{ label: "Take it back", variant: "ghost", confirm: q.item ? "The order won't wait for this any more." : "It goes off the client's page." }]} />}
              </li>
            );
          })}
        </ul>
        {mayAsk && !job.handedOverAt && (
          <details className="border-t border-neutral-200 p-5">
            <summary className="text-sm font-semibold">Ask the client</summary>
            <ActionForm action={askClient} hidden={{ leadId: job.id }} className="mt-4" buttons={[{ label: "Put it on their page" }]} resetOnOk>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="What do you need?"><Select name="kind" defaultValue="question"><option value="question">An answer</option><option value="material">A material approved</option></Select></Field>
                <Field label="Answer by" hint="After this day it counts as a delay"><Input name="dueOn" type="date" required min={now} defaultValue={addDays(now, 3)} /></Field>
              </div>
              <Field label="The question, or the material"><Input name="title" required maxLength={300} placeholder="Oak veneer, light, for the bedroom wardrobes" /></Field>
              <Field label="More about it (optional)"><Textarea name="detail" rows={2} maxLength={2000} /></Field>
              {items.length > 0 && <Field label="Don't order this before the yes (optional)" hint="Only for a material"><Select name="itemId" defaultValue=""><option value="">Nothing waits for it</option>{items.map((i) => <option key={i.id} value={i.id}>{[i.name, i.room].filter(Boolean).join(", ")}</option>)}</Select></Field>}
              <PhotosField max={4} />
            </ActionForm>
          </details>
        )}
      </Section>

      <Section id="changes" title="Changes" aside={<span className="text-sm text-neutral-600">Approved before the work starts</span>}>
        {changes.length === 0 && <Empty>No changes. When the client asks for something new, write it here before anyone starts.</Empty>}
        <ul className="divide-y divide-neutral-100">
          {changes.map((c) => {
            const margin = c.netFils < 0 ? null : changeMargin(c.netFils, c.costFils);
            return (
              <li key={c.id} className="p-5 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">{c.no}. {c.title} <Tag tone={c.status === "approved" ? "solid" : c.status === "declined" ? "red" : c.status === "sent" ? "amber" : undefined}>{CHANGE_SAYS[c.status]}</Tag></p>
                    <p className="mt-0.5 text-neutral-600">{[c.reason, c.extraDays > 0 && `${c.extraDays} more ${c.extraDays === 1 ? "day" : "days"}`].filter(Boolean).join(" · ")}</p>
                    {c.decidedAt && <p className="mt-0.5 text-neutral-600">{c.decidedBy} on {dayText(today(c.decidedAt))}{c.note && `: ${c.note}`}</p>}
                  </div>
                  {prices && <p className="text-right font-medium tabular-nums">{money(c.netFils)}{can(ctx.role, "view_costs") && <span className="block text-xs font-normal text-neutral-600">{margin === null ? `${c.costFils < 0 ? "saves" : "costs"} ${money(Math.abs(c.costFils))}` : `${margin}% margin`}</span>}</p>}
                </div>
                {run && c.status === "draft" && (
                  <div className="mt-3 space-y-3">
                    <ActionForm action={changeAction} hidden={{ id: c.id }} buttons={[{ label: "Put it on the client's page", intent: "send" }, ...(c.sentAt ? [] : [{ label: "Remove", intent: "remove", variant: "danger" as const, confirm: "Remove this change?" }])]} />
                    <details><summary className="text-neutral-700">Edit</summary><ActionForm action={changeAction} hidden={{ id: c.id, leadId: job.id }} className="mt-3" buttons={[{ label: "Save", variant: "secondary" }]}>{changeFields(c)}</ActionForm></details>
                  </div>
                )}
                {run && c.status === "sent" && <ActionForm action={changeAction} hidden={{ id: c.id }} className="mt-3" buttons={[{ label: "Take it back", intent: "withdraw", variant: "secondary" }]} />}
              </li>
            );
          })}
        </ul>
        {run && (
          <details className="border-t border-neutral-200 p-5">
            <summary className="text-sm font-semibold">Write a change</summary>
            <ActionForm action={changeAction} hidden={{ leadId: job.id }} className="mt-4" buttons={[{ label: "Save" }]} resetOnOk>{changeFields()}</ActionForm>
          </details>
        )}
      </Section>

      <Section title="Site diary">
        {reports.length === 0 ? <Empty>No reports yet.</Empty> : (
          <ul className="divide-y divide-neutral-100">
            {reports.map((r) => (
              <li key={r.id} className="p-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{dayText(r.day)}</p>{r.shared ? <Tag tone="outline">Client sees it</Tag> : <Tag>Team only</Tag>}</div>
                <p className="mt-1 whitespace-pre-wrap">{r.done}</p>
                <p className="mt-1 text-neutral-600">{[headcount(r.crew) ? `${headcount(r.crew)} on site: ${crewText(r.crew)}` : "Nobody counted", r.author].filter(Boolean).join(" · ")}</p>
                {r.heldUp && <p className="mt-1 text-red-700">Held up: {r.heldUp}</p>}
                {r.day !== day && <Photos rows={r.photos} removable={false} />}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
