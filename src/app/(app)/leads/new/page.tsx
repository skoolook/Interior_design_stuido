import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, users } from "@/db/schema";
import { requireStudio } from "@/lib/auth";
import { sellingMembers } from "@/lib/lead-data";
import { SALES_DESK, SELLING_ROLES, canAssign } from "@/lib/leads";
import { Card, PageHeader } from "@/components/ui";
import { tongue } from "@/lib/tongue";
import { LeadForm } from "@/components/lead-form";

export const metadata: Metadata = { title: "Add lead" };

export default async function NewLeadPage({ searchParams }: PageProps<"/leads/new">) {
  // Phones that have the app installed can share a chat straight into this page.
  const q = await searchParams;
  const { t, around } = await tongue();
  const pasted = [q.title, q.text, q.url].filter((x): x is string => typeof x === "string").join("\n").slice(0, 4000);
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
    <div {...around}>
      <PageHeader title={t("Add lead")} description={t("The lead is scored and assigned as soon as you save it.")} />
      <Card className="max-w-3xl">
        <LeadForm mode="staff" pasted={pasted} members={members} partners={partners} sells={SELLING_ROLES.includes(ctx.role)} canAssignOthers={canAssign(ctx.role)} />
      </Card>
    </div>
  );
}
