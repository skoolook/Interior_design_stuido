import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addSnag, askClient, changeAction, removePhoto, saveReport, snagAction, takeBackQuestion } from "@/app/actions/site";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { leads } from "@/db/schema";
import { HandoverNotes } from "@/components/road";
import { requireStudio } from "@/lib/auth";
import { addDays, money, today } from "@/lib/procurement";
import { can } from "@/lib/roles";
import { CHANGE_SAYS, CREW, CREW_KEYS, SNAG_SAYS, canWrite, changeMargin, crewText, headcount } from "@/lib/site";
import { CAUSES, CAUSE_KEYS } from "@/lib/terms";
import { siteOf, type Site } from "@/lib/site-service";
import type { Say } from "@/lib/say";
import { tongue } from "@/lib/tongue";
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

function Photos({ rows, removable, t }: { rows: Site["reports"][number]["photos"]; removable: boolean; t: Say }) {
  if (!rows.length) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-2">
      {rows.map((p, n) => (
        <li key={p.id} className="w-28">
          <a href={`/site-photo/${p.id}`} target="_blank" className="press block overflow-hidden rounded-2xl bg-neutral-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/site-photo/${p.id}`} alt={p.after ? t("After the fix, photo {n}", { n: n + 1 }) : t("Site photo {n}", { n: n + 1 })} loading="lazy" className="h-28 w-28 object-cover" />
          </a>
          {p.after && <span className="mt-1 block text-xs text-neutral-600">{t("After")}</span>}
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
  const say = await tongue(), { t, day: dayOf, list } = say;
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
      <Field label={t("Trade")}><Select name="trade" defaultValue={s?.trade ?? ""}><option value="">{t("Not sure")}</option>{CREW_KEYS.map((k) => <option key={k} value={k}>{t(CREW[k])}</option>)}</Select></Field>
      <Field label={t("Who sees to it")}><Select name="assigneeId" defaultValue={s?.assigneeId ?? ""}><option value="">{t("Nobody yet")}</option>{staff.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
      <Field label={t("Fixed by")}><Input name="dueOn" type="date" defaultValue={s?.dueOn ?? addDays(now, 3)} /></Field>
    </div>
  );
  const changeFields = (c?: Site["changes"][number]) => (
    <>
      <Field label={t("What changes")}><Input name="title" required maxLength={300} defaultValue={c?.title} placeholder={t("For example: two more sockets in the kitchen")} /></Field>
      <Field label={t("Why")} hint={t("The client reads this.")}><Textarea name="reason" rows={2} maxLength={2000} defaultValue={c?.reason ?? ""} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("The price")}><Select name="way" defaultValue={c && c.netFils < 0 ? "less" : "more"}><option value="more">{t("Goes up")}</option><option value="less">{t("Comes down")}</option></Select></Field>
        <Field label={t("By how much before VAT, AED")} hint={t("0 when it is free")}><Input name="price" inputMode="numeric" required defaultValue={c ? Math.abs(c.netFils) / 100 : ""} /></Field>
        <Field label={t("What it costs you, AED")} hint={t("What you spend, or save. The client never sees it.")}><Input name="cost" inputMode="numeric" defaultValue={c ? Math.abs(c.costFils) / 100 : ""} /></Field>
        <Field label={t("Extra days")}><Input name="extraDays" type="number" min={0} max={365} defaultValue={c?.extraDays ?? 0} /></Field>
      </div>
    </>
  );

  return (
    <div {...say.around}>
      <Link href={`/projects/${job.id}`} className="text-sm text-neutral-600 hover:text-neutral-900">{say.back} <bdi>{job.title}</bdi></Link>
      <div className="mb-6 mt-3 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{t("Site work")}</h1>
          <p className="mt-2 text-neutral-600">{list([job.client, job.handedOverAt && t("handed over on {day} to {who}", { day: dayOf(today(job.handedOverAt)), who: job.handedOverBy ?? "" })])}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <CopyLink path={`/job/${job.jobToken}`} label={t("Copy the client's page")} />
          <a href={`/job/${job.jobToken}`} className="press rounded-full border border-neutral-300 bg-white px-5 py-2 text-sm font-medium">{t("See it as the client")}</a>
        </div>
      </div>
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={t("On site today")} value={reports[0]?.day === now ? String(headcount(reports[0].crew)) : t("No report")} hint={reports[0] ? t("Last report {day}", { day: dayOf(reports[0].day) }) : t("Write the first one below")} />
        <Stat label={t("Snags to fix")} value={String(snags.filter((s) => s.status === "open").length)} hint={t("{n} to check", { n: snags.filter((s) => s.status === "fixed").length })} alert={snags.some((s) => s.status === "open" && s.dueOn && s.dueOn < now)} />
        <Stat label={t("Changes waiting")} value={String(waiting.length)} hint={t("With the client")} />
        {prices ? <Stat label={t("Approved changes")} value={money(extra)} hint={t("Before VAT")} /> : <Stat label={t("Approved changes")} value={String(changes.filter((c) => c.status === "approved").length)} />}
      </div>

      {sold?.said && !job.handedOverAt && <div className="mb-6"><Section title={t("What sales promised the client")}><div className="p-5"><HandoverNotes said={sold.said} tongue={say} /></div></Section></div>}

      {write && (
        <Section id="report" title={day === now ? t("Report for today") : t("Report for {day}", { day: dayOf(day) })} aside={
          <form className="flex items-center gap-2 text-sm">
            <label className="flex items-center gap-2">{t("Day")} <Input name="day" type="date" min={addDays(now, -7)} max={now} defaultValue={day} className="w-auto px-3 py-1.5" /></label>
            <button className="press rounded-full border border-neutral-300 bg-white px-4 py-1.5 font-medium">{t("Open")}</button>
          </form>
        }>
          {/* A new key when the day or its report changes, so the fields show what is saved. */}
          <ActionForm key={`${day}:${written?.updatedAt.getTime()}`} action={saveReport} hidden={{ leadId: job.id, day }} keepAs={{ kind: "report", label: t("The site report for {day}", { day: dayOf(day) }), same: `${job.id}:${day}` }} className="p-5" buttons={[{ label: written ? "Save changes" : "Save the report" }]}>
            <Field label={t("What was done")}><Textarea name="done" rows={3} required maxLength={4000} defaultValue={written?.done} placeholder={t("For example: gypsum ceiling closed in the living room, first coat of paint in two bedrooms")} /></Field>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-neutral-800">{t("People on site")}</legend>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
                {CREW_KEYS.map((k) => <label key={k} className="flex items-center justify-between gap-2 text-sm">{t(CREW[k])}<Input name={`crew:${k}`} type="number" inputMode="numeric" min={0} max={500} defaultValue={crew[k] ?? ""} className="w-16 px-2 py-1.5 text-end" /></label>)}
              </div>
              {!written && reports[0] && <p className="mt-2 text-xs text-neutral-600">{t("Filled in from {day}. Change what is different.", { day: dayOf(reports[0].day) })}</p>}
            </fieldset>
            <Field label={t("What held you up?")} hint={t("Only your team sees this. The owner and project manager are told right away.")}><Input name="heldUp" maxLength={2000} defaultValue={written?.heldUp ?? ""} /></Field>
            <Field label={t("What was that down to?")} hint={t("Choose one and it goes on the record of delays, with today as proof.")}><Select name="cause" defaultValue=""><option value="">{t("Nothing to record")}</option>{CAUSE_KEYS.map((k) => <option key={k} value={k}>{t(CAUSES[k].label)}</option>)}</Select></Field>
            <PhotosField />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="shared" defaultChecked={written?.shared ?? true} className="h-4 w-4 accent-neutral-900" /> {t("Show the client what was done and the photos")}</label>
          </ActionForm>
          {written && written.photos.length > 0 && <div className="px-5 pb-5"><Photos t={t} rows={written.photos} removable /></div>}
        </Section>
      )}

      <Section id="snags" title={t("Snag list")} aside={<span className="text-sm text-neutral-600">{t("{open} open, {closed} closed", { open: open.length, closed: snags.length - open.length })}</span>}>
        <PinPlan plans={plans} pins={snags.flatMap((s) => (s.pinX == null || !(s.roomId ?? s.fileId) ? [] : [{ no: s.no, title: `${s.place}: ${s.title}`, plan: (s.roomId ?? s.fileId)!, x: s.pinX, y: s.pinY!, done: s.status === "closed", check: s.status === "fixed", late: s.status === "open" && !!s.dueOn && s.dueOn < now }]))} action={addSnag} hidden={{ leadId: job.id }} buttons={[{ label: "Add to the list" }]} summary={t("Add a snag")} keepAs={{ kind: "snag", label: t("Your snag") }}>
          {who()}
          <PhotosField />
        </PinPlan>
        {snags.length === 0 && <Empty>{t("Nothing to put right. Walk the site with your phone and add what you see.")}</Empty>}
        <ul className="divide-y divide-neutral-100">
          {[...open, ...snags.filter((s) => s.status === "closed")].map((s) => {
            const late = s.status === "open" && !!s.dueOn && s.dueOn < now;
            return (
              <li key={s.id} id={`snag-${s.no}`} className="scroll-mt-24 p-5 text-sm target:bg-amber-50">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="font-medium"><span className="tabular-nums text-neutral-600">{s.no}.</span> <bdi>{s.title}</bdi></p>
                  {late ? <Tag tone="red">{t("Late")}</Tag> : <Tag tone={s.status === "closed" ? "solid" : s.status === "fixed" ? "amber" : "outline"}>{t(SNAG_SAYS[s.status])}</Tag>}
                </div>
                <p className="mt-0.5 text-neutral-600">{list([s.place, s.trade && t(CREW[s.trade]), s.assignee, s.status === "open" && s.dueOn && t("by {day}", { day: dayOf(s.dueOn) }), s.byClient && t("reported by {who}", { who: s.byClient })])}</p>
                {s.note && s.status === "open" && <p className="mt-1 text-red-700">{t("Sent back: {why}", { why: s.note })}</p>}
                <Photos t={t} rows={s.photos} removable={write && s.status !== "closed"} />
                {s.status === "open" && write && (
                  <details className="mt-3">
                    <summary className="font-medium">{t("Update")}</summary>
                    <div className="mt-3 space-y-6">
                      <ActionForm action={snagAction} hidden={{ id: s.id }} keepAs={{ kind: "fixed", label: t("The photo that snag {n} is fixed", { n: s.no }), same: s.id }} buttons={[{ label: "It is fixed", intent: "fixed" }]}><PhotosField label="Photo of the result" /></ActionForm>
                      <ActionForm action={snagAction} hidden={{ id: s.id }} buttons={[{ label: "Save", intent: "plan", variant: "secondary" }]}>{who(s)}</ActionForm>
                    </div>
                  </details>
                )}
                {s.status === "fixed" && run && (
                  <ActionForm action={snagAction} hidden={{ id: s.id }} className="mt-3" buttons={[{ label: "Checked, close it", intent: "closed" }, { label: "Send back", intent: "open" }]}>
                    <Field label={t("Not right yet? Say what is left")}><Input name="note" maxLength={500} /></Field>
                  </ActionForm>
                )}
              </li>
            );
          })}
        </ul>
      </Section>

      <Section id="questions" title={t("Questions for the client")} aside={<span className="text-sm text-neutral-600">{t("{n} waiting", { n: questions.filter((q) => q.status === "sent").length })}</span>}>
        {questions.length === 0 && <Empty>{t("Nothing asked. Choices with a day to answer by keep the job moving, and a late answer is noted as a delay by itself.")}</Empty>}
        <ul className="divide-y divide-neutral-100">
          {questions.map((q) => {
            const late = q.status === "sent" && q.dueOn < now;
            return (
              <li key={q.id} className="p-5 text-sm">
                <p className="flex flex-wrap items-center gap-2 font-medium"><span>{q.no}. <bdi>{q.title}</bdi></span> <Tag tone={late ? "red" : q.status === "sent" ? "amber" : q.status === "declined" ? "red" : q.status === "withdrawn" ? undefined : "solid"}>{late ? t("Answer is late") : t(QUESTION_SAYS[q.status])}</Tag></p>
                <p className="mt-0.5 text-neutral-600">{list([t(KIND_SAYS[q.kind]), t("by {day}", { day: dayOf(q.dueOn) }), q.item && (q.status === "approved" ? t("{item} can be ordered", { item: q.item }) : t("holds back the order of {item}", { item: q.item }))])}</p>
                {q.detail && <p className="mt-1 whitespace-pre-wrap"><bdi>{q.detail}</bdi></p>}
                {q.decidedAt && <p className="mt-1"><span className="font-medium"><bdi>{q.decidedBy}</bdi></span> · {dayOf(today(q.decidedAt))}{q.answer && <>: <bdi>{q.answer}</bdi></>}</p>}
                <Photos t={t} rows={q.photos.map((id) => ({ id, reportId: null, snagId: null, after: false }))} removable={false} />
                {mayAsk && (q.status === "sent" || q.status === "declined") && <ActionForm action={takeBackQuestion} hidden={{ id: q.id }} className="mt-3" buttons={[{ label: "Take it back", variant: "ghost", confirm: q.item ? "The order won't wait for this any more." : "It goes off the client's page." }]} />}
              </li>
            );
          })}
        </ul>
        {mayAsk && !job.handedOverAt && (
          <details className="border-t border-neutral-200 p-5">
            <summary className="text-sm font-semibold">{t("Ask the client")}</summary>
            <ActionForm action={askClient} hidden={{ leadId: job.id }} className="mt-4" buttons={[{ label: "Put it on their page" }]} resetOnOk>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={t("What do you need?")}><Select name="kind" defaultValue="question"><option value="question">{t("An answer")}</option><option value="material">{t("A material approved")}</option></Select></Field>
                <Field label={t("Answer by")} hint={t("After this day it counts as a delay")}><Input name="dueOn" type="date" required min={now} defaultValue={addDays(now, 3)} /></Field>
              </div>
              <Field label={t("The question, or the material")}><Input name="title" required maxLength={300} placeholder={t("Oak veneer, light, for the bedroom wardrobes")} /></Field>
              <Field label={t("More about it (optional)")}><Textarea name="detail" rows={2} maxLength={2000} /></Field>
              {items.length > 0 && <Field label={t("Don't order this before the yes (optional)")} hint={t("Only for a material")}><Select name="itemId" defaultValue=""><option value="">{t("Nothing waits for it")}</option>{items.map((i) => <option key={i.id} value={i.id}>{[i.name, i.room].filter(Boolean).join(", ")}</option>)}</Select></Field>}
              <PhotosField max={4} />
            </ActionForm>
          </details>
        )}
      </Section>

      <Section id="changes" title={t("Changes")} aside={<span className="text-sm text-neutral-600">{t("Approved before the work starts")}</span>}>
        {changes.length === 0 && <Empty>{t("No changes. When the client asks for something new, write it here before anyone starts.")}</Empty>}
        <ul className="divide-y divide-neutral-100">
          {changes.map((c) => {
            const margin = c.netFils < 0 ? null : changeMargin(c.netFils, c.costFils);
            return (
              <li key={c.id} className="p-5 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium"><span>{c.no}. <bdi>{c.title}</bdi></span> <Tag tone={c.status === "approved" ? "solid" : c.status === "declined" ? "red" : c.status === "sent" ? "amber" : undefined}>{t(CHANGE_SAYS[c.status])}</Tag></p>
                    <p className="mt-0.5 text-neutral-600">{list([c.reason, c.extraDays > 0 && t("Extra days: {n}", { n: c.extraDays })])}</p>
                    {c.decidedAt && <p className="mt-0.5 text-neutral-600">{t("{who} on {day}", { who: c.decidedBy ?? "", day: dayOf(today(c.decidedAt)) })}{c.note && <>: <bdi>{c.note}</bdi></>}</p>}
                  </div>
                  {prices && <p className="text-end font-medium tabular-nums"><bdi>{money(c.netFils)}</bdi>{can(ctx.role, "view_costs") && <span className="block text-xs font-normal text-neutral-600">{margin === null ? t(c.costFils < 0 ? "saves {money}" : "costs {money}", { money: money(Math.abs(c.costFils)) }) : t("{n}% margin", { n: margin })}</span>}</p>}
                </div>
                {run && c.status === "draft" && (
                  <div className="mt-3 space-y-3">
                    <ActionForm action={changeAction} hidden={{ id: c.id }} buttons={[{ label: "Put it on the client's page", intent: "send" }, ...(c.sentAt ? [] : [{ label: "Remove", intent: "remove", variant: "danger" as const, confirm: "Remove this change?" }])]} />
                    <details><summary className="text-neutral-700">{t("Edit")}</summary><ActionForm action={changeAction} hidden={{ id: c.id, leadId: job.id }} className="mt-3" buttons={[{ label: "Save", variant: "secondary" }]}>{changeFields(c)}</ActionForm></details>
                  </div>
                )}
                {run && c.status === "sent" && <ActionForm action={changeAction} hidden={{ id: c.id }} className="mt-3" buttons={[{ label: "Take it back", intent: "withdraw", variant: "secondary" }]} />}
              </li>
            );
          })}
        </ul>
        {run && (
          <details className="border-t border-neutral-200 p-5">
            <summary className="text-sm font-semibold">{t("Write a change")}</summary>
            <ActionForm action={changeAction} hidden={{ leadId: job.id }} className="mt-4" buttons={[{ label: "Save" }]} resetOnOk>{changeFields()}</ActionForm>
          </details>
        )}
      </Section>

      <Section title={t("Site diary")}>
        {reports.length === 0 ? <Empty>{t("No reports yet.")}</Empty> : (
          <ul className="divide-y divide-neutral-100">
            {reports.map((r) => (
              <li key={r.id} className="p-5 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium">{dayOf(r.day)}</p>{r.shared ? <Tag tone="outline">{t("Client sees it")}</Tag> : <Tag>{t("Team only")}</Tag>}</div>
                <p className="mt-1 whitespace-pre-wrap"><bdi>{r.done}</bdi></p>
                <p className="mt-1 text-neutral-600">{list([headcount(r.crew) ? t("{n} on site: {crew}", { n: headcount(r.crew), crew: crewText(r.crew, t, say.lang === "ar" ? "، " : ", ") }) : t("Nobody counted"), r.author])}</p>
                {r.heldUp && <p className="mt-1 text-red-700">{t("Held up: {why}", { why: r.heldUp })}</p>}
                {r.day !== day && <Photos t={t} rows={r.photos} removable={false} />}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
