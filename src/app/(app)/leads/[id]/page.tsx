import { Morph } from "@/components/morph";
import { Tabs } from "@/components/tabs";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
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
  timeAgo,
} from "@/lib/leads";
import { can } from "@/lib/roles";
import { Alert, Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { requestQuote } from "@/app/actions/studio";
import { dayText, moneyShort, today } from "@/lib/procurement";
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
import { lifeOf } from "@/lib/lifecycle-service";
import { Qualify, SegmentCard } from "@/components/segment-card";
import { StandardPicks } from "@/components/standard-picks";
import { DesignIdeas } from "@/components/room/design-ideas";
import { QuoteTag } from "../../quotes/parts";
import { TaskForm } from "../../tasks/form";
import { TaskList } from "../../tasks/list";
import { ScoreBadge, Tag } from "../badges";
import { progressOf } from "@/lib/survey-service";
import { ActivityForm, StageForm } from "./lead-forms";
import { MessageCard } from "./message-card";

export const metadata: Metadata = { title: "Lead" };

export default async function LeadPage({ params }: PageProps<"/leads/[id]">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const { id } = await params;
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
  const editable = canEditLead(ctx.role, ctx.user.id, lead);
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
  const fits = nextMessage({ stage: lead.stage, contacted: !!lead.firstContactAt, visitAt: lead.visitAt, quote: quote?.status ?? null, quoteSentAt: quote?.sentAt ?? null, quoteOpened: !!quote?.viewedAt, followUps: todo.filter((t) => t.doneAt && t.quotationId === quote?.id && t.kind === "follow_up").length, room: !!shared?.token }, now);
  const usual = open && lead.scope === "full_fit_out" ? budgetCheck(segment, lead.areaSqft, lead.budgetMaxAed) : null;
  const activity = (a: (typeof log)[number]) => (
                <li key={a.id} className="flex gap-3 text-sm">
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-neutral-300" />
                  <div className="min-w-0">
                    <p className="text-xs text-neutral-500">
                      <span className="font-medium text-neutral-700">{ACTIVITY_LABEL[a.type]}</span> · {nameOf(a.userId) ?? "System"} ·{" "}
                      {timeAgo(a.createdAt)}
                    </p>
                    <p className="whitespace-pre-wrap">{a.body}</p>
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
    ["Project type", PROJECT_TYPE_LABEL[lead.projectType]],
    ["Scope", SCOPE_LABEL[lead.scope]],
    ["Location", [lead.building, lead.community].filter(Boolean).join(", ") || "—"],
    ["Size", lead.areaSqft ? `${lead.areaSqft.toLocaleString("en-US")} sq ft` : "—"],
    [
      "Budget",
      lead.budgetMinAed && lead.budgetMaxAed
        ? `${aed(lead.budgetMinAed)} – ${aed(lead.budgetMaxAed)}`
        : lead.budgetMaxAed
          ? `Up to ${aed(lead.budgetMaxAed)}`
          : lead.budgetMinAed
            ? `From ${aed(lead.budgetMinAed)}`
            : "—",
    ],
    ["Wanted in", lead.timelineWeeks != null ? `${lead.timelineWeeks} weeks` : "—"],
    ["Source", lead.source === "partner" ? `Partner: ${nameOf(lead.partnerUserId) ?? "removed"}` : "Self-generated"],
    ["Channel", CHANNEL_LABEL[lead.channel]],
    ["Owner", nameOf(lead.ownerId) ?? "Unassigned"],
    ["Created", `${timeAgo(lead.createdAt)} by ${nameOf(lead.createdById) ?? "—"}`],
  ];
  if (lead.stage === "won") details.push(["Contract value", aed(lead.wonValueAed)]);
  if (lead.stage === "lost")
    details.push([
      "Lost",
      `${lead.lostReason ?? "—"}${lead.lostCompetitor ? ` · ${lead.lostCompetitor}` : ""}${
        lead.lostCompetitorPriceAed ? ` at ${aed(lead.lostCompetitorPriceAed)}` : ""
      }`,
    ]);

  const round = "press flex items-center gap-2 rounded-full px-5 py-3 text-sm font-medium";
  return (
    <>
      <div className="scene-wall panel mb-6 grid items-center gap-6 rounded-[2.25rem] p-6 sm:p-10 md:mb-8 md:grid-cols-[1fr_minmax(0,18rem)]" style={{ ["--tone" as string]: "#f8e4da" }}>
        <div className="relative min-w-0">
          <Link href="/leads" className="text-sm font-medium hover:underline">← Leads</Link>
          <h1 className="mt-3 text-balance text-4xl font-medium leading-[1.05] tracking-[-0.035em] md:text-5xl">{lead.title}</h1>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <ScoreBadge score={lead.score} />
            <Tag tone="outline">{STAGE_LABEL[lead.stage]}</Tag>
            {isCashCow(lead.score, lead.budgetMaxAed) && <Tag tone="amber">Cash cow</Tag>}
            {lead.source === "partner" && <Tag tone="outline">Partner referral</Tag>}
            {open && <Tag tone="outline">{chance.pct}% chance</Tag>}
          </div>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {client.phone && <a href={`tel:${client.phone}`} className={`${round} bg-neutral-900 text-white hover:bg-neutral-700`}>Call {client.phone}</a>}
            {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className={`${round} border border-black/5 bg-white hover:bg-neutral-50`}>WhatsApp</a>}
            {client.email && <a href={`mailto:${client.email}`} className={`${round} min-w-0 border border-black/5 bg-white hover:bg-neutral-50`}><span className="truncate">{client.email}</span></a>}
            {lead.stage === "won" && can(ctx.role, "view_procurement") && <Link href={`/procurement/projects/${lead.id}`} className={`${round} bg-neutral-900 text-white hover:bg-neutral-700`}>Procurement</Link>}
          </div>
        </div>
        <Morph name={`lead-${lead.id}`}><Material id={lead.id} className="relative z-[1] order-first h-24 rounded-[1.75rem] shadow-card md:order-none md:h-56" /></Morph>
      </div>

      <Tabs label={lead.title} tabs={[
        { id: "now", label: "Now", hot: overdue, content: <>
      {overdue && (
        <div className="mb-6">
          <Alert kind="error">
            Not contacted yet — assigned {timeAgo(lead.assignedAt ?? lead.createdAt)}. Your studio aims to reach new leads
            within {settings.speedToLeadMinutes} minutes. Log a call, WhatsApp or email once you&apos;ve reached them.
          </Alert>
        </div>
      )}
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          {lead.stage !== "lost" && ctx.role !== "surveyor" && (
            <Road leadId={lead.id} quoteId={quote?.id ?? null} editable={editable} today={today()} sees={{ quote: true, project: ctx.role !== "designer" }}
              facts={{ stage: lead.stage, phone: !!client.phone, email: !!client.email, called: !!lead.firstContactAt, budget: !!(lead.budgetMaxAed || lead.budgetMinAed), size: !!lead.areaSqft, answered: questionsFor(segment).filter((q) => q.options.includes(lead.answers[q.key])).length, questions: questionsFor(segment).length, visitAt: lead.visitAt, closeOn: lead.closeOn,
                survey: early.survey, design: early.design && { shared: early.design.shared, viewed: early.design.viewed, chosen: !!early.design.chosen }, quote: quote ? { status: quote.status, opened: !!quote.viewedAt } : null, waiting: life.waiting,
                handover: !!lead.handover, payments: life.payments, steps: life.steps, handedOver: !!lead.handedOverAt, review: life.review?.stars ?? null, friends: life.friends }} />
          )}
          {lead.stage === "won" && ctx.role !== "surveyor" && !lead.handedOverAt && <HandoverCard leadId={lead.id} said={lead.handover} editable={editable} />}
          {editable && (
            <MessageCard key={`${fits}${lead.visitAt?.getTime()}`} leadId={lead.id} next={keys.includes(fits) ? fits : keys[0]} keys={keys} texts={textsFrom(own)} phone={waNumber(client.phone) || null} email={client.email} subject={`${ctx.studio.name}: ${lead.title}`} paths={paths}
              values={{ client: client.name, me: ctx.user.name, studio: ctx.studio.name, project: { en: JOB_NAME.en[lead.projectType], ar: JOB_NAME.ar[lead.projectType] } }} when={visit && { en: visitText(visit), ar: visitTextAr(visit) }} />
          )}

          <Card>
            <h2 className="mb-4 font-semibold">Activity</h2>
            {editable && (
              <div className="mb-6">
                <ActivityForm leadId={lead.id} />
              </div>
            )}
            <ol className="space-y-4">
              {log.slice(0, 6).map(activity)}
            </ol>
            {log.length > 6 && <details className="mt-4 text-sm"><summary className="font-medium">{log.length - 6} earlier</summary><ol className="mt-4 space-y-4">{log.slice(6).map(activity)}</ol></details>}
          </Card>

        </div>
        <div className="min-w-0 space-y-6">
          {open && (
            <Card className={visit ? "bg-neutral-900 p-5 text-sm text-white" : "p-5 text-sm"}>
              <h2 className="font-semibold">Site visit</h2>
              {visit ? <p className="mt-2 text-xl font-semibold tracking-tight">{visitText(visit)}</p> : <p className="mt-2 text-neutral-600">{lead.visitAt ? `The last one was ${visitText(lead.visitAt)}.` : "Not planned yet. Send the client the link and they choose a free hour."}</p>}
              {editable && (
                <>
                  <div className="mt-4"><CopyLink path={paths.visit!} label="Copy the booking link" /></div>
                  <details className="mt-4">
                    <summary className="font-medium">{visit ? "Move it yourself" : "Plan it yourself"}</summary>
                    <ActionForm action={planVisit} hidden={{ leadId: lead.id }} buttons={[{ label: "Save the visit", variant: "secondary" }]} className="mt-3">
                      <div className="grid grid-cols-2 gap-3"><Field label="Day"><Input name="day" type="date" min={today()} required /></Field><Field label="Time"><Input name="time" type="time" required defaultValue="10:00" /></Field></div>
                    </ActionForm>
                  </details>
                </>
              )}
            </Card>
          )}
          {ctx.role !== "surveyor" && (
            <Card className="p-5 text-sm">
              <h2 className="mb-3 font-semibold">Quotation</h2>
              {quote ? (
                <Link href={`/quotes/${quote.id}`} className="press block rounded-xl bg-neutral-100 p-4 hover:bg-neutral-200">
                  <span className="mb-3 flex items-center justify-between font-medium">{quote.number} <QuoteTag status={quote.status} /></span>
                  <span className="block text-xl font-semibold tracking-tight tabular-nums">{quote.totals.netFils ? moneyShort(quote.totals.netFils) : "Being priced"}</span>
                  <span className="mt-1 block text-neutral-600">{quote.viewedAt && quote.status === "sent" ? `Client opened it ${timeAgo(quote.viewedAt)}` : `Updated ${timeAgo(quote.updatedAt)}`}</span>
                </Link>
              ) : (
                <p className="text-neutral-600">None yet. Ask for one and you&apos;ll be told when it&apos;s ready.</p>
              )}
              {editable && lead.stage !== "lost" && (!quote || quote.status === "accepted" || quote.status === "declined") && (
                <details className="mt-3">
                  <summary className="font-medium">{quote ? "Ask for another" : "Ask for a quotation"}</summary>
                  <ActionForm action={requestQuote} hidden={{ leadId: lead.id }} buttons={[{ label: "Send to the estimator" }]} className="mt-3">
                    <Field label="What does the client want?"><Textarea name="brief" rows={3} /></Field>
                    <Field label="Needed by"><Input name="neededOn" type="date" min={today()} /></Field>
                  </ActionForm>
                </details>
              )}
            </Card>
          )}
          <Card className="p-5 text-sm">
            <h2 className="font-semibold">Tasks</h2>
            <div className="-mx-5"><TaskList rows={todo} me={ctx.user.id} empty="No follow-ups yet." /></div>
            <details>
              <summary className="font-medium">Add a follow-up or task</summary>
              <div className="mt-3"><TaskForm people={staff} me={ctx.user.id} leadId={lead.id} /></div>
            </details>
          </Card>
          {editable && (
            <Card className="p-5">
              <StageForm leadId={lead.id} stage={lead.stage} />
            </Card>
          )}
        </div>
        </div> </> },
        { id: "client", label: "Client", content:
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <h2 className="font-semibold">{client.name}</h2>
            {client.company && <p className="text-sm text-neutral-600">{client.company}</p>}
            <dl className="mt-6 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {details.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-neutral-500">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {usual && (
              <p className="mt-6 rounded-2xl bg-neutral-100 p-4 text-sm">
                <span className="font-medium">AED {usual.perFoot.toLocaleString("en-US")} a square foot. </span>
                {usual.enough ? `Enough for a full fit-out like this, which usually costs AED ${usual.from} to ${usual.to.toLocaleString("en-US")} in the UAE.` : `Low for a full fit-out like this, which starts near AED ${usual.from} in the UAE, about AED ${usual.needsAed.toLocaleString("en-US")} here. Talk about doing less, or about the budget, before anyone measures.`}
              </p>
            )}
            {others.length > 0 && (
              <div className="mt-3 rounded-2xl bg-neutral-100 p-4 text-sm">
                <p className="font-medium">They asked before</p>
                <ul className="mt-1 space-y-1">{others.map((o) => <li key={o.id}>{can(ctx.role, "view_all_leads") || o.ownerId === ctx.user.id ? <Link className="underline underline-offset-4" href={`/leads/${o.id}`}>{o.title}, {STAGE_LABEL[o.stage].toLowerCase()}</Link> : "A colleague has another lead with the same phone or email. Talk to them first."}</li>)}</ul>
              </div>
            )}
            {lead.notes && (
              <div className="mt-6 rounded-xl bg-neutral-50 p-3 text-sm">
                <p className="mb-1 text-xs font-medium text-neutral-500">Notes</p>
                <p className="whitespace-pre-wrap">{lead.notes}</p>
              </div>
            )}
          </Card>

          {ctx.role !== "surveyor" && (open || Object.keys(lead.answers).length > 0) && <Qualify leadId={lead.id} segment={segment} answers={lead.answers} editable={editable} />}
          {known.length > 0 && (
            <Card>
              <h2 className="text-lg font-semibold tracking-tight">{known.some((a) => a.id === lead.allyId) ? `Sent by ${known.find((a) => a.id === lead.allyId)!.name}` : "You know someone here"}</h2>
              <ul className="mt-2 divide-y divide-neutral-200 text-sm">{known.map((a) => <li key={a.id} className="py-2.5"><span className="font-medium">{a.name}</span><span className="block text-neutral-600">{[ALLIES[a.kind].label, a.person, a.phone, a.listedUntil && `you are on their contractor list until ${dayText(a.listedUntil)}`].filter(Boolean).join(" · ")}</span></li>)}</ul>
              {editable && open && <ActionForm action={setSender} hidden={{ leadId: lead.id }} className="mt-4" buttons={[{ label: "Save", variant: "secondary" }]}><Field label="Did they send this customer?"><Select name="allyId" defaultValue={lead.allyId ?? ""}><option value="">No</option>{known.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</Select></Field></ActionForm>}
            </Card>
          )}
          {life.review && ctx.role !== "surveyor" && (
            <Card>
              <p className="text-xl"><Stars n={life.review.stars} /></p>
              {life.review.body && <p className="mt-2 whitespace-pre-wrap">{life.review.body}</p>}
              <p className="mt-2 text-sm text-neutral-600">{life.review.name}, {timeAgo(life.review.createdAt)}. {life.friends ? `${life.friends} ${life.friends === 1 ? "friend" : "friends"} came through them.` : "No friends came through them yet."}</p>
              {life.review.friendPath && life.review.stars >= 4 && <div className="mt-4"><CopyLink path={life.review.friendPath} label="Copy the link for their friends" quiet /></div>}
            </Card>
          )}
        </div>
        <div className="min-w-0 space-y-6">
          {ctx.role !== "surveyor" && <SegmentCard leadId={lead.id} segment={segment} chosen={!!lead.segment} level={level} editable={editable} />}
          {open && (
            <Card className="p-5">
              <div className="flex items-baseline justify-between"><h2 className="font-semibold">Chance of winning</h2><span className="text-2xl font-semibold tracking-tight tabular-nums">{chance.pct}%</span></div>
              <ul className="mt-3 space-y-1.5 text-sm">{chance.why.map((w) => <li key={w.label} className="flex justify-between gap-3"><span>{w.label}</span><span className="tabular-nums text-neutral-600">{w.points > 0 ? "+" : "−"}{Math.abs(w.points)}</span></li>)}</ul>
              <p className="mt-3 text-xs text-neutral-600">A rule of thumb, not a promise.</p>
            </Card>
          )}
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Score</h2>
              <ScoreBadge score={lead.score} />
            </div>
            <ul className="mt-4 space-y-2.5 text-sm">
              {parts.map((p) => (
                <li key={p.label}>
                  <div className="flex justify-between">
                    <span>{p.label}</span>
                    <span className="tabular-nums text-neutral-500">{p.points}/{p.max}</span>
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
                  <span className="text-sm font-medium">Owner</span>
                  <Select
                    name="ownerId"
                    defaultValue={lead.ownerId ?? ""}
                  >
                    <option value="" disabled>Unassigned</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>{m.name}</option>
                    ))}
                  </Select>
                </label>
                <Button type="submit" variant="secondary">Reassign</Button>
              </form>
            </Card>
          )}
        </div>
        </div> },
        { id: "design", label: "Design", content:
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-6">
          <DesignIdeas rooms={ideas} segment={segment} leadId={lead.id} budgetAed={lead.budgetMaxAed} sized={lead.areaSqft ? lead.areaSqft * 0.0929 : null} />
          {picks.length > 0 && (
            <section aria-labelledby="picks">
              <h2 id="picks" className="mb-1 text-xl font-semibold tracking-tight">What sells to this customer</h2>
              <p className="mb-5 text-sm text-neutral-600">{segmentInfo(segment).label}: one choice at each price level.</p>
              <StandardPicks rows={picks} level={level} quoteId={editable && quote && EDITABLE.includes(quote.status) ? quote.id : undefined} />
            </section>
          )}

        </div>
        <div className="min-w-0 space-y-6">
          {(open || early.survey) && (
            <Card className="p-5 text-sm">
              <h2 className="font-semibold">Survey and design</h2>
              <p className="mt-2 text-neutral-600">{early.survey ? (early.survey.done ? `Survey finished, ${early.survey.rooms} ${early.survey.rooms === 1 ? "room" : "rooms"} measured.` : `Survey started, ${early.survey.rooms} ${early.survey.rooms === 1 ? "room" : "rooms"} so far.`) : "The space isn't measured yet."}</p>
              {ctx.role !== "surveyor" && early.design && <p className="mt-1 text-neutral-600">{early.design.chosen ? `${early.design.by} chose ${early.design.chosen}.` : `${early.design.count} designs ${early.design.viewed ? "opened by the client" : early.design.shared ? "shared with the client" : "ready to share"}.`}</p>}
              <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2 font-medium"><Link className="underline underline-offset-4" href={`/survey/${lead.id}`}>{early.survey ? "Open the survey" : "Start the survey"}</Link>{ctx.role !== "surveyor" && <Link className="underline underline-offset-4" href={`/leads/${lead.id}/design`}>Design options</Link>}</p>
            </Card>
          )}
          {ctx.role !== "surveyor" && (
            <Card className="p-5 text-sm">
              <h2 className="mb-3 font-semibold">3D rooms</h2>
              {rooms.length > 0 && <ul className="mb-3 space-y-2">{rooms.map((r) => <li key={r.id}><Link href={`/experience/rooms/${r.id}`} className="press block rounded-xl bg-neutral-100 px-4 py-3 hover:bg-neutral-200"><span className="block font-medium">{r.name}</span><span className="text-neutral-600">{r.chosenAt ? `Chosen by ${r.chosenBy}` : r.viewedAt ? `Client opened it ${timeAgo(r.viewedAt)}` : r.sharedAt ? "Shared with the client" : `Updated ${timeAgo(r.updatedAt)}`}</span></Link></li>)}</ul>}
              <Link href={`/experience?lead=${lead.id}`} className="font-medium underline underline-offset-4">Design a room together</Link>
            </Card>
          )}
          <Card className="p-5 text-sm">
            <h2 className="mb-3 font-semibold">Approvals and design files</h2>
            <p className="mb-3 text-neutral-600">{permit.total ? `${permit.done} of ${permit.total} approved${permit.changes ? `, ${permit.changes} need changes` : ""}` : "Fire safety, municipality and landlord approvals, 3D models and drawings."}</p>
            <Link href={`/design/${lead.id}`} className="font-medium underline underline-offset-4">{permit.total ? "Open them" : "Start the list"}</Link>
          </Card>
        </div>
        </div> },
      ]} />
    </>
  );
}
