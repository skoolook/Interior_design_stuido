import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { leads, memberships, partnerProfiles, users } from "@/db/schema";
import { requirePermission } from "@/lib/auth";
import { aed, commissionAed } from "@/lib/leads";
import { Card, PageHeader } from "@/components/ui";
import { PartnerForm } from "./partner-form";

export const metadata: Metadata = { title: "Partners" };

export default async function PartnersPage() {
  const ctx = await requirePermission("manage_team");
  const partners = await db
    .select({
      userId: users.id,
      name: users.name,
      email: users.email,
      company: partnerProfiles.company,
      commissionType: partnerProfiles.commissionType,
      commissionValue: partnerProfiles.commissionValue,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(partnerProfiles, and(eq(partnerProfiles.userId, users.id), eq(partnerProfiles.studioId, ctx.studio.id)))
    .where(and(eq(memberships.studioId, ctx.studio.id), eq(memberships.role, "partner")))
    .orderBy(asc(users.name));

  const referred = await db
    .select({ partnerUserId: leads.partnerUserId, stage: leads.stage, wonValueAed: leads.wonValueAed })
    .from(leads)
    .where(and(eq(leads.studioId, ctx.studio.id), eq(leads.source, "partner")));

  return (
    <>
      <PageHeader
        title="Referral partners"
        description="Agents, brokers and subcontractors who send you work, and what you owe them."
      />
      {partners.length === 0 ? (
        <Card className="text-sm text-stone-600">
          No partners yet.{" "}
          <Link href="/team" className="font-medium text-teal-700 hover:underline">Invite one from the Team page</Link> with the
          &quot;Partner&quot; role. They get a portal to send you leads and follow their progress.
        </Card>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wider text-stone-500">
                <th className="px-6 py-3 font-medium">Partner</th>
                <th className="px-4 py-3 text-right font-medium">Leads</th>
                <th className="px-4 py-3 text-right font-medium">Won</th>
                <th className="px-4 py-3 text-right font-medium">Won value</th>
                <th className="px-4 py-3 text-right font-medium">Commission</th>
                <th className="px-6 py-3 font-medium">Terms</th>
              </tr>
            </thead>
            <tbody>
              {partners.map((p) => {
                const theirs = referred.filter((r) => r.partnerUserId === p.userId);
                const won = theirs.filter((r) => r.stage === "won");
                const profile = p.commissionType ? { commissionType: p.commissionType, commissionValue: p.commissionValue ?? 0 } : null;
                const owed = won.reduce((s, r) => s + commissionAed(profile, r.wonValueAed), 0);
                return (
                  <tr key={p.userId} className="border-b border-stone-100 last:border-0">
                    <td className="px-6 py-3">
                      <p className="font-medium">{p.name}</p>
                      <p className="text-stone-500">{p.email}</p>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{theirs.length}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{won.length}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{aed(won.reduce((s, r) => s + (r.wonValueAed ?? 0), 0))}</td>
                    <td className="px-4 py-3 text-right font-medium tabular-nums">{profile ? aed(owed) : "Set terms"}</td>
                    <td className="px-6 py-3">
                      <PartnerForm
                        userId={p.userId}
                        company={p.company ?? ""}
                        commissionType={p.commissionType ?? "percent"}
                        commissionValue={p.commissionValue ?? 5}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
