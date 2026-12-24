import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { activities, clients, users } from "@/db/schema";
import { assignLead } from "@/app/actions/leads";
import { requireStudio } from "@/lib/auth";
import { getLeadForUser, getStudioSettings, sellingMembers } from "@/lib/lead-data";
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
import { moneyShort, today } from "@/lib/procurement";
import { listQuotes, listTasks, team } from "@/lib/studio-data";
import { ActionForm } from "@/components/action-form";
import { Material } from "@/components/material";
import { actorOf } from "@/lib/procurement-data";
import { approvalHealth } from "@/lib/approvals";
import { listApprovals } from "@/lib/design-service";
import { listRooms, standards, suggestRooms } from "@/lib/room-service";
import { levelFor, segmentInfo, segmentOf } from "@/lib/segments";
import { EDITABLE } from "@/lib/quotes";
import { SegmentCard } from "@/components/segment-card";
import { StandardPicks } from "@/components/standard-picks";
import { DesignIdeas } from "@/components/room/design-ideas";
import { QuoteTag } from "../../quotes/parts";
import { TaskForm } from "../../tasks/form";
import { TaskList } from "../../tasks/list";
import { ScoreBadge, Tag } from "../badges";
import { ActivityForm, StageForm } from "./lead-forms";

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
  const whatsapp = client.phone ? `https://wa.me/${client.phone.replace(/[^0-9]/g, "")}` : null;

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

  return (
    <>
      <Link href="/leads" className="text-sm text-neutral-500 hover:text-neutral-800">← Leads</Link>
      <Material id={lead.id} className="mt-3 h-24 rounded-3xl sm:h-36" />
      <div className="mb-6 mt-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">{lead.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <ScoreBadge score={lead.score} />
            <Tag tone="outline">{STAGE_LABEL[lead.stage]}</Tag>
            {isCashCow(lead.score, lead.budgetMaxAed) && <Tag tone="amber">Cash cow</Tag>}
            {lead.source === "partner" && <Tag tone="outline">Partner referral</Tag>}
          </div>
        </div>
        {lead.stage === "won" && can(ctx.role, "view_procurement") && (
          <Link href={`/procurement/projects/${lead.id}`} className="press rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700">
            Procurement
          </Link>
        )}
      </div>

      {overdue && (
        <div className="mb-6">
          <Alert kind="error">
            Not contacted yet — assigned {timeAgo(lead.assignedAt ?? lead.createdAt)}. Your studio aims to reach new leads
            within {settings.speedToLeadMinutes} minutes. Log a call, WhatsApp or email once you&apos;ve reached them.
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card>
            <h2 className="font-semibold">{client.name}</h2>
            {client.company && <p className="text-sm text-neutral-600">{client.company}</p>}
            <div className="mt-3 flex flex-wrap gap-2 text-sm">
              {client.phone && (
                <a href={`tel:${client.phone}`} className="press rounded-full border border-neutral-300 px-3.5 py-1.5 hover:bg-neutral-50">
                  Call {client.phone}
                </a>
              )}
              {whatsapp && (
                <a href={whatsapp} target="_blank" rel="noreferrer" className="press rounded-full border border-neutral-300 px-3.5 py-1.5 hover:bg-neutral-50">
                  WhatsApp
                </a>
              )}
              {client.email && (
                <a href={`mailto:${client.email}`} className="press rounded-full border border-neutral-300 px-3.5 py-1.5 hover:bg-neutral-50">
                  {client.email}
                </a>
              )}
            </div>
            <dl className="mt-6 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              {details.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-neutral-500">{k}</dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {lead.notes && (
              <div className="mt-6 rounded-xl bg-neutral-50 p-3 text-sm">
                <p className="mb-1 text-xs font-medium text-neutral-500">Notes</p>
                <p className="whitespace-pre-wrap">{lead.notes}</p>
              </div>
            )}
          </Card>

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

          <DesignIdeas rooms={ideas} segment={segment} leadId={lead.id} budgetAed={lead.budgetMaxAed} sized={lead.areaSqft ? lead.areaSqft * 0.0929 : null} />
          {picks.length > 0 && (
            <section aria-labelledby="picks">
              <h2 id="picks" className="mb-1 text-xl font-semibold tracking-tight">What sells to this customer</h2>
              <p className="mb-5 text-sm text-neutral-600">{segmentInfo(segment).label}: one choice at each price level.</p>
              <StandardPicks rows={picks} level={level} quoteId={editable && quote && EDITABLE.includes(quote.status) ? quote.id : undefined} />
            </section>
          )}
        </div>

        <div className="space-y-6">
          {ctx.role !== "surveyor" && <SegmentCard leadId={lead.id} segment={segment} chosen={!!lead.segment} level={level} editable={editable} />}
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
        </div>
      </div>
    </>
  );
}
