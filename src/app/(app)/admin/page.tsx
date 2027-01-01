import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, studios, users } from "@/db/schema";
import { today } from "@/lib/procurement";
import { requireUser } from "@/lib/auth";
import { tongue } from "@/lib/tongue";
import { Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Platform admin" };

export default async function AdminPage() {
  const user = await requireUser();
  if (!user.isPlatformAdmin) redirect("/dashboard?denied=1");

  const rows = await db
    .select({
      id: studios.id,
      name: studios.name,
      kind: studios.kind,
      createdAt: studios.createdAt,
      members: count(memberships.id),
    })
    .from(studios)
    .leftJoin(memberships, eq(memberships.studioId, studios.id))
    .groupBy(studios.id)
    .orderBy(desc(studios.createdAt));
  const [{ value: userCount }] = await db.select({ value: count() }).from(users);

  const { t, day, around } = await tongue();

  return (
    <div {...around}>
      <PageHeader title={t("Platform admin")} description={t("{n} studios and {m} users", { n: rows.length, m: userCount })} />
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-xs text-neutral-600">
              <th className="px-6 py-3 text-start font-medium">{t("Name")}</th>
              <th className="px-6 py-3 text-start font-medium">{t("Type of company")}</th>
              <th className="px-6 py-3 text-end font-medium">{t("People in it")}</th>
              <th className="px-6 py-3 text-end font-medium">{t("Signed up")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-neutral-100 last:border-0">
                <td className="px-6 py-3 font-medium"><bdi>{s.name}</bdi></td>
                <td className="px-6 py-3">{t(s.kind === "freelance" ? "Freelance project manager" : "Design studio")}</td>
                <td className="px-6 py-3 text-end tabular-nums">{s.members}</td>
                <td className="px-6 py-3 text-end text-neutral-600">
                  {day(today(s.createdAt))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
