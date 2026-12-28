import { Morph } from "@/components/morph";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { clients, leads, users } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { chances, getStudioSettings, visibleLeads } from "@/lib/lead-data";
import { OPEN_STAGES, PROJECT_TYPE_LABEL, SALES_DESK, STAGES, STAGE_LABEL, aed, isCashCow, isOverdue, leadVisibility } from "@/lib/leads";
import { CopyLink } from "@/components/copy-link";
import { PageHeader, cx } from "@/components/ui";
import { Material } from "@/components/material";
import type { Tongue } from "@/lib/say";
import { tongue } from "@/lib/tongue";
import { visitDay } from "@/lib/visits";
import { ScoreBadge, Tag } from "./badges";
import { Board } from "./board";

export const metadata: Metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  const speaks = await tongue(), { t, around } = speaks;
  const { view, mine, closed } = await searchParams;
  const showClosed = closed === "1";
  const onlyMine = mine === "1" && leadVisibility(ctx.role) === "all";
  const settings = await getStudioSettings(ctx.studio.id);

  const owner = alias(users, "owner");
  const partner = alias(users, "partner");
  const rows = await db
    .select({
      id: leads.id,
      title: leads.title,
      stage: leads.stage,
      score: leads.score,
      projectType: leads.projectType,
      community: leads.community,
      budgetMaxAed: leads.budgetMaxAed,
      wonValueAed: leads.wonValueAed,
      source: leads.source,
      channel: leads.channel,
      visitAt: leads.visitAt,
      createdAt: leads.createdAt,
      assignedAt: leads.assignedAt,
      firstContactAt: leads.firstContactAt,
      updatedAt: leads.updatedAt,
      clientName: clients.name,
      ownerName: owner.name,
      partnerName: partner.name,
    })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .leftJoin(owner, eq(owner.id, leads.ownerId))
    .leftJoin(partner, eq(partner.id, leads.partnerUserId))
    .where(and(visibleLeads(ctx), onlyMine ? eq(leads.ownerId, ctx.user.id) : undefined))
    .orderBy(desc(leads.score), desc(leads.createdAt));

  const now = new Date();
  const chance = await chances(rows);
  const decorated = rows.map((r) => ({
    ...r,
    chance: chance.get(r.id)!.pct,
    overdue: isOverdue(r, settings.speedToLeadMinutes, now),
    cashCow: isCashCow(r.score, r.budgetMaxAed),
  }));
  const stages = STAGES.filter((s) => showClosed || OPEN_STAGES.includes(s.id));
  const openValue = decorated
    .filter((r) => OPEN_STAGES.includes(r.stage))
    .reduce((s, r) => s + (r.budgetMaxAed ?? 0), 0);
  const likely = decorated.filter((r) => OPEN_STAGES.includes(r.stage)).reduce((s, r) => s + ((r.budgetMaxAed ?? 0) * r.chance) / 100, 0);
  const canAdd = SALES_DESK.includes(ctx.role);
  const asList = view === "list";

  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const merged = { view: asList ? "list" : undefined, mine: onlyMine ? "1" : undefined, closed: showClosed ? "1" : undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/leads?${s}` : "/leads";
  };

  return (
    <div className="-mx-4 md:-mx-10" {...around}>
      <div className="px-4 md:px-10">
        <PageHeader
          title={t("Leads")}
          description={t("{n} open · {sum} in open budgets, of which about {likely} is likely", { n: decorated.filter((r) => OPEN_STAGES.includes(r.stage)).length, sum: aed(openValue), likely: aed(Math.round(likely / 1000) * 1000) })}
          actions={
            canAdd && (
              <div className="flex flex-wrap gap-2">
                {settings.enquiryToken && <CopyLink path={`/enquire/${settings.enquiryToken}`} label={t("Copy the enquiry link")} quiet />}
                <Link href="/leads/new" className="press rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white hover:bg-neutral-700">
                  {t("Add lead")}
                </Link>
              </div>
            )
          }
        />
        <div className="-mt-4 mb-6 flex flex-wrap gap-2 text-sm">
          <Toggle href={qs({ view: undefined })} active={!asList}>{t("Board")}</Toggle>
          <Toggle href={qs({ view: "list" })} active={asList}>{t("List")}</Toggle>
          {canAdd && <Toggle href="/customers/funnel" active={false}>{t("Funnel")}</Toggle>}
          <span className="mx-1 w-px bg-neutral-200" />
          {leadVisibility(ctx.role) === "all" && (
            <Toggle href={qs({ mine: onlyMine ? undefined : "1" })} active={onlyMine}>{t("Only mine")}</Toggle>
          )}
          <Toggle href={qs({ closed: showClosed ? undefined : "1" })} active={showClosed}>{t("Show won & lost")}</Toggle>
        </div>
      </div>

      {decorated.length === 0 ? (
        <div className="mx-4 rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center md:mx-10">
          <p className="font-medium">{t("No leads yet")}</p>
          <p className="mt-1 text-sm text-neutral-600">{t("Add your first lead, or invite a referral partner from the Team page.")}</p>
        </div>
      ) : asList ? (
        <div className="mx-4 overflow-x-auto rounded-2xl border border-neutral-200 bg-white md:mx-10">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-start text-xs text-neutral-500">
                <th className="px-4 py-3 font-medium">{t("Score")}</th>
                <th className="px-4 py-3 font-medium">{t("Lead")}</th>
                <th className="px-4 py-3 font-medium">{t("Stage")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("Budget up to")}</th>
                <th className="px-4 py-3 text-end font-medium">{t("Chance")}</th>
                <th className="px-4 py-3 font-medium">{t("Owner")}</th>
              </tr>
            </thead>
            <tbody>
              {decorated
                .filter((r) => stages.some((s) => s.id === r.stage))
                .map((r) => (
                  <tr key={r.id} className="border-b border-neutral-100 last:border-0 hover:bg-neutral-50">
                    <td className="px-4 py-3"><ScoreBadge score={r.score} t={t} /></td>
                    <td className="px-4 py-3">
                      <Link href={`/leads/${r.id}`} className="font-medium hover:underline"><bdi>{r.title}</bdi></Link>
                      <div className="mt-1 flex flex-wrap gap-1"><LeadTags r={r} speaks={speaks} /></div>
                    </td>
                    <td className="px-4 py-3">{t(STAGE_LABEL[r.stage])}</td>
                    <td className="px-4 py-3 text-end tabular-nums">{aed(r.budgetMaxAed)}</td>
                    <td className="px-4 py-3 text-end tabular-nums">{r.chance}%</td>
                    <td className="px-4 py-3">{r.ownerName ? <bdi>{r.ownerName}</bdi> : <span className="text-neutral-500">{t("Unassigned")}</span>}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Board labels={Object.fromEntries(STAGES.map((s) => [s.id, t(s.label)]))}>
          {stages.map((s) => {
            const col = decorated.filter((r) => r.stage === s.id);
            const value = col.reduce((sum, r) => sum + ((s.id === "won" ? r.wonValueAed : r.budgetMaxAed) ?? 0), 0);
            return (
              <section key={s.id} data-stage={s.id} className="flex w-64 shrink-0 flex-col rounded-2xl bg-neutral-200/50 p-2 transition-shadow data-over:ring-2 data-over:ring-neutral-900">
                <header className="px-2 pb-2 pt-1">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-semibold">{t(s.label)}</h2>
                    <span className="text-xs text-neutral-500">{col.length}</span>
                  </div>
                  <p className="text-xs text-neutral-500 tabular-nums">{value ? aed(value) : "—"}</p>
                </header>
                <div className="space-y-2">
                  {col.map((r) => (
                    <Link
                      key={r.id}
                      href={`/leads/${r.id}`}
                      data-lead={r.id}
                      data-name={r.clientName}
                      className={cx(
                        "lift block overflow-hidden rounded-xl border bg-white shadow-card",
                        r.overdue ? "border-red-300" : "border-black/5",
                      )}
                    >
                      <Morph name={`lead-${r.id}`}><Material id={r.id} className="h-14" /></Morph>
                      <div className="p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-medium leading-snug"><bdi>{r.clientName}</bdi></p>
                        <ScoreBadge score={r.score} t={t} />
                      </div>
                      <p className="mt-0.5 text-xs text-neutral-600">
                        {speaks.list([t(PROJECT_TYPE_LABEL[r.projectType]), r.community])}
                      </p>
                      <p className="mt-1 text-xs tabular-nums text-neutral-700">
                        {s.id === "won" ? aed(r.wonValueAed) : r.budgetMaxAed ? t("up to {sum}", { sum: aed(r.budgetMaxAed) }) : t("Budget unknown")}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1"><LeadTags r={r} speaks={speaks} /></div>
                      <p className="mt-2 flex justify-between gap-2 text-[11px] text-neutral-600"><span className="truncate">{r.ownerName ? <bdi>{r.ownerName}</bdi> : t("Unassigned")}</span>{OPEN_STAGES.includes(r.stage) && <span className="shrink-0 tabular-nums">{t("{n}% chance", { n: r.chance })}</span>}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </Board>
      )}
    </div>
  );
}

function LeadTags({ r, speaks: { t, lang } }: { speaks: Tongue; r: { visitAt: Date | null; overdue: boolean; cashCow: boolean; source: string; partnerName: string | null } }) {
  return (
    <>
      {r.overdue && <Tag tone="red">{t("Not contacted")}</Tag>}
      {r.cashCow && <Tag tone="amber">{t("Cash cow")}</Tag>}
      {r.visitAt && r.visitAt > new Date() && <Tag tone="outline">{t("Visit {day}", { day: visitDay(r.visitAt, lang) })}</Tag>}
      {r.source === "partner" && <Tag tone="outline">{r.partnerName ? t("via {who}", { who: r.partnerName }) : t("Partner")}</Tag>}
    </>
  );
}

function Toggle({ href, active, children }: { href: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className={cx(
        "rounded-full border px-3 py-1",
        active ? "border-neutral-900 bg-neutral-900 text-white" : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50",
      )}
    >
      {children}
    </Link>
  );
}
