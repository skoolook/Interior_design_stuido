import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { clients } from "@/db/schema";
import { closeSurvey, saveSiteNote, saveSurveyRoom } from "@/app/actions/survey";
import { ActionForm } from "@/components/action-form";
import { Alert, Card, Field, Input, Select, Textarea, cx } from "@/components/ui";
import { requireStudio } from "@/lib/auth";
import { getLeadForUser } from "@/lib/lead-data";
import { PROJECT_TYPE_LABEL } from "@/lib/leads";
import { isId, today } from "@/lib/procurement";
import { ROOM_PHOTOS, SIDES, SIDE_KEYS, areaOf, asksFor, gapIn, kindLabel, kindsFor, reading, surveyGaps, toSqft } from "@/lib/survey";
import { tongue } from "@/lib/tongue";
import { canSurvey, surveyOf, type Survey } from "@/lib/survey-service";
import { visitText, visitTextAr } from "@/lib/visits";
import { PhotoSlot } from "./photo-slot";
import { SiteAnswers } from "./site-answers";

export const metadata: Metadata = { title: "Site survey" };

/** What a room says when it could not be saved. */
const SAYS = { name: "Room", ...Object.fromEntries(SIDE_KEYS.flatMap((s) => [[s, SIDES[s]], [`${s}2`, `${SIDES[s]} again`]])), doors: "Doors", windows: "Windows", note: "Note" };

export default async function SurveyPage({ params }: PageProps<"/survey/[leadId]">) {
  const ctx = await requireStudio();
  const { leadId } = await params;
  const { t, day, list, around, back, lang } = await tongue();
  const says = Object.fromEntries(Object.entries(SAYS).map(([k, v]) => [k, k.endsWith("2") ? t("{side} again", { side: t(SIDES[k.slice(0, -1) as keyof typeof SIDES]) }) : t(v)]));
  const gap = (what: string) => gapIn({ lang, t }, what);
  const sqft = (sqm: number) => toSqft(sqm).toLocaleString("en-US");
  const lead = ctx.role === "partner" || !isId(leadId) ? null : await getLeadForUser(ctx, leadId);
  if (!lead) notFound();
  const [survey, [client]] = await Promise.all([surveyOf(lead.id), db.select({ name: clients.name, phone: clients.phone }).from(clients).where(eq(clients.id, lead.clientId))]);
  const write = canSurvey(ctx.role, ctx.user.id, lead, ctx.covers) && lead.stage !== "lost";
  const locked = !write || !!survey?.doneAt;
  const rooms = survey?.rooms ?? [];
  const photos = survey?.photos ?? [];
  const gaps = surveyGaps(lead.projectType, survey?.answers ?? {}, rooms, photos);
  const total = rooms.reduce((s, r) => s + (areaOf(r) ?? 0), 0);
  const kinds = kindsFor(lead.projectType);

  const fields = (r?: Survey["rooms"][number]) => (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("Room")}><Input name="name" required maxLength={80} defaultValue={r?.name} placeholder={t("For example: main bedroom")} /></Field>
        <Field label={t("Kind")}><Select name="kind" defaultValue={r?.kind ?? kinds[0]}>{kinds.map((k) => <option key={k} value={k}>{t(kindLabel(k))}</option>)}</Select></Field>
      </div>
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium">{t("Measure each side twice, at two different places")}</legend>
        {SIDE_KEYS.map((s) => {
          const state = r ? reading(r[s], r[`${s}2`]) : null;
          return (
            <div key={s} className="grid grid-cols-[4.5rem_1fr_1fr] items-center gap-3 text-sm">
              <span className={cx("font-medium", state === "differs" && "text-red-700")}>{t(SIDES[s])}{state === "ok" && <span role="img" aria-label={t("confirmed")}> ✓</span>}</span>
              <Input name={s} inputMode="decimal" aria-label={t("{side}, first reading", { side: t(SIDES[s]) })} placeholder="4.25" defaultValue={r?.[s] ? r[s]! / 1_000 : ""} />
              <Input name={`${s}2`} inputMode="decimal" aria-label={t("{side}, second reading", { side: t(SIDES[s]) })} placeholder={t("Again")} defaultValue={r?.[`${s}2`] ? r[`${s}2`]! / 1_000 : ""} />
            </div>
          );
        })}
        <p className="text-xs text-neutral-600">{t("In metres, or in millimetres like 4250.")}</p>
      </fieldset>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Doors")}><Input name="doors" type="number" inputMode="numeric" min={0} max={50} defaultValue={r?.doors ?? ""} /></Field>
        <Field label={t("Windows")}><Input name="windows" type="number" inputMode="numeric" min={0} max={50} defaultValue={r?.windows ?? ""} /></Field>
      </div>
      <Field label={t("Anything special?")} hint={t("Beams, columns, a low ceiling, damp")}><Input name="note" maxLength={2000} defaultValue={r?.note ?? ""} /></Field>
    </>
  );

  return (
    <div {...around} className="mx-auto max-w-2xl pb-24">
      <Link href={`/leads/${lead.id}`} className="text-sm text-neutral-600 hover:text-neutral-900">{back} <bdi>{lead.title}</bdi></Link>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight md:text-4xl">{t("Site survey")}</h1>
      <p className="mt-2 text-neutral-600">{lang === "ar" ? list([t(PROJECT_TYPE_LABEL[lead.projectType]), lead.building, lead.community, client.name]) : [PROJECT_TYPE_LABEL[lead.projectType], lead.building, lead.community, client.name].filter(Boolean).join(", ")}</p>
      {lead.visitAt && !survey?.doneAt && <p className="mt-1 text-sm text-neutral-600">{t("Visit: {when}", { when: lang === "ar" ? visitTextAr(lead.visitAt) : visitText(lead.visitAt) })}{client.phone && <> · <a className="underline underline-offset-4" href={`tel:${client.phone}`}>{t("Call the client")}</a></>}</p>}

      {survey?.doneAt ? (
        <Card className="mt-6 bg-neutral-900 text-white">
          <h2 className="text-2xl font-semibold tracking-tight">{t("Complete and confirmed.")}</h2>
          <p className="mt-1 text-neutral-300">{t(rooms.length === 1 ? "{n} room, {area} sq ft, measured by {who} and finished on {day}." : "{n} rooms, {area} sq ft, measured by {who} and finished on {day}.", { n: rooms.length, area: sqft(total), who: survey.by ?? t("a former colleague"), day: day(today(survey.doneAt)) })}</p>
          <div className="mt-5 flex flex-wrap items-center gap-4">
            {ctx.role !== "surveyor" && <Link href={`/leads/${lead.id}/design`} className="press rounded-full bg-white px-5 py-2.5 text-sm font-medium text-neutral-900">{t("Make the design options")}</Link>}
            {write && <ActionForm action={closeSurvey} hidden={{ leadId: lead.id }} buttons={[{ label: "Change something", intent: "reopen", variant: "secondary" }]} />}
          </div>
        </Card>
      ) : (
        <Card className="mt-6">
          <p className="flex items-baseline justify-between"><span className="text-lg font-semibold tracking-tight">{gaps.length ? t(gaps.length === 1 ? "{n} thing left" : "{n} things left", { n: gaps.length }) : t("Everything is there")}</span>{total > 0 && <span className="text-sm tabular-nums text-neutral-600">{t("{area} sq ft so far", { area: sqft(total) })}</span>}</p>
          {!write && <p className="mt-2 text-sm text-neutral-600">{t("You can read this survey. The site team fills it in.")}</p>}
        </Card>
      )}

      <section className="mt-10" aria-labelledby="site">
        <h2 id="site" className="mb-4 text-2xl font-semibold tracking-tight">{t("The building")}</h2>
        <SiteAnswers leadId={lead.id} asks={asksFor(lead.projectType)} saved={survey?.answers ?? {}} photos={Object.fromEntries(photos.filter((p) => !p.roomId).map((p) => [p.slot, p.id]))} locked={locked} />
      </section>

      <section className="mt-12" aria-labelledby="rooms">
        <h2 id="rooms" className="mb-4 text-2xl font-semibold tracking-tight">{t("The rooms")}</h2>
        <ul className="space-y-4">
          {rooms.map((r) => {
            const left = gaps.filter((g) => g.room === r.id);
            const area = areaOf(r);
            return (
              <li key={r.id} className="rounded-3xl border border-black/5 bg-white p-5 shadow-card" data-room={r.name}>
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="font-semibold"><bdi>{r.name}</bdi></h3>
                    <p className="text-sm text-neutral-600">{t(kindLabel(r.kind))}{area && <>{lang === "ar" ? "،" : ","} <bdi>{t("{w} × {d} m, {area} sqm", { w: (Math.min(r.w!, r.w2!) / 1_000).toFixed(2), d: (Math.min(r.d!, r.d2!) / 1_000).toFixed(2), area: area.toFixed(1) })}</bdi></>}</p>
                  </div>
                  <span className={cx("shrink-0 rounded-full px-3 py-1 text-xs font-medium", left.length ? "bg-amber-100 text-amber-900" : "bg-neutral-900 text-white")}>{left.length ? t("{n} left", { n: left.length }) : t("Complete")}</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {Object.entries(ROOM_PHOTOS).map(([slot, label]) => <PhotoSlot key={slot} leadId={lead.id} roomId={r.id} slot={slot} label={t(label)} of={r.name} photoId={photos.find((p) => p.roomId === r.id && p.slot === slot)?.id ?? null} locked={locked} />)}
                </div>
                {!locked && left.some((g) => !g.what.startsWith("Photo")) && <ul className="mt-4 space-y-1 text-sm text-red-700">{left.filter((g) => !g.what.startsWith("Photo")).map((g) => <li key={g.what}>{gap(g.what)}</li>)}</ul>}
                {r.note && <p className="mt-3 text-sm"><bdi>{r.note}</bdi></p>}
                {!locked && (
                  <details className="mt-4 text-sm" open={left.some((g) => g.what.startsWith("Measure") || g.what.startsWith("The two"))}>
                    <summary className="font-medium">{t("Sizes and details")}</summary>
                    <ActionForm action={saveSurveyRoom} hidden={{ leadId: lead.id, id: r.id }} keepAs={{ kind: "room", label: t("{room} with its sizes", { room: r.name }), same: r.id, says }} className="mt-4" buttons={[{ label: "Save the room" }, { label: "Remove", intent: "remove", variant: "danger", confirm: t("Remove {room} and its photos?", { room: r.name }) }]}>{fields(r)}</ActionForm>
                  </details>
                )}
              </li>
            );
          })}
        </ul>
        {!locked && (
          <details className="mt-4 rounded-3xl border border-black/5 bg-white p-5 shadow-card" open={!rooms.length}>
            <summary className="font-semibold">{t("Add a room")}</summary>
            <ActionForm action={saveSurveyRoom} hidden={{ leadId: lead.id }} keepAs={{ kind: "room", label: t("A new room with its sizes"), says }} className="mt-4" buttons={[{ label: "Add the room" }]} resetOnOk>{fields()}</ActionForm>
          </details>
        )}
      </section>

      {!locked && (
        <section className="mt-12" aria-labelledby="finish">
          <h2 id="finish" className="mb-4 text-2xl font-semibold tracking-tight">{t("Finish")}</h2>
          <Card>
            <ActionForm key={survey?.note ?? ""} action={saveSiteNote} hidden={{ leadId: lead.id }} buttons={[{ label: "Save the note", variant: "secondary" }]}>
              <Field label={t("A note for the designer (optional)")}><Textarea name="note" rows={2} maxLength={2000} defaultValue={survey?.note ?? ""} /></Field>
            </ActionForm>
            <div className="mt-6 border-t border-neutral-200 pt-6">
              {gaps.length > 0 ? (
                <>
                  <p className="font-medium">{t("Before you leave the site")}</p>
                  <ul className="mt-2 max-h-72 space-y-1.5 overflow-y-auto text-sm" tabIndex={0} aria-label={t("What is still missing")}>{gaps.map((g, n) => <li key={n}>{g.room && <span className="font-medium"><bdi>{rooms.find((r) => r.id === g.room)!.name}</bdi>: </span>}{gap(g.what)}</li>)}</ul>
                </>
              ) : (
                <ActionForm action={closeSurvey} hidden={{ leadId: lead.id }} buttons={[{ label: "Finish the survey" }]}><p className="text-sm text-neutral-600">{t("Every photo is there and every size is confirmed.")}</p></ActionForm>
              )}
            </div>
          </Card>
        </section>
      )}
      {locked && !survey && <div className="mt-6"><Alert kind="error">{t("Nobody has started this survey yet.")}</Alert></div>}
      {locked && survey?.note && <p className="mt-6 whitespace-pre-wrap text-sm"><span className="font-medium">{t("Note")}: </span><bdi>{survey.note}</bdi></p>}
    </div>
  );
}
