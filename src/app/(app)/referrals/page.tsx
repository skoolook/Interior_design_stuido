import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { inArray } from "@/db/among";
import { db } from "@/db";
import { activities, clients, leads, partnerProfiles } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { PROJECT_TYPE_LABEL, STAGE_LABEL, aed, commissionAed } from "@/lib/leads";
import { Alert, Card, PageHeader } from "@/components/ui";
import { LeadForm } from "@/components/lead-form";
import { readMore } from "@/lib/made";
import { tongue } from "@/lib/tongue";
import { Tag } from "../leads/badges";

export const metadata: Metadata = { title: "My referrals" };

export default async function ReferralsPage({ searchParams }: PageProps<"/referrals">) {
  const ctx = await requireStudio();
  if (ctx.role !== "partner") redirect("/leads");
  const { sent } = await searchParams;
  const speaks = await tongue(), { t, ago, around, list } = speaks;

  const [profile] = await db
    .select()
    .from(partnerProfiles)
    .where(and(eq(partnerProfiles.studioId, ctx.studio.id), eq(partnerProfiles.userId, ctx.user.id)));

  // Partners see only their own referrals, and only the client name, stage and updates.
  const mine = await db
    .select({
      id: leads.id,
      clientName: clients.name,
      projectType: leads.projectType,
      community: leads.community,
      stage: leads.stage,
      wonValueAed: leads.wonValueAed,
      createdAt: leads.createdAt,
    })
    .from(leads)
    .innerJoin(clients, eq(clients.id, leads.clientId))
    .where(and(eq(leads.studioId, ctx.studio.id), eq(leads.partnerUserId, ctx.user.id)))
    .orderBy(desc(leads.createdAt));

  const updates = mine.length
    ? await db
        .select({ leadId: activities.leadId, body: activities.body, createdAt: activities.createdAt })
        .from(activities)
        .where(and(inArray(activities.leadId, mine.map((m) => m.id)), eq(activities.partnerVisible, true)))
        .orderBy(desc(activities.createdAt))
    : [];

  const won = mine.filter((m) => m.stage === "won");
  const earned = won.reduce((s, m) => s + commissionAed(profile ?? null, m.wonValueAed), 0);

  return (
    <div {...around}>
      <PageHeader title={t("My referrals")} description={t("Referring clients to {studio}", { studio: ctx.studio.name })} />
      {sent && (
        <div className="mb-6">
          <Alert kind="ok">{t("Thanks! Your referral was sent to the studio's sales team.")}</Alert>
        </div>
      )}

      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label={t("Referrals sent")} value={String(mine.length)} />
        <Stat label={t("Won jobs")} value={String(won.length)} />
        <Stat
          label={t("Commission earned")}
          value={aed(earned)}
          hint={
            profile
              ? profile.commissionType === "percent"
                ? t("{n}% of contract value", { n: profile.commissionValue })
                : t("{sum} per won job", { sum: aed(profile.commissionValue) })
              : t("Commission terms not set yet")
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card className="p-0">
          <h2 className="border-b border-neutral-200 px-6 py-4 font-semibold">{t("Your referrals")}</h2>
          {mine.length === 0 ? (
            <p className="px-6 py-8 text-sm text-neutral-600">{t("No referrals yet. Send your first one using the form.")}</p>
          ) : (
            <ul>
              {mine.map((m) => {
                const last = updates.find((u) => u.leadId === m.id);
                return (
                  <li key={m.id} className="border-b border-neutral-100 px-6 py-4 last:border-0">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="font-medium"><bdi>{m.clientName}</bdi></p>
                        <p className="text-sm text-neutral-600">
                          {list([t(PROJECT_TYPE_LABEL[m.projectType]), m.community, t("sent {when}", { when: ago(m.createdAt) })])}
                        </p>
                      </div>
                      <Tag tone={m.stage === "won" ? "solid" : m.stage === "lost" ? "quiet" : "outline"}>{t(STAGE_LABEL[m.stage])}</Tag>
                    </div>
                    {last && <p className="mt-2 text-xs text-neutral-500">{t("Latest: {what}", { what: readMore(speaks, last.body) })} · {ago(last.createdAt)}</p>}
                    {m.stage === "won" && (
                      <p className="mt-1 text-xs font-medium text-neutral-900">
                        {t("Commission: {sum}", { sum: aed(commissionAed(profile ?? null, m.wonValueAed)) })}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <h2 className="mb-4 font-semibold">{t("Refer a client")}</h2>
          <LeadForm mode="partner" />
        </Card>
      </div>
    </div>
  );
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-5">
      <p className="text-sm text-neutral-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-1 text-xs text-neutral-500">{hint}</p>}
    </Card>
  );
}
