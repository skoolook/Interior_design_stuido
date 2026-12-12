import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, studios, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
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

  return (
    <>
      <PageHeader title="Platform admin" description={`${rows.length} studios · ${userCount} users`} />
      <Card className="p-0">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-stone-200 text-left text-xs uppercase tracking-wider text-stone-500">
              <th className="px-6 py-3 font-medium">Studio</th>
              <th className="px-6 py-3 font-medium">Type</th>
              <th className="px-6 py-3 text-right font-medium">Members</th>
              <th className="px-6 py-3 text-right font-medium">Joined</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className="border-b border-stone-100 last:border-0">
                <td className="px-6 py-3 font-medium">{s.name}</td>
                <td className="px-6 py-3">{s.kind === "freelance" ? "Freelance PM" : "Studio"}</td>
                <td className="px-6 py-3 text-right tabular-nums">{s.members}</td>
                <td className="px-6 py-3 text-right text-stone-500">
                  {s.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-4 text-sm text-stone-500">The rate library, materials catalogue and authority rules will be managed here from week 5.</p>
    </>
  );
}
