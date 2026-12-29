import { Morph } from "@/components/morph";
import { Tabs } from "@/components/tabs";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clients, rooms as roomRows, users } from "@/db/schema";
import { assignLead } from "@/app/actions/leads";
import { requireStudio } from "@/lib/auth";
import { chances, getLeadForUser, getStudioSettings, sameClient, sellingMembers } from "@/lib/lead-data";
import {
  ACTIVITY_LABEL,
  CHANNEL_LABEL,
  PROJECT_TYPE_LABEL,
  SCOPE_LABEL,
  STAGE_LABEL,
  aed,
  canAssign,
  canEditLead,
  isCashCow,
  isOverdue,
  scoreLead,
} from "@/lib/leads";
import { can } from "@/lib/roles";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { requestQuote } from "@/app/actions/studio";
import { moneyShort, plural, today } from "@/lib/procurement";
import { listQuotes, listTasks, team } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { Material } from "@/components/material";
import { actorOf } from "@/lib/procurement-data";
import { approvalHealth } from "@/lib/approvals";
import { listApprovals } from "@/lib/design-service";
import { planVisit } from "@/app/actions/sales";
import { messageRows } from "@/lib/lead-service";
import { JOB_NAME, MESSAGE_KEYS, messageInfo, nextMessage, textsFrom, type LinkKind } from "@/lib/messages";
import { budgetCheck, waNumber } from "@/lib/uae";
import { visitText, visitTextAr } from "@/lib/visits";
import { listRooms, standards, suggestRooms } from "@/lib/room-service";
import { levelFor, segmentInfo, segmentOf } from "@/lib/segments";
import { EDITABLE } from "@/lib/quotes";
import { CopyLink } from "@/components/copy-link";
import { HandoverCard, Road, Stars } from "@/components/road";
import { setSender } from "@/app/actions/allies";
import { ALLIES } from "@/lib/allies";
import { alliesFor } from "@/lib/ally-service";
import { SALES_DESK } from "@/lib/leads";
import { questionsFor } from "@/lib/funnel";
import { factsOf } from "@/lib/lifecycle";
import { lifeOf } from "@/lib/lifecycle-service";
import { Qualify, SegmentCard } from "@/components/segment-card";
import { StandardPicks } from "@/components/standard-picks";
import { DesignIdeas } from "@/components/room/design-ideas";
import { QuoteTag } from "../../quotes/parts";
import { TaskForm } from "../../tasks/form";
import { TaskList } from "../../tasks/list";
import { readMore, readable } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { ScoreBadge, Tag } from "../badges";
import { progressOf } from "@/lib/survey-service";
import { ActivityForm, StageForm } from "./lead-forms";
import { MessageCard } from "./message-card";

export const metadata: Metadata = { title: "Lead" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { id } = await params;
  const speaks = await tongue(), { t, ago, day, list, lang, around, back } = speaks, low = (s: string) => (lang === "ar" ? t(s) : s.toLowerCase());
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const lead = await getLeadForUser(ctx, id);
  if (!lead) notFound();

  const [client] = await db.select().from(clients).where(eq(clients.id, lead.clientId));
  const log = await db
    .select()
    .from(activities)
    .where(eq(activities.leadId, lead.id))
    .orderBy(desc(activities.createdAt));
  const ids = [lead.ownerId, lead.partnerUserId, lead.createdById, ...log.map((a) => a.userId)].filter(
    (v): v is string => !!v,
  );
  const people = ids.length
    ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, [...new Set(ids)]))
    : [];
  const nameOf = (uid: string | null) => people.find((p) => p.id === uid)?.name ?? null;
  const settings = await getStudioSettings(ctx.studio.id);
  const members = canAssign(ctx.role) ? await sellingMembers(ctx.studio.id) : [];
  const segment = segmentOf(lead);
  const level = levelFor(lead);
  const [ideas, permits, rooms, quotes, todo, staff, picks] = await Promise.all([ctx.role === "surveyor" || ["won", "lost"].includes(lead.stage) ? [] : suggestRooms(ctx.studio.id, segment, level, lead.areaSqft ? lead.areaSqft * 0.0929 : null), listApprovals(actorOf(ctx), lead.id), ctx.role === "surveyor" ? [] : listRooms(actorOf(ctx), lead.id), listQuotes(ctx, { leadId: lead.id }), listTasks(ctx, { leadId: lead.id }), team(ctx.studio.id), ctx.role === "surveyor" || ["won", "lost"].includes(lead.stage) ? [] : standards(ctx.studio.id, segmentInfo(segment).categories.slice(0, 4))]);
  const permit = approvalHealth(permits, today());
  const quote = quotes.find((q) => q.status !== "superseded");
  const editable = canEditLead(ctx.role, ctx.user.id, lead, ctx.covers);
  const [[shared], own, chance, others] = await Promise.all([
    db.select({ token: roomRows.token }).from(roomRows).where(and(eq(roomRows.leadId, lead.id), isNotNull(roomRows.sharedAt))).orderBy(desc(roomRows.updatedAt)).limit(1),
    messageRows(ctx.studio.id),
    chances([lead]).then((m) => m.get(lead.id)!),
    // A salesperson is told that someone else has them, not what the other job is.
    sameClient(db, ctx.studio.id, client, lead.id),
  ]);
  const [early, life, known] = await Promise.all([progressOf(lead.id), lifeOf(lead.id), SALES_DESK.includes(ctx.role) ? alliesFor(ctx.studio.id, lead) : []]);
  const open = lead.stage !== "won" && lead.stage !== "lost";
  const now = new Date();
  const paths: Partial<Record<LinkKind, string>> = { ...(open && { visit: `/visit/${lead.visitToken}` }), ...(quote?.status === "sent" && { quote: `/quote/${quote.token}` }), ...(shared?.token && { room: `/room/${shared.token}` }) };
  const visit = lead.visitAt && lead.visitAt > now ? lead.visitAt : null;
  const keys = MESSAGE_KEYS.filter((k) => { const { link } = messageInfo(k); return (!link || paths[link]) && (k !== "visit" || visit); });
  const fits = nextMessage({ stage: lead.stage, contacted: !!lead.firstContactAt, visitAt: lead.visitAt, quote: quote?.status ?? null, quoteSentAt: quote?.sentAt ?? null, quoteOpened: !!quote?.viewedAt, followUps: todo.filter((x) => x.doneAt && x.quotationId === quote?.id && x.kind === "follow_up").length, room: !!shared?.token }, now);
  const usual = open && lead.scope === "full_fit_out" ? budgetCheck(segment, lead.areaSqft, lead.budgetMaxAed) : null;
  const activity = (a: (typeof log)[number]) => (
                <li key={a.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-neutral-300" />
                  <div className="min-w-0">
                    <p className="text-xs text-neutral-500">
                      <span className="font-medium text-neutral-700">{t(ACTIVITY_LABEL[a.type])}</span> · {nameOf(a.userId) ? <bdi>{nameOf(a.userId)}</bdi> : t("System")} · {ago(a.createdAt)}
                    </p>
                    <p dir="auto" className="whitespace-pre-wrap rtl:text-right">{["system", "stage_change", "assignment"].includes(a.type) ? readMore(speaks, a.body) : a.type === "call" && ["We talked", "No answer"].includes(a.body) ? t(a.body) : a.body}</p>
                  </div>
                </li>
  );

  const { parts } = scoreLead({
    budgetMaxAed: lead.budgetMaxAed,
    areaSqft: lead.areaSqft,
    projectType: lead.projectType,
    scope: lead.scope,
    source: lead.source,
    channel: lead.channel,
    timelineWeeks: lead.timelineWeeks,
    hasPhone: !!client.phone,
    hasEmail: !!client.email,
  });
  const overdue = isOverdue(lead, settings.speedToLeadMinutes);
  const whatsapp = client.phone ? `https://wa.me/${waNumber(client.phone)}` : null;

  const details: [string, React.ReactNode][] = [
    ["Project type", t(PROJECT_TYPE_LABEL[lead.projectType])],
    ["Scope", t(SCOPE_LABEL[lead.scope])],
    ["Location", <bdi key="place">{[lead.building, lead.community].filter(Boolean).join(", ") || "—"}</bdi>],
    ["Size", lead.areaSqft ? t("{n} sq ft", { n: lead.areaSqft.toLocaleString("en-US") }) : "—"],
    [
      "Budget",
      lead.budgetMinAed && lead.budgetMaxAed
        ? <bdi>{`${aed(lead.budgetMinAed)} – ${aed(lead.budgetMaxAed)}`}</bdi>
        : lead.budgetMaxAed
          ? t("Up to {sum}", { sum: aed(lead.budgetMaxAed) })
          : lead.budgetMinAed
            ? t("From {sum}", { sum: aed(lead.budgetMinAed) })
            : "—",
    ],
    ["Wanted in", lead.timelineWeeks != null ? t("{n} weeks", { n: lead.timelineWeeks }) : "—"],
    ["Source", lead.source === "partner" ? t("Partner: {who}", { who: nameOf(lead.partnerUserId) ?? t("removed") }) : t("Self-generated")],
    ["Channel", t(CHANNEL_LABEL[lead.channel])],
    ["Owner", nameOf(lead.ownerId) ? <bdi key="owner">{nameOf(lead.ownerId)}</bdi> : t("Unassigned")],
    ["Created", t("{when} by {who}", { when: ago(lead.createdAt), who: nameOf(lead.createdById) ?? "—" })],
  ];
  if (lead.stage === "won") details.push(["Contract value", aed(lead.wonValueAed)]);
  if (lead.stage === "lost")
    details.push([
      "Lost",
      list([lead.lostReason ? t(lead.lostReason) : "—", lead.lostCompetitor && (lead.lostCompetitorPriceAed ? t("{who} at {sum}", { who: lead.lostCompetitor, sum: aed(lead.lostCompetitorPriceAed) }) : lead.lostCompetitor)]),
    ]);

  const when = (at: Date) => (lang === "ar" ? visitTextAr(at) : visitText(at));
  const round = "press flex items-center gap-2 rounded-full px-5 py-3 text-sm font-medium";
  return (
    <div {...around}>
      <div className="scene-wall panel mb-6 grid items-center gap-6 rounded-[2.25rem] p-6 sm:p-10 md:mb-8 md:grid-cols-[1fr_minmax(0,18rem)]" style={{ ["--tone" as string]: "#f8e4da" }}>
        <div className="relative min-w-0">
          <Link href="/leads" className="text-sm font-medium hover:underline">{back} {t("Leads")}</Link>
          <h1 className="mt-3 text-balance text-4xl font-medium leading-[1.05] tracking-[-0.035em] md:text-5xl"><bdi>{lead.title}</bdi></h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <ScoreBadge score={lead.score} t={t} />
            <Tag tone="outline">{t(STAGE_LABEL[lead.stage])}</Tag>
            {isCashCow(lead.score, lead.budgetMaxAed) && <Tag tone="amber">{t("Cash cow")}</Tag>}
            {lead.source === "partner" && <Tag tone="outline">{t("Partner referral")}</Tag>}
            {open && <Tag tone="outline">{t("{n}% chance", { n: chance.pct })}</Tag>}
          </div>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {client.phone && <a href={`tel:${client.phone}`} className={`${round} bg-neutral-900 text-white hover:bg-neutral-700`}>{t("Call {who}", { who: client.phone })}</a>}
            {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className={`${round} border border-black/5 bg-white hover:bg-neutral-50`}>{t("WhatsApp")}</a>}
            {client.email && <a href={`mailto:${client.email}`} className={`${round} min-w-0 border border-black/5 bg-white hover:bg-neutral-50`}><bdi className="truncate">{client.email}</bdi></a>}
            {lead.stage === "won" && can(ctx.role, "view_procurement") && <Link href={`/procurement/projects/${lead.id}`} className={`${round} bg-neutral-900 text-white hover:bg-neutral-700`}>{t("Procurement")}</Link>}
          </div>
        </div>
        <Morph name={`lead-${lead.id}`}><Material id={lead.id} className="relative z-[1] order-first h-24 rounded-[1.75rem] shadow-card md:order-none md:h-56" /></Morph>
      </div>

      <Tabs label={lead.title} tabs={[
        { id: "now", label: t("Now"), hot: overdue, content: <>
      {overdue && (
        <div className="mb-6">
          <Alert kind="error">
            {t("Not contacted yet, assigned {when}. Your studio aims to reach new leads within {n} minutes. Log a call, WhatsApp or email once you've reached them.", { when: ago(lead.assignedAt ?? lead.createdAt), n: settings.speedToLeadMinutes })}
          </Alert>
        </div>
      )}
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {lead.stage !== "lost" && ctx.role !== "surveyor" && (
            <Road tongue={speaks} leadId={lead.id} quoteId={quote?.id ?? null} editable={editable} today={today()} sees={{ quote: true, project: ctx.role !== "designer" }}
              facts={factsOf(lead, client, life, early, quote ? { status: quote.status, opened: !!quote.viewedAt } : null, questionsFor(segment))} />
          )}
          {lead.stage === "won" && ctx.role !== "surveyor" && !lead.handedOverAt && <HandoverCard tongue={speaks} leadId={lead.id} said={lead.handover} editable={editable} />}
          {editable && (
            <MessageCard key={`${fits}${lead.visitAt?.getTime()}`} leadId={lead.id} next={keys.includes(fits) ? fits : keys[0]} keys={keys} texts={textsFrom(own)} phone={waNumber(client.phone) || null} email={client.email} subject={`${ctx.studio.name}: ${lead.title}`} paths={paths}
              values={{ client: client.name, me: ctx.user.name, studio: ctx.studio.name, project: { en: JOB_NAME.en[lead.projectType], ar: JOB_NAME.ar[lead.projectType] } }} when={visit && { en: visitText(visit), ar: visitTextAr(visit) }} />
          )}

          <Card>
            <h2 className="mb-4 font-semibold">{t("Activity")}</h2>
            {editable && (
              <div className="mb-6">
                <ActivityForm leadId={lead.id} />
              </div>
            )}
            <ol className="space-y-4">
              {log.slice(0, 6).map(activity)}
            </ol>
            {log.length > 6 && <details className="mt-4 text-sm"><summary className="font-medium">{t("{n} earlier", { n: log.length - 6 })}</summary><ol className="mt-4 space-y-4">{log.slice(6).map(activity)}</ol></details>}
          </Card>

        </div>
        <div className="min-w-0 space-y-6">
          {open && (
            <Card className={visit ? "bg-neutral-900 p-5 text-sm text-white" : "p-5 text-sm"}>
              <h2 className="font-semibold">{t("Site visit")}</h2>
              {visit ? <p className="mt-2 text-xl font-semibold tracking-tight">{when(visit)}</p> : <p className="mt-2 text-neutral-600">{lead.visitAt ? t("The last one was {when}.", { when: when(lead.visitAt) }) : t("Not planned yet. Send the client the link and they choose a free hour.")}</p>}
              {editable && (
                <>
                  <div className="mt-4"><CopyLink path={paths.visit!} label={t("Copy the booking link")} /></div>
                  <details className="mt-4">
                    <summary className="font-medium">{t(visit ? "Move it yourself" : "Plan it yourself")}</summary>
                    <ActionForm action={planVisit} hidden={{ leadId: lead.id }} buttons={[{ label: "Save the visit", variant: "secondary" }]} className={visit ? "mt-3 rounded-2xl bg-white p-4 text-neutral-900" : "mt-3"}>
                      <div className="grid grid-cols-2 gap-3"><Field label={t("Day")}><Input name="day" type="date" min={today()} required /></Field><Field label={t("Time")}><Input name="time" type="time" required defaultValue="10:00" /></Field></div>
                    </ActionForm>
                  </details>
                </>
              )}
            </Card>
          )}
          {ctx.role !== "surveyor" && (
            <Card className="p-5 text-sm">
              <h2 className="mb-3 font-semibold">{t("Quotation")}</h2>
              {quote ? (
                <Link href={`/quotes/${quote.id}`} className="press block rounded-xl bg-neutral-100 p-4 hover:bg-neutral-200">
                  <span className="mb-3 flex items-center justify-between font-medium"><bdi>{quote.number}</bdi> <QuoteTag status={quote.status} t={t} /></span>
                  <span className="block text-xl font-semibold tracking-tight tabular-nums">{quote.totals.netFils ? moneyShort(quote.totals.netFils) : t("Being priced")}</span>
                  <span className="mt-1 block text-neutral-600">{quote.viewedAt && quote.status === "sent" ? t("Client opened it {when}", { when: ago(quote.viewedAt) }) : t("Updated {when}", { when: ago(quote.updatedAt) })}</span>
                </Link>
              ) : (
                <p className="text-neutral-600">{t("None yet. Ask for one and you'll be told when it's ready.")}</p>
              )}
              {editable && lead.stage !== "lost" && (!quote || quote.status === "accepted" || quote.status === "declined") && (
                <details className="mt-3">
                  <summary className="font-medium">{t(quote ? "Ask for another" : "Ask for a quotation")}</summary>
                  <ActionForm action={requestQuote} hidden={{ leadId: lead.id }} buttons={[{ label: "Send to the estimator" }]} className="mt-3">
                    <Field label={t("What does the client want?")}><Textarea name="brief" rows={3} /></Field>
                    <Field label={t("Needed by")}><Input name="neededOn" type="date" min={today()} /></Field>
                  </ActionForm>
                </details>
              )}
            </Card>
          )}
          <Card className="p-5 text-sm">
            <h2 className="font-semibold">{t("Tasks")}</h2>
            <div className="-mx-5"><TaskList rows={todo} me={ctx.user.id} say={speaks} empty={t("No follow-ups yet.")} /></div>
            <details>
              <summary className="font-medium">{t("Add a follow-up or task")}</summary>
              <div className="mt-3"><TaskForm people={staff} me={ctx.user.id} leadId={lead.id} say={speaks} /></div>
            </details>
          </Card>
          {editable && (
            <Card className="p-5">
              <StageForm leadId={lead.id} stage={lead.stage} />
            </Card>
          )}
        </div>
        </div> </> },
        { id: "client", label: t("Client"), content:
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <h2 className="font-semibold"><bdi>{client.name}</bdi></h2>
            {client.company && <p className="text-sm text-neutral-600"><bdi>{client.company}</bdi></p>}
            <dl className="mt-6 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {details.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-neutral-500">{t(k)}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {usual && (
              <p className="mt-6 rounded-2xl bg-neutral-100 p-4 text-sm">
                <span className="font-medium">{t("AED {n} a square foot.", { n: usual.perFoot.toLocaleString("en-US") })} </span>
                {usual.enough ? t("Enough for a full fit-out like this, which usually costs AED {a} to {b} in the UAE.", { a: usual.from, b: usual.to.toLocaleString("en-US") }) : t("Low for a full fit-out like this, which starts near AED {a} in the UAE, about AED {b} here. Talk about doing less, or about the budget, before anyone measures.", { a: usual.from, b: usual.needsAed.toLocaleString("en-US") })}
              </p>
            )}
            {others.length > 0 && (
              <div className="mt-3 rounded-2xl bg-neutral-100 p-4 text-sm">
                <p className="font-medium">{t("They asked before")}</p>
                <ul className="mt-1 space-y-1">{others.map((o) => <li key={o.id}>{can(ctx.role, "view_all_leads") || o.ownerId === ctx.user.id ? <Link className="underline underline-offset-4" href={`/leads/${o.id}`}><bdi>{o.title}</bdi>{lang === "ar" ? "، " : ", "}{low(STAGE_LABEL[o.stage])}</Link> : t("A colleague has another lead with the same phone or email. Talk to them first.")}</li>)}</ul>
              </div>
            )}
            {lead.notes && (
              <div className="mt-6 rounded-xl bg-neutral-50 p-3 text-sm">
                <p className="mb-1 text-xs font-medium text-neutral-500">{t("Notes")}</p>
                <p dir="auto" className="whitespace-pre-wrap rtl:text-right">{lead.notes}</p>
              </div>
            )}
          </Card>

          {ctx.role !== "surveyor" && (open || Object.keys(lead.answers).length > 0) && <Qualify tongue={speaks} leadId={lead.id} segment={segment} answers={lead.answers} editable={editable} />}
          {known.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold tracking-tight">{known.some((a) => a.id === lead.allyId) ? t("Sent by {who}", { who: known.find((a) => a.id === lead.allyId)!.name }) : t("You know someone here")}</h2>
              <ul className="mt-2 divide-y divide-neutral-200 text-sm">{known.map((a) => <li key={a.id} className="py-2.5"><span className="font-medium"><bdi>{a.name}</bdi></span><span className="block text-neutral-600">{list([t(ALLIES[a.kind].label), a.person, a.phone, a.listedUntil && t("you are on their contractor list until {day}", { day: day(a.listedUntil) })])}</span></li>)}</ul>
              {editable && open && <ActionForm action={setSender} hidden={{ leadId: lead.id }} className="mt-4" buttons={[{ label: "Save", variant: "secondary" }]}><Field label={t("Did they send this customer?")}><Select name="allyId" defaultValue={lead.allyId ?? ""}><option value="">{t("No")}</option>{known.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field></ActionForm>}
            </Card>
          )}
          {life.review && ctx.role !== "surveyor" && (
            <Card>
              <p className="text-xl"><Stars n={life.review.stars} t={t} /></p>
              {life.review.body && <p dir="auto" className="mt-2 whitespace-pre-wrap rtl:text-right">{life.review.body}</p>}
              <p className="mt-2 text-sm text-neutral-600">{t("{who}, {when}.", { who: life.review.name, when: ago(life.review.createdAt) })} {life.friends ? t(life.friends === 1 ? "{n} friend came through them." : "{n} friends came through them.", { n: life.friends }) : t("No friends came through them yet.")}</p>
              {life.review.friendPath && life.review.stars >= 4 && <div className="mt-4"><CopyLink path={life.review.friendPath} label={t("Copy the link for their friends")} quiet /></div>}
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-6">
          {ctx.role !== "surveyor" && <SegmentCard tongue={speaks} leadId={lead.id} segment={segment} chosen={!!lead.segment} level={level} editable={editable} />}
          {open && (
            <Card className="p-5">
              <div className="flex items-baseline justify-between"><h2 className="font-semibold">{t("Chance of winning")}</h2><span className="text-2xl font-semibold tracking-tight tabular-nums">{chance.pct}%</span></div>
              <ul className="mt-3 space-y-1.5 text-sm">{chance.why.map((w) => <li key={w.label} className="flex justify-between gap-3"><span>{readable(speaks, w.label)}</span><span className="tabular-nums text-neutral-600">{w.points > 0 ? "+" : "−"}{Math.abs(w.points)}</span></li>)}</ul>
              <p className="mt-3 text-xs text-neutral-600">{t("A rule of thumb, not a promise.")}</p>
            </Card>
          )}
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">{t("Score")}</h2>
              <ScoreBadge score={lead.score} t={t} />
            </div>
            <ul className="mt-4 space-y-2.5 text-sm">
              {parts.map((p) => (
                <li key={p.label}>
                  <div className="flex justify-between">
                    <span>{t(p.label)}</span>
                    <span className="tabular-nums text-neutral-500"><bdi>{p.points}/{p.max}</bdi></span>
                  </div>
                  <div className="mt-1 h-1.5 rounded-full bg-neutral-100">
                    <div className="h-1.5 rounded-full bg-neutral-900" style={{ width: `${(p.points / p.max) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          {canAssign(ctx.role) && members.length > 0 && (
            <Card className="p-5">
              <form action={assignLead} className="space-y-3">
                <input type="hidden" name="leadId" value={lead.id} />
                <label className="block space-y-1.5">
                  <span className="text-sm font-medium">{t("Owner")}</span>
                  <Select
                    name="ownerId"
                    defaultValue={lead.ownerId ?? ""}
                  >
                    <option value="" disabled>{t("Unassigned")}</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </Select>
                </label>
                <Button type="submit" variant="secondary">{t("Reassign")}</Button>
              </form>
            </Card>
          )}
        </div>
        </div> },
        { id: "design", label: t("Design"), content:
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <DesignIdeas tongue={speaks} rooms={ideas} segment={segment} leadId={lead.id} budgetAed={lead.budgetMaxAed} sized={lead.areaSqft ? lead.areaSqft * 0.0929 : null} />
          {picks.length > 0 && (
            <section aria-labelledby="picks">
              <h2 id="picks" className="mb-1 text-xl font-semibold tracking-tight">{t("What sells to this customer")}</h2>
              <p className="mb-5 text-sm text-neutral-600">{t("{kind}: one choice at each price level.", { kind: t(segmentInfo(segment).label) })}</p>
              <StandardPicks tongue={speaks} rows={picks} level={level} quoteId={editable && quote && EDITABLE.includes(quote.status) ? quote.id : undefined} />
            </section>
          )}

        </div>
        <div className="min-w-0 space-y-6">
          {(open || early.survey) && (
            <Card className="p-5 text-sm">
              <h2 className="font-semibold">{t("Survey and design")}</h2>
              <p className="mt-2 text-neutral-600">{early.survey ? readable(speaks, `Survey ${early.survey.done ? "finished" : "started"}, ${plural(early.survey.rooms, "room")} ${early.survey.done ? "measured" : "so far"}.`) : t("The space isn't measured yet.")}</p>
              {ctx.role !== "surveyor" && early.design && <p className="mt-1 text-neutral-600">{early.design.chosen ? t("{who} chose {what}.", { who: early.design.by ?? "", what: early.design.chosen }) : t(early.design.viewed ? "{n} designs opened by the client." : early.design.shared ? "{n} designs shared with the client." : "{n} designs ready to share.", { n: early.design.count })}</p>}
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 font-medium"><Link className="underline underline-offset-4" href={`/survey/${lead.id}`}>{t(early.survey ? "Open the survey" : "Start the survey")}</Link>{ctx.role !== "surveyor" && <Link className="underline underline-offset-4" href={`/leads/${lead.id}/design`}>{t("Design options")}</Link>}</p>
            </Card>
          )}
          {ctx.role !== "surveyor" && (
            <Card className="p-5 text-sm">
              <h2 className="mb-3 font-semibold">{t("3D rooms")}</h2>
              {rooms.length > 0 && <ul className="mb-3 space-y-2">{rooms.map((r) => <li key={r.id}><Link href={`/experience/rooms/${r.id}`} className="press block rounded-xl bg-neutral-100 px-4 py-3 hover:bg-neutral-200"><span className="block font-medium"><bdi>{r.name}</bdi></span><span className="text-neutral-600">{r.chosenAt ? t("Chosen by {who}", { who: r.chosenBy ?? "" }) : r.viewedAt ? t("Client opened it {when}", { when: ago(r.viewedAt) }) : r.sharedAt ? t("Shared with the client") : t("Updated {when}", { when: ago(r.updatedAt) })}</span></Link></li>)}</ul>}
              <Link href={`/experience?lead=${lead.id}`} className="font-medium underline underline-offset-4">{t("Design a room together")}</Link>
            </Card>
          )}
          <Card className="p-5 text-sm">
            <h2 className="mb-3 font-semibold">{t("Approvals and design files")}</h2>
            <p className="mb-3 text-neutral-600">{!permit.total ? t("Fire safety, municipality and landlord approvals, 3D models and drawings.") : permit.changes ? t("{n} of {m} approved, {c} need changes", { n: permit.done, m: permit.total, c: permit.changes }) : t("{n} of {m} approved", { n: permit.done, m: permit.total })}</p>
            <Link href={`/design/${lead.id}`} className="font-medium underline underline-offset-4">{t(permit.total ? "Open them" : "Start the list")}</Link>
          </Card>
        </div>
        </div> },
      ]} />
    </div>
  );
}
