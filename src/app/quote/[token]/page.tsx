import { brandStyle } from "@/lib/brand";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { clients, designSets, leads, memberships, quotations, studios } from "@/db/schema";
import { SetPicture } from "@/components/room/scene-picture";
import { statedTerms } from "@/lib/automations";
import { defaultPlan } from "@/lib/execution";
import { forClient, latestSent, talkOf } from "@/lib/negotiation-service";
import { finishesOf } from "@/lib/options-service";
import { daysBetween, lineTotal, qtyText, today } from "@/lib/procurement";
import { day, intro, isLang, price, quantity, stageName, stepName, words, type Lang } from "@/lib/proposal";
import { byRoom } from "@/lib/quotes";
import { roomOfQuote } from "@/lib/room-service";
import { linesWithPictures } from "@/lib/studio-data";
import { getSession } from "@/lib/session";
import { Material } from "@/components/material";
import { Alert, Card, cx, StudioMark } from "@/components/ui";
import { LinePic } from "@/app/(app)/catalogue/picture";
import { PrintButton } from "../../po/[token]/print-button";
import { Accept, DealProvider, Decline, Extra, Payments, Totals, Write } from "./deal";
import { MarkOpened } from "./mark-opened";

export const metadata: Metadata = { title: "Proposal", robots: { index: false, follow: false } };

export default async function ClientQuotePage({ params, searchParams }: PageProps<"/quote/[token]">) {
  const { token } = await params;
  const [row] = await db
    .select({ q: quotations, studio: studios, client: clients, lead: leads })
    .from(quotations)
    .innerJoin(studios, eq(studios.id, quotations.studioId))
    .innerJoin(leads, eq(leads.id, quotations.leadId))
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .where(eq(quotations.token, token));
  if (!row) notFound();
  const { q, studio, client, lead } = row;
  if (!q.sentAt) {
    const { userId } = await getSession();
    const [m] = userId ? await db.select({ id: memberships.id }).from(memberships).where(and(eq(memberships.userId, userId), eq(memberships.studioId, studio.id))) : [];
    if (!m) notFound();
  }
  const asked = (await searchParams).lang;
  const lang: Lang = isLang(asked) ? asked : q.lang;
  const w = words(lang);
  const [lines, room, talk, newer, [set]] = await Promise.all([linesWithPictures(q.id), roomOfQuote(q.id), talkOf(q), q.status === "superseded" ? latestSent(q) : null, db.select().from(designSets).where(eq(designSets.leadId, lead.id))]);
  const design = set?.options.find((o) => o.key === set.chosen);
  const mats = design ? await finishesOf(studio.id, [design]) : [];
  const expired = q.status === "sent" && !!q.validUntil && q.validUntil < today();
  const open = q.status === "sent" && !expired;
  const extras = lines.filter((l) => l.optional);
  const stages = statedTerms(q.paymentTerms)?.map((s) => ({ ...s, name: stageName(lang, s.name) }));
  const start = today();
  const plan = q.weeks ? defaultPlan(start, q.weeks).map((s) => ({ name: stepName(lang, s.name), from: Math.floor(daysBetween(start, s.startOn) / 7) + 1, to: Math.ceil((daysBetween(start, s.dueOn) + 1) / 7) })) : [];
  const said = forClient(talk);
  const offerSays = { open: w("waiting"), manager: w("waiting"), agreed: w("agreed"), refused: w("refused"), replaced: w("replaced") };
  const body = (l: (typeof lines)[number]) => (
    <>
      <LinePic p={l.picture} className="sm:h-20 sm:w-20" />
      <span className="min-w-0 flex-1">
        <span className="font-medium"><bdi>{l.name}</bdi></span>
        {l.spec && <span className="block text-sm text-neutral-600"><bdi>{l.spec}</bdi></span>}
        <span className="block text-sm text-neutral-600">{quantity(lang, l.quantity, l.unit, qtyText(l.quantity, l.unit))} {w("at")} {price(lang, l.priceFils)}</span>
      </span>
      <span className="shrink-0 font-medium tabular-nums">{price(lang, lineTotal(l.quantity, l.priceFils))}</span>
    </>
  );
  const h2 = "border-b border-neutral-300 pb-2 text-lg font-semibold tracking-tight";

  return (
    <main style={brandStyle(studio.brandColor, studio.name)} lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className="mx-auto max-w-3xl px-4 py-8 sm:py-12 print:p-0">
      {q.status === "sent" && <MarkOpened token={token} />}
      <DealProvider key={`${q.updatedAt.getTime()}`} lang={lang} open={open} terms={{ discountPct: q.discountPct, offFils: q.offFils, vatPct: q.vatPct }} lines={lines.map((l) => ({ id: l.id, quantity: l.quantity, priceFils: l.priceFils, optional: l.optional, chosen: l.chosen }))}>
        <div className="mb-6 space-y-3 print:hidden">
          {q.status === "superseded" && <Alert kind="error">{newer ? <>{w("replacedNote")} <Link className="font-medium underline" href={`/quote/${newer}?lang=${lang}`}>{w("openNew")}</Link></> : w("askNew", { studio: studio.name })}</Alert>}
          {q.status === "accepted" && <Alert kind="ok">{w("accepted", { name: q.decidedBy ?? "", day: day(lang, q.decidedAt!) })}</Alert>}
          {q.status === "declined" && <Alert kind="error">{w("declined")}</Alert>}
          {expired && <Alert kind="error">{w("expired", { day: day(lang, q.validUntil!), studio: studio.name })}</Alert>}
          <div className="flex flex-wrap items-center gap-3">
            <PrintButton label={w("print")} />
            {room && <a href={`/room/${room}`} className="press rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white">{w("room3d")}</a>}
            <Link href={`/quote/${token}?lang=${lang === "ar" ? "en" : "ar"}`} hrefLang={lang === "ar" ? "en" : "ar"} lang={lang === "ar" ? "en" : "ar"} className="ms-auto text-sm font-medium underline underline-offset-4">{w("other")}</Link>
          </div>
        </div>
        <Card className="overflow-hidden p-0 print:border-0 print:shadow-none">
          {design?.rooms.some((r) => r.data.items.length) ? <div className="bg-neutral-100 p-4 sm:p-8" dir="ltr"><SetPicture data={design.rooms.find((r) => r.data.items.length)!.data} mats={mats} className="mx-auto max-h-80 max-w-xl" /></div> : <Material id={lead.id} className="h-32 sm:h-44 print:hidden" />}
          <div className="p-6 sm:p-10">
            <header className="letterhead flex flex-wrap justify-between gap-6"><div className="letterhead-mark"><StudioMark studio={studio} className="h-12 w-12 text-base" /><span aria-hidden>{studio.name}</span></div>
              <div className="text-sm text-neutral-600">
                <strong className="block text-lg text-neutral-900"><bdi>{studio.name}</bdi></strong>
                <bdi>{studio.address}</bdi>
                {studio.trn && <span className="block">{w("trn")} <bdi>{studio.trn}</bdi></span>}
              </div>
              <div className="text-sm text-neutral-600 sm:text-end">
                <span className="block"><bdi>{q.number}</bdi>, {w("version")} {q.version}</span>
                {q.sentAt && <span className="block">{day(lang, q.sentAt)}</span>}
                {q.validUntil && <span className="block">{w("validUntil")} {day(lang, q.validUntil)}</span>}
              </div>
            </header>
            <p className="mt-10 text-sm font-medium text-neutral-600">{w("proposal")}</p>
            <h1 className="mt-1 text-balance text-3xl font-semibold tracking-tight sm:text-5xl"><bdi>{lead.title}</bdi></h1>
            <p className="mt-3 text-neutral-600">{w("forClient", { name: client.name })}</p>
            <p className="mt-6 max-w-xl whitespace-pre-wrap text-lg leading-relaxed" dir="auto">{q.intro ?? intro(lang, { studio: studio.name, client: client.name, project: lead.projectType, scope: lead.scope })}</p>
            {design && design.rooms.filter((r) => r.data.items.length).length > 1 && (
              <section className="mt-10 print:hidden">
                <h2 className={h2}>{w("idea")}</h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">{design.rooms.filter((r) => r.data.items.length).slice(1, 5).map((r) => <li key={r.name} className="rounded-2xl bg-neutral-100 p-4 text-sm"><SetPicture data={r.data} mats={mats} className="max-h-44" /><span className="mt-2 block font-medium"><bdi>{r.name}</bdi></span></li>)}</ul>
              </section>
            )}
            <h2 className="mt-12 text-2xl font-semibold tracking-tight">{w("included")}</h2>
            {byRoom(lines.filter((l) => !l.optional)).map(({ room, rows }) => (
              <section key={room} className="mt-6">
                <h3 className={h2}>{room ? <bdi>{room}</bdi> : w("more")}</h3>
                <ul className="divide-y divide-neutral-200">{rows.map((l) => <li key={l.id} className="flex break-inside-avoid items-center justify-between gap-4 py-4 sm:gap-6">{body(l)}</li>)}</ul>
              </section>
            ))}
            {extras.length > 0 && (
              <section className="mt-10">
                <h2 className="text-lg font-semibold tracking-tight">{w("extras")}</h2>
                {open && <p className="mt-1 text-sm text-neutral-600">{w("extrasHint")}</p>}
                <ul className="mt-4 space-y-3">{extras.map((l) => <Extra key={l.id} id={l.id} name={l.name}>{body(l)}</Extra>)}</ul>
              </section>
            )}
            <Totals />
            {plan.length > 0 && (
              <section className="mt-12 break-inside-avoid">
                <h2 className={h2}>{w("programme")}</h2>
                <p className="mt-3">{w("weeks", { n: q.weeks! })}</p>
                <ol className="mt-4 space-y-2 text-sm">
                  {plan.map((s) => (
                    <li key={s.name} className="grid items-center gap-x-4 gap-y-1 sm:grid-cols-[13rem_1fr]">
                      <span>{s.name} <span className="text-neutral-600">({w("week")} {s.from === s.to ? s.from : `${s.from}–${s.to}`})</span></span>
                      <span aria-hidden className="block h-2 rounded-full bg-neutral-200"><span className="block h-2 rounded-full" style={{ background: studio.brandColor, marginInlineStart: `${((s.from - 1) / q.weeks!) * 100}%`, width: `${Math.min(100, ((s.to - s.from + 1) / q.weeks!) * 100)}%` }} /></span>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {stages ? <section className="mt-12 break-inside-avoid"><h2 className={h2}>{w("payments")}</h2><Payments stages={stages} /></section> : q.paymentTerms && <section className="mt-12"><h2 className={h2}>{w("terms")}</h2><p className="mt-3"><bdi>{q.paymentTerms}</bdi></p></section>}
            {q.exclusions && <section className="mt-12 break-inside-avoid"><h2 className={h2}>{w("excluded")}</h2><ul className="mt-3 list-disc space-y-1 ps-5" dir="auto">{q.exclusions.split("\n").filter((x) => x.trim()).map((x, n) => <li key={n}>{x}</li>)}</ul></section>}
            {q.notes && <section className="mt-12"><h2 className={h2}>{w("notes")}</h2><p className="mt-3 whitespace-pre-wrap" dir="auto">{q.notes}</p></section>}
          </div>
        </Card>
        {(open || said.length > 0) && (
          <Card className="mt-6 print:hidden">
            <h2 className="text-2xl font-semibold tracking-tight">{w("talk")}</h2>
            {open && <p className="mt-1 text-sm text-neutral-600">{w("talkHint", { studio: studio.name })}</p>}
            {said.length > 0 && (
              <ol className="mt-5 space-y-3">
                {said.map((m) => (
                  <li key={m.id} className={cx("max-w-lg rounded-2xl p-4 text-sm", m.fromClient ? "ms-auto bg-neutral-900 text-white" : "bg-neutral-100")}>
                    <p className={cx("text-xs", m.fromClient ? "text-neutral-300" : "text-neutral-600")}><bdi>{m.fromClient ? m.name : `${m.name}, ${studio.name}`}</bdi>{m.about && <>, <bdi>{m.about}</bdi></>}</p>
                    {m.offerFils && <p className="mt-1 font-semibold">{w(m.fromClient ? "offered" : "newPrice", { price: price(lang, m.offerFils) })}{m.fromClient && m.offer && <span className="ms-2 font-normal">({offerSays[m.offer]})</span>}</p>}
                    {m.body && <p className="mt-1 whitespace-pre-wrap" dir="auto">{m.body}</p>}
                  </li>
                ))}
              </ol>
            )}
            {open && <Write token={token} name={client.name} studio={studio.name} items={[...new Set(lines.map((l) => l.name))]} />}
          </Card>
        )}
        {open && (
          <Card className="mt-6 print:hidden">
            <h2 className="text-2xl font-semibold tracking-tight">{w("ready")}</h2>
            <Accept token={token} name="" />
            <details className="mt-6 border-t border-neutral-200 pt-4">
              <summary className="text-sm font-medium">{w("notRight")}</summary>
              <Decline token={token} />
            </details>
          </Card>
        )}
      </DealProvider>
    </main>
  );
}
