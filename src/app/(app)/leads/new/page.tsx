import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { sellingMembers } from "@/lib/lead-data";
import { SALES_DESK, SELLING_ROLES, canAssign } from "@/lib/leads";
import { Card, PageHeader } from "@/components/ui";
import { LeadForm } from "@/components/lead-form";

export const metadata: Metadata = { title: "Add lead" };

export default async function NewLeadPage() {
  const ctx = await requireStudio();
  if (ctx.role === "partner") redirect("/referrals");
  if (!SALES_DESK.includes(ctx.role)) redirect("/leads");
  const members = canAssign(ctx.role) ? await sellingMembers(ctx.studio.id) : [];
  const partners = await db
    .select({ id: users.id, name: users.name })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.studioId, ctx.studio.id), eq(memberships.role, "partner")))
    .orderBy(asc(users.name));
  return (
    <>
      <PageHeader title="Add lead" description="The lead is scored and assigned as soon as you save it." />
      <Card className="max-w-3xl">
        <LeadForm mode="staff" members={members} partners={partners} sells={SELLING_ROLES.includes(ctx.role)} canAssignOthers={canAssign(ctx.role)} />
      </Card>
    </>
  );
}
